import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attentionFamily,
  formatBytes,
  kvCacheBytes,
  kvCacheMetrics,
  planKvCache,
  validKvHeadOptions,
} from './kvCacheModel.js';

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('MHA GQA and MQA are determined by KV head sharing', () => {
  assert.equal(attentionFamily(16, 16), 'MHA');
  assert.equal(attentionFamily(16, 4), 'GQA');
  assert.equal(attentionFamily(16, 1), 'MQA');
  assert.deepEqual(validKvHeadOptions(8), [1, 2, 4, 8]);
});

test('KV cache bytes include K and V, layers, batch, token count, KV heads, head dimension and dtype', () => {
  assert.equal(kvCacheBytes({
    batchSize: 2,
    tokens: 1024,
    layers: 24,
    kvHeads: 8,
    headDim: 64,
    bytesPerElement: 2,
  }), 100663296);
  assert.equal(formatBytes(100663296), '96.0 MiB');
});

test('GQA reduces KV memory without reducing query-head attention score count', () => {
  const mha = kvCacheMetrics({
    contextLength: 8,
    decodeStep: 7,
    queryHeads: 16,
    kvHeads: 16,
    headDim: 64,
    layers: 24,
    batchSize: 2,
    bytesPerElement: 2,
    windowSize: 8,
    useCache: true,
  });
  const gqa = kvCacheMetrics({
    contextLength: 8,
    decodeStep: 7,
    queryHeads: 16,
    kvHeads: 4,
    headDim: 64,
    layers: 24,
    batchSize: 2,
    bytesPerElement: 2,
    windowSize: 8,
    useCache: true,
  });
  assert.equal(gqa.activeCacheBytes, mha.activeCacheBytes / 4);
  assert.equal(gqa.attentionScorePairs, mha.attentionScorePairs);
  assert.equal(gqa.queriesPerKvHead, 4);
});

test('sliding window reduces active cache bytes and attention reads', () => {
  const full = kvCacheMetrics({
    contextLength: 8,
    decodeStep: 7,
    queryHeads: 8,
    kvHeads: 8,
    headDim: 64,
    layers: 12,
    batchSize: 1,
    bytesPerElement: 2,
    windowSize: 8,
    useCache: true,
  });
  const windowed = kvCacheMetrics({
    contextLength: 8,
    decodeStep: 7,
    queryHeads: 8,
    kvHeads: 8,
    headDim: 64,
    layers: 12,
    batchSize: 1,
    bytesPerElement: 2,
    windowSize: 4,
    useCache: true,
  });
  assert.equal(windowed.activeCacheBytes, full.activeCacheBytes / 2);
  assert.equal(windowed.attentionScorePairs, full.attentionScorePairs / 2);
});

test('KV caching changes projection work but not attention over visible cached tokens', () => {
  const metrics = kvCacheMetrics({
    contextLength: 6,
    decodeStep: 4,
    queryHeads: 16,
    kvHeads: 4,
    headDim: 64,
    layers: 24,
    batchSize: 1,
    bytesPerElement: 2,
    windowSize: 6,
    useCache: true,
  });
  close(metrics.projectionSavings, 0.8);
  assert.equal(metrics.visibleCount, 5);
  assert.equal(metrics.attentionScorePairs, 80);
});

test('invalid grouped-query geometry fails explicitly', () => {
  assert.throws(() => attentionFamily(12, 5), RangeError);
  assert.throws(() => kvCacheMetrics({
    contextLength: 4,
    decodeStep: 1,
    queryHeads: 12,
    kvHeads: 5,
    headDim: 64,
    layers: 2,
    batchSize: 1,
    bytesPerElement: 2,
    windowSize: 4,
    useCache: true,
  }), RangeError);
});

test('cached incremental decoding exactly matches full-prefix recompute', () => {
  const plan = planKvCache();
  assert.equal(plan.equivalence.cachedMaxDiff, 0);
  assert.ok(plan.equivalence.positionBugMaxDiff > 0.05,
    'restarting RoPE positions at the prefill boundary must move logits');
});

test('editing one prefix token invalidates downstream deeper-layer cache entries', () => {
  const plan = planKvCache();
  assert.deepEqual(plan.invalidation.changedKeys[0], [plan.invalidation.editIndex]);
  assert.deepEqual(
    plan.invalidation.changedKeys[1],
    Array.from({ length: plan.invalidation.length - plan.invalidation.editIndex },
      (_, i) => plan.invalidation.editIndex + i),
  );
});

test('decode intensity falls with context and batching stops amortising cache reads', () => {
  const plan = planKvCache();
  assert.equal(plan.bandwidth.cacheBytesPerToken, 131072);
  const [short, , long] = plan.bandwidth.rows;
  assert.ok(long.rows[0].intensity < short.rows[0].intensity);
  assert.ok(short.rows[2].intensity > 10 * short.rows[0].intensity,
    'batching amortises weights at short context');
  assert.ok(long.rows[2].intensity < 2 * long.rows[0].intensity,
    'at long context cache reads dominate and batching barely helps');
  close(plan.bandwidth.crossoverContext, plan.bandwidth.weightBytes / plan.bandwidth.cacheBytesPerToken, 1e-6);
});

test('eviction error tracks dropped attention mass, sink keeps the needle', () => {
  const plan = planKvCache();
  assert.ok(plan.eviction.needleMass > 0.4);
  assert.ok(plan.eviction.windowError > 1);
  assert.ok(plan.eviction.sinkWindowError < plan.eviction.windowError);
  assert.ok(plan.eviction.sinkWindowError > 0.5,
    'keeping the needle does not make dropping the middle free');
});

test('per-channel int8 scales preserve scores better than per-token under an outlier channel', () => {
  const plan = planKvCache();
  assert.ok(plan.quantization.perChannel.scoreRmse < plan.quantization.perToken.scoreRmse / 5);
  assert.ok(plan.quantization.perChannel.flipRate < plan.quantization.perToken.flipRate);
});
