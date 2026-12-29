import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeStepFloor, eosStats, errorCompounding, evictionStats, kvBytesPerToken,
  logitsHead, loopCost, paddingWaste, prefillFloor, staticBatchUtilisation,
} from './tokenGenerationAuditModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('first token comes from prefill: G tokens need G-1 decode steps', () => {
  const cost = loopCost({ promptTokens: 1000, generatedTokens: 100 });
  assert.equal(cost.decodeSteps, 99);
  assert.equal(cost.prefillPairs, 500500);
  assert.equal(cost.decodePairs, 103950);
  assert.equal(cost.cachedPairs, 604450);
  close(cost.pairRatio, 91.27, 0.01);
  close(cost.rowRatio, 95.5, 0.01);
});

test('one generated token is prefill only, cache saves nothing yet', () => {
  const cost = loopCost({ promptTokens: 10, generatedTokens: 1 });
  assert.equal(cost.decodePairs, 0);
  assert.equal(cost.pairRatio, 1);
});

test('KV bytes per token count K and V', () => {
  assert.equal(kvBytesPerToken({ layers: 32, kvDim: 1024, bytesPerElement: 2 }), 131072);
  assert.equal(kvBytesPerToken({ layers: 32, kvDim: 1024, bytesPerElement: 2 }) * 8192, 2 ** 30);
});

test('decode step floor is weight bandwidth at batch 1, intensity scales with batch', () => {
  const one = decodeStepFloor({ parameters: 7e9, bytesPerParameter: 2, bandwidthBytesPerSecond: 2e12 });
  close(one.seconds, 0.007);
  close(one.maxTokensPerSecondPerSequence, 142.857, 0.001);
  close(one.arithmeticIntensity, 1);
  const batched = decodeStepFloor({ parameters: 7e9, bytesPerParameter: 2, bandwidthBytesPerSecond: 2e12, batchSize: 32 });
  close(batched.arithmeticIntensity, 32);
  close(batched.seconds, one.seconds);
});

test('prefill floor is dense FLOPs over prompt tokens', () => {
  close(prefillFloor({ parameters: 7e9, promptTokens: 4000, flopsPerSecond: 500e12 }).seconds, 0.112);
});

test('per-token reliability compounds multiplicatively', () => {
  close(errorCompounding({ stayOnTrack: 0.99, steps: 50 }).cleanRun, 0.605, 0.001);
  close(errorCompounding({ stayOnTrack: 0.95, steps: 50 }).cleanRun, 0.0769, 0.001);
  close(errorCompounding({ stayOnTrack: 0.98, steps: 1 }).expectedFirstErrorStep, 50);
});

test('EOS is geometric and the cap truncates a computable share', () => {
  const stats = eosStats({ eosProbability: 0.02, cap: 128 });
  close(stats.expectedLength, 50);
  close(stats.hitCap, 0.0753, 0.001);
  close(stats.stopByCap + stats.hitCap, 1);
});

test('eviction drops exactly the overflow past the window', () => {
  assert.deepEqual(evictionStats({ window: 4096, totalTokens: 6000 }), {
    evicted: 1904, retained: 4096, evictedFraction: 1904 / 6000,
  });
  assert.equal(evictionStats({ window: 4096, totalTokens: 100 }).evicted, 0);
});

test('padding and static batching waste are exact', () => {
  close(paddingWaste([128, 1024, 256, 512]).wasteFraction, 0.53125);
  close(staticBatchUtilisation([10, 100]).utilisation, 0.55);
  close(paddingWaste([5, 5]).wasteFraction, 0);
});

test('logits head is a large matrix and a wide per-token vector', () => {
  const head = logitsHead({ vocabulary: 128256, hiddenDim: 4096, bytesPerElement: 2 });
  assert.equal(head.parameters, 525336576);
  assert.equal(head.bytesPerToken, 256512);
});

test('invalid inputs throw instead of being clamped', () => {
  assert.throws(() => loopCost({ promptTokens: 0, generatedTokens: 1 }), RangeError);
  assert.throws(() => errorCompounding({ stayOnTrack: 1, steps: 5 }), RangeError);
  assert.throws(() => eosStats({ eosProbability: 0, cap: 5 }), RangeError);
  assert.throws(() => paddingWaste([]), TypeError);
});
