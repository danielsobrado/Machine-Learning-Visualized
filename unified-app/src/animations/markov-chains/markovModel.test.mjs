import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMarkovLab,
  distributionAfter,
  estimatedPeriod,
  isIrreducible,
  samplePath,
  stationaryResidual,
  stepDistribution,
  validateTransitionMatrix,
} from './markovModel.js';
import { MARKOV_PRESETS } from './markovConfig.js';

const preset = (id) => MARKOV_PRESETS.find((item) => item.id === id);

test('validates stochastic matrices and rejects broken rows', () => {
  assert.equal(validateTransitionMatrix(preset('weather').matrix), true);
  assert.throws(() => validateTransitionMatrix([[0.8, 0.3], [0.2, 0.8]]), /sum to one/);
});

test('one distribution step preserves total probability', () => {
  const next = stepDistribution([1, 0, 0], preset('weather').matrix);
  assert.ok(Math.abs(next.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
  assert.deepEqual(next, [0.7, 0.2, 0.1]);
});

test('weather chain is irreducible and aperiodic', () => {
  assert.equal(isIrreducible(preset('weather').matrix), true);
  assert.equal(estimatedPeriod(preset('weather').matrix), 1);
});

test('periodic flip has period two', () => {
  assert.equal(isIrreducible(preset('periodic').matrix), true);
  assert.equal(estimatedPeriod(preset('periodic').matrix), 2);
  assert.deepEqual(distributionAfter([1, 0], preset('periodic').matrix, 6), [1, 0]);
  assert.deepEqual(distributionAfter([1, 0], preset('periodic').matrix, 7), [0, 1]);
});

test('absorbing chain is not irreducible and retains start dependence', () => {
  const matrix = preset('absorbing').matrix;
  assert.equal(isIrreducible(matrix), false);
  const fromStart = distributionAfter([1, 0, 0], matrix, 4);
  const fromWin = distributionAfter([0, 1, 0], matrix, 4);
  assert.deepEqual(fromStart, [0, 0.65, 0.35]);
  assert.deepEqual(fromWin, [0, 1, 0]);
});

test('weather stationary candidate matches the actual fixed point', () => {
  const lab = buildMarkovLab({ matrix: preset('weather').matrix, steps: 40, seed: 1 });
  assert.ok(lab.stationaryResidual < 1e-10);
  assert.ok(Math.abs(lab.stationaryCandidate[0] - 0.4565217391) < 1e-6);
  assert.ok(Math.abs(lab.stationaryCandidate[2] - 0.2608695652) < 1e-6);
});

test('stationary residual is zero for the periodic chain uniform distribution', () => {
  assert.ok(stationaryResidual([0.5, 0.5], preset('periodic').matrix) < 1e-12);
});

test('sample path is deterministic for a fixed seed and legal under transitions', () => {
  const matrix = preset('weather').matrix;
  const first = samplePath({ matrix, startState: 0, steps: 20, seed: 99 });
  const second = samplePath({ matrix, startState: 0, steps: 20, seed: 99 });
  assert.deepEqual(first, second);
  for (let index = 0; index < first.length - 1; index += 1) assert.ok(matrix[first[index]][first[index + 1]] > 0);
});

import {
  absorbingAnalysis,
  classifyChain,
  detailedBalanceViolation,
  eigenvalues,
  estimateFromPath,
  hittingTimes,
  lazyMatrix,
  mixingTime,
  stationaryExact,
  tvCurve,
  tvDistance,
} from './markovModel.js';

test('exact stationary solve satisfies pi P = pi and matches known values', () => {
  const pi = stationaryExact(preset('weather').matrix);
  assert.ok(Math.abs(pi[0] - 0.4565217391) < 1e-9);
  assert.ok(stationaryResidual(pi, preset('weather').matrix) < 1e-12);
  assert.deepEqual(stationaryExact(preset('periodic').matrix), [0.5, 0.5]);
});

test('stationary distribution is not unique with two closed classes', () => {
  for (const id of ['absorbing', 'ruin', 'reducible']) {
    assert.equal(stationaryExact(preset(id).matrix), null, id);
    assert.equal(classifyChain(preset(id).matrix).closedClassCount, 2, id);
    assert.equal(classifyChain(preset(id).matrix).uniqueStationary, false, id);
  }
  // Any mixture of the two class stationary distributions is stationary.
  const matrix = preset('reducible').matrix;
  const mixture = [0.3 * 0.6, 0.3 * 0.4, 0.7 * (5 / 9), 0.7 * (4 / 9)];
  assert.ok(stationaryResidual(mixture, matrix) < 1e-12);
});

test('detailed balance holds for the reversible walk and fails for weather', () => {
  const rev = preset('reversible').matrix;
  assert.deepEqual(stationaryExact(rev), [0.25, 0.5, 0.25]);
  assert.ok(detailedBalanceViolation(rev, stationaryExact(rev)) < 1e-12);
  const weather = preset('weather').matrix;
  assert.ok(detailedBalanceViolation(weather, stationaryExact(weather)) > 1e-3);
  // The periodic flip is reversible too, yet does not converge from a point mass.
  const flip = preset('periodic').matrix;
  assert.ok(detailedBalanceViolation(flip, [0.5, 0.5]) < 1e-12);
  assert.equal(tvDistance(distributionAfter([1, 0], flip, 50), [0.5, 0.5]), 0.5);
});

test('eigenvalues: flip has -1, laziness shifts the spectrum toward 1', () => {
  const flip = preset('periodic').matrix;
  const values = eigenvalues(flip).map((e) => e.re).sort((a, b) => b - a);
  assert.ok(Math.abs(values[0] - 1) < 1e-9 && Math.abs(values[1] + 1) < 1e-9);
  const lazy = eigenvalues(lazyMatrix(flip, 0.25)).map((e) => e.re).sort((a, b) => b - a);
  assert.ok(Math.abs(lazy[1] - -0.5) < 1e-9);
  const weather = eigenvalues(preset('weather').matrix);
  assert.ok(Math.abs(weather[0].magnitude - 1) < 1e-9);
  assert.ok(weather[1].magnitude > 0.4 && weather[1].magnitude < 0.55);
});

test('TV mixing: weather mixes, periodic never does, laziness fixes the flip', () => {
  const weather = preset('weather').matrix;
  const curve = tvCurve(weather, stationaryExact(weather), 60);
  assert.ok(curve[0] > 0.5);
  assert.ok(mixingTime(curve, 0.01) <= 10);
  for (let t = 1; t < curve.length; t += 1) assert.ok(curve[t] <= curve[t - 1] + 1e-12);
  const flip = preset('periodic').matrix;
  assert.equal(mixingTime(tvCurve(flip, [0.5, 0.5], 60), 0.25), null);
  const lazyFlip = lazyMatrix(flip, 0.5);
  assert.equal(mixingTime(tvCurve(lazyFlip, [0.5, 0.5], 60), 0.01), 1);
});

test("gambler's ruin absorption matches the closed form via the fundamental matrix", () => {
  const analysis = absorbingAnalysis(preset('ruin').matrix);
  assert.deepEqual(analysis.absorbingStates, [0, 4]);
  assert.deepEqual(analysis.transientStates, [1, 2, 3]);
  const ratio = 0.4 / 0.6;
  [1, 2, 3].forEach((fortune, index) => {
    const expectedRich = (1 - ratio ** fortune) / (1 - ratio ** 4);
    assert.ok(Math.abs(analysis.absorptionProbabilities[index][1] - expectedRich) < 1e-10);
    const rowSum = analysis.absorptionProbabilities[index].reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(rowSum - 1) < 1e-10);
  });
  assert.ok(analysis.expectedSteps[1] > analysis.expectedSteps[0]);
});

test('hitting times solve the first-step equations and can be infinite', () => {
  const weather = preset('weather').matrix;
  const pi = stationaryExact(weather);
  const toSunny = hittingTimes(weather, 0);
  assert.equal(toSunny[0], 0);
  // Mean recurrence time 1/pi_0 = 1 + sum_j P_0j h_j.
  const recurrence = 1 + weather[0].reduce((sum, p, j) => sum + p * toSunny[j], 0);
  assert.ok(Math.abs(recurrence - 1 / pi[0]) < 1e-9);
  // From Win, Lose is never reached in the absorbing preset.
  assert.equal(hittingTimes(preset('absorbing').matrix, 2), null);
});

test('occupation converges to pi even when the distribution oscillates', () => {
  const lab = buildMarkovLab({ matrix: preset('periodic').matrix, steps: 12, seed: 7, pathLength: 2000 });
  assert.ok(Math.abs(lab.estimate.occupation[0] - 0.5) < 0.01);
  assert.equal(lab.tvAtSteps, 0.5);
  const weatherLab = buildMarkovLab({ matrix: preset('weather').matrix, steps: 12, seed: 7, pathLength: 20000 });
  assert.ok(weatherLab.occupationTv < 0.02);
  assert.ok(weatherLab.estimatedStationaryTv < 0.02);
});

test('estimation error shrinks with path length and unvisited rows stay unknown', () => {
  const weather = preset('weather').matrix;
  const short = estimateFromPath(weather, { startState: 0, steps: 200, seed: 3 });
  const long = estimateFromPath(weather, { startState: 0, steps: 20000, seed: 3 });
  assert.ok(long.maxEntryError < short.maxEntryError);
  assert.ok(long.maxEntryError < 0.02);
  const ruin = estimateFromPath(preset('ruin').matrix, { startState: 0, steps: 500, seed: 3 });
  assert.equal(ruin.estimated[1], null);
  assert.equal(ruin.estimatedStationary, null);
});
