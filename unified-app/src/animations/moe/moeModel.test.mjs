import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOKENS, accounting, allToAllBytes, combinations, domainProbabilities,
  fineGrained, gateWeights, routerZLoss, simulate,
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
  // Bias steers selection only, so the unbiased gate probabilities stay
  // skewed and the aux loss does not reach its ~1 floor: counts balance,
  // probabilities do not. (Feeding biased logits into P hid this.)
  assert.ok(balanced.auxLoss > 1.01, `balanced aux ${balanced.auxLoss}`);
});

test('capacity factor trades dropping against padded compute, loads unchanged', () => {
  const tight = simulate({ capacityFactor: 0.75 });
  const loose = simulate({ capacityFactor: 2 });
  assert.deepEqual(tight.loads, loose.loads); // routing demand is capacity-independent
  assert.ok(tight.dropRate > loose.dropRate);
  assert.ok(loose.quality > tight.quality);
});

test('rerouting overflow nearly avoids drops but sends tokens to worse experts than balancing', () => {
  const rerouted = simulate({ reroute: true });
  const balanced = simulate({ gamma: 3 });
  // Not exactly zero: near the end of the window fewer than k experts may
  // still have a slot, and those missing assignments count as dropped.
  assert.equal(rerouted.assignments, TOKENS * 2);
  assert.equal(rerouted.dropped, rerouted.assignments - rerouted.kept.reduce((a, b) => a + b, 0));
  assert.ok(rerouted.dropRate < 0.01, `reroute drop ${rerouted.dropRate}`);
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
  // Raw softmax weights keep the unchosen experts' share; renormalising
  // rescales them away. At top-1 the renormalised weight is 1 by
  // construction, while the raw Switch-style weight is well below 1.
  assert.ok(rows.reduce((a, r) => a + r.softmaxRaw, 0) < 1);
  const top1 = gateWeights([2.1, 1.4, 0.6, -0.3, -1.2, 0.9, -2.0, 0.1], 1);
  assert.equal(top1[0].softmaxRenorm, 1);
  assert.ok(top1[0].softmaxRaw < 0.5, `raw top-1 weight ${top1[0].softmaxRaw}`);
  assert.equal(new Set(rows.map((r) => r.expert)).size, rows.length); // no expert twice
});

test('capacity factor below 1 guarantees drops, rerouting included', () => {
  // Total capacity is then below total demand, so no routing policy can
  // place every assignment: at cf = 0.5 at least half must go unplaced.
  const rerouted = simulate({ reroute: true, capacityFactor: 0.5 });
  assert.equal(rerouted.assignments, TOKENS * 2);
  assert.ok(rerouted.dropRate >= 0.49, `reroute cf=0.5 drop ${rerouted.dropRate}`);
  assert.ok(Math.abs(rerouted.auxLoss - 1) < 1e-9); // f is over dispatched, sums to 1
  const dropped = simulate({ capacityFactor: 0.5 });
  assert.ok(dropped.dropRate > 0.5);
});

test('straggler is set by kept tokens, not routed demand', () => {
  const r = simulate();
  const gpu = new Array(8).fill(0);
  r.kept.forEach((l, e) => { gpu[e % 8] += l; });
  assert.deepEqual(r.gpuLoads, gpu);
  const demand = new Array(8).fill(0);
  r.loads.forEach((l, e) => { demand[e % 8] += l; });
  const demandRatio = Math.max(...demand) / (demand.reduce((a, b) => a + b, 0) / 8);
  assert.ok(r.straggler < demandRatio, `kept ${r.straggler} vs demand ${demandRatio}`);
});

test('router z-loss is the squared logsumexp of the logits', () => {
  assert.ok(Math.abs(routerZLoss([0, 0]) - Math.log(2) ** 2) < 1e-12);
  assert.ok(routerZLoss([3, 0]) > routerZLoss([0, 0]));
  const r = simulate();
  assert.ok(r.routerZLoss > 0);
  // Bias correction must not move it: it is computed from unbiased logits.
  assert.equal(simulate({ gamma: 3 }).routerZLoss, r.routerZLoss);
});

test('invalid inputs throw instead of being silently capped or ignored', () => {
  assert.throws(() => simulate({ experts: 8, topK: 16 }), RangeError);
  assert.throws(() => simulate({ experts: 2.5 }), RangeError);
  assert.throws(() => simulate({ capacityFactor: 0 }), RangeError);
  assert.throws(() => simulate({ gamma: -1 }), RangeError);
  assert.throws(() => accounting({ experts: 8, topK: 16 }), RangeError);
  assert.throws(() => gateWeights([1, 2], 3), RangeError);
  assert.throws(() => gateWeights([1, NaN], 1), RangeError);
  assert.throws(() => allToAllBytes({ gpus: 0 }), RangeError);
  assert.throws(() => combinations(8, 2.5), RangeError);
  assert.ok(accounting({ experts: 8, topK: 8 }).activeFraction <= 1);
});

test('simulation is deterministic', () => {
  assert.deepEqual(simulate({ gamma: 1 }).loads, simulate({ gamma: 1 }).loads);
});
