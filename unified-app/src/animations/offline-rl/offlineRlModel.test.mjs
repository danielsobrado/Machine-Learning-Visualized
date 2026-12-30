import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOfflineLab, evaluatePolicy, fitOffline, generateDataset, optimalQ, stepMdp,
} from './offlineRlModel.js';

const lab = buildOfflineLab({});

test('exact optimum advances everywhere and is worth about 0.43', () => {
  assert.deepEqual(lab.optimal.policy, [1, 1, 1, 1, 1, 1, 1]);
  assert.ok(Math.abs(lab.optimal.startValue - 0.4334) < 1e-3);
  assert.equal(stepMdp(6, 2).r, -1.35);
  assert.ok(Math.abs(evaluatePolicy([2, 2, 2, 2, 2, 2, 2]) + 2.1558) < 1e-3);
});

test('dataset never leaps: 14 of 21 state-action pairs covered', () => {
  assert.equal(lab.coveredPairs, 14);
  assert.ok(lab.counts.every((row) => row[2] === 0));
});

test('naive fitted Q leaps everywhere, inflation about 2.30 at the cliff edge', () => {
  assert.deepEqual(lab.naive.policy, [2, 2, 2, 2, 2, 2, 2]);
  assert.equal(lab.naive.oodChosen, 7);
  assert.ok(lab.naive.inflation > 2.2);
  assert.ok(lab.naive.Q[6][2] > 0.9);
  assert.ok(lab.optimal.Q[6][2] < -1.3);
  assert.ok(lab.naive.value < -2);
});

test('inflation is bootstrapped: leap value at state 6 grows over iterations', () => {
  const h = lab.naive.history;
  assert.ok(h[4].leapQ6 > h[0].leapQ6 + 0.5);
  assert.ok(h[24].inflation > 2.2);
});

test('CQL-style penalty at alpha 0.05 recovers the optimum and kills inflation', () => {
  assert.deepEqual(lab.cql.policy, lab.optimal.policy);
  assert.ok(Math.abs(lab.cql.value - lab.optimal.startValue) < 1e-9);
  assert.ok(lab.cql.inflation < 0.05);
  assert.equal(lab.cql.oodChosen, 0);
});

test('alpha sweep: any tested penalty fixes the policy, too much re-inflates data Q', () => {
  const [zero, , mid, , large] = lab.alphaSweep;
  assert.ok(zero.value < -2);
  assert.ok(lab.alphaSweep.slice(1).every((r) => Math.abs(r.value - lab.optimal.startValue) < 1e-9));
  assert.ok(large.inflation > mid.inflation + 0.4);
});

test('behaviour constraint recovers the optimum while Q itself stays inflated', () => {
  assert.deepEqual(lab.constrained.policy, lab.optimal.policy);
  assert.ok(lab.constrained.inflation > 2.2);
  assert.equal(lab.constrained.oodChosen, 0);
});

test('dataset quality: BC inherits the behaviour ceiling, offline Q beats it', () => {
  const random = lab.qualitySweep.find((r) => r.quality === 'random');
  assert.ok(random.bcValue < -0.99);
  assert.ok(Math.abs(random.cqlValue - lab.optimal.startValue) < 1e-9);
  assert.ok(Math.abs(random.constrainedValue - lab.optimal.startValue) < 1e-9);
  const expert = lab.qualitySweep.find((r) => r.quality === 'expert');
  assert.ok(expert.behaviourValue < lab.optimal.startValue);
  assert.ok(lab.qualitySweep.every((r) => r.naiveValue < -2));
});

test('stitching: no trajectory reaches the goal, DP still recovers the optimum', () => {
  assert.equal(lab.stitch.trajectoriesToGoal, 0);
  assert.ok(lab.stitch.bcValue < -0.99);
  assert.ok(Math.abs(lab.stitch.cqlValue - lab.optimal.startValue) < 1e-9);
  assert.ok(Math.abs(lab.stitch.constrainedValue - lab.optimal.startValue) < 1e-9);
});

test('coverage gap at state 3: constraint has no support to constrain to', () => {
  assert.equal(lab.gap.constrainedPolicy[3], 2);
  assert.ok(lab.gap.constrainedValue < lab.optimal.startValue - 0.15);
  assert.ok(Math.abs(lab.gap.cqlValue - lab.optimal.startValue) < 1e-9);
});

test('seeded dataset is reproducible and methods share it', () => {
  const a = generateDataset({ episodes: 50, seed: 11, quality: 'medium' }).data;
  const b = generateDataset({ episodes: 50, seed: 11, quality: 'medium' }).data;
  assert.deepEqual(a, b);
  const fit = fitOffline(a, { alpha: 0.05 });
  assert.ok(Number.isFinite(fit.value));
  assert.ok(optimalQ().startValue > 0.4);
});
