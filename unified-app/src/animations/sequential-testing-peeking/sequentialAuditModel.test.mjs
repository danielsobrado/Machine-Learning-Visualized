import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alphaSpent, spendingByLook, eValue, alwaysValidP,
  confidenceSequenceHalfWidth, fixedHalfWidth, maxNInflation, stoppingBias,
} from './sequentialAuditModel.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('both spending functions spend exactly alpha by t=1', () => {
  close(alphaSpent(1, 0.05, 'pocock'), 0.05, 1e-12);
  close(alphaSpent(1, 0.05, 'obrien-fleming'), 0.05, 1e-6);
  close(alphaSpent(0, 0.05, 'pocock'), 0);
});

test('OBF hoards alpha early, Pocock spends it evenly', () => {
  assert.ok(alphaSpent(0.2, 0.05, 'obrien-fleming') < 0.0001);
  close(alphaSpent(0.2, 0.05, 'pocock'), 0.014769726456017382, 1e-9);
  const looks = spendingByLook(5, 0.05, 'obrien-fleming');
  close(looks.reduce((s, l) => s + l.increment, 0), 0.05, 1e-6);
  assert.ok(looks[0].increment < looks.at(-1).increment);
});

test('e-value starts at most 1 under no evidence and grows with signal', () => {
  assert.ok(eValue(0, 100) < 1);
  close(alwaysValidP(0, 100), 1);
  assert.ok(eValue(40, 100) > 20);
  assert.ok(alwaysValidP(40, 100) < 0.05);
});

test('confidence sequence is wider than fixed-horizon, ratio shrinks in n', () => {
  const ratio = (n) => confidenceSequenceHalfWidth(n) / fixedHalfWidth(n);
  assert.ok(ratio(50) > 2);
  assert.ok(ratio(1000) > 1.4 && ratio(1000) < ratio(50));
  close(fixedHalfWidth(100), 0.195996, 1e-5);
});

test('Pocock max-N inflation far exceeds OBF at five looks', () => {
  const base = { looks: 5, maxPerArm: 1200, alpha: 0.05, effect: 0.16 };
  const pocock = maxNInflation({ ...base, designId: 'pocock' });
  const obf = maxNInflation({ ...base, designId: 'obrien-fleming' });
  assert.ok(pocock.inflation > 1.45 && pocock.inflation < 1.6);
  assert.ok(obf.inflation > 1.03 && obf.inflation < 1.15);
  assert.ok(obf.firstBoundary > 4);
});

test('stopping for significance inflates the estimate; final look does not', () => {
  const bias = stoppingBias({});
  assert.ok(bias.naiveMeanEstimate > bias.effect * 1.15);
  assert.ok(bias.plannedMeanEstimate > bias.effect);
  assert.ok(bias.plannedMeanEstimate < bias.naiveMeanEstimate);
  close(bias.finalMeanEstimate, bias.effect, 0.01);
});
