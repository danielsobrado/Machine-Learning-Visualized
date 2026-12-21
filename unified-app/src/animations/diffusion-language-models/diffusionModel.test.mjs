import assert from 'node:assert/strict';
import test from 'node:test';
import {
  averagePositionsFinalizedPerPass,
  buildDiffusionLab,
  corruptWithMasks,
  denoisingSchedule,
  expectedMaskedCount,
  generationPasses,
  maskedCrossEntropy,
  revealHighestConfidence,
} from './diffusionModel.js';
import { DIFFUSION_SAMPLE_TOKENS } from './diffusionConfig.js';

test('mask corruption handles exact endpoints', () => {
  const tokens = ['a', 'b', 'c'];
  assert.deepEqual(corruptWithMasks(tokens, 0, 1).corrupted, tokens);
  assert.deepEqual(corruptWithMasks(tokens, 1, 1).corrupted, ['[MASK]', '[MASK]', '[MASK]']);
});

test('mask corruption is deterministic for a seed', () => {
  assert.deepEqual(corruptWithMasks(DIFFUSION_SAMPLE_TOKENS, 0.5, 42), corruptWithMasks(DIFFUSION_SAMPLE_TOKENS, 0.5, 42));
});

test('expected masked count is n times mask probability', () => {
  assert.equal(expectedMaskedCount(100, 0.37), 37);
});

test('denoising schedule reveals every position exactly once', () => {
  const schedule = denoisingSchedule(17, 5);
  assert.equal(schedule.reduce((sum, row) => sum + row.reveal, 0), 17);
  assert.equal(schedule.at(-1).remaining, 0);
});

test('generation pass counts distinguish AR, full diffusion and block diffusion', () => {
  const args = { sequenceLength: 128, diffusionSteps: 16, blockSize: 32, blockSteps: 8 };
  assert.equal(generationPasses({ ...args, mode: 'autoregressive' }), 128);
  assert.equal(generationPasses({ ...args, mode: 'full-diffusion' }), 16);
  assert.equal(generationPasses({ ...args, mode: 'block-diffusion' }), 32);
});

test('parallelism metric is positions finalized per model pass, not claimed wall-clock speedup', () => {
  assert.equal(averagePositionsFinalizedPerPass(128, 16), 8);
});

test('masked cross entropy only averages selected masked positions', () => {
  const probs = [0.5, 0.25, 1];
  const expected = (-Math.log(0.5) - Math.log(0.25)) / 2;
  assert.ok(Math.abs(maskedCrossEntropy(probs, [0, 1]) - expected) < 1e-12);
  assert.equal(maskedCrossEntropy(probs, []), 0);
});

test('confidence reveal chooses highest-confidence masked positions', () => {
  assert.deepEqual(revealHighestConfidence([0, 2, 3], [0.2, 0.1, 0.9, 0.5], 2), [2, 3]);
});

test('lab accounting remains internally consistent', () => {
  const lab = buildDiffusionLab({ sequenceLength: 128, diffusionSteps: 16, blockSize: 32, blockSteps: 8, corruptionProbability: 0.5, seed: 7, sampleTokens: DIFFUSION_SAMPLE_TOKENS });
  assert.equal(lab.totalRevealed, 128);
  assert.equal(lab.passReductionVsAr, 8);
});

import {
  chainJoint,
  chainLogProbability,
  conditionalMarginals,
  maskRateAt,
  objectiveWeight,
  positionForwards,
  promptConditionalEntropy,
  simulateDecoding,
} from './diffusionModel.js';

test('forward-backward marginals match exact enumeration', () => {
  const revealed = [1, null, null, -1, null, null];
  const fb = conditionalMarginals(6, 1.1, revealed);
  const states = chainJoint(6, 1.1).filter((s) => revealed.every((v, i) => v === null || v === s.x[i]));
  const total = states.reduce((sum, s) => sum + s.probability, 0);
  for (let i = 0; i < 6; i += 1) {
    const exact = states.filter((s) => s.x[i] === 1).reduce((sum, s) => sum + s.probability, 0) / total;
    assert.ok(Math.abs(fb[i] - exact) < 1e-12, `position ${i}`);
  }
});

test('infilling: both-sided context sharpens the middle conditional', () => {
  const leftOnly = conditionalMarginals(5, 1, [1, null, null, null, null])[2];
  const bothEnds = conditionalMarginals(5, 1, [1, null, null, null, 1])[2];
  const conflicting = conditionalMarginals(5, 1, [1, null, null, null, -1])[2];
  assert.ok(Math.abs(leftOnly - 0.79) < 0.01);
  assert.ok(Math.abs(bothEnds - 0.934) < 0.01);
  assert.ok(Math.abs(conflicting - 0.5) < 1e-12);
});

test('zero coupling: parallel committing costs nothing, tokens are independent', () => {
  const ar = simulateDecoding({ length: 10, coupling: 0, policy: 'ar', trials: 500 });
  const all = simulateDecoding({ length: 10, coupling: 0, policy: 'fixed', commitPerStep: 10, trials: 500 });
  assert.ok(Math.abs(ar.meanLogProbability - all.meanLogProbability) < 1e-9);
  assert.equal(all.meanSteps, 1);
  assert.equal(ar.meanSteps, 9);
});

test('factorisation error grows with coupling and commit size', () => {
  const ar = simulateDecoding({ length: 10, coupling: 1, policy: 'ar' });
  const k2 = simulateDecoding({ length: 10, coupling: 1, policy: 'fixed', commitPerStep: 2 });
  const all = simulateDecoding({ length: 10, coupling: 1, policy: 'fixed', commitPerStep: 10 });
  assert.ok(ar.meanLogProbability > k2.meanLogProbability);
  assert.ok(k2.meanLogProbability > all.meanLogProbability);
  assert.ok(all.meanWalls > ar.meanWalls + 2);
  // AR is an exact sampler: mean log-probability matches -entropy.
  assert.ok(Math.abs(ar.meanLogProbability + promptConditionalEntropy(10, 1)) < 0.15);
});

test('confidence threshold trades steps for coherence', () => {
  const loose = simulateDecoding({ length: 10, coupling: 1.5, policy: 'confidence', threshold: 0.8 });
  const strict = simulateDecoding({ length: 10, coupling: 1.5, policy: 'confidence', threshold: 0.9 });
  assert.ok(strict.meanSteps > loose.meanSteps);
  assert.ok(strict.meanLogProbability > loose.meanLogProbability);
});

test('remasking is mode-seeking: higher log-probability, collapsed diversity', () => {
  const ar = simulateDecoding({ length: 10, coupling: 1.5, policy: 'ar' });
  const remask = simulateDecoding({ length: 10, coupling: 1.5, policy: 'remask', threshold: 0.85 });
  assert.ok(remask.meanLogProbability > ar.meanLogProbability);
  assert.ok(remask.coherentRate > 0.9);
  assert.ok(ar.coherentRate < 0.75);
});

test('mask schedules and objective weighting', () => {
  assert.equal(maskRateAt(0), 0);
  assert.equal(maskRateAt(1), 1);
  assert.ok(Math.abs(maskRateAt(0.5, 'cosine') - (1 - Math.SQRT1_2)) < 1e-12);
  assert.equal(objectiveWeight(0.25), 4);
  assert.throws(() => objectiveWeight(0), RangeError);
});

test('position-forwards: diffusion passes process the whole sequence', () => {
  assert.equal(positionForwards({ mode: 'autoregressive', sequenceLength: 128, passes: 128 }), 128);
  assert.equal(positionForwards({ mode: 'diffusion', sequenceLength: 128, passes: 16 }), 2048);
});

test('chain log-probability normalises over all sequences', () => {
  const states = chainJoint(5, 0.7);
  const total = states.reduce((sum, s) => sum + Math.exp(chainLogProbability(5, 0.7, s.x)), 0);
  assert.ok(Math.abs(total - 1) < 1e-12);
  assert.throws(() => simulateDecoding({ length: 10, coupling: 1, policy: 'nope' }), RangeError);
});
