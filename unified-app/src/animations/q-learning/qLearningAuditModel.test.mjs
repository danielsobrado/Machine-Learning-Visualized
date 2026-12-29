import assert from 'node:assert/strict';
import test from 'node:test';

import {
  constantAlphaNoiseFloor,
  deadlyTriadGrowth,
  discountHorizon,
  doubleEstimatorUnderestimate,
  exactCliffQStar,
  exactGridQ,
  expectedMaxBias,
  learnedTableError,
  terminalBootstrapPhantom,
} from './qLearningAuditModel.js';

function close(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('exact cliff Q* prices the cliff-edge action from the start', () => {
  const qStar = exactCliffQStar(0.9);
  close(Math.max(...qStar['3,0']), -4.68559, 1e-5);
  // Right from the start falls off the cliff: -100 plus discounted V*(start).
  close(qStar['3,0'][1], -100 + 0.9 * Math.max(...qStar['3,0']), 1e-9);
});

test('exploration buys table accuracy at online cost, policy right either way', () => {
  const greedy = learnedTableError({ epsilon: 0 });
  const balanced = learnedTableError({ epsilon: 0.1 });
  const exploring = learnedTableError({ epsilon: 0.5 });
  for (const run of [greedy, balanced, exploring]) {
    assert.equal(run.greedyReturn, -6);
    assert.equal(run.greedySteps, 7);
  }
  assert.ok(greedy.rmse > 10, `greedy rmse ${greedy.rmse}`);
  assert.ok(balanced.rmse < greedy.rmse / 4);
  assert.ok(exploring.rmse < 0.1);
  assert.ok(exploring.recentAverageReturn < -90);
  assert.ok(greedy.recentAverageReturn > balanced.recentAverageReturn);
});

test('maximisation bias grows with the number of noisy actions', () => {
  close(expectedMaxBias(1), 0);
  close(expectedMaxBias(2), 0.56419, 1e-4);
  close(expectedMaxBias(4), 1.02938, 1e-4);
  close(expectedMaxBias(10), 1.53875, 1e-4);
  close(expectedMaxBias(100), 2.50759, 1e-4);
  assert.throws(() => expectedMaxBias(0), RangeError);
});

test('double estimation trades overestimation for underestimation', () => {
  const result = doubleEstimatorUnderestimate({ gap: 1, sigma: 1 });
  close(result.selectWorseProbability, 0.23975, 1e-4);
  close(result.expectedValue, -0.23975, 1e-4);
  close(doubleEstimatorUnderestimate({ gap: 0, sigma: 1 }).expectedValue, 0);
  assert.throws(() => doubleEstimatorUnderestimate({ gap: 1, sigma: 0 }), RangeError);
});

test('constant alpha keeps a noise floor; decaying alpha does not', () => {
  close(constantAlphaNoiseFloor(0.5).varianceFactor, 1 / 3, 1e-12);
  close(constantAlphaNoiseFloor(0.5).sdFactor, 0.57735, 1e-5);
  close(constantAlphaNoiseFloor(0.1).effectiveMemory, 10);
  assert.throws(() => constantAlphaNoiseFloor(0), RangeError);
});

test('gamma sets the horizon a delayed reward survives', () => {
  close(discountHorizon(0.9, 50).effectiveHorizon, 10, 1e-9);
  close(discountHorizon(0.9, 50).delayedWeight, 0.005154, 1e-6);
  close(discountHorizon(0.99, 50).delayedWeight, 0.605006, 1e-6);
  assert.throws(() => discountHorizon(1, 50), RangeError);
});

test('bootstrapping past terminal inflates a reward to r / (1 - gamma)', () => {
  const phantom = terminalBootstrapPhantom({ reward: 1, gamma: 0.99 });
  close(phantom.correct, 1);
  close(phantom.phantomFixedPoint, 100, 1e-9);
});

test('deadly triad miniature diverges off-policy, stable on-policy', () => {
  const triad = deadlyTriadGrowth({ alpha: 0.1, gamma: 0.9, steps: 100 });
  close(triad.offPolicyMultiplier, 1.08, 1e-12);
  close(triad.onPolicyMultiplier, 0.98, 1e-12);
  assert.ok(triad.offPolicyGrowth > 2000);
  assert.ok(triad.onPolicyGrowth < 0.14);
});

test('table panel grid values are exact Q* for the stated MDP', () => {
  const grid = exactGridQ();
  close(grid[1][2].down, 10, 1e-9);
  close(grid[1][2].right, 8, 1e-9);
  close(grid[0][0].right, 4.58, 1e-9);
  close(grid[2][2].up, 0);
  // Bellman consistency at an interior cell.
  const bestNext = Math.max(...Object.values(grid[0][1]));
  close(grid[0][0].right, -1 + 0.9 * bestNext, 1e-9);
});
