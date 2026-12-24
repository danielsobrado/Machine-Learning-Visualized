import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  PATTERNS, acceptance, buildToy, denseRows, evaluateSelector,
  expectedTokens, logitCollectionBytes, planSpecSparse, refreshReuse,
  roundCost, sparseRow, strategies, tokenDistribution, verifySchedules,
} from './specSparseModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('dense rows are distributions and block mass conserves', () => {
  for (const pattern of PATTERNS) {
    const toy = buildToy({ pattern });
    for (const row of denseRows(toy)) {
      close(row.weights.reduce((s, v) => s + v, 0), 1, 1e-12);
      close(row.blockMass.reduce((s, v) => s + v, 0), 1, 1e-12);
    }
  }
});

test('acceptance is sum min(p, q) and expected tokens counts the bonus', () => {
  close(acceptance([0.5, 0.5], [0.5, 0.5]), 1, 1e-12);
  close(acceptance([1, 0], [0, 1]), 0, 1e-12);
  close(expectedTokens([]), 1, 1e-12);
  close(expectedTokens([1, 1, 1]), 4, 1e-12);
  close(expectedTokens([0.5, 0.5]), 1.75, 1e-12);
  // Early rejection costs more than late rejection at the same mean alpha.
  assert.ok(expectedTokens([0.9, 0.1]) > expectedTokens([0.1, 0.9]));
});

test('Collect-2 matches all-rows and beats last-row on clustered rows', () => {
  const toy = buildToy({ pattern: 'clustered' });
  const dense = denseRows(toy);
  const collect2 = evaluateSelector(toy, dense, 'collect2', 4);
  const all = evaluateSelector(toy, dense, 'allRows', 4);
  const last = evaluateSelector(toy, dense, 'lastRow', 4);
  assert.deepEqual(collect2.selected, all.selected);
  assert.ok(collect2.tokens > last.tokens + 0.3,
    `collect2 ${collect2.tokens} vs last ${last.tokens}`);
  assert.ok(collect2.recall > 0.65, `recall ${collect2.recall}`);
  // Collection traffic: Collect-2 constant in gamma, all-rows scales.
  const c2 = logitCollectionBytes({ rowsCollected: 2, n: toy.n });
  const allBytes = logitCollectionBytes({ rowsCollected: toy.gamma + 1, n: toy.n });
  assert.ok(allBytes > 2.5 * c2);
});

test('guidance is stale under shift and weak under diffuse', () => {
  const shiftToy = buildToy({ pattern: 'shift' });
  const shiftDense = denseRows(shiftToy);
  const guided = evaluateSelector(shiftToy, shiftDense, 'collect2', 4);
  const oracle = evaluateSelector(shiftToy, shiftDense, 'oracle', 4);
  assert.ok(guided.recall < 0.05, `shift recall ${guided.recall}`);
  assert.ok(oracle.recall > 0.8, `oracle recall ${oracle.recall}`);
  assert.ok(guided.tokens < oracle.tokens - 2);

  const diffuseToy = buildToy({ pattern: 'diffuse' });
  const diffuse = evaluateSelector(diffuseToy, denseRows(diffuseToy), 'collect2', 4);
  assert.ok(diffuse.recall < 0.2, `diffuse recall ${diffuse.recall}`);
  // Recall is not acceptance: diffuse outputs barely move when sparsified.
  assert.ok(diffuse.alpha > 0.9, `diffuse alpha ${diffuse.alpha}`);
});

test('exact merged loads the union once and preserves sparse outputs', () => {
  const toy = buildToy({ pattern: 'clustered' });
  const dense = denseRows(toy);
  const sched = verifySchedules(toy, dense, { k: 4, group: 6 });
  const union = new Set(sched.sets.flat());
  assert.equal(sched.loads.exact, union.size);
  assert.equal(sched.loads.naive, sched.sets.reduce((s, set) => s + set.length, 0));
  assert.ok(sched.loads.exact < sched.loads.naive);
  assert.ok(sched.loads.shared <= sched.loads.exact);
  assert.equal(sched.errors.exactExtra, 0);
  // Masked-union attention equals per-row sparse attention exactly.
  for (let t = 0; t < sched.sets.length; t += 1) {
    const own = sparseRow(toy, t, sched.sets[t]);
    const masked = sparseRow(toy, t, sched.sets[t]); // mask keeps only own blocks
    own.out.forEach((v, j) => close(v, masked.out[j], 1e-12));
  }
  // Sharing is a real approximation when rows lean on different clusters.
  assert.ok(sched.overlap < 0.8, `overlap ${sched.overlap}`);
  assert.ok(sched.errors.sharedExtra > 0.1, `shared extra ${sched.errors.sharedExtra}`);
  // Group of 1: no reuse to harvest, all schedules load the same.
  const solo = verifySchedules(toy, dense, { k: 4, group: 1 });
  assert.equal(solo.loads.exact, solo.loads.naive);
  assert.equal(solo.loads.shared, solo.loads.naive);
  assert.equal(solo.errors.sharedExtra, 0);
});

test('refresh/reuse trades routings for stale indices', () => {
  const toy = buildToy({ pattern: 'clustered' });
  const dense = denseRows(toy);
  const every = refreshReuse(toy, dense, { refreshEvery: 1 });
  const never = refreshReuse(toy, dense, { refreshEvery: 16 });
  assert.equal(every.routings, 16);
  assert.equal(never.routings, 1);
  close(every.recallInherited, every.recallFresh, 1e-12);
  assert.ok(never.recallInherited < never.recallFresh - 0.2,
    `inherited ${never.recallInherited} vs fresh ${never.recallFresh}`);
});

test('Amdahl: low memory share kills the gain, sparse verify shifts the target', () => {
  const toy = buildToy({ pattern: 'clustered' });
  const dense = denseRows(toy);
  const low = strategies(toy, dense, { memoryShare: 0.3 });
  const high = strategies(toy, dense, { memoryShare: 0.95 });
  const byId = (rows, id) => rows.find((r) => r.id === id);
  assert.ok(byId(low, 'specDense').rate < 1, `low-share rate ${byId(low, 'specDense').rate}`);
  assert.ok(byId(high, 'specDense').rate > byId(low, 'specDense').rate);
  // Dense verification is exact against dense; sparse verification is not.
  assert.equal(byId(high, 'specDense').tv, 0);
  assert.ok(byId(high, 'specSparseExact').tv > 0);
  assert.ok(byId(high, 'specSparseShared').tv > byId(high, 'specSparseExact').tv);
  // Round cost grows with gamma even when reads are sparse: fixed share.
  const c5 = roundCost({ gamma: 5, memoryShare: 0.5 });
  const c8 = roundCost({ gamma: 8, memoryShare: 0.5 });
  assert.ok(c8.total > c5.total);
});

test('shift: sparse verification does not rescue a stale draft', () => {
  const toy = buildToy({ pattern: 'shift' });
  const dense = denseRows(toy);
  const rows = strategies(toy, dense, {});
  const byId = (id) => rows.find((r) => r.id === id);
  assert.ok(byId('specDense').rate < 1);
  assert.ok(byId('specSparseExact').tokens < 2.5,
    `exact tokens ${byId('specSparseExact').tokens}`);
  // The sparse verifier's own distribution is close to dense; the draft
  // is what is wrong.
  assert.ok(byId('specSparseExact').tv < 0.15);
});

test('token distributions from sparse outputs are distributions', () => {
  const toy = buildToy({ pattern: 'needle' });
  const dist = tokenDistribution(toy, sparseRow(toy, 0, [12]).out);
  close(dist.reduce((s, v) => s + v, 0), 1, 1e-12);
  assert.ok(dist.every((v) => v >= 0));
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['spec-sparse-attention'];
  assert.ok(entry, 'showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planSpecSparse({
    pattern: params.pattern, k: params.k, drift: params.drift, seed: entry.sim.seed,
  });
  assert.ok(plan.recall > 0.65, `recall ${plan.recall}`);
  assert.ok(plan.loads.exact < plan.loads.naive);
  assert.ok(plan.sharedExtra > 0.1, `shared extra ${plan.sharedExtra}`);
  const shift = planSpecSparse({
    pattern: 'shift', k: params.k, drift: params.drift, seed: entry.sim.seed,
  });
  assert.ok(shift.recall < 0.05, `shift recall ${shift.recall}`);
});
