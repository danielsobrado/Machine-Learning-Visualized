import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSsmLab, convOutput, copyRecallRmse, costAccounting, discretizeMode,
  halfLifeSteps, kernelFor, plantedSequence, recallRmse, scanSequence, deltasFor,
} from './ssmModel.js';

test('ZOH discretization: abar in (0,1), bbar tends to delta for slow modes', () => {
  const { abar, bbar } = discretizeMode(-0.1, 0.2);
  assert.ok(Math.abs(abar - Math.exp(-0.02)) < 1e-12);
  assert.ok(Math.abs(bbar - 0.198) < 0.001, `bbar ${bbar}`);
  const fast = discretizeMode(-50, 0.2);
  assert.ok(fast.abar < 1e-4 && Math.abs(fast.bbar - 0.02) < 0.001);
  assert.throws(() => discretizeMode(1, 0.2));
  assert.throws(() => discretizeMode(-1, 0));
});

test('LTI recurrence equals causal convolution exactly', () => {
  const inputs = plantedSequence();
  const { outputs } = scanSequence(inputs, deltasFor('lti', 0.2), 16);
  const conv = convOutput(inputs, kernelFor(inputs.length, 0.2, 16));
  const maxDiff = Math.max(...conv.map((y, t) => Math.abs(y - outputs[t])));
  assert.ok(maxDiff < 1e-12, `maxDiff ${maxDiff}`);
});

test('selectivity breaks convolution: same values, moved marker, different output', () => {
  const lab = buildSsmLab({ delta: 0.2, stateSize: 16, mode: 'selective' });
  assert.ok(lab.markerMovedDiff > 0.01, `diff ${lab.markerMovedDiff}`);
  assert.ok(lab.convMaxDiff < 1e-12);
});

test('selective recall crushes LTI even with the optimal LTI readout', () => {
  const lti = recallRmse('lti', 0.2, 16);
  const selective = recallRmse('selective', 0.2, 16);
  assert.ok(lti > 0.8, `lti rmse ${lti} (prior sd is 1)`);
  assert.ok(selective < 0.01, `selective rmse ${selective}`);
});

test('memory horizon is set by delta: half-life scales as 1/delta', () => {
  assert.ok(Math.abs(halfLifeSteps(-0.1, 0.2) - 34.66) < 0.01);
  assert.ok(Math.abs(halfLifeSteps(-0.1, 0.02) / halfLifeSteps(-0.1, 0.2) - 10) < 1e-9);
});

test('copy capacity: exact at K <= N, impossible beyond', () => {
  assert.ok(copyRecallRmse(16, 16) < 1e-9);
  assert.ok(copyRecallRmse(16, 8) < 1e-9);
  assert.ok(copyRecallRmse(16, 32) > 0.2, `rmse ${copyRecallRmse(16, 32)}`);
  assert.ok(copyRecallRmse(4, 8) > 0.2);
});

test('fixed state versus growing KV cache at the stated configuration', () => {
  const cost = costAccounting({ layers: 32, width: 4096, stateSize: 16, context: 8192 });
  assert.equal(cost.ssmStateBytes, 4 * 1024 * 1024);
  assert.equal(cost.kvBytesPerToken, 512 * 1024);
  assert.equal(cost.crossoverTokens, 8);
  assert.equal(cost.kvBytesAtContext / cost.ssmStateBytes, 1024);
});

test('kernel decays and larger delta forgets faster', () => {
  const slow = kernelFor(64, 0.05, 16);
  const fast = kernelFor(64, 1, 16);
  assert.ok(slow[63] > fast[63]);
  assert.ok(slow[0] < fast[0], 'small delta writes less per step');
});

test('lab defaults reproduce the headline numbers', () => {
  const lab = buildSsmLab({ delta: 0.2, stateSize: 16, mode: 'selective' });
  assert.ok(lab.selective.recallRmse < 0.01);
  assert.ok(lab.lti.recallRmse > 0.8);
  assert.equal(lab.copy.length, 4);
});
