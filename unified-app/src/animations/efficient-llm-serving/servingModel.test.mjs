import assert from 'node:assert/strict';
import test from 'node:test';
import {
  batchSweep,
  buildServingLab,
  crossoverBatchApprox,
  contiguousReservation,
  decodeIntensityLimit,
  decodeStep,
  expectedAcceptedDraftPrefix,
  kvBytesPerToken,
  kvCapacity,
  mixedDecodePrefillStep,
  pagedAllocation,
  prefillPass,
  prefixCacheTokenSavings,
  ridgeIntensity,
  seededRequests,
  simulateContinuousBatching,
  simulateServingQueue,
  speculativeTokensPerPass,
  simulateStaticBatching,
} from './servingModel.js';
import { MODEL_PRESETS, SERVING_REQUESTS } from './servingConfig.js';

test('KV bytes per token follows K and V across every layer/head', () => {
  assert.equal(kvBytesPerToken({ layers: 32, kvHeads: 8, headDim: 128, bytesPerElement: 2 }), 131072);
});

test('paged allocation wastes at most blockSize - 1 tokens per request', () => {
  const allocation = pagedAllocation(33, 16);
  assert.deepEqual(allocation, { blocks: 3, allocatedTokens: 48, wastedTokens: 15 });
});

test('contiguous reservation exposes large unused maximum-sequence capacity', () => {
  assert.deepEqual(contiguousReservation(1000, 4096), { allocatedTokens: 4096, wastedTokens: 3096 });
});

test('prefix caching stores a shared prefix once', () => {
  const result = prefixCacheTokenSavings([
    { promptTokens: 1000, sharedPrefixTokens: 800 },
    { promptTokens: 1200, sharedPrefixTokens: 800 },
    { promptTokens: 900, sharedPrefixTokens: 800 },
  ]);
  assert.equal(result.savedTokens, 1600);
});

test('continuous batching removes sequence-slot padding waste', () => {
  const staticBatch = simulateStaticBatching(SERVING_REQUESTS, 3);
  const continuous = simulateContinuousBatching(SERVING_REQUESTS, 3);
  assert.ok(staticBatch.wastedSlots > 0);
  assert.equal(continuous.wastedSlots, 0);
  assert.equal(staticBatch.usefulSlots, continuous.usefulSlots);
});

test('continuous batching can finish queued mixed-length work sooner', () => {
  const staticBatch = simulateStaticBatching(SERVING_REQUESTS, 3);
  const continuous = simulateContinuousBatching(SERVING_REQUESTS, 3);
  assert.ok(continuous.makespan <= staticBatch.makespan);
});

test('expected accepted speculative prefix handles boundary probabilities', () => {
  assert.equal(expectedAcceptedDraftPrefix(6, 0), 0);
  assert.equal(expectedAcceptedDraftPrefix(6, 1), 6);
  assert.ok(Math.abs(expectedAcceptedDraftPrefix(2, 0.5) - 0.75) < 1e-12);
});

test('serving lab compares memory policies from exact token accounting', () => {
  const model = MODEL_PRESETS.find((item) => item.id === 'gqa-8b');
  const lab = buildServingLab({ model, blockSize: 16, maxSequenceTokens: 4096, maxBatchSize: 3, speculativeDraftLength: 6, speculativeAcceptance: 0.75, requests: SERVING_REQUESTS });
  assert.ok(lab.contiguousWasteTokens > lab.pagedWasteTokens);
  assert.ok(lab.prefix.savedTokens > 0);
  assert.ok(lab.expectedAcceptedDraftTokens > 0);
});

const model8b = MODEL_PRESETS.find((item) => item.id === 'gqa-8b');
const service8b = {
  params: 8e9,
  weightBytes: 2,
  kvBytesPerToken: kvBytesPerToken(model8b),
  layers: model8b.layers,
  kvHeads: model8b.kvHeads,
  headDim: model8b.headDim,
  peakFlops: 900e12,
  bandwidthBytesPerSecond: 3000e9,
};

test('roofline ridge and crossover batch follow peak over bandwidth', () => {
  assert.equal(ridgeIntensity(900e12, 3000e9), 300);
  // Intensity 2B/weightBytes meets the ridge: FP16 crossover at batch 300,
  // INT4 weights quarter it: fewer bytes per FLOP reaches the ridge sooner.
  assert.equal(crossoverBatchApprox(service8b), 300);
  assert.equal(crossoverBatchApprox({ ...service8b, weightBytes: 0.5 }), 75);
});

test('decode is memory-bound and prefill compute-bound at serving defaults', () => {
  const decode = decodeStep({ ...service8b, batch: 32, totalContextTokens: 32 * 4096 });
  const prefill = prefillPass({ ...service8b, promptTokens: 4096 });
  assert.equal(decode.bound, 'memory');
  assert.equal(prefill.bound, 'compute');
  assert.ok(decode.arithmeticIntensity < 30);
  assert.ok(prefill.arithmeticIntensity > 1000);
  // Lower bound is the max of the two roofline times, never their sum.
  assert.equal(decode.seconds, Math.max(decode.computeSeconds, decode.memorySeconds));
});

test('batch sweep saturates throughput while TPOT keeps rising', () => {
  const sweep = batchSweep({ ...service8b, contextTokens: 4096 });
  const at = (batch) => sweep.find((row) => row.batch === batch);
  assert.ok(at(512).tokensPerSecond > at(32).tokensPerSecond);
  assert.ok(at(512).tokensPerSecond < 2 * at(32).tokensPerSecond);
  assert.ok(at(512).tpotMs > 8 * at(32).tpotMs);
  // KV reread dominates the step at long context and large batch.
  assert.ok(at(256).kvReadBytes > at(256).weightBytesTotal);
});

test('KV capacity counts sequences after weights and reserve, and can not fit', () => {
  const capacity = kvCapacity({ hbmBytes: 80e9, params: 8e9, weightBytes: 2, contextTokens: 4096, kvBytesPerToken: service8b.kvBytesPerToken });
  assert.equal(capacity.maxSequences, 104);
  const model70b = MODEL_PRESETS.find((item) => item.id === 'gqa-70b');
  const kv70 = kvBytesPerToken(model70b);
  const fp16 = kvCapacity({ hbmBytes: 80e9, params: 70e9, weightBytes: 2, contextTokens: 4096, kvBytesPerToken: kv70 });
  const int4 = kvCapacity({ hbmBytes: 80e9, params: 70e9, weightBytes: 0.5, contextTokens: 4096, kvBytesPerToken: kv70 });
  assert.equal(fp16.fits, false);
  assert.equal(fp16.maxSequences, 0);
  assert.equal(int4.maxSequences, 27);
});

test('speculative tokens per pass include the bonus token', () => {
  assert.equal(speculativeTokensPerPass(6, 0), 1);
  assert.equal(speculativeTokensPerPass(6, 1), 7);
  assert.ok(Math.abs(speculativeTokensPerPass(2, 0.5) - 1.75) < 1e-12);
});

test('seeded queue is deterministic and continuous beats static on TTFT', () => {
  const requests = seededRequests({ arrivalRate: 2 });
  assert.deepEqual(requests, seededRequests({ arrivalRate: 2 }));
  const options = { maxBatch: 32, chunkTokens: 512, service: service8b };
  const staticResult = simulateServingQueue(requests, { ...options, policy: 'static' });
  const continuous = simulateServingQueue(requests, { ...options, policy: 'continuous' });
  assert.ok(continuous.p95Ttft < staticResult.p95Ttft / 5);
  assert.ok(continuous.sloFraction > staticResult.sloFraction);
});

test('chunked prefill bounds token gaps on long prompts without a TTFT penalty at 512-token chunks', () => {
  const requests = seededRequests({ arrivalRate: 1, promptMedian: 16000 });
  const options = { maxBatch: 32, chunkTokens: 512, service: service8b };
  const continuous = simulateServingQueue(requests, { ...options, policy: 'continuous' });
  const chunked = simulateServingQueue(requests, { ...options, policy: 'chunked' });
  assert.ok(chunked.p95MaxGapMs < continuous.p95MaxGapMs / 10);
  // With fused mixed passes (weights read once) and full chunk attention
  // accounting, chunking at this size costs no mean TTFT here: the old
  // TTFT penalty was an artifact of charging decode and chunk as two
  // separate weight-reading passes. Too-small chunks do starve prefill:
  assert.ok(Math.abs(chunked.meanTtft - continuous.meanTtft) / continuous.meanTtft < 0.05);
  const tinyChunks = simulateServingQueue(requests, { ...options, policy: 'chunked', chunkTokens: 128 });
  assert.ok(tinyChunks.meanTtft > 10 * chunked.meanTtft);
  assert.ok(tinyChunks.p95MaxGapMs < chunked.p95MaxGapMs);
  // Same work either way: throughput is nearly unchanged.
  assert.ok(Math.abs(chunked.outputTokensPerSecond - continuous.outputTokensPerSecond) / continuous.outputTokensPerSecond < 0.05);
});

test('queue saturation caps throughput and explodes TTFT, not TPOT', () => {
  const options = { maxBatch: 32, chunkTokens: 512, service: service8b, policy: 'continuous' };
  const light = simulateServingQueue(seededRequests({ arrivalRate: 2 }), options);
  const saturated = simulateServingQueue(seededRequests({ arrivalRate: 20 }), options);
  assert.ok(saturated.requestsPerSecond < 20 / 2);
  assert.ok(saturated.p95Ttft > 20 * light.p95Ttft);
  assert.ok(saturated.meanTpotMs < 3 * light.meanTpotMs); // batch fills, but TTFT grows ~80x
  assert.ok(saturated.sloFraction < light.sloFraction);
});

test('invalid roofline and queue inputs throw', () => {
  assert.throws(() => decodeStep({ ...service8b, batch: 0, totalContextTokens: 0 }), RangeError);
  assert.throws(() => ridgeIntensity(0, 1), RangeError);
  assert.throws(() => simulateServingQueue(seededRequests({ arrivalRate: 1 }), { policy: 'magic', maxBatch: 4, service: service8b }), RangeError);
});

test('fractional KV precision (INT4 KV) computes instead of throwing', () => {
  // The KV bytes/element slider reaches 0.5; requiring an integer crashed it.
  assert.equal(kvBytesPerToken({ layers: 32, kvHeads: 8, headDim: 128, bytesPerElement: 0.5 }), 32768);
  assert.throws(() => kvBytesPerToken({ layers: 32, kvHeads: 8, headDim: 128, bytesPerElement: 0 }), RangeError);
});

test('capacity with a positive budget smaller than one sequence fits nothing', () => {
  const mha = MODEL_PRESETS.find((item) => item.id === 'mha-8b');
  const capacity = kvCapacity({
    hbmBytes: 16e9, params: 8e9, weightBytes: 0.5, contextTokens: 32768,
    kvBytesPerToken: kvBytesPerToken(mha),
  });
  assert.ok(capacity.kvBudgetBytes > 0);
  assert.equal(capacity.maxSequences, 0);
  assert.equal(capacity.fits, false);
});

test('capacity rounds each sequence up to whole KV blocks', () => {
  const capacity = kvCapacity({
    hbmBytes: 80e9, params: 8e9, weightBytes: 2, contextTokens: 4100,
    kvBytesPerToken: service8b.kvBytesPerToken, blockSize: 16,
  });
  assert.equal(capacity.allocatedTokensPerSequence, 4112);
  assert.equal(capacity.bytesPerSequence, 4112 * service8b.kvBytesPerToken);
});

test('prefix cache hits only on full blocks and rejects impossible shares', () => {
  const requests = [
    { promptTokens: 1000, sharedPrefixTokens: 810 },
    { promptTokens: 1200, sharedPrefixTokens: 810 },
    { promptTokens: 900, sharedPrefixTokens: 810 },
  ];
  const result = prefixCacheTokenSavings(requests, 16);
  assert.equal(result.reusablePrefixTokens, 800); // 810 tokens fill 50 whole blocks
  assert.equal(result.savedTokens, 1600);
  assert.equal(result.withCache, result.withoutCache - 1600);
  assert.throws(
    () => prefixCacheTokenSavings([{ promptTokens: 100, sharedPrefixTokens: 800 }], 16),
    RangeError,
  );
});

test('chunked prefill attention sums to the whole-prompt attention', () => {
  const whole = prefillPass({ ...service8b, promptTokens: 16384 });
  let chunkAttention = 0;
  let chunkSeconds = 0;
  for (let prefix = 0; prefix < 16384; prefix += 512) {
    const chunk = prefillPass({ ...service8b, promptTokens: 512, prefixTokens: prefix });
    chunkAttention += chunk.attentionFlops;
    chunkSeconds += chunk.seconds;
    assert.equal(chunk.prefixKvReadBytes, prefix * service8b.kvBytesPerToken);
  }
  assert.equal(chunkAttention, whole.attentionFlops);
  // Chunking is not free work-wise: extra weight and prefix-KV rereads mean
  // the chunks together take at least as long as the whole prompt.
  assert.ok(chunkSeconds >= whole.seconds);
});

test('fused mixed pass reads weights once, unlike two separate passes', () => {
  const mixed = mixedDecodePrefillStep({
    ...service8b, batch: 32, totalContextTokens: 32 * 4096, chunkTokens: 512, prefixTokens: 4096,
  });
  const decode = decodeStep({ ...service8b, batch: 32, totalContextTokens: 32 * 4096 });
  const chunk = prefillPass({ ...service8b, promptTokens: 512, prefixTokens: 4096 });
  assert.equal(mixed.bytesMoved, decode.bytesMoved + chunk.bytesMoved - decode.weightBytesTotal);
  assert.ok(mixed.seconds < mixed.separatePassSeconds);
});

test('decode intensity limit decides whether any batch can flip compute-bound', () => {
  const ridge = ridgeIntensity(service8b.peakFlops, service8b.bandwidthBytesPerSecond);
  const longContext = decodeIntensityLimit({ ...service8b, contextTokens: 4096 });
  const shortContext = decodeIntensityLimit({ ...service8b, contextTokens: 128 });
  assert.ok(longContext < ridge, `${longContext} should stay below ridge ${ridge}`);
  assert.ok(shortContext > ridge, `${shortContext} should exceed ridge ${ridge}`);
  // The sweep approaches the limit from below at long context...
  const sweep = batchSweep({ ...service8b, contextTokens: 4096 });
  assert.ok(sweep.every((row) => row.arithmeticIntensity < longContext && row.bound === 'memory'));
  // ...and really does flip at short context and large batch.
  const shortSweep = batchSweep({ ...service8b, contextTokens: 128 });
  assert.equal(shortSweep.find((row) => row.batch === 512).bound, 'compute');
});

test('undefined TPOT stays null and invalid queues throw instead of summarising', () => {
  const single = simulateServingQueue(
    [{ id: 'a', arrival: 0, promptTokens: 100, outputTokens: 1 }],
    { policy: 'continuous', maxBatch: 4, service: service8b },
  );
  assert.equal(single.meanTpotMs, null);
  assert.equal(single.p95TpotMs, null);
  assert.equal(single.p95MaxGapMs, null);
  assert.throws(() => simulateServingQueue([], { policy: 'continuous', maxBatch: 4, service: service8b }), TypeError);
  assert.throws(
    () => simulateServingQueue(
      [{ id: 'a', arrival: 0, promptTokens: 100, outputTokens: 0 }],
      { policy: 'continuous', maxBatch: 4, service: service8b },
    ),
    RangeError,
  );
  assert.throws(() => simulateStaticBatching([], 3), TypeError);
});
