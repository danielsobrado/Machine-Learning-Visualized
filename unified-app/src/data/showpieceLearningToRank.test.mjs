import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { buildLtrLab } from '../animations/learning-to-rank/ltrModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['learning-to-rank'].controls.map((c) => [c.id, c.value]),
);
const lab = buildLtrLab();

test('showpiece claim: shipped graded view, LambdaRank wins held-out NDCG@5', () => {
  assert.equal(controls.source, 'graded');
  assert.ok(lab.objectives.lambdarank.test.ndcg5 > lab.objectives.pairwise.test.ndcg5);
  assert.ok(lab.objectives.pairwise.test.ndcg5 > lab.objectives.pointwise.test.ndcg5);
  assert.ok(lab.objectives.pointwise.w[3] > 0 && lab.objectives.lambdarank.w[3] < 0);
});

test('showpiece caption: naive clicks collapse, IPS recovers near oracle', () => {
  assert.ok(lab.clicks.naive.test.ndcg5 < 0.75);
  assert.ok(Math.abs(lab.clicks.ips.test.ndcg5 - lab.clicks.oracle.test.ndcg5) < 0.01);
  assert.ok(lab.heroLists.logging.ndcg5 < 0.5);
});
