import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clipGlobalNorm,
  clipPerCoordinate,
  criticalBatchSize,
  emaEffectiveWindow,
  emaHalfLife,
  emaInitialWeight,
  emaMeanAge,
  epochAccounting,
  expectedBestCheckpointBias,
  gradientNoiseStd,
  olsExpectedErrors,
  orderExcursion,
  recoverySteps,
  scheduleArea,
  scheduleLearningRate,
  spikeDisplacement,
} from './trainingLoopAuditModel.js';

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('warmup then cosine hits peak, midpoint and floor exactly', () => {
  const config = { totalSteps: 10000, warmupSteps: 500, peak: 0.003, floorRatio: 0.1 };
  close(scheduleLearningRate({ ...config, step: 250 }), 0.0015);
  close(scheduleLearningRate({ ...config, step: 500 }), 0.003);
  close(scheduleLearningRate({ ...config, step: 5250 }), 0.003 * 0.55);
  close(scheduleLearningRate({ ...config, step: 10000 }), 0.0003);
});

test('schedule area is far below peak times steps', () => {
  const area = scheduleArea({ totalSteps: 10000, warmupSteps: 500, floorRatio: 0.1 });
  close(area, 250 + 9500 * 0.55);
  assert.ok(area / 10000 < 0.55);
});

test('epochs are not steps: partial batches and accumulation', () => {
  const kept = epochAccounting({ examples: 50000, batchSize: 128, accumulation: 4 });
  assert.equal(kept.microBatches, 391);
  assert.equal(kept.optimizerSteps, 98);
  assert.equal(kept.effectiveBatch, 512);
  assert.equal(kept.lastMicroBatchSize, 80);
  const dropped = epochAccounting({ examples: 50000, batchSize: 128, dropLast: true });
  assert.equal(dropped.microBatches, 390);
  assert.equal(dropped.examplesDropped, 80);
});

test('batch noise falls as 1/sqrt(B), critical batch balances signal and noise', () => {
  close(gradientNoiseStd(2, 64), 0.25);
  close(gradientNoiseStd(2, 256), 0.125);
  close(criticalBatchSize(40, 0.5), 80);
});

test('global-norm clipping preserves direction, per-coordinate rotates', () => {
  const gradient = [3, 4];
  const global = clipGlobalNorm(gradient, 1);
  close(global.gradientNorm, 5);
  close(global.clippedNorm, 1);
  close(global.angleDegrees, 0, 1e-6);
  const perCoordinate = clipPerCoordinate(gradient, 1);
  assert.deepEqual(perCoordinate.clipped, [1, 1]);
  assert.ok(perCoordinate.angleDegrees > 8);
  close(clipGlobalNorm([0.1, 0.2], 1).factor, 1);
});

test('EMA decay 0.999 has a 693-step half-life and a long memory of init', () => {
  close(emaHalfLife(0.999), 692.8, 0.1);
  close(emaEffectiveWindow(0.999), 1000, 1e-6);
  close(emaMeanAge(0.999), 999, 1e-6);
  close(emaInitialWeight(0.999, 100), 0.9048, 1e-3);
  close(emaInitialWeight(0.999, emaHalfLife(0.999)), 0.5, 1e-9);
});

test('clipping caps spike displacement and recovery is geometric', () => {
  close(spikeDisplacement({ learningRate: 0.01, spikeGradient: 500 }), 5);
  close(spikeDisplacement({ learningRate: 0.01, spikeGradient: 500, clipNorm: 1 }), 0.01);
  assert.equal(recoverySteps({ learningRate: 0.2, curvature: 1.4 }), 8);
  assert.equal(recoverySteps({ learningRate: 2, curvature: 1.4 }), Infinity);
});

test('sorted batches excursion dwarfs shuffled batches with the same gradients', () => {
  const sorted = [...Array(50).fill(1), ...Array(50).fill(-1)];
  const shuffled = Array.from({ length: 100 }, (_, i) => (i % 2 === 0 ? 1 : -1));
  const sortedRun = orderExcursion({ gradients: sorted, learningRate: 0.1 });
  const shuffledRun = orderExcursion({ gradients: shuffled, learningRate: 0.1 });
  close(sortedRun.maxExcursion, 5);
  close(shuffledRun.maxExcursion, 0.1);
  close(sortedRun.finalParameter, 0);
  close(shuffledRun.finalParameter, 0);
});

test('OLS train error falls while expected test error explodes as p approaches n', () => {
  const small = olsExpectedErrors({ examples: 100, parameters: 10 });
  close(small.train, 0.9);
  close(small.test, 1 + 10 / 89);
  const large = olsExpectedErrors({ examples: 100, parameters: 90 });
  close(large.train, 0.1);
  close(large.test, 11);
  assert.throws(() => olsExpectedErrors({ examples: 100, parameters: 99 }), RangeError);
});

test('best-of-k checkpoint selection reports a biased score', () => {
  close(expectedBestCheckpointBias({ checkpoints: 1, sigma: 0.01 }), 0);
  close(expectedBestCheckpointBias({ checkpoints: 10, sigma: 0.01 }), -0.015388, 2e-4);
  close(expectedBestCheckpointBias({ checkpoints: 100, sigma: 0.01 }), -0.025076, 2e-4);
  assert.ok(expectedBestCheckpointBias({ checkpoints: 100, sigma: 0.01 })
    < expectedBestCheckpointBias({ checkpoints: 10, sigma: 0.01 }));
});

test('invalid audit inputs fail explicitly', () => {
  assert.throws(() => scheduleLearningRate({ step: 0, totalSteps: 100, warmupSteps: 100, peak: 1 }), RangeError);
  assert.throws(() => emaHalfLife(1), RangeError);
  assert.throws(() => clipGlobalNorm([1], 0), RangeError);
  assert.throws(() => epochAccounting({ examples: 0, batchSize: 32 }), RangeError);
});
