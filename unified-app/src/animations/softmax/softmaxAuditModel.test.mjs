import assert from 'node:assert/strict';
import test from 'node:test';
import {
  duplicateClassExperiment, logSumExp, naiveSoftmax, sparseComparison, sparsemax, stabilityExperiment,
} from './softmaxAuditModel.js';
import { stableSoftmax } from './softmaxFailureModel.js';

test('naive softmax overflows and underflows where stable does not', () => {
  const up = stabilityExperiment([2, 1, 0], 1000);
  assert.ok(up.naive.every(Number.isNaN));
  assert.ok(Math.abs(up.stable[0] - stableSoftmax([2, 1, 0])[0]) < 1e-15);
  const down = stabilityExperiment([2, 1, 0], -1000);
  assert.ok(down.naive.every(Number.isNaN));
  assert.ok(Math.abs(down.stable.reduce((s, p) => s + p, 0) - 1) < 1e-15);
  assert.ok(Math.abs(Math.exp(up.logProbabilities[0]) - up.stable[0]) < 1e-12);
  assert.ok(Math.abs(logSumExp([0, 0]) - Math.log(2)) < 1e-15);
  assert.deepEqual(naiveSoftmax([0, 0]), [0.5, 0.5]);
});

test('duplicating a class steals mass; ln k correction restores it', () => {
  const two = duplicateClassExperiment(2);
  assert.ok(Math.abs(two.car - 1 / 3) < 1e-15);
  assert.ok(Math.abs(two.busTotal - 2 / 3) < 1e-15);
  assert.ok(Math.abs(two.correctedBusTotal - 0.5) < 1e-15);
  const eight = duplicateClassExperiment(8);
  assert.ok(Math.abs(eight.busTotal - 8 / 9) < 1e-15);
  assert.ok(Math.abs(eight.correction - Math.log(8)) < 1e-15);
});

test('sparsemax gives exact zeros, softmax never does', () => {
  const sparse = sparsemax([3, 2, 1, 0]);
  assert.ok(Math.abs(sparse.reduce((s, p) => s + p, 0) - 1) < 1e-15);
  assert.equal(sparse[3], 0);
  const comparison = sparseComparison(1);
  assert.equal(comparison.softmaxZeros, 0);
  assert.ok(comparison.sparsemaxZeros >= 1);
  assert.ok(comparison.softmax[3] > 0);
});
