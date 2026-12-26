function requirePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer`);
}

function requireBoolean(value, name) {
  if (typeof value !== 'boolean') throw new TypeError(`${name} must be boolean`);
}

export function validKvHeadOptions(queryHeads) {
  requirePositiveInteger(queryHeads, 'queryHeads');
  return Array.from({ length: queryHeads }, (_, index) => index + 1)
    .filter((value) => queryHeads % value === 0);
}

export function attentionFamily(queryHeads, kvHeads) {
  requirePositiveInteger(queryHeads, 'queryHeads');
  requirePositiveInteger(kvHeads, 'kvHeads');
  if (queryHeads % kvHeads !== 0) throw new RangeError('queryHeads must be divisible by kvHeads');
  if (kvHeads === queryHeads) return 'MHA';
  if (kvHeads === 1) return 'MQA';
  return 'GQA';
}

export function kvCacheBytes({
  batchSize,
  tokens,
  layers,
  kvHeads,
  headDim,
  bytesPerElement,
}) {
  [batchSize, tokens, layers, kvHeads, headDim, bytesPerElement].forEach((value, index) => {
    requirePositiveInteger(value, ['batchSize', 'tokens', 'layers', 'kvHeads', 'headDim', 'bytesPerElement'][index]);
  });
  return batchSize * tokens * layers * 2 * kvHeads * headDim * bytesPerElement;
}

export function kvCacheMetrics({
  contextLength,
  decodeStep,
  queryHeads,
  kvHeads,
  headDim,
  layers,
  batchSize,
  bytesPerElement,
  windowSize,
  useCache,
}) {
  [contextLength, queryHeads, kvHeads, headDim, layers, batchSize, bytesPerElement, windowSize].forEach((value, index) => {
    requirePositiveInteger(value, ['contextLength', 'queryHeads', 'kvHeads', 'headDim', 'layers', 'batchSize', 'bytesPerElement', 'windowSize'][index]);
  });
  if (!Number.isInteger(decodeStep) || decodeStep < 0 || decodeStep >= contextLength) {
    throw new RangeError('decodeStep must be inside the active context');
  }
  if (queryHeads % kvHeads !== 0) throw new RangeError('queryHeads must be divisible by kvHeads');
  requireBoolean(useCache, 'useCache');

  const prefixLength = decodeStep + 1;
  const visibleCount = Math.min(prefixLength, windowSize);
  const visibleStart = prefixLength - visibleCount;
  const family = attentionFamily(queryHeads, kvHeads);
  const queriesPerKvHead = queryHeads / kvHeads;

  const noCacheKvVectors = prefixLength * layers * kvHeads * 2;
  const cachedKvVectors = layers * kvHeads * 2;
  const projectionSavings = prefixLength <= 0 ? 0 : 1 - cachedKvVectors / noCacheKvVectors;
  const attentionScorePairs = visibleCount * queryHeads * batchSize;
  const activeCacheBytes = kvCacheBytes({
    batchSize,
    tokens: visibleCount,
    layers,
    kvHeads,
    headDim,
    bytesPerElement,
  });
  const fullPrefixCacheBytes = kvCacheBytes({
    batchSize,
    tokens: prefixLength,
    layers,
    kvHeads,
    headDim,
    bytesPerElement,
  });
  const newTokenWriteBytes = kvCacheBytes({
    batchSize,
    tokens: 1,
    layers,
    kvHeads,
    headDim,
    bytesPerElement,
  });

  return {
    prefixLength,
    visibleCount,
    visibleStart,
    family,
    queriesPerKvHead,
    noCacheKvVectors,
    cachedKvVectors,
    projectionSavings,
    attentionScorePairs,
    activeCacheBytes,
    fullPrefixCacheBytes,
    newTokenWriteBytes,
    kvVectorsProjected: useCache ? cachedKvVectors : noCacheKvVectors,
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) throw new RangeError('bytes must be finite and non-negative');
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

// ---- Audit additions: exact equivalence, invalidation, bandwidth, eviction, quantization ----
// A seeded, untrained 2-layer causal transformer with RoPE. It is a stand-in for a
// trained model; every claim below is an identity or a measured error on this toy,
// not a quality claim about real checkpoints.

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const TOY = { width: 16, heads: 2, layers: 2, vocab: 24, length: 14, prefill: 6, editIndex: 3 };

function makeToyModel(seed = 7) {
  const rand = seededRandom(seed);
  const { width: d, vocab } = TOY;
  const matrix = (rows, cols, scale) => Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => (rand() * 2 - 1) * scale));
  return {
    embeddings: matrix(vocab, d, 0.7),
    layers: Array.from({ length: TOY.layers }, () => ({
      wq: matrix(d, d, 0.5), wk: matrix(d, d, 0.5), wv: matrix(d, d, 0.5), wo: matrix(d, d, 0.5),
      w1: matrix(2 * d, d, 0.3), w2: matrix(d, 2 * d, 0.3),
    })),
    head: matrix(vocab, d, 0.5),
  };
}

const matVec = (w, x) => w.map((row) => row.reduce((sum, v, i) => sum + v * x[i], 0));
const addVec = (a, b) => a.map((v, i) => v + b[i]);

function applyRope(vector, position) {
  const headDim = TOY.width / TOY.heads;
  const out = [...vector];
  for (let h = 0; h < TOY.heads; h += 1) {
    for (let i = 0; i < headDim / 2; i += 1) {
      const theta = position * (10000 ** (-2 * i / headDim));
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const a = vector[h * headDim + 2 * i];
      const b = vector[h * headDim + 2 * i + 1];
      out[h * headDim + 2 * i] = a * cos - b * sin;
      out[h * headDim + 2 * i + 1] = a * sin + b * cos;
    }
  }
  return out;
}

function attend(query, keys, values) {
  const headDim = TOY.width / TOY.heads;
  const out = new Array(TOY.width).fill(0);
  for (let h = 0; h < TOY.heads; h += 1) {
    const scores = keys.map((key) => {
      let score = 0;
      for (let i = 0; i < headDim; i += 1) score += query[h * headDim + i] * key[h * headDim + i];
      return score / Math.sqrt(headDim);
    });
    const max = Math.max(...scores);
    const exps = scores.map((score) => Math.exp(score - max));
    const total = exps.reduce((sum, v) => sum + v, 0);
    keys.forEach((_, t) => {
      const weight = exps[t] / total;
      for (let i = 0; i < headDim; i += 1) out[h * headDim + i] += weight * values[t][h * headDim + i];
    });
  }
  return out;
}

function toyLayerStep(model, layerIndex, input, position, cache) {
  const w = model.layers[layerIndex];
  const query = applyRope(matVec(w.wq, input), position);
  cache.keys.push(applyRope(matVec(w.wk, input), position));
  cache.values.push(matVec(w.wv, input));
  let y = addVec(input, matVec(w.wo, attend(query, cache.keys, cache.values)));
  y = addVec(y, matVec(w.w2, matVec(w.w1, y).map((v) => Math.max(0, v))));
  return y;
}

// positionOf maps a sequence index to the position fed to RoPE. Full recompute and
// correct incremental decoding both use the identity; the bug variant restarts
// positions at the prefill boundary, as a cache that forgets its length would.
function toyForward(model, tokens, positionOf = (index) => index) {
  const caches = model.layers.map(() => ({ keys: [], values: [] }));
  const logits = tokens.map((token, index) => {
    let x = [...model.embeddings[token]];
    model.layers.forEach((_, layerIndex) => {
      x = toyLayerStep(model, layerIndex, x, positionOf(index), caches[layerIndex]);
    });
    return matVec(model.head, x);
  });
  return { logits, caches };
}

function maxLogitDiff(a, b, from = 0) {
  let worst = 0;
  for (let t = from; t < a.length; t += 1) {
    a[t].forEach((value, i) => { worst = Math.max(worst, Math.abs(value - b[t][i])); });
  }
  return worst;
}

export function planKvCache() {
  const model = makeToyModel();
  const rand = seededRandom(11);
  const tokens = Array.from({ length: TOY.length }, () => Math.floor(rand() * TOY.vocab));
  // Full recompute: a fresh forward over the whole prefix for every position.
  // Cached: one pass, appending each token's K/V once and reusing them.
  const full = {
    logits: tokens.map((_, t) => toyForward(model, tokens.slice(0, t + 1)).logits[t]),
    caches: toyForward(model, tokens).caches,
  };
  const cached = toyForward(model, tokens);
  const positionBug = toyForward(model, tokens, (index) => (index >= TOY.prefill ? index - TOY.prefill : index));

  const edited = [...tokens];
  edited[TOY.editIndex] = (edited[TOY.editIndex] + 5) % TOY.vocab;
  const editedRun = toyForward(model, edited);
  const changedKeys = full.caches.map((cache, layerIndex) => cache.keys
    .map((key, t) => (key.some((value, i) => Math.abs(value - editedRun.caches[layerIndex].keys[t][i]) > 1e-12) ? t : -1))
    .filter((t) => t >= 0));

  // Decode bandwidth on a stated 8B-class GQA shape: weights are re-read once per
  // step for the whole batch, each sequence's cache is re-read in full per step.
  const shape = { params: 8e9, layers: 32, kvHeads: 8, headDim: 128, bytesPerElement: 2 };
  const weightBytes = shape.params * shape.bytesPerElement;
  const cacheBytesPerToken = kvCacheBytes({
    batchSize: 1, tokens: 1, layers: shape.layers, kvHeads: shape.kvHeads,
    headDim: shape.headDim, bytesPerElement: shape.bytesPerElement,
  });
  const bandwidth = [4096, 32768, 131072].map((context) => ({
    context,
    rows: [1, 8, 32].map((batch) => {
      const bytesRead = weightBytes + batch * context * cacheBytesPerToken;
      return {
        batch,
        cacheBytes: batch * context * cacheBytesPerToken,
        intensity: (2 * shape.params * batch) / bytesRead,
      };
    }),
  }));

  // Eviction on a planted needle: the query is built to match key 2, so its mass is
  // known. Dropping positions renormalises softmax over what remains.
  const evictRand = seededRandom(3);
  const dim = 16;
  const positions = 64;
  const keys = Array.from({ length: positions }, () =>
    Array.from({ length: dim }, () => (evictRand() * 2 - 1) * 0.5));
  const values = Array.from({ length: positions }, () =>
    Array.from({ length: dim }, () => evictRand() * 2 - 1));
  const query = keys[2].map((v) => v * 16);
  const runEviction = (kept) => {
    const scores = kept.map((t) => keys[t].reduce((sum, v, i) => sum + v * query[i], 0) / Math.sqrt(dim));
    const max = Math.max(...scores);
    const exps = scores.map((score) => Math.exp(score - max));
    const total = exps.reduce((sum, v) => sum + v, 0);
    const out = new Array(dim).fill(0);
    kept.forEach((t, j) => {
      const weight = exps[j] / total;
      for (let i = 0; i < dim; i += 1) out[i] += weight * values[t][i];
    });
    return { out, needleMass: kept.includes(2) ? exps[kept.indexOf(2)] / total : 0 };
  };
  const all = Array.from({ length: positions }, (_, t) => t);
  const fullAttention = runEviction(all);
  const relativeError = (out) => Math.sqrt(out.reduce((sum, v, i) => sum + (v - fullAttention.out[i]) ** 2, 0))
    / Math.sqrt(fullAttention.out.reduce((sum, v) => sum + v * v, 0));
  const windowOnly = runEviction(all.slice(positions - 16));
  const sinkWindow = runEviction([0, 1, 2, 3, ...all.slice(positions - 12)]);

  // Int8 key quantization with one outlier channel (20x). Per-token scales are set by
  // the outlier; per-channel scales are not. Scores, not vectors, are what must survive.
  const quantRand = seededRandom(5);
  const qDim = 64;
  const qKeys = Array.from({ length: 256 }, () =>
    Array.from({ length: qDim }, (_, i) => (quantRand() * 2 - 1) * (i === 0 ? 20 : 1)));
  const queries = Array.from({ length: 200 }, () =>
    Array.from({ length: qDim }, (_, i) => (quantRand() * 2 - 1) * (i === 0 ? 0.2 : 1)));
  const dequantize = (scaleOf) => qKeys.map((key, t) => key.map((value, i) => {
    const scale = scaleOf(t, i);
    return Math.round(Math.max(-127, Math.min(127, value / scale))) * scale;
  }));
  const perToken = dequantize((t) => Math.max(...qKeys[t].map(Math.abs)) / 127);
  const perChannel = dequantize((_, i) => Math.max(...qKeys.map((key) => Math.abs(key[i]))) / 127);
  const scoreStats = (approxKeys) => {
    let flips = 0;
    let squaredError = 0;
    let count = 0;
    const scoresOf = (source, q) => source.map((key) => key.reduce((sum, v, i) => sum + v * q[i], 0) / Math.sqrt(qDim));
    queries.forEach((q) => {
      const exact = scoresOf(qKeys, q);
      const approx = scoresOf(approxKeys, q);
      if (exact.indexOf(Math.max(...exact)) !== approx.indexOf(Math.max(...approx))) flips += 1;
      exact.forEach((value, i) => { squaredError += (value - approx[i]) ** 2; count += 1; });
    });
    return { flipRate: flips / queries.length, scoreRmse: Math.sqrt(squaredError / count) };
  };

  return {
    equivalence: {
      length: TOY.length,
      prefill: TOY.prefill,
      cachedMaxDiff: maxLogitDiff(full.logits, cached.logits),
      positionBugMaxDiff: maxLogitDiff(full.logits, positionBug.logits, TOY.prefill),
    },
    invalidation: { editIndex: TOY.editIndex, length: TOY.length, changedKeys },
    bandwidth: {
      shape,
      weightBytes,
      cacheBytesPerToken,
      crossoverContext: weightBytes / cacheBytesPerToken,
      rows: bandwidth,
    },
    eviction: {
      positions,
      kept: 16,
      needleMass: fullAttention.needleMass,
      windowError: relativeError(windowOnly.out),
      sinkWindowError: relativeError(sinkWindow.out),
    },
    quantization: { perToken: scoreStats(perToken), perChannel: scoreStats(perChannel) },
    recomputeRatio: (length) => (length + 1) / 2,
  };
}
