import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  buildWorld, costModel, evaluateStrategies, latencyMs, planRag, thresholdSweep,
} from './ragModel.js';

const run = (params) => evaluateStrategies(buildWorld(params));

test('outcomes partition every query for every strategy', () => {
  const r = run();
  for (const s of Object.values(r)) {
    const total = s.accuracy + s.wrongRate + s.abstainRate;
    assert.ok(Math.abs(total - 1) < 1e-9, `${total}`);
    assert.ok(s.staleRate <= s.wrongRate + 1e-9);
  }
});

test('paired queries: same world, RAG beats parametric when facts move', () => {
  const r = run({ updateRate: 0.35 });
  assert.ok(r.rag.accuracy > r.parametric.accuracy + 0.15,
    `${r.rag.accuracy} vs ${r.parametric.accuracy}`);
  // With nothing changed and nothing private, memory is competitive and
  // fine-tuning on the snapshot is near the reader ceiling.
  const still = run({ updateRate: 0, privateShare: 0 });
  assert.ok(still.finetune.accuracy > 0.85);
  assert.ok(still.parametric.accuracy > 0.65);
});

test('updates rot parametric and fine-tune answers, RAG degrades least', () => {
  const low = run({ updateRate: 0 });
  const high = run({ updateRate: 0.8 });
  assert.ok(high.parametric.accuracy < low.parametric.accuracy - 0.3);
  assert.ok(high.finetune.accuracy < low.finetune.accuracy - 0.5);
  assert.ok(high.rag.accuracy > high.finetune.accuracy + 0.3);
  assert.ok(high.parametric.staleRate > 0.3);
});

test('access filter: zero leaks, and unfiltered accuracy is bought with leaks', () => {
  const filtered = run({ accessFilter: true });
  const open = run({ accessFilter: false });
  assert.equal(filtered.rag.leakRate, 0);
  assert.ok(open.rag.leakRate > 0.4, `${open.rag.leakRate}`);
  assert.ok(open.rag.accuracy > filtered.rag.accuracy);
  // Long context has no permission boundary inside the prompt.
  assert.equal(filtered.longContext.leakRate, 1);
  // Fine-tuning discloses private facts it memorised; parametric never saw them.
  assert.ok(filtered.finetune.leakRate > 0.1);
  assert.equal(filtered.parametric.leakRate, 0);
});

test('long context wins small, loses at scale, and always pays full tokens', () => {
  const small = run({ docs: 60 });
  assert.ok(small.longContext.accuracy > small.rag.accuracy + 0.1,
    `${small.longContext.accuracy} vs ${small.rag.accuracy}`);
  const large = run({ docs: 4000 });
  assert.ok(large.rag.accuracy > large.longContext.accuracy + 0.1);
  assert.ok(large.longContext.docsInWindow < 4000, 'truncation must bite');
  const r = run();
  assert.ok(r.longContext.avgTokens > 50 * r.rag.avgTokens);
});

test('index lag turns retrieved evidence stale', () => {
  const fresh = run({ indexLag: 0 });
  const lagged = run({ indexLag: 1 });
  assert.equal(fresh.rag.staleRate, 0);
  assert.ok(lagged.rag.staleRate > 0.2);
  assert.ok(lagged.rag.accuracy < fresh.rag.accuracy - 0.1);
});

test('evidence threshold trades coverage for accuracy when answered', () => {
  const sweep = thresholdSweep(buildWorld());
  const first = sweep[0];
  const last = sweep[sweep.length - 1];
  assert.equal(first.coverage, 1);
  assert.ok(last.coverage < 0.8);
  assert.ok(last.accuracyWhenAnswered > first.accuracyWhenAnswered + 0.05);
  assert.ok(last.wrongWhenAnswered < first.wrongWhenAnswered);
});

test('cost and latency accounting follow token counts', () => {
  const r = run();
  const cost = costModel(r);
  assert.equal(cost.parametric, 0);
  assert.ok(cost.longContext > 20 * cost.rag);
  const lat = latencyMs(r);
  assert.ok(lat.longContext > 10 * lat.rag);
  assert.ok(lat.rag > 40, 'retrieval round trip is charged');
});

test('recall rises with k and tokens follow', () => {
  const k1 = run({ k: 1 });
  const k10 = run({ k: 10 });
  assert.ok(k10.rag.recallAtK > k1.rag.recallAtK);
  assert.ok(Math.abs(k10.rag.avgTokens - 10 * k1.rag.avgTokens) < 1e-9);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml.lessons?.rag ?? yaml.rag;
  assert.ok(entry, 'rag showpiece entry exists');
  const controls = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planRag({
    seed: entry.sim.seed,
    updateRate: controls.updateRate,
    k: Math.round(controls.k),
    accessFilter: controls.filter === 'on',
  });
  assert.ok(plan.results.rag.accuracy > plan.results.parametric.accuracy + 0.15);
  assert.equal(plan.results.rag.leakRate, 0);
  assert.ok(plan.results.longContext.avgTokens > 50 * plan.results.rag.avgTokens);
  assert.ok(plan.goldRetrieved, 'plate sample query retrieves its gold doc');
  const open = planRag({
    seed: entry.sim.seed, updateRate: controls.updateRate,
    k: Math.round(controls.k), accessFilter: false,
  });
  assert.ok(open.results.rag.leakRate > 0.4, 'turning the filter off leaks');
});
