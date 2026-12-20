import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRlFoundationsLab, discountedReturn, effectiveDiscountHorizon, expectedActionReturn, returnsByStep, sampleOutcome } from './rlModel.js';
import { RL_SCENARIOS } from './rlConfig.js';

test('gamma zero keeps only the immediate reward', () => assert.equal(discountedReturn([3, 100, 100], 0), 3));
test('gamma one sums an episodic reward sequence without discounting', () => assert.equal(discountedReturn([1, -2, 5], 1), 4));
test('returns satisfy the trajectory recurrence', () => { const rewards = [1, 2, 3]; const gamma = 0.8; const values = returnsByStep(rewards, gamma); assert.ok(Math.abs(values[0] - (rewards[0] + gamma * values[1])) < 1e-12); assert.ok(Math.abs(values[1] - (rewards[1] + gamma * values[2])) < 1e-12); });
test('expected return averages discounted outcomes', () => { const outcomes = [{ probability: 0.25, rewards: [8] }, { probability: 0.75, rewards: [0, 4] }]; assert.ok(Math.abs(expectedActionReturn(outcomes, 0.5) - 3.5) < 1e-12); });
test('seeded outcome sampling is deterministic', () => { const outcomes = [{ probability: 0.5, label: 'a', rewards: [1] }, { probability: 0.5, label: 'b', rewards: [2] }]; assert.deepEqual(sampleOutcome(outcomes, 42), sampleOutcome(outcomes, 42)); });
test('discounting can flip the preferred action', () => { const scenario = RL_SCENARIOS.find((item) => item.id === 'now-vs-later'); assert.equal(buildRlFoundationsLab({ scenario, gamma: 0.5, seed: 1 }).bestActionId, 'take-now'); assert.equal(buildRlFoundationsLab({ scenario, gamma: 0.9, seed: 1 }).bestActionId, 'wait'); });
test('effective horizon is finite below one and infinite at one', () => { assert.equal(effectiveDiscountHorizon(0), 1); assert.ok(Number.isFinite(effectiveDiscountHorizon(0.9))); assert.equal(effectiveDiscountHorizon(1), Number.POSITIVE_INFINITY); });

import {
  compareCliffAgents,
  compareRandomWalkPrediction,
  qLearningTarget,
  sarsaTarget,
  tdError,
  trainCliffAgent,
} from './rlModel.js';

test('TD error is reward plus discounted next value minus current value', () => {
  assert.ok(Math.abs(tdError({ reward: 1, gamma: 0.9, nextValue: 10, value: 4 }) - 6) < 1e-12);
  assert.equal(tdError({ reward: -1, gamma: 1, nextValue: 0, value: 0.5 }), -1.5);
});

test('SARSA and Q-learning targets differ exactly by the max', () => {
  const nextQValues = [-30, -12, -25, -40];
  assert.equal(sarsaTarget({ reward: -1, gamma: 1, nextQ: nextQValues[0] }), -31);
  assert.equal(qLearningTarget({ reward: -1, gamma: 1, nextQValues }), -13);
  assert.equal(sarsaTarget({ reward: -1, gamma: 1, nextQ: 99, done: true }), -1);
  assert.equal(qLearningTarget({ reward: -1, gamma: 1, nextQValues, done: true }), -1);
  assert.throws(() => qLearningTarget({ reward: 0, gamma: 1, nextQValues: [] }), TypeError);
});

test('TD(0) beats Monte Carlo RMSE on the random walk at equal alpha', () => {
  const result = compareRandomWalkPrediction({ alpha: 0.1, episodes: 1000, seeds: 40 });
  const last = result.curve[result.curve.length - 1];
  assert.ok(last.tdRmse < last.mcRmse, `TD ${last.tdRmse} should beat MC ${last.mcRmse}`);
  assert.ok(last.tdRmse < 0.08);
  result.tdValues.forEach((value, index) => {
    assert.ok(Math.abs(value - result.exactValues[index]) < 0.06, `TD V(${index + 1})=${value}`);
  });
  // Deterministic: same call, same numbers.
  assert.deepEqual(compareRandomWalkPrediction({ alpha: 0.1, episodes: 100, seeds: 5 }),
    compareRandomWalkPrediction({ alpha: 0.1, episodes: 100, seeds: 5 }));
  assert.throws(() => compareRandomWalkPrediction({ alpha: 0 }), RangeError);
});

test('smaller alpha lowers the Monte Carlo noise floor', () => {
  const large = compareRandomWalkPrediction({ alpha: 0.2, episodes: 1000, seeds: 40 });
  const small = compareRandomWalkPrediction({ alpha: 0.02, episodes: 1000, seeds: 40 });
  assert.ok(small.curve.at(-1).mcRmse < large.curve.at(-1).mcRmse);
});

test('cliff walking: SARSA earns more online, Q-learning learns the optimal path', () => {
  const result = compareCliffAgents({ epsilon: 0.1, episodes: 1000, seeds: 20 });
  assert.ok(result.sarsa.blockReturns.at(-1) > result['q-learning'].blockReturns.at(-1) + 10);
  assert.ok(result.sarsa.meanFalls < result['q-learning'].meanFalls / 2);
  assert.equal(result['q-learning'].greedyPath.length - 1, 13);
  assert.ok(result.sarsa.greedyPath.length - 1 > 13);
  assert.ok(result.sarsa.reachedGoal && result['q-learning'].reachedGoal);
  // Q path hugs the cliff edge (row 2); SARSA path stays off it for the crossing.
  assert.ok(result['q-learning'].greedyPath.some(([row, col]) => row === 2 && col >= 1 && col <= 10));
  assert.ok(!result.sarsa.greedyPath.some(([row, col]) => row === 2 && col >= 1 && col <= 10));
});

test('cliff training is seeded and validates inputs', () => {
  const a = trainCliffAgent({ method: 'sarsa', episodes: 200, seed: 7 });
  const b = trainCliffAgent({ method: 'sarsa', episodes: 200, seed: 7 });
  assert.deepEqual(a, b);
  assert.throws(() => trainCliffAgent({ method: 'expected-sarsa' }), RangeError);
  assert.throws(() => trainCliffAgent({ method: 'sarsa', epsilon: 2 }), RangeError);
});
