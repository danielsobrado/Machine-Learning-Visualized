import assert from 'node:assert/strict';
import test from 'node:test';
import { BANDIT_SCENARIOS, EXPLORATION_DEFAULTS } from './explorationConfig.js';
import { epsilonAt, epsilonGreedyProbabilities, simulateBandit, updateEstimate } from './explorationModel.js';

test('epsilon schedule interpolates and clamps at the end value', () => {
  assert.equal(epsilonAt(0, 0.4, 0.1, 100), 0.4);
  assert.ok(Math.abs(epsilonAt(50, 0.4, 0.1, 100) - 0.25) < 1e-12);
  assert.ok(Math.abs(epsilonAt(200, 0.4, 0.1, 100) - 0.1) < 1e-12);
});

test('epsilon-greedy probabilities sum to one', () => {
  const probabilities = epsilonGreedyProbabilities([3, 2, 1], 0.2);
  assert.ok(Math.abs(probabilities.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
  assert.ok(probabilities[0] > probabilities[1]);
});

test('epsilon one is uniform random and epsilon zero is greedy', () => {
  assert.deepEqual(epsilonGreedyProbabilities([3, 2, 1], 1), [1 / 3, 1 / 3, 1 / 3]);
  assert.deepEqual(epsilonGreedyProbabilities([3, 2, 1], 0), [1, 0, 0]);
});

test('actual probability of a non-greedy action is epsilon times (k-1)/k for unique greedy action', () => {
  const probabilities = epsilonGreedyProbabilities([3, 2, 1, 0], 0.2);
  const nonGreedy = probabilities.slice(1).reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(nonGreedy - 0.2 * 3 / 4) < 1e-12);
});

test('sample-average and constant step-size updates follow their definitions', () => {
  assert.equal(updateEstimate(0, 10, 2, 'sample-average', 0.1), 5);
  assert.equal(updateEstimate(0, 10, 2, 'constant', 0.1), 1);
});

test('bandit simulation is deterministic for a fixed seed', () => {
  const scenario = BANDIT_SCENARIOS[0];
  const args = { ...EXPLORATION_DEFAULTS, scenario, steps: 100 };
  assert.deepEqual(simulateBandit(args), simulateBandit(args));
});

test('stationary epsilon-greedy learns the best arm with the default seed', () => {
  const scenario = BANDIT_SCENARIOS.find((item) => item.id === 'stationary');
  const result = simulateBandit({ ...EXPLORATION_DEFAULTS, scenario, steps: 800, seed: 7 });
  assert.equal(result.learnedBestArm, 1);
  assert.ok(result.optimalActionRate > 0.6);
});

test('constant step size adapts better than sample average after a late nonstationary change in this deterministic lab', () => {
  const scenario = BANDIT_SCENARIOS.find((item) => item.id === 'nonstationary');
  const common = { ...EXPLORATION_DEFAULTS, scenario, steps: 600, epsilonStart: 0.15, epsilonEnd: 0.05, seed: 11 };
  const sampleAverage = simulateBandit({ ...common, stepSizeMode: 'sample-average' });
  const constant = simulateBandit({ ...common, stepSizeMode: 'constant', constantAlpha: 0.12 });
  assert.equal(constant.learnedBestArm, 2);
  assert.ok(constant.estimates[2] > sampleAverage.estimates[2]);
});

import {
  boltzmannProbabilities, chainDiscoveryProbability, simulateStrategies,
  sweepParameter, thompsonPosterior, ucbBonus,
} from './explorationModel.js';

test('UCB bonus decays as 1/sqrt(n) and is infinite for unpulled arms', () => {
  assert.equal(ucbBonus(1, 100, 0), Infinity);
  const ratio = ucbBonus(1, 100, 4) / ucbBonus(1, 100, 16);
  assert.ok(Math.abs(ratio - 2) < 1e-12);
  assert.ok(ucbBonus(2, 100, 4) > ucbBonus(1, 100, 4));
  assert.ok(ucbBonus(1, 10000, 4) > ucbBonus(1, 100, 4));
});

test('Boltzmann probabilities sum to one, sharpen as temperature falls', () => {
  const warm = boltzmannProbabilities([1, 0, 0], 1);
  const cold = boltzmannProbabilities([1, 0, 0], 0.05);
  assert.ok(Math.abs(warm.reduce((s, v) => s + v, 0) - 1) < 1e-12);
  assert.ok(cold[0] > 0.999);
  assert.ok(warm[0] > 1 / 3 && warm[0] < 0.6);
  assert.throws(() => boltzmannProbabilities([1], 0), RangeError);
});

test('Thompson posterior matches the Gaussian conjugate update', () => {
  const post = thompsonPosterior(0, 1, 1, [1, 1, 1]);
  assert.ok(Math.abs(post.precision - 4) < 1e-12);
  assert.ok(Math.abs(post.mean - 0.75) < 1e-12);
  assert.ok(Math.abs(post.sd - 0.5) < 1e-12);
  const empty = thompsonPosterior(0.3, 2, 1, []);
  assert.ok(Math.abs(empty.mean - 0.3) < 1e-12 && Math.abs(empty.sd - 2) < 1e-12);
});

test('stationary regret identity: final regret equals gap times non-optimal pulls in expectation accounting', () => {
  const result = simulateStrategies({ runs: 40, horizon: 200, strategyIds: ['ucb'] });
  const [ucb] = result.strategies;
  // Every non-optimal pull costs exactly gap=0.5, so mean regret = 0.5 * mean non-optimal pulls.
  assert.ok(Math.abs(ucb.meanFinalRegret - 0.5 * ucb.meanPullsRest) < 1e-9);
  assert.ok(Math.abs(ucb.meanPullsBest + ucb.meanPullsRest - 200) < 1e-9);
});

test('directed exploration beats greedy and fixed epsilon on identical reward streams', () => {
  const result = simulateStrategies({ runs: 200, horizon: 500 });
  const byId = Object.fromEntries(result.strategies.map((s) => [s.id, s.meanFinalRegret]));
  assert.ok(byId.ucb < byId.epsilon);
  assert.ok(byId.thompson < byId.epsilon);
  assert.ok(byId.epsilon < byId.greedy);
  assert.ok(byId.optimistic < byId.epsilon);
});

test('strategy comparison is deterministic for a fixed seed', () => {
  const args = { runs: 30, horizon: 150 };
  assert.deepEqual(simulateStrategies(args), simulateStrategies(args));
});

test('no universal optimal epsilon: the sweep optimum moves with gap and horizon', () => {
  const wideGap = sweepParameter('epsilon', [0.01, 0.03, 0.1, 0.2],
    { strategyIds: ['epsilon'], runs: 200, horizon: 2000, gap: 2 });
  const wideBest = wideGap.reduce((a, b) => (a.regrets.epsilon < b.regrets.epsilon ? a : b));
  assert.ok(wideBest.value <= 0.03);
  // At gap=2, epsilon=0.1 wastes far more than at gap=0.5: exploration cost scales with the gap.
  const wideAt01 = wideGap.find((x) => x.value === 0.1).regrets.epsilon;
  assert.ok(wideAt01 > 1.8 * wideBest.regrets.epsilon);
  const narrowGap = sweepParameter('epsilon', [0.01, 0.03, 0.1, 0.2],
    { strategyIds: ['epsilon'], runs: 200, horizon: 500, gap: 0.5 });
  const narrowBest = narrowGap.reduce((a, b) => (a.regrets.epsilon < b.regrets.epsilon ? a : b));
  assert.equal(narrowBest.value, 0.1);
  assert.ok(wideBest.value < narrowBest.value);
});

test('nonstationary switch: forgetting and sliding window adapt, plain Thompson does not', () => {
  const result = simulateStrategies({
    nonstationary: true, runs: 200, horizon: 500,
    strategyIds: ['epsilon', 'ucb', 'ucb-sw', 'thompson', 'thompson-forgetting'],
  });
  const byId = Object.fromEntries(result.strategies.map((s) => [s.id, s.meanFinalRegret]));
  assert.ok(byId['ucb-sw'] < byId.ucb);
  assert.ok(byId['thompson-forgetting'] < byId.thompson);
  assert.ok(byId.thompson > byId.ucb);
  const constantAlpha = simulateStrategies({
    nonstationary: true, runs: 200, horizon: 500, estimator: 'constant', strategyIds: ['epsilon'],
  });
  assert.ok(constantAlpha.strategies[0].meanFinalRegret < byId.epsilon);
});

test('deep exploration chain probability collapses exponentially in depth', () => {
  assert.ok(Math.abs(chainDiscoveryProbability(0.1, 4, 1) - 0.025) < 1e-12);
  assert.ok(chainDiscoveryProbability(0.1, 4, 10) < 1e-15);
  assert.equal(chainDiscoveryProbability(1, 1, 5), 1);
});

test('invalid lab inputs are rejected', () => {
  assert.throws(() => simulateStrategies({ armCount: 1 }), RangeError);
  assert.throws(() => simulateStrategies({ gap: 0 }), RangeError);
  assert.throws(() => simulateStrategies({ horizon: 0 }), RangeError);
  assert.throws(() => ucbBonus(-1, 10, 2), RangeError);
});
