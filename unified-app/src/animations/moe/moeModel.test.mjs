import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOKENS, accounting, allToAllBytes, combinations, domainProbabilities,
  fineGrained, gateWeights, simulate,
} from './moeModel.js';

test('assignments and capacity accounting are exact', () => {
  const r = simulate({ experts: 32, topK: 2, capacityFactor: 1.25 });
  assert.equal(r.assignments, TOKENS * 2);
  assert.equal(r.capacity, Math.ceil((1.25 * TOKENS * 2) / 32));
  assert.equal(r.loads.reduce((a, b) => a + b, 0), TOKENS * 2);
  assert.ok(r.kept.every((keptCount) => keptCount <= r.capacity));
  assert.equal(r.dropped, r.assignments - r.kept.reduce((a, b) => a + b, 0));
});

test('unbalanced routing collapses; bias correction recovers load and quality', () => {
  const raw = simulate({ gamma: 0 });
  const balanced = simulate({ gamma: 3 });
  assert.ok(raw.dropRate > 0.25, `raw drop ${raw.dropRate}`);
  assert.ok(raw.maxMean > 3);
  assert.ok(balanced.dropRate < 0.08, `balanced drop ${balanced.dropRate}`);
  assert.ok(balanced.maxMean < 1.4);
  assert.ok(balanced.quality > raw.quality);
  assert.ok(balanced.auxLoss < raw.auxLoss);
  assert.ok(balanced.auxLoss >= 0.99); // Switch aux loss is bounded below by ~1
});

test('capacity factor trades dropping against padded compute, loads unchanged', () => {
  const tight = simulate({ capacityFactor: 0.75 });
  const loose = simulate({ capacityFactor: 2 });
  assert.deepEqual(tight.loads, loose.loads); // routing demand is capacity-independent
  assert.ok(tight.dropRate > loose.dropRate);
  assert.ok(loose.quality > tight.quality);
});

test('rerouting overflow avoids drops but sends tokens to worse experts than balancing', () => {
  const rerouted = simulate({ reroute: true });
  const balanced = simulate({ gamma: 3 });
  assert.equal(rerouted.dropped, 0);
  assert.ok(rerouted.maxMean <= 1.01);
  assert.ok(balanced.quality >= rerouted.quality - 0.01);
});

test('shared expert rescues dropped tokens without changing routed load', () => {
  const plain = simulate({ shared: false });
  const shared = simulate({ shared: true });
  assert.deepEqual(plain.loads, shared.loads);
  assert.equal(plain.dropped, shared.dropped);
  assert.ok(shared.quality > plain.quality + 0.1);
});

test('more experts at fixed top-k means thinner, more fragile load', () => {
  const few = simulate({ experts: 8 });
  const many = simulate({ experts: 64 });
  assert.ok(many.maxMean > few.maxMean);
  assert.ok(many.dead > few.dead);
});

test('experts are not clean semantic specialists', () => {
  const r = simulate({ gamma: 3 });
  assert.ok(r.purity > 0.4 && r.purity < 0.75, `purity ${r.purity}`);
});

test('skew drives collapse; no skew still imbalances from affinity alone', () => {
  const flat = simulate({ skew: 0 });
  const skewed = simulate({ skew: 2 });
  assert.ok(flat.maxMean > 1.5);
  assert.ok(skewed.maxMean > flat.maxMean);
  assert.ok(skewed.dropRate > flat.dropRate);
  const p = domainProbabilities(0);
  assert.ok(p.every((x) => Math.abs(x - 1 / 6) < 1e-12));
});

test('total vs active accounting: sparsity cuts FLOPs, not weight memory', () => {
  const a = accounting({ experts: 256, topK: 8 });
  assert.equal(a.total, 4e9 + 256 * 0.5e9);
  assert.equal(a.active, 4e9 + 8 * 0.5e9);
  assert.equal(a.flopsPerToken, 2 * a.active);
  assert.equal(a.weightBytesBf16, 2 * a.total);
  assert.ok(a.activeFraction < 0.1);
  const shared = accounting({ experts: 256, topK: 8, shared: true });
  assert.equal(shared.active - a.active, 0.5e9);
});

test('fine-grained segmentation multiplies combinations at equal active params', () => {
  assert.equal(combinations(32, 2), 496);
  const fg = fineGrained({ experts: 32, topK: 2, split: 4 });
  assert.equal(fg.fineExperts, 128);
  assert.equal(fg.fineTopK, 8);
  assert.ok(fg.fineCombos > fg.coarseCombos * 1000);
});

test('all-to-all bytes scale with top-k and remote fraction', () => {
  const base = allToAllBytes({ topK: 2, gpus: 8 });
  assert.equal(allToAllBytes({ topK: 4, gpus: 8 }), 2 * base);
  assert.equal(allToAllBytes({ topK: 2, gpus: 1 }), 0);
});

test('gate weights renormalize to one under both softmax and sigmoid', () => {
  const rows = gateWeights([2.1, 1.4, 0.6, -0.3], 2);
  assert.equal(rows.length, 2);
  assert.ok(Math.abs(rows.reduce((a, r) => a + r.softmaxRenorm, 0) - 1) < 1e-12);
  assert.ok(Math.abs(rows.reduce((a, r) => a + r.sigmoidRenorm, 0) - 1) < 1e-12);
  assert.ok(rows[0].softmaxRenorm > rows[0].sigmoidRenorm); // softmax is sharper here
});

test('simulation is deterministic', () => {
  assert.deepEqual(simulate({ gamma: 1 }).loads, simulate({ gamma: 1 }).loads);
});
