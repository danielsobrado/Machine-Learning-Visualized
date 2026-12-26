import assert from 'node:assert/strict';
import test from 'node:test';

import {
  convergenceFactor,
  gradient,
  learningRateStatus,
  loss,
  lossWorldY,
  nextWeight,
  simulateQuadraticDescent,
  updateMultiplier,
  gdContraction,
  momentumContraction,
  stepsToReduce,
  stabilityLimit,
  sgdExcessLoss,
  simulateSgdFloor,
  saddleEscapeSteps,
  exactLineSearchStep,
} from './gradientDescentModel.js';

test('gradient descent model follows the displayed quadratic update', () => {
  assert.equal(loss(4), 16);
  assert.equal(gradient(4), 8);
  assert.equal(nextWeight(4, 0.1), 3.2);
  assert.equal(nextWeight(-4, 0.1), -3.2);
});

test('loss-scene mapping draws the minimum below higher-loss points', () => {
  assert.ok(lossWorldY(0) < lossWorldY(1));
  assert.ok(lossWorldY(1) < lossWorldY(4));
  assert.equal(lossWorldY(-4), lossWorldY(4));
});

test('learning-rate status distinguishes every exact quadratic stability regime', () => {
  assert.equal(learningRateStatus(0.01).text, 'Very slow · converges');
  assert.equal(learningRateStatus(0.1).text, 'Monotonic · converges');
  assert.equal(learningRateStatus(0.5).text, 'One-step optimum');
  assert.equal(learningRateStatus(0.95).text, 'Oscillatory · converges');
  assert.equal(learningRateStatus(1).text, 'Critical · no convergence');
  assert.equal(learningRateStatus(1.1).text, 'Diverges');
});

test('update multiplier explains monotonic and oscillatory behavior', () => {
  assert.equal(updateMultiplier(0.1), 0.8);
  assert.equal(updateMultiplier(0.5), 0);
  assert.ok(Math.abs(updateMultiplier(0.95) - (-0.9)) < 1e-12);
  assert.equal(updateMultiplier(1), -1);
  assert.ok(updateMultiplier(1.1) < -1);

  assert.equal(convergenceFactor(0.5), 0);
  assert.ok(convergenceFactor(0.95) < 1);
  assert.equal(convergenceFactor(1), 1);
  assert.ok(convergenceFactor(1.1) > 1);
});

test('alpha 0.5 reaches the quadratic optimum in one step', () => {
  const history = simulateQuadraticDescent({ learningRate: 0.5, startWeight: 4, steps: 4 });

  assert.equal(history[1].weight, 0);
  assert.equal(history[1].loss, 0);
  assert.ok(history.slice(1).every((item) => item.weight === 0));
});

test('alpha 0.95 oscillates while converging', () => {
  const history = simulateQuadraticDescent({ learningRate: 0.95, startWeight: 4, steps: 12 });
  const signs = history.slice(1, 5).map((item) => Math.sign(item.weight));

  assert.deepEqual(signs, [-1, 1, -1, 1]);
  assert.ok(Math.abs(history.at(-1).weight) < Math.abs(history[0].weight));
  assert.ok(history.at(-1).loss < history[0].loss);
});

test('alpha 1 is a non-convergent two-cycle', () => {
  const history = simulateQuadraticDescent({ learningRate: 1, startWeight: 4, steps: 6 });

  assert.deepEqual(history.map((item) => item.weight), [4, -4, 4, -4, 4, -4, 4]);
  assert.ok(history.every((item) => item.loss === 16));
});

test('learning rates above one diverge on this quadratic', () => {
  const history = simulateQuadraticDescent({ learningRate: 1.1, startWeight: 4, steps: 6 });
  const magnitudes = history.map((item) => Math.abs(item.weight));

  for (let index = 1; index < magnitudes.length; index += 1) {
    assert.ok(magnitudes[index] > magnitudes[index - 1]);
  }
  assert.ok(history.at(-1).loss > history[0].loss);
});

test('simulation validates invalid inputs', () => {
  assert.throws(() => simulateQuadraticDescent({ learningRate: 0 }), RangeError);
  assert.throws(() => simulateQuadraticDescent({ learningRate: Number.NaN }), RangeError);
  assert.throws(() => simulateQuadraticDescent({ learningRate: 0.1, startWeight: Number.NaN }), TypeError);
  assert.throws(() => simulateQuadraticDescent({ learningRate: 0.1, steps: 0 }), RangeError);
  assert.throws(() => simulateQuadraticDescent({ learningRate: 0.1, steps: 1.5 }), RangeError);
});

test('conditioning: GD steps grow like kappa, momentum like sqrt(kappa)', () => {
  assert.equal(stepsToReduce(gdContraction(100)), 691);
  assert.equal(stepsToReduce(momentumContraction(100)), 69);
  assert.equal(stepsToReduce(gdContraction(1000)), 6908);
  assert.equal(stepsToReduce(momentumContraction(1000)), 219);
  assert.equal(stabilityLimit(100), 0.02);
  assert.equal(gdContraction(1), 0);
});

test('SGD stationary floor matches seeded simulation and halves with alpha', () => {
  const exact = sgdExcessLoss(0.1, 2);
  assert.ok(Math.abs(exact - 0.1 / 3.6) < 1e-12);
  const sim = simulateSgdFloor({ alpha: 0.1 });
  assert.ok(Math.abs(sim - exact) / exact < 0.1, `${sim} vs ${exact}`);
  assert.ok(sgdExcessLoss(0.05, 2) < exact / 1.9);
});

test('saddle escape is logarithmic in the offset and impossible at exactly zero', () => {
  assert.ok(Math.abs(saddleEscapeSteps(0.1, 1e-6) - 75.78) < 0.01);
  assert.equal(saddleEscapeSteps(0.1, 0), Infinity);
});

test('exact line search lands inside (1/L, 1/mu) and nearly solves the steep coordinate', () => {
  const { alpha, nextX, nextY } = exactLineSearchStep(1, 100, 1, 0.1);
  assert.ok(alpha > 0.01 && alpha < 1);
  assert.ok(Math.abs(nextY) < 0.001);
  assert.ok(nextX > 0.98);
});
