import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildQatLab, calibrationExperiment, granularityExperiment,
  quantizeSymmetric, quantizeUnsigned, steGradient,
} from './qatModel.js';

test('symmetric quantize roundtrip stays within half a step inside the clip', () => {
  const values = [-0.9, -0.37, -0.01, 0, 0.22, 0.61, 1.0];
  for (const bits of [8, 4, 3, 2]) {
    const q = quantizeSymmetric(values, bits, 1);
    assert.equal(q.defined, true);
    assert.ok(Math.abs(q.scale - 1 / (2 ** (bits - 1) - 1)) < 1e-12);
    q.dequantized.forEach((value, i) => {
      assert.ok(Math.abs(value - values[i]) <= q.scale / 2 + 1e-12);
      assert.ok(Math.abs(q.codes[i]) <= 2 ** (bits - 1) - 1);
    });
  }
  // 2-bit signed symmetric is the ternary grid {-scale, 0, scale}.
  const ternary = quantizeSymmetric([-1, -0.4, 0.4, 1], 2, 1);
  assert.deepEqual(ternary.dequantized, [-1, 0, 0, 1]);
});

test('unsigned activation quantize saturates above the clip and counts it', () => {
  const q = quantizeUnsigned([0, 0.5, 1, 3], 2, 1);
  assert.deepEqual(q.codes, [0, 2, 3, 3]);
  assert.equal(q.saturated, 1);
  assert.ok(Math.abs(q.dequantized[1] - 2 / 3) < 1e-12);
});

test('zero range is explicit: undefined scale, never a silent fallback step', () => {
  const q = quantizeSymmetric([0, 0, 0], 4);
  assert.equal(q.defined, false);
  assert.equal(q.reason, 'zero-range');
  assert.equal(q.scale, null);
  assert.deepEqual(q.dequantized, [0, 0, 0]);
  const u = quantizeUnsigned([0, 0], 4, 0);
  assert.equal(u.defined, false);
  assert.equal(u.scale, null);
});

test('STE gradient is identity inside the clip and zero outside it', () => {
  assert.equal(steGradient(0.7, 0.5, 1), 0.7);
  assert.equal(steGradient(0.7, -1, 1), 0.7);
  assert.equal(steGradient(0.7, 1.0001, 1), 0);
  assert.equal(steGradient(-0.3, -2, 1), 0);
});

test('outlier channel: per-channel scales protect the quiet channels', () => {
  const g = granularityExperiment(4);
  // Shared scale is ~12x the scale the quiet channels would choose alone.
  assert.ok(g.perTensorScale / g.quietOwnScale > 10);
  // Quiet-channel error under per-tensor is over 100x the per-channel one,
  // and almost every quiet weight rounds to exactly zero.
  assert.ok(g.quietPerTensorMse / g.quietPerChannelMse > 100);
  assert.ok(g.quietZeroFractionPerTensor > 0.99);
  assert.ok(g.perChannelMse < g.perTensorMse);
});

test('calibration: percentile clip trades saturation for bulk resolution', () => {
  const { rows } = calibrationExperiment(4);
  const byName = Object.fromEntries(rows.map((row) => [row.name, row]));
  // Min-max covers the outliers but quantizes the bulk ~60x worse.
  assert.ok(byName['min-max'].bulkMse / byName.p99.bulkMse > 40);
  assert.ok(byName.p99.saturatedFraction > byName['min-max'].saturatedFraction);
  // Total MSE (saturated outliers squared) is minimised near p99.9 here,
  // not at the tightest clip: clipping harder is not free.
  assert.ok(byName['p99.9'].mse < byName['min-max'].mse);
  assert.ok(byName.p95.mse > byName['p99.9'].mse);
});

test('paired sweep: PTQ collapses at 2 bits, QAT recovers most of it', () => {
  const lab = buildQatLab();
  assert.ok(lab.fpAccuracy > 0.92);
  const byBits = Object.fromEntries(lab.sweep.map((row) => [row.bits, row]));
  // At 8 and 4 bits PTQ is already fine and QAT buys nothing here.
  assert.ok(Math.abs(byBits[8].ptq - lab.fpAccuracy) < 0.01);
  assert.ok(byBits[4].ptq > 0.92);
  // At 2 bits PTQ loses ~17 points; QAT recovers to within ~4 of FP.
  assert.ok(byBits[2].ptq < 0.82);
  assert.ok(byBits[2].qat > byBits[2].ptq + 0.1);
  assert.ok(byBits[2].qat > lab.fpAccuracy - 0.05);
  assert.ok(byBits[3].qat > byBits[3].ptq);
  // Per-tensor PTQ at 2 bits is chance: granularity is not a detail.
  assert.ok(byBits[2].ptqPerTensor < 0.56);
  // The full-precision fine-tune control does not explain the recovery.
  assert.ok(Math.abs(lab.controlAccuracy - lab.fpAccuracy) < 0.01);
  assert.equal(TOY.qatSteps, 250);
});
