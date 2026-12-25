import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  auc, buildLab, generateStream, joinFeatures, planEventTimeline,
  replayCounts, scoreRows,
} from './dataEngineeringModel.js';

const lab = buildLab({});

test('stream generation is deterministic and paired across scenarios', () => {
  assert.deepEqual(generateStream({}), generateStream({}));
  const a = generateStream({ lateShare: 0 });
  const b = generateStream({ lateShare: 0.8 });
  assert.deepEqual(a.rows, b.rows);
  assert.equal(a.events.filter((e) => !e.duplicate).length,
    b.events.filter((e) => !e.duplicate).length);
});

test('point-in-time join never admits an event unavailable at t', () => {
  const stream = generateStream({ lateShare: 0.8 });
  const joined = joinFeatures(stream, { mode: 'pit' });
  assert.ok(joined.every((row) => row.leakedEvents === 0));
  const hindsight = joinFeatures(stream, { mode: 'hindsight' });
  assert.ok(hindsight.some((row) => row.leakedEvents > 0));
});

test('label-window overlap is catastrophic, hindsight is not (missing at random)', () => {
  assert.ok(lab.joins.future.auc > 0.97);
  assert.ok(lab.joins.future.auc > lab.joins.pit.auc + 0.08);
  assert.ok(Math.abs(lab.joins.hindsight.auc - lab.joins.pit.auc) < 0.02);
  assert.ok(lab.changedShare > 0.7);
});

test('with no late arrivals and no corrections, hindsight equals point-in-time', () => {
  const stream = generateStream({ lateShare: 0, correctionShare: 0, dupShare: 0 });
  // On-time events still have up to 1h ingestion delay, so compare
  // against a 1h allowed-lateness join instead.
  const pit = joinFeatures(stream, { mode: 'pit', allowedLateness: 1, knowledgeTime: -Infinity });
  const hind = joinFeatures(stream, { mode: 'hindsight', knowledgeTime: -Infinity });
  pit.forEach((row, i) => assert.equal(row.feature, hind[i].feature));
});

test('deduplication is exact: no duplicates, no difference', () => {
  const stream = generateStream({ dupShare: 0 });
  const dedup = joinFeatures(stream, { mode: 'pit' });
  const raw = joinFeatures(stream, { mode: 'pit', dedup: false });
  dedup.forEach((row, i) => assert.equal(row.feature, raw[i].feature));
  assert.ok(lab.featureMaeNoDedup > 0.02);
});

test('replay: append doubles, upsert is idempotent', () => {
  const replay = replayCounts(lab.stream);
  assert.equal(replay.appendTwice, replay.appendOnce * 2);
  assert.equal(replay.upsertTwice, replay.upsertOnce);
  assert.ok(replay.upsertOnce < replay.appendOnce);
});

test('schema drift: versioned conversion and range quarantine beat ignoring', () => {
  assert.ok(lab.joins.driftIgnored.auc < lab.joins.pit.auc - 0.03);
  assert.ok(lab.joins.driftRange.auc > lab.joins.driftIgnored.auc + 0.03);
  const clean = buildLab({ driftShare: 0 });
  assert.equal(clean.joins.driftIgnored.auc, clean.joins.pit.auc);
});

test('allowed lateness: completeness rises to 1 and MAE falls to 0', () => {
  const rows = lab.lateness;
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].completeness >= rows[i - 1].completeness);
    assert.ok(rows[i].mae <= rows[i - 1].mae + 1e-12);
  }
  assert.equal(rows.at(-1).completeness, 1);
  assert.equal(rows.at(-1).mae, 0);
  assert.ok(rows[0].completeness < 0.85);
});

test('freshness decay: serving 96h-old features loses AUC', () => {
  const [now, , , , stale] = lab.freshness;
  assert.ok(stale.auc < now.auc - 0.08);
  assert.ok(stale.meanAge > now.meanAge + 80);
});

test('scaler skew is invisible to AUC but moves scores and accuracy', () => {
  assert.equal(lab.skew.stale.auc, lab.skew.same.auc);
  assert.equal(lab.skew.batch.auc, lab.skew.same.auc);
  assert.ok(lab.skew.stale.scoreMae > 0.3);
  assert.ok(lab.skew.stale.accuracy < lab.skew.same.accuracy);
  assert.equal(lab.skew.same.scoreMae, 0);
});

test('auc identities: perfect, reversed, constant, single-class', () => {
  assert.equal(auc([2, 1], [1, 0]), 1);
  assert.equal(auc([1, 2], [1, 0]), 0);
  assert.equal(auc([1, 1], [1, 0]), 0.5);
  assert.equal(auc([1, 2], [1, 1]), null);
  const empty = scoreRows([{ y: 1, feature: null, age: null, leakedEvents: 0 },
    { y: 0, feature: null, age: null, leakedEvents: 0 }]);
  assert.equal(empty.coverage, 0);
  assert.equal(empty.auc, 0.5);
});

test('invalid shares are rejected', () => {
  assert.throws(() => generateStream({ lateShare: 1.5 }), RangeError);
  assert.throws(() => generateStream({ dupShare: -0.1 }), RangeError);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = yaml['data-engineering-for-ml-track'];
  const controls = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planEventTimeline({
    seed: entry.sim.seed, lateShare: controls.lateShare, lanes: entry.sim.lanes,
  });
  // The plate's claim: hindsight rewrites most rows, and the events
  // after the line (violet) would give near-perfect AUC.
  assert.ok(plan.changedShare > 0.7);
  assert.ok(plan.futureAuc > 0.97);
  assert.ok(plan.events.some((e) => e.leaked));
  assert.ok(plan.events.some((e) => e.future));
  assert.ok(Math.abs(plan.hindsightAuc - plan.pitAuc) < 0.02);
});
