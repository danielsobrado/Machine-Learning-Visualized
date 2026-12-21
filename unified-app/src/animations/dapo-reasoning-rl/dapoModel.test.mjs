import assert from 'node:assert/strict';
import test from 'node:test';
import { asymmetricClippedSurrogate, buildDapoLab, clipGradientState, dynamicSamplingStats, isDynamicSamplingGroup, isUsefulAccuracyGroup, lossWeights, normalizedAdvantages, overlongPenalty, overlongReward, probabilityCeiling, retainedDifficultyMix, sequenceLevelObjective, simulateDynamicSampling, tokenLevelObjective, usefulGroupProbability } from './dapoModel.js';
import { DAPO_GROUPS } from './dapoConfig.js';

test('dynamic sampling keeps only groups with mixed reward outcomes', () => {
  assert.equal(isDynamicSamplingGroup([1, 0, 1, 0]), true);
  assert.equal(isDynamicSamplingGroup([1, 1, 1, 1]), false);
  assert.equal(isDynamicSamplingGroup([0, 0, 0, 0]), false);
});

test('normalized advantages vanish for a uniform reward group', () => assert.deepEqual(normalizedAdvantages([1, 1, 1, 1]), [0, 0, 0, 0]));

test('Clip-Higher increases only the upper ratio ceiling', () => {
  const base = asymmetricClippedSurrogate(1.4, 1, 0.2, 0.2);
  const higher = asymmetricClippedSurrogate(1.4, 1, 0.2, 0.28);
  assert.equal(base.objective, 1.2);
  assert.equal(higher.objective, 1.28);
  assert.equal(asymmetricClippedSurrogate(0.6, -1, 0.2, 0.2).objective, asymmetricClippedSurrogate(0.6, -1, 0.2, 0.28).objective);
});

test('token-level and sequence-level reductions differ when sequence lengths differ', () => {
  const sequences = [[1.1], [0.8, 0.8, 0.8, 0.8]];
  const advantages = [1, -1];
  const sample = sequenceLevelObjective(sequences, advantages, 0.2, 0.28);
  const token = tokenLevelObjective(sequences, advantages, 0.2, 0.28);
  assert.notEqual(sample, token);
  assert.ok(token < sample);
});

test('soft overlong punishment matches DAPO piecewise boundaries', () => {
  assert.equal(overlongPenalty(80, 100, 20), 0);
  assert.equal(overlongPenalty(90, 100, 20), -0.5);
  assert.equal(overlongPenalty(100, 100, 20), -1);
  assert.equal(overlongPenalty(101, 100, 20), -1);
});

test('lab reports useful and zero-gradient groups separately', () => {
  const lab = buildDapoLab({ groups: DAPO_GROUPS, lowerEpsilon: 0.2, upperEpsilon: 0.28, maxLength: 100, cacheLength: 20 });
  assert.equal(lab.usefulGroups, 2);
  assert.equal(lab.totalGroups, 3);
});


test('useful-group probability is exact and symmetric in difficulty', () => {
  assert.ok(Math.abs(usefulGroupProbability(0.1, 16) - (1 - 0.1 ** 16 - 0.9 ** 16)) < 1e-15);
  assert.equal(usefulGroupProbability(0.1, 16), usefulGroupProbability(0.9, 16));
  assert.equal(usefulGroupProbability(0, 16), 0);
  assert.equal(usefulGroupProbability(1, 16), 0);
  assert.equal(usefulGroupProbability(0.5, 2), 0.5);
  assert.equal(isUsefulAccuracyGroup(0, 16), false);
  assert.equal(isUsefulAccuracyGroup(1, 16), true);
  assert.equal(isUsefulAccuracyGroup(16, 16), false);
});

test('dynamic sampling cost is the reciprocal of the useful probability', () => {
  const stats = dynamicSamplingStats({ successProbability: 0.01, groupSize: 4 });
  assert.ok(Math.abs(stats.oversamplingFactor - 1 / stats.usefulProbability) < 1e-12);
  assert.ok(Math.abs(stats.expectedCandidateGroups - 64 / stats.usefulProbability) < 1e-9);
  assert.ok(stats.expectedCandidateGroups > 1600);
  const impossible = dynamicSamplingStats({ successProbability: 0, groupSize: 16 });
  assert.equal(impossible.expectedCandidateGroups, Infinity);
});

test('seeded dynamic-sampling simulation tracks the exact mean', () => {
  const exact = dynamicSamplingStats({ successProbability: 0.1, groupSize: 16 });
  const sim = simulateDynamicSampling({ successProbability: 0.1, groupSize: 16 });
  assert.ok(Math.abs(sim.meanCandidateGroups - exact.expectedCandidateGroups) < 1);
  assert.ok(sim.p95CandidateGroups > exact.expectedCandidateGroups);
  assert.deepEqual(sim, simulateDynamicSampling({ successProbability: 0.1, groupSize: 16 }));
});

test('retained difficulty mix is biased toward frontier prompts', () => {
  const mix = retainedDifficultyMix([0.02, 0.2, 0.5, 0.8, 0.98].map((successProbability) => ({ successProbability })), 16);
  assert.ok(Math.abs(mix.reduce((sum, row) => sum + row.retainedShare, 0) - 1) < 1e-12);
  assert.ok(mix[2].retainedShare > mix[0].retainedShare);
  assert.equal(mix[0].retainedShare, mix[4].retainedShare);
});

test('clip gradient is flat only on the advantage-relevant side', () => {
  assert.equal(clipGradientState(1.24, 1, 0.2, 0.28).gradientWrtLogRatio, 1.24);
  assert.equal(clipGradientState(1.4, 1, 0.2, 0.28).gradientWrtLogRatio, 0);
  assert.equal(clipGradientState(0.7, -1, 0.2, 0.28).gradientWrtLogRatio, 0);
  // Raising epsilon_high does not block or loosen this negative-advantage token.
  assert.equal(clipGradientState(1.4, -1, 0.2, 0.28).gradientWrtLogRatio, -1.4);
  assert.equal(clipGradientState(0.7, 1, 0.2, 0.28).gradientWrtLogRatio, 0.7);
});

test('probability ceiling is multiplicative and capped at one', () => {
  assert.equal(probabilityCeiling(0.01, 0.2).ceiling, 0.012);
  assert.equal(probabilityCeiling(0.01, 0.28).ceiling, 0.0128);
  assert.equal(probabilityCeiling(0.9, 0.28).ceiling, 1);
  assert.equal(probabilityCeiling(0.9, 0.28).probabilityCapBinds, true);
});

test('loss weights sum to one under both reductions', () => {
  const { rows, totalTokens } = lossWeights([20, 200]);
  assert.equal(totalTokens, 220);
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.sampleSequenceWeight, 0) - 1) < 1e-12);
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.tokenSequenceWeight, 0) - 1) < 1e-12);
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.length * row.sampleTokenWeight, 0) - 1) < 1e-12);
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.length * row.tokenTokenWeight, 0) - 1) < 1e-12);
  assert.equal(rows[0].tokenTokenWeight, rows[1].tokenTokenWeight);
  assert.ok(Math.abs(rows[1].tokenSequenceWeight - 200 / 220) < 1e-12);
  const equal = lossWeights([50, 50]);
  assert.equal(equal.rows[0].sampleTokenWeight, equal.rows[0].tokenTokenWeight);
});

test('overlong total reward and marginal penalty follow the piecewise rule', () => {
  assert.deepEqual(
    [80, 90, 100, 101].map((length) => overlongReward(length, 100, 20, true).totalReward),
    [1, 0.5, 0, 0],
  );
  assert.equal(overlongReward(90, 100, 20, false).totalReward, -1.5);
  assert.equal(overlongReward(90, 100, 20, true).marginalPenaltyPerToken, -0.05);
  assert.equal(overlongReward(101, 100, 20, true).marginalPenaltyPerToken, 0);
});
