import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alignmentError,
  alignmentRetrieval,
  architectureComparison,
  chunkCausalPairs,
  compressedTokenCount,
  kvCacheBytes,
  streamingLatency,
  tokenBudget,
  buildOmniLab,
  causalAttentionPairs,
  centeredTimestamps,
  framedTokenCount,
  fusionAttentionWork,
  imagePatchTokenCount,
  sampledVideoFrameCount,
} from './omniModel.js';
import { OMNI_PRESETS } from './omniConfig.js';

test('image patch count uses ceiling in both spatial dimensions', () => {
  assert.equal(imagePatchTokenCount(448, 448, 14), 1024);
  assert.equal(imagePatchTokenCount(450, 448, 14), 1056);
});

test('video frame and framed token counts scale from explicit rates', () => {
  assert.equal(sampledVideoFrameCount(8, 2), 16);
  assert.equal(framedTokenCount(2, 20, 8), 800);
});

test('causal attention pair count includes diagonal', () => {
  assert.equal(causalAttentionPairs(4), 10);
});

test('fusion work is exactly decomposed', () => {
  const work = fusionAttentionWork([10, 20], 4);
  assert.equal(work.totalTokens, 30);
  assert.equal(work.earlyFusionPairs, 465);
  assert.equal(work.lateFusionPairs, 55 + 210 + 120 + 10);
});

test('timestamp alignment finds nearest audio frame', () => {
  const video = [0.25, 0.75];
  const audio = [0.1, 0.3, 0.5, 0.7, 0.9];
  const result = alignmentError(video, audio);
  assert.ok(result.maxSeconds <= 0.05 + 1e-12);
});

test('centered timestamps are deterministic and bounded by duration', () => {
  const values = centeredTimestamps(1, 2);
  assert.deepEqual(values, [0.25, 0.75]);
});

test('omni lab exposes token geometry without quality proxies', () => {
  const preset = OMNI_PRESETS.find((item) => item.id === 'video-audio');
  const lab = buildOmniLab({ preset, fusionQueries: 32, speechFrameMs: 20, speechCodebooks: 8 });
  assert.equal(lab.videoFrames, 16);
  assert.equal(lab.speechTokens, 0);
  assert.ok(lab.totalInputTokens > lab.textTokens);
  assert.ok(Number.isFinite(lab.earlyToLateRatio));
});


test('video preset does not double-count one frame as a standalone image', () => {
  const preset = OMNI_PRESETS.find((item) => item.id === 'video-audio');
  const lab = buildOmniLab({ preset, fusionQueries: 32, speechFrameMs: 20, speechCodebooks: 8 });
  assert.equal(lab.standaloneImageTokens, 0);
  assert.equal(lab.totalInputTokens, 72 + 16 * 576 + 200);
});

test('token budget: shares sum to one and compression is exact ceiling division', () => {
  const budget = tokenBudget({
    textTokens: 72, imageWidth: 336, imageHeight: 336, videoSeconds: 8, videoFps: 2,
    audioSeconds: 8, audioFrameMs: 40, compressionFactor: 4, contextLimit: 32768,
  });
  assert.equal(budget.raw.video, 9216);
  assert.equal(budget.compressed.video, 2304);
  assert.equal(budget.compressed.text, 72); // text is not resampled
  const shareSum = Object.values(budget.shares).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(shareSum - 1) < 1e-12);
  assert.equal(budget.dominantModality, 'video');
  assert.ok(budget.dominantShare > 0.9);
  assert.equal(compressedTokenCount(10, 4), 3);
  assert.throws(() => compressedTokenCount(10, 0.5), RangeError);
});

test('attention pairs are quadratic in total tokens; KV is linear', () => {
  const base = { textTokens: 0, imageWidth: 336, imageHeight: 336, videoSeconds: 8, videoFps: 2 };
  const one = tokenBudget({ ...base, compressionFactor: 1, contextLimit: 1e9 });
  const two = tokenBudget({ ...base, videoSeconds: 16, compressionFactor: 1, contextLimit: 1e9 });
  assert.equal(two.total, 2 * one.total);
  assert.ok(two.attentionPairs / one.attentionPairs > 3.9); // ~4x pairs for 2x tokens
  assert.equal(two.kvBytes, 2 * one.kvBytes);
  assert.equal(kvCacheBytes({ tokens: 1000, layers: 32, kvHeads: 8, headDim: 128 }), 2 * 32 * 8 * 128 * 2 * 1000);
});

test('context overflow is reported, not hidden', () => {
  const budget = tokenBudget({
    textTokens: 128, imageWidth: 448, imageHeight: 448, videoSeconds: 60, videoFps: 8,
    audioSeconds: 60, audioFrameMs: 20, compressionFactor: 1, contextLimit: 131072,
  });
  assert.equal(budget.raw.video, 480 * 1024);
  assert.ok(budget.overflowTokens > 300000);
  assert.ok(budget.shares.text < 0.001);
});

test('architecture comparison: adapter equals early, resampler caps sequence', () => {
  const rows = architectureComparison({ textTokens: 72, nonTextTokens: 2354, fusionQueries: 32 });
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.adapter.pairs, byId.early.pairs);
  assert.equal(byId.adapter.llmTokens, byId.early.llmTokens);
  assert.equal(byId.resampler.llmTokens, 104);
  assert.equal(byId.cross.llmTokens, 72);
  assert.ok(byId.resampler.pairs < byId.cross.pairs);
  assert.ok(byId.cross.pairs < byId.early.pairs / 10);
});

test('streaming latency: chunk wait dominates and lookahead adds directly', () => {
  const a = streamingLatency({ chunkMs: 320 });
  assert.equal(a.meanFirstAudioMs, 160 + 150);
  assert.equal(a.worstFirstAudioMs, 320 + 150);
  const b = streamingLatency({ chunkMs: 320, lookaheadMs: 100 });
  assert.equal(b.meanFirstAudioMs - a.meanFirstAudioMs, 100);
});

test('block-causal pairs sit between causal and bidirectional', () => {
  const block = chunkCausalPairs(1000, 100);
  assert.equal(block, 550000);
  assert.ok(block > causalAttentionPairs(1000));
  assert.ok(block < 1000 * 1000);
  assert.equal(chunkCausalPairs(1000, 1), causalAttentionPairs(1000));
});

test('alignment toy: fusion beats single modalities, missing hurts, token weighting can hurt', () => {
  const full = alignmentRetrieval({});
  assert.ok(full.accuracy.fusedEqual > full.accuracy.image);
  assert.ok(full.accuracy.fusedEqual > full.accuracy.audio);
  const dropped = alignmentRetrieval({ missing: 'image' });
  assert.equal(dropped.accuracy.image, null);
  assert.ok(dropped.accuracy.fusedEqual < full.accuracy.fusedEqual);
  // A dominant but noisy video stream: token-share weighting collapses toward it.
  const skewed = alignmentRetrieval({
    noise: { text: 0.6, image: 0.7, audio: 1.3, video: 2.2 },
    tokenShares: { image: 0.03, audio: 0.02, video: 0.95 },
  });
  assert.ok(skewed.accuracy.fusedTokenWeighted < skewed.accuracy.fusedEqual - 0.3);
  assert.deepEqual(alignmentRetrieval({}).accuracy, full.accuracy); // seeded determinism
  const clean = alignmentRetrieval({ noise: { text: 0, image: 0, audio: 0, video: 0 } });
  assert.equal(clean.accuracy.fusedEqual, 1);
});
