import assert from 'node:assert/strict';
import test from 'node:test';

import { forgetBiasFor, forgetHalfLife, freeRunningExact, lstmScalarStep, memoryRetention, rnnGradientFactor, sigmoid, stepsUntilRetentionBelow, superpositionSnr, truncatedGradient, truncatedPairShare } from './lstmModel.js';

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('sigmoid remains numerically stable for large positive and negative logits', () => {
  assert.ok(sigmoid(1000) > 0.999999999999);
  assert.ok(sigmoid(-1000) < 1e-12);
});

test('scalar LSTM cell follows the standard gate equations', () => {
  const result = lstmScalarStep({ previousCell: 1.2, forgetLogit: 2, inputLogit: -1, candidateLogit: 0.8, outputLogit: 1.3 });
  close(result.cell, result.forgetGate * 1.2 + result.inputGate * result.candidate);
  close(result.hidden, result.outputGate * Math.tanh(result.cell));
});

test('direct cell-state gradient through one time step equals the forget gate', () => {
  const result = lstmScalarStep({ previousCell: 1, forgetLogit: 0, inputLogit: 0, candidateLogit: 0, outputLogit: 0 });
  close(result.forgetGate, 0.5);
  close(result.directCellGradient, 0.5);
});

test('constant forget gates compound multiplicatively through time', () => {
  close(memoryRetention(0.9, 4), 0.9 ** 4);
});

test('forget gate 0.95 retains less than one percent after 100 steps', () => {
  const retention = memoryRetention(0.95, 100);
  assert.ok(retention < 0.006);
  assert.ok(retention > 0.005);
});

test('forget gate 0.99 still loses most direct signal over a long horizon', () => {
  const retention = memoryRetention(0.99, 100);
  assert.ok(retention > 0.36 && retention < 0.37);
});

test('steps-until-threshold reports the first step below the target retention', () => {
  const steps = stepsUntilRetentionBelow(0.95, 0.01);
  assert.ok(memoryRetention(0.95, steps) <= 0.01);
  assert.ok(memoryRetention(0.95, steps - 1) > 0.01);
});

test('perfect forget gate keeps direct memory indefinitely', () => {
  close(memoryRetention(1, 10000), 1);
  assert.equal(stepsUntilRetentionBelow(1, 0.01), Number.POSITIVE_INFINITY);
});

test('invalid LSTM configurations fail explicitly', () => {
  assert.throws(() => sigmoid(Number.NaN), RangeError);
  assert.throws(() => memoryRetention(1.1, 5), RangeError);
  assert.throws(() => memoryRetention(0.9, -1), RangeError);
  assert.throws(() => stepsUntilRetentionBelow(0.9, 1), RangeError);
});

test('vanilla RNN gradient vanishes below 1 and explodes above 1', () => {
  close(rnnGradientFactor(0.9, 50), 0.00515377520732012, 1e-12);
  assert.ok(rnnGradientFactor(1.1, 50) > 100);
  close(rnnGradientFactor(1, 50), 1);
});

test('tanh saturation makes even an exploding weight vanish', () => {
  assert.ok(rnnGradientFactor(1.1, 50, 0.9) < 1e-30);
});

test('forget half-life and the bias needed to reach a gate', () => {
  close(forgetHalfLife(0.99), 68.96756393652842, 1e-9);
  close(forgetHalfLife(0.95), 13.513407333964874, 1e-9);
  close(sigmoid(forgetBiasFor(0.99)), 0.99, 1e-12);
  assert.equal(forgetHalfLife(1), Number.POSITIVE_INFINITY);
});

test('truncated BPTT zeroes dependencies beyond the window', () => {
  assert.equal(truncatedGradient(0.99, 50, 10), 0);
  close(truncatedGradient(0.99, 50, 50), 0.99 ** 50, 1e-12);
  close(truncatedPairShare(100, 10), 945 / 4950, 1e-12);
  close(truncatedPairShare(100, 99), 1, 1e-12);
});

test('exposure bias compounds per-step accuracy', () => {
  close(freeRunningExact(0.98, 50), 0.36416968008711675, 1e-12);
  close(freeRunningExact(1, 50), 1);
});

test('superposed state retrieval SNR falls as items fill the state', () => {
  close(superpositionSnr(128, 129), 1, 1e-12);
  close(superpositionSnr(128, 1025), Math.sqrt(1 / 8), 1e-12);
  assert.equal(superpositionSnr(128, 1), Number.POSITIVE_INFINITY);
});
