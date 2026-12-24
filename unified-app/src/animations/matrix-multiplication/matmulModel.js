// Exact matrix-multiplication model: products, costs, tiling traffic,
// cache simulation, chain parenthesization and accumulation precision.
// Conventions: C = A·B with A m×k, B k×n. One MAC = one multiply + one add,
// counted as 2 FLOPs. Bytes count compulsory traffic unless stated.

export function multiply(A, B) {
  const m = A.length;
  const k = A[0].length;
  if (B.length !== k) return null; // inner dimensions disagree: undefined
  const n = B[0].length;
  const C = Array.from({ length: m }, () => new Array(n).fill(0));
  for (let i = 0; i < m; i += 1) {
    for (let j = 0; j < n; j += 1) {
      let sum = 0;
      for (let t = 0; t < k; t += 1) sum += A[i][t] * B[t][j];
      C[i][j] = sum;
    }
  }
  return C;
}

/** Partial sums of C[i][j] after each k-step, for the accumulation visual. */
export function partialSums(A, B, i, j) {
  const out = [];
  let sum = 0;
  for (let t = 0; t < A[0].length; t += 1) {
    sum += A[i][t] * B[t][j];
    out.push(sum);
  }
  return out;
}

/** C as a sum of k outer products: C = Σ_t A[:,t] ⊗ B[t,:]. */
export function outerProductTerms(A, B) {
  const m = A.length;
  const k = A[0].length;
  const n = B[0].length;
  return Array.from({ length: k }, (_, t) =>
    Array.from({ length: m }, (_, i) =>
      Array.from({ length: n }, (_, j) => A[i][t] * B[t][j])));
}

export function seededMatrix(rows, cols, seed = 7) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => Math.round(rand() * 6) - 2));
}

export const DTYPES = {
  fp32: { bytes: 4, label: 'fp32' },
  fp16: { bytes: 2, label: 'fp16 / bf16' },
  int8: { bytes: 1, label: 'int8' },
};

/**
 * Cost of one GEMM. `batch` shares B across batch items (weights reused),
 * so FLOPs scale with batch but B traffic does not.
 */
export function gemmCost({ m, n, k, dtype = 'fp16', batch = 1, peakTflops = 100, bandwidthGBs = 2000 }) {
  const bpe = DTYPES[dtype].bytes;
  const macs = batch * m * n * k;
  const flops = 2 * macs;
  const bytesA = batch * m * k * bpe;
  const bytesB = k * n * bpe;
  const bytesC = batch * m * n * bpe;
  const bytes = bytesA + bytesB + bytesC;
  const intensity = flops / bytes; // FLOP per byte, compulsory traffic
  const computeSeconds = flops / (peakTflops * 1e12);
  const memorySeconds = bytes / (bandwidthGBs * 1e9);
  const seconds = Math.max(computeSeconds, memorySeconds);
  return {
    macs, flops, bytes, bytesA, bytesB, bytesC, intensity,
    computeSeconds, memorySeconds, seconds,
    bound: computeSeconds >= memorySeconds ? 'compute' : 'memory',
    achievedTflops: flops / seconds / 1e12,
    ridgeIntensity: (peakTflops * 1e12) / (bandwidthGBs * 1e9),
  };
}

/**
 * Element traffic with and without tiling. Naive: every output reloads its
 * row and column (2mnk reads). Tiled with T×T blocks: each A tile is loaded
 * once per column-block of C, each B tile once per row-block; C written once
 * (partial sums stay on chip). Edge tiles ignored — stated on the page.
 */
export function tilingTraffic({ m, n, k, tile }) {
  const naiveReads = 2 * m * n * k;
  const aReads = m * k * Math.ceil(n / tile);
  const bReads = k * n * Math.ceil(m / tile);
  const cWrites = m * n;
  const tiled = aReads + bReads + cWrites;
  return {
    naiveReads, aReads, bReads, cWrites, tiled,
    reuse: naiveReads / tiled,
    naiveIntensity: (2 * m * n * k) / (naiveReads + cWrites), // FLOP/element
    tiledIntensity: (2 * m * n * k) / tiled,
  };
}

/**
 * Exact LRU cache simulation of the three loop orders on row-major fp32
 * matrices. A/B are read every inner iteration. C lives in a register for
 * ijk (written once per output) but is read-modify-written in memory for
 * ikj/kij, which is the real trade those orders make.
 */
export function cacheSimulation({ size = 64, order = 'ijk', cacheLines = 256, lineElements = 16 }) {
  const N = size;
  const cache = new Map(); // line id -> true, insertion order = LRU order
  let accesses = 0;
  let misses = 0;
  const touch = (line) => {
    accesses += 1;
    if (cache.has(line)) {
      cache.delete(line);
      cache.set(line, true);
    } else {
      misses += 1;
      cache.set(line, true);
      if (cache.size > cacheLines) cache.delete(cache.keys().next().value);
    }
  };
  // Regions: A at 0, B at N*N, C at 2*N*N elements; line = floor(elem/16).
  const aLine = (i, t) => Math.floor((i * N + t) / lineElements);
  const bLine = (t, j) => Math.floor((N * N + t * N + j) / lineElements);
  const cLine = (i, j) => Math.floor((2 * N * N + i * N + j) / lineElements);

  if (order === 'ijk') {
    for (let i = 0; i < N; i += 1) for (let j = 0; j < N; j += 1) {
      for (let t = 0; t < N; t += 1) { touch(aLine(i, t)); touch(bLine(t, j)); }
      touch(cLine(i, j));
    }
  } else if (order === 'ikj') {
    for (let i = 0; i < N; i += 1) for (let t = 0; t < N; t += 1) {
      touch(aLine(i, t));
      for (let j = 0; j < N; j += 1) { touch(bLine(t, j)); touch(cLine(i, j)); }
    }
  } else { // kij
    for (let t = 0; t < N; t += 1) for (let i = 0; i < N; i += 1) {
      touch(aLine(i, t));
      for (let j = 0; j < N; j += 1) { touch(bLine(t, j)); touch(cLine(i, j)); }
    }
  }
  return { accesses, misses, missRate: misses / accesses };
}

/** Optimal parenthesization of a matrix chain by DP, vs left/right folds. */
export function chainCost(dims) {
  const count = dims.length - 1;
  const macs = (i, j, t) => dims[i] * dims[t + 1] * dims[j + 1];
  const dp = Array.from({ length: count }, () => new Array(count).fill(0));
  const split = Array.from({ length: count }, () => new Array(count).fill(-1));
  for (let len = 2; len <= count; len += 1) {
    for (let i = 0; i + len - 1 < count; i += 1) {
      const j = i + len - 1;
      dp[i][j] = Infinity;
      for (let t = i; t < j; t += 1) {
        const cost = dp[i][t] + dp[t + 1][j] + macs(i, j, t);
        if (cost < dp[i][j]) { dp[i][j] = cost; split[i][j] = t; }
      }
    }
  }
  const parenthesize = (i, j) => {
    if (i === j) return `M${i + 1}`;
    const t = split[i][j];
    return `(${parenthesize(i, t)}·${parenthesize(t + 1, j)})`;
  };
  let left = 0;
  for (let i = 1; i < count; i += 1) left += dims[0] * dims[i] * dims[i + 1];
  let right = 0;
  for (let i = count - 2; i >= 0; i -= 1) right += dims[i] * dims[i + 1] * dims[count];
  return {
    optimal: dp[0][count - 1],
    optimalForm: parenthesize(0, count - 1),
    left, right,
  };
}

function toHalf(x) {
  // Round a double to the nearest fp16 value (via bit manipulation).
  const buf = new DataView(new ArrayBuffer(4));
  buf.setFloat32(0, x);
  const bits = buf.getUint32(0);
  const sign = (bits >> 16) & 0x8000;
  let exp = ((bits >> 23) & 0xff) - 112;
  let frac = bits & 0x7fffff;
  if (exp >= 31) return sign ? -Infinity : Infinity;
  if (exp <= 0) {
    if (exp < -10) return sign ? -0 : 0;
    frac = (frac | 0x800000) >> (1 - exp);
    exp = 0;
  }
  const halfBits = sign | (exp << 10) | (frac >> 13);
  // Decode back to a double.
  const s = (halfBits >> 15) & 1 ? -1 : 1;
  const e = (halfBits >> 10) & 0x1f;
  const f = halfBits & 0x3ff;
  if (e === 0) return s * (f / 1024) * 2 ** -14;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

/**
 * Accumulation error for a dot product built to punish sequential summation:
 * one huge product, many unit products, then the huge product negated.
 * Exact answer = number of unit products.
 */
export function accumulationError({ terms = 4096, big = 1e7 } = {}) {
  const products = [big, ...new Array(terms).fill(1), -big];
  const exact = terms;
  const sequential = (round) => products.reduce((acc, p) => round(acc + p), 0);
  const pairwise = (round) => {
    let level = products.slice();
    while (level.length > 1) {
      const next = [];
      for (let i = 0; i < level.length; i += 2) {
        next.push(round(level[i] + (level[i + 1] ?? 0)));
      }
      level = next;
    }
    return level[0];
  };
  const fp32 = Math.fround;
  return {
    exact,
    fp16Sequential: sequential(toHalf),
    fp32Sequential: sequential(fp32),
    fp32Pairwise: pairwise(fp32),
    fp64Sequential: sequential((x) => x),
  };
}

export const CHAIN_PRESETS = [
  { id: 'attention', label: 'Attention-like 512×64 · 64×512 · 512×64', dims: [512, 64, 512, 64] },
  { id: 'mlp', label: 'MLP 1024×4096 · 4096×1024 · 1024×32', dims: [1024, 4096, 1024, 32] },
  { id: 'classic', label: 'Classic 10×100 · 100×5 · 5×50', dims: [10, 100, 5, 50] },
  { id: 'long', label: 'Five matrices, one skinny waist', dims: [256, 256, 16, 256, 256, 16] },
];
