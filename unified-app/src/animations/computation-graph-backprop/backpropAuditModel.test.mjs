import assert from 'node:assert/strict';
import test from 'node:test';

import {
  accumulationExample,
  broadcastBiasGradient,
  checkpointPlan,
  finiteDifferenceErrors,
  graphRetention,
  jacobianProducts,
  kinkExample,
  modePasses,
  stopGradientExample,
  tiedWeightGradient,
} from './backpropAuditModel.js';

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('scalar loss makes reverse mode one pass; many outputs flips the winner', () => {
  const training = modePasses(1_000_000, 1);
  assert.equal(training.forwardPasses, 1_000_000);
  assert.equal(training.reversePasses, 1);
  assert.equal(training.cheaper, 'reverse');
  const sensitivity = modePasses(10, 1_000_000);
  assert.equal(sensitivity.cheaper, 'forward');
  assert.equal(sensitivity.jacobianEntries, 10_000_000);
  assert.throws(() => modePasses(0, 1), RangeError);
});

test('JVP and VJP satisfy the adjoint identity exactly', () => {
  const { jvp, vjp, outputDot, inputDot } = jacobianProducts(
    [[1, 2], [3, -1], [0, 4]],
    [0.5, -2],
    [1, -1, 2],
  );
  assert.deepEqual(jvp, [-3.5, 3.5, -8]);
  assert.deepEqual(vjp, [-2, 11]);
  close(outputDot, inputDot);
  close(outputDot, -23);
  assert.throws(() => jacobianProducts([[1]], [1, 2], [1]), RangeError);
});

test('broadcast bias gradient sums over the broadcast axis', () => {
  const upstream = [[1, 2, 3], [4, 5, 6], [-1, 0, 2], [0.5, -0.5, 1]];
  assert.deepEqual(broadcastBiasGradient(upstream), [4.5, 6.5, 12]);
  // Finite-difference check: L(b) = sum of upstream * (X + b) broadcast.
  const base = [[0.1, -0.2, 0.3], [1, 0, -1], [0.5, 0.5, 0.5], [-2, 1, 0]];
  const bias = [0.4, -0.6, 1.2];
  const loss = (b) => base.reduce((sum, row, i) => (
    sum + row.reduce((inner, value, j) => inner + upstream[i][j] * (value + b[j]), 0)
  ), 0);
  broadcastBiasGradient(upstream).forEach((gradient, j) => {
    const numeric = (loss(bias.map((v, k) => v + (k === j ? 1e-6 : 0)))
      - loss(bias.map((v, k) => v - (k === j ? 1e-6 : 0)))) / 2e-6;
    close(gradient, numeric, 1e-6);
  });
  assert.throws(() => broadcastBiasGradient([[1], [1, 2]]), RangeError);
});

test('tied weight gradient sums every use and matches finite differences', () => {
  const result = tiedWeightGradient({ weight: 0.7, inputs: [1, 2, -1], targets: [0, 1, 2] });
  close(result.total, 4.2);
  close(result.lastUseOnly, 2.7);
  close(result.total, result.finiteDifference, 1e-6);
  assert.ok(Math.abs(result.lastUseOnly - result.finiteDifference) > 1);
});

test('checkpointing stores about 2 sqrt(L) activations for one extra forward', () => {
  const plan = checkpointPlan(100, 10);
  assert.equal(plan.storedAll, 100);
  assert.equal(plan.storedCheckpointed, 20);
  assert.equal(plan.optimalStored, 20);
  assert.equal(plan.extraForwardPasses, 1);
  close(plan.computeUnitsAfter / plan.computeUnitsBefore, 4 / 3);
  assert.throws(() => checkpointPlan(10, 11), RangeError);
});

test('finite-difference error is U-shaped in h; too small is worse', () => {
  const rows = finiteDifferenceErrors();
  const byH = new Map(rows.map((row) => [row.h, row]));
  assert.ok(byH.get(1e-3).centeredError < byH.get(1e-1).centeredError);
  assert.ok(byH.get(1e-5).centeredError < 1e-9);
  assert.ok(byH.get(1e-12).centeredError > 1e-4);
  assert.ok(byH.get(1e-12).centeredError > byH.get(1e-5).centeredError * 1000);
  // Centered beats forward at the same h until roundoff dominates both.
  assert.ok(byH.get(1e-4).centeredError < byH.get(1e-4).forwardError / 1000);
});

test('stop-gradient value and gradient deliberately disagree', () => {
  const result = stopGradientExample(3);
  assert.equal(result.value, 9);
  assert.equal(result.gradient, 3);
  assert.equal(result.unstoppedGradient, 6);
  close(result.finiteDifferenceOfValue, 6, 1e-6);
});

test('ReLU kink: centered difference averages the two one-sided slopes', () => {
  const kink = kinkExample();
  assert.equal(kink.leftSlope, 0);
  assert.equal(kink.rightSlope, 1);
  close(kink.centeredDifference, 0.5);
  assert.equal(kink.conventionAtKink, 0);
});

test('accumulation without zeroing descends on stale plus fresh gradient', () => {
  const result = accumulationExample([2, 4]);
  assert.equal(result.accumulated, 6);
  assert.equal(result.afterZeroing, 4);
  assert.equal(result.stalePlusFresh, 10);
});

test('backward frees the graph; retaining it keeps every activation', () => {
  const retention = graphRetention(100);
  assert.equal(retention.secondBackwardAfterFree, false);
  assert.equal(retention.secondBackwardRetained, true);
  assert.equal(retention.activationsKeptAfterFree, 0);
  assert.equal(retention.activationsKeptIfRetained, 100);
});
