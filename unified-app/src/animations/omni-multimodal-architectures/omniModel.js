function positiveNumber(value, name, allowZero = false) {
  if (!Number.isFinite(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new RangeError(`${name} must be ${allowZero ? 'non-negative' : 'positive'}`);
  }
}

export function ceilDiv(numerator, denominator) {
  positiveNumber(numerator, 'numerator', true);
  positiveNumber(denominator, 'denominator');
  return Math.ceil(numerator / denominator);
}

export function imagePatchTokenCount(width, height, patchSize) {
  if (width === 0 || height === 0) return 0;
  positiveNumber(width, 'width');
  positiveNumber(height, 'height');
  positiveNumber(patchSize, 'patchSize');
  return ceilDiv(width, patchSize) * ceilDiv(height, patchSize);
}

export function sampledVideoFrameCount(durationSeconds, fps) {
  positiveNumber(durationSeconds, 'durationSeconds', true);
  positiveNumber(fps, 'fps', durationSeconds === 0);
  if (durationSeconds === 0 || fps === 0) return 0;
  return Math.ceil(durationSeconds * fps);
}

export function framedTokenCount(durationSeconds, frameMs, codebooks = 1) {
  positiveNumber(durationSeconds, 'durationSeconds', true);
  positiveNumber(frameMs, 'frameMs');
  positiveNumber(codebooks, 'codebooks');
  if (durationSeconds === 0) return 0;
  return Math.ceil((durationSeconds * 1000) / frameMs) * codebooks;
}

export function causalAttentionPairs(tokenCount) {
  positiveNumber(tokenCount, 'tokenCount', true);
  return (tokenCount * (tokenCount + 1)) / 2;
}

export function fusionAttentionWork(streamTokenCounts, fusionQueries) {
  if (!Array.isArray(streamTokenCounts) || streamTokenCounts.some((value) => !Number.isInteger(value) || value < 0)) {
    throw new TypeError('streamTokenCounts must contain non-negative integers');
  }
  if (!Number.isInteger(fusionQueries) || fusionQueries <= 0) throw new RangeError('fusionQueries must be positive');
  const totalTokens = streamTokenCounts.reduce((sum, value) => sum + value, 0);
  const earlyFusionPairs = causalAttentionPairs(totalTokens);
  const separatePairs = streamTokenCounts.reduce((sum, value) => sum + causalAttentionPairs(value), 0);
  const crossAttentionPairs = fusionQueries * totalTokens;
  const fusionSelfPairs = causalAttentionPairs(fusionQueries);
  return {
    totalTokens,
    earlyFusionPairs,
    lateFusionPairs: separatePairs + crossAttentionPairs + fusionSelfPairs,
    separatePairs,
    crossAttentionPairs,
    fusionSelfPairs,
  };
}

export function centeredTimestamps(durationSeconds, rateHz) {
  positiveNumber(durationSeconds, 'durationSeconds', true);
  positiveNumber(rateHz, 'rateHz', durationSeconds === 0);
  if (durationSeconds === 0 || rateHz === 0) return [];
  const count = Math.ceil(durationSeconds * rateHz);
  return Array.from({ length: count }, (_, index) => Math.min(durationSeconds, (index + 0.5) / rateHz));
}

export function alignmentError(videoTimestamps, audioTimestamps) {
  if (!Array.isArray(videoTimestamps) || !Array.isArray(audioTimestamps)) throw new TypeError('timestamps must be arrays');
  if (videoTimestamps.length === 0 || audioTimestamps.length === 0) return { meanSeconds: 0, maxSeconds: 0, matches: [] };
  const matches = videoTimestamps.map((videoTime) => {
    let best = audioTimestamps[0];
    let bestDelta = Math.abs(videoTime - best);
    for (let index = 1; index < audioTimestamps.length; index += 1) {
      const delta = Math.abs(videoTime - audioTimestamps[index]);
      if (delta < bestDelta) {
        best = audioTimestamps[index];
        bestDelta = delta;
      }
    }
    return { videoTime, audioTime: best, deltaSeconds: bestDelta };
  });
  return {
    meanSeconds: matches.reduce((sum, item) => sum + item.deltaSeconds, 0) / matches.length,
    maxSeconds: Math.max(...matches.map((item) => item.deltaSeconds)),
    matches,
  };
}

export function buildOmniLab({ preset, fusionQueries, speechFrameMs, speechCodebooks }) {
  if (!preset) throw new TypeError('preset is required');
  const imageTokens = imagePatchTokenCount(preset.imageWidth, preset.imageHeight, preset.imagePatchSize);
  const videoFrames = sampledVideoFrameCount(preset.videoSeconds, preset.videoFps);
  const videoTokens = videoFrames * imageTokens;
  const audioTokens = framedTokenCount(preset.audioSeconds, preset.audioFrameMs, preset.audioCodebooks);
  const speechTokens = framedTokenCount(preset.speechSeconds, speechFrameMs, speechCodebooks);
  // imageWidth/Height describe one frame: count it standalone only when there is no video,
  // otherwise videoTokens already includes every frame (the old code double-counted one frame).
  const standaloneImageTokens = videoFrames > 0 ? 0 : imageTokens;
  const streams = [preset.textTokens, standaloneImageTokens, videoTokens, audioTokens].filter((value) => value > 0);
  const fusion = fusionAttentionWork(streams, fusionQueries);
  const videoTimes = centeredTimestamps(preset.videoSeconds, preset.videoFps);
  const audioRate = preset.audioSeconds > 0 ? 1000 / preset.audioFrameMs : 0;
  const audioTimes = centeredTimestamps(preset.audioSeconds, audioRate);
  const alignment = alignmentError(videoTimes, audioTimes);

  return {
    textTokens: preset.textTokens,
    imageTokens,
    standaloneImageTokens,
    videoFrames,
    videoTokens,
    audioTokens,
    speechTokens,
    totalInputTokens: fusion.totalTokens,
    fusion,
    alignment,
    earlyToLateRatio: fusion.lateFusionPairs === 0 ? 0 : fusion.earlyFusionPairs / fusion.lateFusionPairs,
  };
}


// --- Token budget with resampler compression, context and KV accounting ---

export function compressedTokenCount(rawTokens, compressionFactor) {
  positiveNumber(rawTokens, 'rawTokens', true);
  positiveNumber(compressionFactor, 'compressionFactor');
  if (compressionFactor < 1) throw new RangeError('compressionFactor must be at least 1');
  return rawTokens === 0 ? 0 : Math.ceil(rawTokens / compressionFactor);
}

export function kvCacheBytes({ tokens, layers, kvHeads, headDim, bytesPerElement = 2 }) {
  for (const [v, n] of [[tokens,'tokens'],[layers,'layers'],[kvHeads,'kvHeads'],[headDim,'headDim'],[bytesPerElement,'bytesPerElement']]) positiveNumber(v, n, n === 'tokens');
  return 2 * layers * kvHeads * headDim * bytesPerElement * tokens; // K and V
}

export function tokenBudget({
  textTokens, imageWidth, imageHeight, imagePatchSize = 14,
  videoSeconds = 0, videoFps = 0, audioSeconds = 0, audioFrameMs = 20, audioCodebooks = 1,
  compressionFactor = 1, contextLimit = 32768,
  layers = 32, kvHeads = 8, headDim = 128, kvBytesPerElement = 2,
}) {
  positiveNumber(textTokens, 'textTokens', true);
  positiveNumber(contextLimit, 'contextLimit');
  const perFrameTokens = imagePatchTokenCount(imageWidth, imageHeight, imagePatchSize);
  const videoFrames = sampledVideoFrameCount(videoSeconds, videoFps);
  const raw = {
    text: textTokens,
    image: videoFrames > 0 ? 0 : perFrameTokens,
    video: videoFrames * perFrameTokens,
    audio: framedTokenCount(audioSeconds, audioFrameMs, audioCodebooks),
  };
  // A resampler/pooling stage compresses the non-text streams; text passes through.
  const compressed = {
    text: raw.text,
    image: compressedTokenCount(raw.image, compressionFactor),
    video: compressedTokenCount(raw.video, compressionFactor),
    audio: compressedTokenCount(raw.audio, compressionFactor),
  };
  const rawTotal = Object.values(raw).reduce((a, b) => a + b, 0);
  const total = Object.values(compressed).reduce((a, b) => a + b, 0);
  const shares = Object.fromEntries(Object.entries(compressed).map(([k, v]) => [k, total ? v / total : 0]));
  const dominant = Object.entries(shares).sort((a, b) => b[1] - a[1])[0];
  return {
    perFrameTokens, videoFrames, raw, compressed, rawTotal, total, shares,
    dominantModality: dominant[0], dominantShare: dominant[1],
    contextUse: total / contextLimit,
    overflowTokens: Math.max(0, total - contextLimit),
    attentionPairs: causalAttentionPairs(total),
    rawAttentionPairs: causalAttentionPairs(rawTotal),
    kvBytes: kvCacheBytes({ tokens: total, layers, kvHeads, headDim, bytesPerElement: kvBytesPerElement }),
    rawKvBytes: kvCacheBytes({ tokens: rawTotal, layers, kvHeads, headDim, bytesPerElement: kvBytesPerElement }),
    // Exact rank/dimension bound: Q resampler outputs of width d carry at most Q*d
    // independent scalars, however many raw tokens they summarise.
    retainedScalarFraction: rawTotal - raw.text === 0 ? 1
      : Math.min(1, (total - compressed.text) / (rawTotal - raw.text)),
  };
}

// --- Architecture comparison: exact attention-pair accounting, one fusion stage ---
// Convention: encoder self-attention inside each modality tower is excluded for every
// design (it is common to all); counts cover the shared/fusion computation and the
// sequence length (hence KV tokens) the language model must carry.

export function architectureComparison({ textTokens, nonTextTokens, fusionQueries }) {
  positiveNumber(textTokens, 'textTokens', true);
  positiveNumber(nonTextTokens, 'nonTextTokens', true);
  if (!Number.isInteger(fusionQueries) || fusionQueries <= 0) throw new RangeError('fusionQueries must be positive');
  const total = textTokens + nonTextTokens;
  const rows = [
    {
      id: 'early', label: 'Early fusion (one sequence)',
      llmTokens: total, pairs: causalAttentionPairs(total),
      note: 'Every modality attends to every earlier token; KV grows with raw token rate.',
    },
    {
      id: 'adapter', label: 'Adapter / projector into LLM',
      llmTokens: total, pairs: causalAttentionPairs(total),
      note: 'Same sequence length as early fusion — a projector aligns widths, it does not shorten anything.',
    },
    {
      id: 'cross', label: 'Cross-attention (text queries media)',
      llmTokens: textTokens,
      pairs: causalAttentionPairs(textTokens) + textTokens * nonTextTokens,
      note: 'Media lives outside the LLM sequence; cost is text×media per cross-attention layer, KV only for text.',
    },
    {
      id: 'resampler', label: 'Resampler bottleneck (Q queries)',
      llmTokens: textTokens + fusionQueries,
      pairs: fusionQueries * nonTextTokens + causalAttentionPairs(textTokens + fusionQueries),
      note: 'Q learned queries summarise all media; sequence and KV are capped, information is capped too.',
    },
    {
      id: 'late', label: 'Late fusion (separate towers, merge at end)',
      llmTokens: fusionQueries,
      pairs: causalAttentionPairs(textTokens) + causalAttentionPairs(nonTextTokens)
        + fusionQueries * total + causalAttentionPairs(fusionQueries),
      note: 'Towers still pay their own self-attention; modalities cannot ground each other token-by-token.',
    },
  ];
  return rows.map((row) => ({ ...row, kvTokens: row.llmTokens }));
}

// --- Streaming: chunk wait is latency you cannot compute away ---

export function streamingLatency({ chunkMs, encoderMs = 30, thinkerMs = 80, talkerMs = 40, lookaheadMs = 0 }) {
  for (const [v, n] of [[chunkMs,'chunkMs'],[encoderMs,'encoderMs'],[thinkerMs,'thinkerMs'],[talkerMs,'talkerMs'],[lookaheadMs,'lookaheadMs']]) positiveNumber(v, n, n !== 'chunkMs');
  const processingMs = encoderMs + thinkerMs + talkerMs;
  return {
    processingMs,
    // A sound arriving just after a chunk boundary waits almost a full chunk;
    // uniform arrivals wait chunk/2 on average. Lookahead adds directly.
    meanFirstAudioMs: chunkMs / 2 + lookaheadMs + processingMs,
    worstFirstAudioMs: chunkMs + lookaheadMs + processingMs,
    chunksPerSecond: 1000 / chunkMs,
  };
}

export function chunkCausalPairs(tokenCount, chunkTokens) {
  // Block-causal mask: a token attends to all earlier chunks plus its whole own
  // chunk (bidirectional inside the chunk). Offline bidirectional is n^2.
  positiveNumber(tokenCount, 'tokenCount', true);
  if (!Number.isInteger(chunkTokens) || chunkTokens <= 0) throw new RangeError('chunkTokens must be positive');
  let pairs = 0;
  for (let start = 0; start < tokenCount; start += chunkTokens) {
    const size = Math.min(chunkTokens, tokenCount - start);
    pairs += size * (start + size);
  }
  return pairs;
}

// --- Seeded alignment-retrieval toy ---
// Items have latent vectors; each modality observes latent + Gaussian noise.
// A text query retrieves among candidate items represented by image/audio/video
// embeddings, an equal-weight fusion, or a token-share-weighted fusion.
// Honest toy: it measures geometry of noisy/missing modalities, not a trained model.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  let u = 0; let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function normalize(vec) {
  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
  return vec.map((x) => x / norm);
}

export function alignmentRetrieval({
  items = 300, dim = 16, seed = 7,
  noise = { text: 0.6, image: 0.9, audio: 1.3, video: 1.1 },
  missing = null, tokenShares = { image: 0.7, audio: 0.1, video: 0.2 },
} = {}) {
  const rng = mulberry32(seed);
  const modalities = ['image', 'audio', 'video'];
  const latents = Array.from({ length: items }, () => normalize(Array.from({ length: dim }, () => gaussian(rng))));
  // sigma is total noise norm relative to the unit latent, spread over dim coordinates.
  const observe = (latent, sigma) => normalize(latent.map((x) => x + (sigma / Math.sqrt(dim)) * gaussian(rng)));
  const queries = latents.map((latent) => observe(latent, noise.text));
  const candidates = Object.fromEntries(modalities.map((m) => [
    m, latents.map((latent) => observe(latent, noise[m])),
  ]));
  const available = modalities.filter((m) => m !== missing);
  const fuse = (weights) => latents.map((_, i) => normalize(
    Array.from({ length: dim }, (_, d) => available.reduce(
      (sum, m) => sum + weights[m] * candidates[m][i][d], 0)),
  ));
  const equalWeights = Object.fromEntries(available.map((m) => [m, 1 / available.length]));
  const shareTotal = available.reduce((s, m) => s + (tokenShares[m] || 0), 0) || 1;
  const tokenWeights = Object.fromEntries(available.map((m) => [m, (tokenShares[m] || 0) / shareTotal]));
  const representations = {
    ...Object.fromEntries(modalities.map((m) => [m, m === missing ? null : candidates[m]])),
    fusedEqual: available.length ? fuse(equalWeights) : null,
    fusedTokenWeighted: available.length ? fuse(tokenWeights) : null,
  };
  const top1 = (repr) => {
    if (!repr) return null;
    let correct = 0;
    for (let i = 0; i < items; i += 1) {
      let best = -Infinity; let bestIndex = -1;
      for (let j = 0; j < items; j += 1) {
        let dot = 0;
        for (let d = 0; d < dim; d += 1) dot += queries[i][d] * repr[j][d];
        if (dot > best) { best = dot; bestIndex = j; }
      }
      if (bestIndex === i) correct += 1;
    }
    return correct / items;
  };
  return {
    available,
    accuracy: Object.fromEntries(Object.entries(representations).map(([k, v]) => [k, top1(v)])),
    chance: 1 / items,
  };
}
