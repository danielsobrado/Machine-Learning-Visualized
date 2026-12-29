import assert from 'node:assert/strict';
import test from 'node:test';
import {
  amdahlSpeedup,
  decodeStepBytes,
  distillationBreakEven,
  effectiveBits,
  kvBytesPerToken,
  kvCrossoverTokenSlots,
  quantizationRmsRelative,
  ridgeBatch,
  softLabelEntropyBits,
  sparseBreakEvenSparsity,
  sparseStorageRatio,
  speculativeExpectedTokens,
  structuredChannelRatio,
} from './compressionAuditModel.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
};

test('quantization RMS error is 1/(2^bits - 1) of weight RMS, outliers multiply it', () => {
  close(quantizationRmsRelative(8), 1 / 255);
  close(quantizationRmsRelative(4), 1 / 15);
  close(quantizationRmsRelative(2), 1 / 3);
  // One 10x outlier setting the group scale makes typical 4-bit weights
  // carry 67% RMS error — worse than clean 2-bit.
  close(quantizationRmsRelative(4, 10), 10 / 15);
  assert.ok(quantizationRmsRelative(4, 10) > quantizationRmsRelative(2));
});

test('group scales add bits: int4 at group 32 is 4.5 effective bits', () => {
  close(effectiveBits(4, 128), 4.125);
  close(effectiveBits(4, 32), 4.5);
  close(effectiveBits(8, 128), 8.125);
});

test('KV cache overtakes int4 weights at about 27k token-slots', () => {
  assert.equal(kvBytesPerToken(16), 131072);
  const crossover = kvCrossoverTokenSlots({ weightBits: 4, kvBits: 16 });
  assert.ok(crossover > 26000 && crossover < 29000, String(crossover));
  // Halving KV precision doubles the crossover.
  close(kvCrossoverTokenSlots({ weightBits: 4, kvBits: 8 }), crossover * 2, 1e-6);
});

test('a decode step reads weights plus the whole KV cache', () => {
  const step = decodeStepBytes({ batch: 8, context: 8192, weightBits: 4, kvBits: 16 });
  close(step.kv, 8 * 8192 * 131072, 1);
  assert.ok(step.kvShare > 0.65, String(step.kvShare));
  // Longer context at the same batch must slow decode: more bytes per step.
  const shorter = decodeStepBytes({ batch: 8, context: 1024, weightBits: 4, kvBits: 16 });
  assert.ok(step.total > shorter.total * 2);
});

test('roofline ridge batch: int4 reaches compute bound far earlier than fp16', () => {
  const hardware = { peakTflops: 82, bandwidthGBs: 900 };
  const fp16 = ridgeBatch({ ...hardware, weightBits: 16 });
  const int4 = ridgeBatch({ ...hardware, weightBits: 4 });
  assert.ok(fp16 > 85 && fp16 < 96, String(fp16));
  assert.ok(int4 > 20 && int4 < 27, String(int4));
});

test('unstructured sparsity pays index bytes: 50% sparse is larger than dense int8', () => {
  close(sparseStorageRatio(0.5), 1.5);
  close(sparseStorageRatio(0.9), 0.3);
  close(sparseBreakEvenSparsity(), 2 / 3);
  close(sparseStorageRatio(sparseBreakEvenSparsity()), 1);
});

test('structured channel removal scales quadratically, 2:4 speedup is Amdahl-capped', () => {
  close(structuredChannelRatio(0.3), 0.49);
  close(amdahlSpeedup(0.8, 2), 1 / 0.6);
  assert.ok(amdahlSpeedup(0.8, 2) < 1.7);
});

test('speculative acceptance needs a draft length: 35% at draft 4 is 1.53 tokens/pass', () => {
  close(speculativeExpectedTokens(0), 1);
  close(speculativeExpectedTokens(1), 5);
  close(speculativeExpectedTokens(0.35), (1 - 0.35 ** 5) / 0.65);
  assert.ok(speculativeExpectedTokens(0.35) > 1.5);
  assert.throws(() => speculativeExpectedTokens(1.2));
});

test('distillation break-even: 70B to 7B on 1B tokens needs about 1.44B served tokens', () => {
  const result = distillationBreakEven({
    teacherParams: 70e9,
    studentParams: 7e9,
    trainTokens: 1e9,
  });
  assert.ok(result.breakEvenTokens > 1.4e9 && result.breakEvenTokens < 1.5e9);
  const never = distillationBreakEven({
    teacherParams: 7e9,
    studentParams: 7e9,
    trainTokens: 1e9,
  });
  assert.equal(never.breakEvenTokens, null);
});

test('soft labels carry ranking information a hard label deletes', () => {
  close(softLabelEntropyBits([1, 0, 0]), 0);
  const soft = softLabelEntropyBits([0.7, 0.2, 0.1]);
  assert.ok(soft > 1.15 && soft < 1.16, String(soft));
  assert.throws(() => softLabelEntropyBits([0.5, 0.4]));
});
