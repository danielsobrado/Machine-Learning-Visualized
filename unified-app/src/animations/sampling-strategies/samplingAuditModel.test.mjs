import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTopP, buildTokenDistribution, sampleRows, softmax } from './samplingModel.js';
import {
  applyMinP, applyTypical, beamLengthScores, naiveDividePenalty, pipelineOrders,
  repetitionPenalty, rowsFromProbabilities, seedOrderDemo, subtractivePenalty,
  temperatureLimits, truncationStats,
} from './samplingAuditModel.js';
import { TOKEN_LOGITS } from './samplingConfig.js';

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('nucleus size grows with temperature at fixed top-p', () => {
  const sizes = [0.2, 0.5, 1, 2].map((t) => applyTopP(buildTokenDistribution(TOKEN_LOGITS, t), 0.9).length);
  assert.deepEqual(sizes, [1, 3, 4, 5]);
});

test('order of operations changes the kept set at identical settings', () => {
  const orders = pipelineOrders(TOKEN_LOGITS.map((row) => row.logit));
  assert.equal(orders.tempThenTopP.length, 3);
  assert.equal(orders.topPThenTemp.length, 4);
  assert.equal(orders.topKThenTopP.length, 3);
  assert.equal(orders.topPThenTopK.length, 4);
  for (const kept of Object.values(orders)) {
    close(kept.reduce((sum, row) => sum + row.samplingProbability, 0), 1);
  }
});

test('truncation inflation and KL are exact functions of retained mass', () => {
  const rows = buildTokenDistribution(TOKEN_LOGITS, 1);
  const stats = truncationStats(rows, applyTopP(rows, 0.9));
  close(stats.inflation, 1 / stats.retainedMass);
  close(stats.klNats, -Math.log(stats.retainedMass));
  assert.ok(stats.retainedMass > 0.9 && stats.retainedMass < 0.95);
  assert.ok(stats.entropyAfter < stats.entropyBefore);
  assert.ok(stats.retainedMass ** 50 < 0.1);
});

test('min-p adapts to sharpness; typical can drop the top token', () => {
  assert.equal(applyMinP(rowsFromProbabilities([0.3, 0.25, 0.2, 0.15, 0.1]), 0.1).length, 5);
  assert.equal(applyMinP(rowsFromProbabilities([0.9, 0.05, 0.03, 0.02]), 0.1).length, 1);
  const typical = applyTypical(rowsFromProbabilities([0.5, 0.25, 0.125, 0.125]), 0.25);
  assert.deepEqual(typical.map((row) => row.token), ['t1']);
});

test('penalty conventions: naive division rewards a negative-logit repeat', () => {
  const ctrl = softmax(repetitionPenalty([1, -2], [1], 1.5))[1];
  const naive = softmax(naiveDividePenalty([1, -2], [1], 1.5))[1];
  const base = softmax([1, -2])[1];
  assert.ok(ctrl < base && naive > base);
  const subtractive = softmax(subtractivePenalty([1, -2], [0, 3], { frequency: 0.5 }))[1];
  assert.ok(subtractive < ctrl);
});

test('temperature limits split ties and flatten to uniform; tiny T is exact', () => {
  assert.deepEqual(temperatureLimits([2, 2, 0]).cold, [0.5, 0.5, 0]);
  temperatureLimits([2, 2, 0]).hot.forEach((value) => close(value, 1 / 3));
  assert.deepEqual(softmax([3, 2, 1], 1e-9), [1, 0, 0]);
  assert.deepEqual(softmax([2, 2, 0], 1e-9), [0.5, 0.5, 0]);
  assert.throws(() => softmax([1, 2], 0), RangeError);
});

test('beam length normalisation can flip the winner', () => {
  const [short, long] = beamLengthScores([
    { length: 2, logProbability: -1.2 },
    { length: 6, logProbability: -2.4 },
  ], 1);
  assert.ok(short.raw > long.raw);
  assert.ok(long.normalized > short.normalized);
});

test('same seed with permuted candidates draws a different token', () => {
  const demo = seedOrderDemo([0.5, 0.3, 0.2], 17);
  assert.notEqual(demo.forward, demo.reversed);
});

test('silent fallbacks are gone: unnormalised rows and oversized k throw', () => {
  assert.throws(() => sampleRows([{ token: 'a', samplingProbability: 0.5 }], 1), RangeError);
  const rows = buildTokenDistribution(TOKEN_LOGITS, 1);
  assert.throws(() => applyTopP([...rows].reverse(), 0.9), RangeError);
});
