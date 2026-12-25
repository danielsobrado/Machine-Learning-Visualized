/*
 * FlashAttention, computed exactly.
 *
 * Two halves:
 *  1. A real tiled attention (online softmax over key/value tiles) run
 *     against the dense reference on identical seeded inputs, including
 *     extreme scores where a naive exp() overflows.
 *  2. A traffic model on stated hardware (A100 SXM: 164 KB shared memory
 *     per SM, ~2.0 TB/s HBM, 312 TFLOP/s bf16 tensor). It counts HBM
 *     bytes for an unfused standard implementation against the tiled
 *     schedule, ignoring L2 reuse; it is a model of the schedule, not a
 *     benchmark. Reported paper speedups are labelled as reported.
 */

export const HARDWARE = Object.freeze({
  name: 'A100 SXM',
  sramBytesPerSm: 164 * 1024,
  hbmBytesPerSecond: 2.0e12,
  bf16FlopsPerSecond: 312e12,
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeQkv({ n = 64, d = 16, seed = 7, scale = 1 } = {}) {
  const rand = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const matrix = () => Array.from({ length: n }, () => (
    Array.from({ length: d }, () => gauss() * scale)
  ));
  return { q: matrix(), k: matrix(), v: matrix() };
}

const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

/** Dense reference: materialises every score, stable softmax per row. */
export function denseAttention(q, k, v, { causal = false } = {}) {
  const n = q.length;
  const d = q[0].length;
  const scale = 1 / Math.sqrt(d);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const limit = causal ? i + 1 : n;
    const scores = [];
    let max = -Infinity;
    for (let j = 0; j < limit; j += 1) {
      const s = dot(q[i], k[j]) * scale;
      scores.push(s);
      if (s > max) max = s;
    }
    let total = 0;
    const weights = scores.map((s) => {
      const w = Math.exp(s - max);
      total += w;
      return w;
    });
    const row = new Array(d).fill(0);
    weights.forEach((w, j) => {
      for (let c = 0; c < d; c += 1) row[c] += (w / total) * v[j][c];
    });
    out.push(row);
  }
  return out;
}

/**
 * The tiled schedule: for each query tile, stream key/value tiles through
 * "SRAM", keeping per-row running max m, denominator l and output
 * accumulator. Fully-masked causal tiles are skipped, not computed.
 */
export function tiledAttention(q, k, v, { tileQ = 16, tileK = 16, causal = false } = {}) {
  const n = q.length;
  const d = q[0].length;
  const scale = 1 / Math.sqrt(d);
  const out = Array.from({ length: n }, () => new Array(d).fill(0));
  let tilesVisited = 0;
  let tilesSkipped = 0;
  let scoreElementsComputed = 0;
  let rescales = 0;
  let maxScoreSeen = -Infinity;

  for (let qi = 0; qi < n; qi += tileQ) {
    const qEnd = Math.min(n, qi + tileQ);
    const rows = qEnd - qi;
    const m = new Array(rows).fill(-Infinity);
    const l = new Array(rows).fill(0);
    const acc = Array.from({ length: rows }, () => new Array(d).fill(0));

    for (let kj = 0; kj < n; kj += tileK) {
      const kEnd = Math.min(n, kj + tileK);
      if (causal && kj >= qEnd) { tilesSkipped += 1; continue; }
      tilesVisited += 1;
      scoreElementsComputed += rows * (kEnd - kj);

      for (let r = 0; r < rows; r += 1) {
        const i = qi + r;
        const limit = causal ? Math.min(kEnd, i + 1) : kEnd;
        let tileMax = -Infinity;
        const scores = [];
        for (let j = kj; j < limit; j += 1) {
          const s = dot(q[i], k[j]) * scale;
          scores.push(s);
          if (s > tileMax) tileMax = s;
          if (s > maxScoreSeen) maxScoreSeen = s;
        }
        if (scores.length === 0) continue;
        const nextMax = Math.max(m[r], tileMax);
        if (nextMax > m[r] && l[r] > 0) rescales += 1;
        const shrink = l[r] === 0 ? 0 : Math.exp(m[r] - nextMax);
        l[r] *= shrink;
        for (let c = 0; c < d; c += 1) acc[r][c] *= shrink;
        m[r] = nextMax;
        scores.forEach((s, offset) => {
          const w = Math.exp(s - m[r]);
          l[r] += w;
          const valueRow = v[kj + offset];
          for (let c = 0; c < d; c += 1) acc[r][c] += w * valueRow[c];
        });
      }
    }

    for (let r = 0; r < rows; r += 1) {
      out[qi + r] = l[r] === 0 ? null : acc[r].map((x) => x / l[r]);
    }
  }
  return { out, tilesVisited, tilesSkipped, scoreElementsComputed, rescales, maxScoreSeen };
}

export function maxAbsDiff(a, b) {
  let worst = 0;
  a.forEach((row, i) => row.forEach((x, c) => {
    worst = Math.max(worst, Math.abs(x - b[i][c]));
  }));
  return worst;
}

/**
 * HBM traffic per head, forward pass, fp16 storage (2 bytes/element).
 * Standard unfused: read Q,K; write S; read S, write P; read P,V; write O.
 * Tiled: Q read once, K and V re-read once per query block, O and the
 * per-row log-sum-exp written once. L2 reuse ignored, stated on the page.
 */
export function trafficModel({ n = 8192, d = 128, tileQ = 128, bytes = 2 } = {}) {
  const blocks = Math.ceil(n / tileQ);
  const flops = 4 * n * n * d;
  const standardElements = 2 * n * d + 4 * n * n + 2 * n * d;
  const flashElements = n * d + 2 * blocks * n * d + n * d + n;
  const standardBytes = standardElements * bytes;
  const flashBytes = flashElements * bytes;
  return {
    n, d, tileQ, blocks, flops,
    standardBytes,
    flashBytes,
    trafficRatio: standardBytes / flashBytes,
    standardIntensity: flops / standardBytes,
    flashIntensity: flops / flashBytes,
    ridgeIntensity: HARDWARE.bf16FlopsPerSecond / HARDWARE.hbmBytesPerSecond,
    scoreMatrixBytes: n * n * bytes,
    flashStoredBytes: (n * d + n) * bytes,
    standardStoredBytes: n * n * bytes,
  };
}

/**
 * Tile footprint in shared memory: Q/K/V fp16, output accumulator and
 * score tile fp32, as real kernels keep them.
 */
export function tileFitsSram({ tileQ = 128, tileK = 64, d = 128, sramBytes = HARDWARE.sramBytesPerSm } = {}) {
  const bytes = 2 * tileQ * d
    + 2 * 2 * tileK * d
    + 4 * tileQ * d
    + 4 * tileQ * tileK
    + 4 * tileQ * 2;
  return { bytes, fits: bytes <= sramBytes, sramBytes };
}

export function largestTileK({ tileQ = 128, d = 128, sramBytes = HARDWARE.sramBytesPerSm } = {}) {
  let best = 0;
  for (let tileK = 8; tileK <= 512; tileK += 8) {
    if (tileFitsSram({ tileQ, tileK, d, sramBytes }).fits) best = tileK;
  }
  return best;
}

/** Exact causal tile accounting: skipped tiles are never computed. */
export function causalTiles({ n = 8192, tile = 128 } = {}) {
  const blocks = Math.ceil(n / tile);
  let visited = 0;
  let skipped = 0;
  for (let qi = 0; qi < blocks; qi += 1) {
    for (let kj = 0; kj < blocks; kj += 1) {
      if (kj > qi) skipped += 1; else visited += 1;
    }
  }
  const computedPairs = visited * tile * tile;
  const usefulPairs = (n * (n + 1)) / 2;
  return {
    blocks, visited, skipped, computedPairs, usefulPairs,
    densePairs: n * n,
    computedShare: computedPairs / (n * n),
    wastedShare: 1 - usefulPairs / computedPairs,
  };
}

/**
 * Backward: standard keeps P (N^2); FlashAttention stores only O and the
 * log-sum-exp and recomputes score tiles from Q,K. Recompute costs one
 * extra QK^T: +2N^2d FLOPs on a 12N^2d forward+backward.
 */
export function backwardModel({ n = 8192, d = 128, bytes = 2 } = {}) {
  const forwardFlops = 4 * n * n * d;
  const backwardFlops = 8 * n * n * d;
  const recomputeFlops = 2 * n * n * d;
  return {
    forwardFlops,
    backwardFlops,
    recomputeFlops,
    extraFlopShare: recomputeFlops / (forwardFlops + backwardFlops),
    storedStandardBytes: n * n * bytes,
    storedFlashBytes: (n * d + n) * bytes,
  };
}

/** Everything the page and the showpiece render, from one call. */
export function planFlash({
  n = 8192, d = 128, tileQ = 128, causal = true, seed = 7,
} = {}) {
  const { q, k, v } = makeQkv({ n: 64, d: 16, seed });
  const dense = denseAttention(q, k, v, { causal });
  const tiled = tiledAttention(q, k, v, { tileQ: 16, tileK: 16, causal });
  const exactness = maxAbsDiff(dense, tiled.out);

  const hot = makeQkv({ n: 64, d: 16, seed, scale: 16 });
  const hotDense = denseAttention(hot.q, hot.k, hot.v, { causal });
  const hotTiled = tiledAttention(hot.q, hot.k, hot.v, { tileQ: 16, tileK: 16, causal });
  const hotExactness = maxAbsDiff(hotDense, hotTiled.out);
  const naiveExp = Math.exp(hotTiled.maxScoreSeen);

  const traffic = trafficModel({ n, d, tileQ });
  const sweep = [1024, 2048, 4096, 8192, 16384, 32768].map((length) => ({
    n: length,
    ...trafficModel({ n: length, d, tileQ }),
  }));
  const tileSweep = [32, 64, 128, 256].map((tile) => ({
    tileQ: tile,
    ...trafficModel({ n, d, tileQ: tile }),
    largestTileK: largestTileK({ tileQ: tile, d }),
  }));

  return {
    n, d, tileQ, causal,
    exactness,
    hotExactness,
    hotMaxScore: hotTiled.maxScoreSeen,
    naiveExpOverflows: !Number.isFinite(naiveExp),
    rescales: hotTiled.rescales,
    traffic,
    sweep,
    tileSweep,
    causalTiles: causalTiles({ n, tile: tileQ }),
    backward: backwardModel({ n, d }),
    sram: tileFitsSram({ tileQ, tileK: largestTileK({ tileQ, d }), d }),
    largestTileK: largestTileK({ tileQ, d }),
    hardware: HARDWARE,
  };
}
