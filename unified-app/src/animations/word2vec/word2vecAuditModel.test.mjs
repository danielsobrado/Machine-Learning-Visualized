import test from 'node:test';
import assert from 'node:assert/strict';
import { sgnsOptimum, noiseShift, subsampleKeep, dynamicWindow, analogyAudit, polysemy, costs } from './word2vecAuditModel.js';

test('SGNS optimum is PMI - log k', () => {
  assert.ok(Math.abs(sgnsOptimum({ k: 5 }).pmi - Math.log(5)) < 1e-12);
  assert.ok(Math.abs(sgnsOptimum({ k: 5 }).optimum) < 1e-12);
  assert.ok(Math.abs(sgnsOptimum({ k: 25 }).optimum + Math.log(5)) < 1e-12);
});
test('3/4 noise shifts frequent up, rare down', () => {
  const n = noiseShift();
  assert.ok(Math.abs(n[0].shift - 0.102) < 0.01);
  assert.ok(Math.abs(n.at(-1).shift + 1.625) < 0.01);
  assert.ok(Math.abs(n.reduce((s, x) => s + x.pn, 0) - 1) < 1e-12);
});
test('subsampling keep rates', () => {
  assert.ok(Math.abs(subsampleKeep(0.01) - 0.0326) < 0.001);
  assert.ok(Math.abs(subsampleKeep(0.001) - 0.11) < 1e-9);
  assert.equal(subsampleKeep(1e-5), 1);
});
test('dynamic window triangular weights', () => {
  const d = dynamicWindow(5);
  assert.deepEqual(d.weights, [1, 0.8, 0.6, 0.4, 0.2]);
  assert.equal(d.expectedPairs, 6);
});
test('hand-placed analogy is exact and princess ties', () => {
  const a = analogyAudit();
  assert.ok(Math.abs(a.v[0] - a.queen[0]) < 1e-12 && Math.abs(a.v[1] - a.queen[1]) < 1e-12);
  assert.ok(a.cosPrincess > 0.99);
});
test('polysemy average and costs', () => {
  assert.ok(Math.abs(polysemy().cosToEachSense - Math.SQRT1_2) < 1e-12);
  const c = costs({ k: 5 });
  assert.equal(c.sgnsScores, 6); assert.equal(c.hierarchicalDepth, 20);
  assert.equal(c.paramsBoth, 2 * c.paramsInputOnly);
});
