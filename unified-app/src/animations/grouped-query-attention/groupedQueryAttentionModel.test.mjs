import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alignedBottleneckError,
  attentionAccounting,
  buildGroupedQueryStats,
  conversionPooling,
  expandKvHeads,
  groupedAttention,
  modeLabel,
  validKvHeadOptions,
} from './groupedQueryAttentionModel.js';

test('GQA cache size scales with KV heads rather than query heads', () => {
  const stats = buildGroupedQueryStats({
    queryHeads: 32,
    kvHeads: 8,
    sequenceLength: 4096,
    headDim: 128,
  });

  assert.equal(stats.groupSize, 4);
  assert.equal(stats.memoryRatio, 0.25);
  assert.equal(stats.savedPercent, 75);
  assert.equal(stats.kvCacheBytes, 16_777_216);
  assert.equal(stats.mhaCacheBytes, 67_108_864);
});

test('MQA and MHA are the endpoint cases of KV sharing', () => {
  assert.equal(modeLabel(16, 1), 'Multi-query attention');
  assert.equal(modeLabel(16, 16), 'Multi-head attention');
  assert.equal(modeLabel(16, 4), 'Grouped-query attention');
});

test('valid KV head options must divide query-head count', () => {
  assert.deepEqual(validKvHeadOptions(8), [1, 2, 4, 8]);
  assert.throws(
    () => buildGroupedQueryStats({ queryHeads: 16, kvHeads: 6, sequenceLength: 1024, headDim: 64 }),
    /must divide/,
  );
});

test('sharing shrinks cache and KV projections, not attention MACs or softmax', () => {
  const gqa = attentionAccounting({ queryHeads: 16, kvHeads: 4, sequenceLength: 4096, headDim: 128 });
  const mha = attentionAccounting({ queryHeads: 16, kvHeads: 16, sequenceLength: 4096, headDim: 128 });
  const mqa = attentionAccounting({ queryHeads: 16, kvHeads: 1, sequenceLength: 4096, headDim: 128 });
  assert.equal(gqa.dModel, 2048);
  assert.equal(gqa.params.total, 10_485_760);
  assert.equal(gqa.paramRatio, 0.625);
  assert.equal(mha.paramRatio, 1);
  assert.equal(gqa.decodeAttentionMacs, mha.decodeAttentionMacs);
  assert.equal(gqa.softmaxElements, mha.softmaxElements);
  assert.equal(gqa.cacheBytesPerTokenPerLayer, 2048);
  assert.equal(mha.cacheBytesPerTokenPerLayer, 8192);
  assert.equal(mqa.cacheBytesPerTokenPerLayer, 512);
  // Materialised expansion is the MHA payload again.
  assert.equal(gqa.expandedCacheBytesPerLayer, 4096 * 8192);
  assert.equal(gqa.uniqueKvReadBytesPerStep, 4096 * 2048);
});

test('repeat_interleave expansion is exactly the grouped computation; plain repeat is not', () => {
  const queries = [[1, 0], [0, 1], [1, 1], [2, -1]];
  const keys = [[[1, 0], [0, 2]], [[0, 1], [3, 0]]];
  const values = [[[1, 2], [3, 4]], [[5, 6], [7, 8]]];
  const grouped = groupedAttention({ queries, keys, values });
  const expanded = groupedAttention({ queries, keys: expandKvHeads(keys, 2), values: expandKvHeads(values, 2) });
  assert.deepEqual(expanded, grouped);
  const plainRepeat = groupedAttention({
    queries,
    keys: [keys[0], keys[1], keys[0], keys[1]],
    values: [values[0], values[1], values[0], values[1]],
  });
  const maxDiff = Math.max(...grouped.flatMap((head, h) => head.output.map((v, i) => Math.abs(v - plainRepeat[h].output[i]))));
  assert.ok(maxDiff > 1);
});

test('conversion pooling is exact for identical heads and degrades as heads diverge', () => {
  const identical = conversionPooling({ similarity: 1 });
  assert.equal(identical.relativeOutputError, 0);
  assert.equal(identical.meanMassShift, 0);
  const errors = [0, 0.5, 0.9, 0.99].map((similarity) => conversionPooling({ similarity }).relativeOutputError);
  for (let i = 1; i < errors.length; i += 1) assert.ok(errors[i] < errors[i - 1], `error falls with similarity: ${errors}`);
  assert.ok(errors[0] > 0.8);
  // Seeded reproducibility.
  assert.deepEqual(conversionPooling({ similarity: 0.9 }), conversionPooling({ similarity: 0.9 }));
});

test('aligned-token bottleneck grows with group size and vanishes for MHA', () => {
  assert.equal(alignedBottleneckError(1), 0);
  assert.ok(Math.abs(alignedBottleneckError(2) - Math.SQRT1_2) < 1e-12);
  assert.ok(Math.abs(alignedBottleneckError(4) - Math.sqrt(0.75)) < 1e-12);
  assert.ok(alignedBottleneckError(16) > alignedBottleneckError(4));
});
