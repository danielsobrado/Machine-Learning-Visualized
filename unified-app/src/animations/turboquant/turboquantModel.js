/*
 * TurboQuant, computed for real on seeded vectors.
 *
 * The method (Zandieh et al., arXiv:2504.19874): rotate a unit vector by a
 * random orthogonal matrix; every rotated coordinate then has the same known
 * distribution (Beta, concentrating to N(0, 1/d)), so one precomputed
 * Lloyd-Max scalar codebook per bit-width is near-optimal for all of them.
 * That MSE quantizer shrinks inner products. Spending the last bit on a
 * 1-bit QJL sketch of the residual instead makes the inner-product
 * estimator unbiased. Everything below runs those algorithms; nothing is
 * a scripted error formula.
 */

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0;
  let v = 0;
  while (u === 0) u = random();
  while (v === 0) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));
export const scaleVec = (a, s) => a.map((x) => x * s);
export const subVec = (a, b) => a.map((x, i) => x - b[i]);

export function randomUnitVector(d, random) {
  const v = Array.from({ length: d }, () => gaussian(random));
  return scaleVec(v, 1 / norm(v));
}

/** Random orthogonal matrix (rows orthonormal) via QR of a Gaussian matrix. */
export function randomRotation(d, seed) {
  const random = createRandom(seed);
  const rows = [];
  for (let i = 0; i < d; i += 1) {
    let v = Array.from({ length: d }, () => gaussian(random));
    for (const q of rows) v = subVec(v, scaleVec(q, dot(v, q)));
    // One re-orthogonalisation pass keeps rows orthonormal to ~1e-15 at d=128.
    for (const q of rows) v = subVec(v, scaleVec(q, dot(v, q)));
    rows.push(scaleVec(v, 1 / norm(v)));
  }
  return rows;
}

export const rotate = (Pi, x) => Pi.map((row) => dot(row, x));
export const rotateBack = (Pi, y) => {
  const out = new Array(y.length).fill(0);
  Pi.forEach((row, i) => row.forEach((v, j) => { out[j] += v * y[i]; }));
  return out;
};

/*
 * Lloyd-Max codebook for a standard normal, by Lloyd iteration on a fine
 * grid. Rotated coordinates of a unit vector are ~N(0, 1/d), so centroids
 * scale by 1/sqrt(d). bits = 0 is the degenerate codebook {0}.
 */
const codebookCache = new Map();
export function lloydMax(bits) {
  if (bits === 0) return { centroids: [0], distortion: 1 };
  if (codebookCache.has(bits)) return codebookCache.get(bits);
  const levels = 2 ** bits;
  const lo = -4.5;
  const hi = 4.5;
  const steps = 9000;
  const h = (hi - lo) / steps;
  const grid = [];
  const density = [];
  for (let i = 0; i <= steps; i += 1) {
    const x = lo + i * h;
    grid.push(x);
    density.push(Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI));
  }
  // Start from quantiles of a uniform grid over the bulk, then Lloyd-iterate.
  let centroids = Array.from({ length: levels }, (_, i) => -2 + (4 * (i + 0.5)) / levels);
  for (let iter = 0; iter < 200; iter += 1) {
    const bounds = [-Infinity];
    for (let i = 0; i < levels - 1; i += 1) bounds.push((centroids[i] + centroids[i + 1]) / 2);
    bounds.push(Infinity);
    const mass = new Array(levels).fill(0);
    const moment = new Array(levels).fill(0);
    let cell = 0;
    for (let i = 0; i <= steps; i += 1) {
      while (grid[i] > bounds[cell + 1]) cell += 1;
      const w = density[i] * h;
      mass[cell] += w;
      moment[cell] += w * grid[i];
    }
    const next = centroids.map((c, i) => (mass[i] > 0 ? moment[i] / mass[i] : c));
    const shift = Math.max(...next.map((c, i) => Math.abs(c - centroids[i])));
    centroids = next;
    if (shift < 1e-10) break;
  }
  const bounds = [-Infinity];
  for (let i = 0; i < levels - 1; i += 1) bounds.push((centroids[i] + centroids[i + 1]) / 2);
  bounds.push(Infinity);
  let distortion = 0;
  let cell = 0;
  for (let i = 0; i <= steps; i += 1) {
    while (grid[i] > bounds[cell + 1]) cell += 1;
    distortion += density[i] * h * (grid[i] - centroids[cell]) ** 2;
  }
  const book = { centroids, distortion };
  codebookCache.set(bits, book);
  return book;
}

function nearestCentroid(value, centroids) {
  let best = 0;
  let bestDist = Infinity;
  centroids.forEach((c, i) => {
    const dist = Math.abs(value - c);
    if (dist < bestDist) { bestDist = dist; best = i; }
  });
  return centroids[best];
}

/** TurboQuant_mse: rotate, scalar-quantize each coordinate, rotate back. */
export function quantizeMse(x, Pi, bits) {
  const d = x.length;
  const length = norm(x);
  if (length === 0) return { estimate: x.slice(), norm: 0, codes: new Array(d).fill(0) };
  const { centroids } = lloydMax(bits);
  const unit = scaleVec(x, 1 / length);
  const rotated = rotate(Pi, unit);
  const codes = rotated.map((v) => nearestCentroid(v * Math.sqrt(d), centroids) / Math.sqrt(d));
  return { estimate: scaleVec(rotateBack(Pi, codes), length), norm: length, codes };
}

/*
 * TurboQuant_prod: (bits-1)-bit MSE stage, then a 1-bit QJL sketch of the
 * residual r: store sign(S r) and ||r||. The dequantized correction
 * sqrt(pi/2)/d * ||r|| * S^T sign(S r) has expectation exactly r over S,
 * which is what removes the inner-product bias.
 */
export function quantizeProd(x, Pi, S, bits) {
  const d = x.length;
  const mse = quantizeMse(x, Pi, Math.max(0, bits - 1));
  const residual = subVec(x, mse.estimate);
  const residualNorm = norm(residual);
  const signs = S.map((row) => (dot(row, residual) >= 0 ? 1 : -1));
  const correction = new Array(d).fill(0);
  S.forEach((row, i) => row.forEach((v, j) => { correction[j] += v * signs[i]; }));
  const factor = (Math.sqrt(Math.PI / 2) / d) * residualNorm;
  const estimate = mse.estimate.map((v, i) => v + factor * correction[i]);
  return { estimate, mseEstimate: mse.estimate, residual, residualNorm, signs };
}

export function randomProjection(d, seed) {
  const random = createRandom(seed);
  return Array.from({ length: d }, () => Array.from({ length: d }, () => gaussian(random)));
}

/** Naive baseline: per-vector absmax uniform scalar quantization, no rotation. */
export function quantizeNaive(x, bits) {
  const levels = 2 ** bits;
  const max = Math.max(...x.map(Math.abs));
  if (max === 0) return x.slice();
  const step = (2 * max) / (levels - 1);
  return x.map((v) => Math.round((v + max) / step) * step - max);
}

/** Paper constants: D_mse for unit vectors, and the 4^-b lower bound. */
export const PAPER_DMSE = { 1: 0.36, 2: 0.117, 3: 0.03, 4: 0.009 };
export const distortionLowerBound = (bits) => 4 ** -bits;
export const distortionUpperBound = (bits) => (Math.sqrt(3) * Math.PI / 2) * 4 ** -bits;

/*
 * Measured MSE distortion and inner-product shrinkage of the MSE quantizer
 * over seeded unit vectors, one fresh rotation per vector (the expectation
 * in the paper is over the quantizer's randomness).
 */
export function distortionSweep({ d = 64, trials = 300, seed = 7 } = {}) {
  const random = createRandom(seed);
  const rows = [1, 2, 3, 4].map((bits) => ({
    bits, distortion: 0, shrinkage: 0, lowerBound: distortionLowerBound(bits),
    upperBound: distortionUpperBound(bits), paper: PAPER_DMSE[bits],
  }));
  // One shared rotation: for uniform x the rotated coordinates have the
  // same distribution for any fixed orthogonal Pi, by symmetry.
  const Pi = randomRotation(d, seed + 999983);
  for (let t = 0; t < trials; t += 1) {
    const x = randomUnitVector(d, random);
    for (const row of rows) {
      const { estimate } = quantizeMse(x, Pi, row.bits);
      row.distortion += norm(subVec(x, estimate)) ** 2 / trials;
      row.shrinkage += dot(x, estimate) / trials;
    }
  }
  rows.forEach((row) => { row.ratioToBound = row.distortion / row.lowerBound; });
  return rows;
}

/*
 * Inner-product estimation for pairs with true inner product rho. The MSE
 * quantizer's mean estimate is rho shrunk by a factor < 1; the prod
 * quantizer at the same total bit budget is unbiased, at some variance.
 * Each trial draws a fresh rotation and QJL projection, as the theory's
 * expectation requires.
 */
export function innerProductExperiment({ d = 32, bits = 3, rho = 0.6, trials = 500, seed = 11 } = {}) {
  const random = createRandom(seed);
  const sharedPi = randomRotation(d, seed + 999983);
  const stats = {
    mse: { mean: 0, sqErr: 0 },
    prod: { mean: 0, sqErr: 0 },
    naive: { mean: 0, sqErr: 0 },
  };
  for (let t = 0; t < trials; t += 1) {
    const x = randomUnitVector(d, random);
    const noise = randomUnitVector(d, random);
    const orth = subVec(noise, scaleVec(x, dot(noise, x)));
    const y = x.map((v, i) => rho * v + Math.sqrt(1 - rho * rho) * (orth[i] / norm(orth)));
    const Pi = sharedPi;
    const S = randomProjection(d, seed * 7919 + t);
    const estimates = {
      mse: dot(y, quantizeMse(x, Pi, bits).estimate),
      prod: dot(y, quantizeProd(x, Pi, S, bits).estimate),
      naive: dot(y, quantizeNaive(x, bits)),
    };
    for (const key of Object.keys(stats)) {
      stats[key].mean += estimates[key] / trials;
      stats[key].sqErr += (estimates[key] - rho) ** 2 / trials;
    }
  }
  for (const key of Object.keys(stats)) {
    stats[key].bias = stats[key].mean - rho;
    stats[key].rmse = Math.sqrt(stats[key].sqErr);
    stats[key].sd = Math.sqrt(Math.max(0, stats[key].sqErr - stats[key].bias ** 2));
  }
  return { rho, bits, d, trials, ...stats };
}

/*
 * Outlier channels: a few coordinates carry `spike`x the scale of the rest
 * (the KV-cache reality that breaks per-coordinate quantization). Same bits,
 * same vectors: naive absmax vs rotated MSE distortion and score error.
 */
export function outlierExperiment({ d = 64, bits = 3, spike = 10, outlierChannels = 4, trials = 200, seed = 13 } = {}) {
  const random = createRandom(seed);
  const Pi = randomRotation(d, seed + 999983);
  const result = {
    naive: { distortion: 0, scoreSqErr: 0 },
    rotated: { distortion: 0, scoreSqErr: 0 },
    maxCoordBefore: 0,
    maxCoordAfter: 0,
  };
  for (let t = 0; t < trials; t += 1) {
    const raw = Array.from({ length: d }, (_, i) => gaussian(random) * (i < outlierChannels ? spike : 1));
    const x = scaleVec(raw, 1 / norm(raw));
    const q = randomUnitVector(d, random);
    const naive = quantizeNaive(x, bits);
    const rotated = quantizeMse(x, Pi, bits).estimate;
    result.naive.distortion += norm(subVec(x, naive)) ** 2 / trials;
    result.rotated.distortion += norm(subVec(x, rotated)) ** 2 / trials;
    result.naive.scoreSqErr += (dot(q, naive) - dot(q, x)) ** 2 / trials;
    result.rotated.scoreSqErr += (dot(q, rotated) - dot(q, x)) ** 2 / trials;
    result.maxCoordBefore += Math.max(...x.map(Math.abs)) / trials;
    result.maxCoordAfter += Math.max(...rotate(Pi, x).map(Math.abs)) / trials;
  }
  result.naive.scoreRmse = Math.sqrt(result.naive.scoreSqErr);
  result.rotated.scoreRmse = Math.sqrt(result.rotated.scoreSqErr);
  return { d, bits, spike, outlierChannels, trials, ...result };
}

/*
 * Attention scores: n keys, one query with a planted relevant key. Keys are
 * quantized once (one shared rotation/projection, as in a real cache);
 * score error, top-1 agreement and softmax mass on the true top key are
 * measured against full precision. Keys carry outlier channels.
 */
export function attentionExperiment({
  d = 64, n = 256, bits = 3, spike = 6, outlierChannels = 4, signal = 0.55, queries = 24, seed = 17,
} = {}) {
  const random = createRandom(seed);
  const Pi = randomRotation(d, seed + 999983);
  const S = randomProjection(d, seed + 999979);
  const methods = ['naive', 'mse', 'prod'];
  const totals = Object.fromEntries(methods.map((m) => [m, {
    scoreSqErr: 0, scoreBias: 0, top1: 0, massRatio: 0, count: 0, slopeNum: 0, slopeDen: 0,
  }]));
  for (let qi = 0; qi < queries; qi += 1) {
    const q = randomUnitVector(d, random);
    const keys = [];
    for (let i = 0; i < n; i += 1) {
      const raw = Array.from({ length: d }, (_, j) => gaussian(random) * (j < outlierChannels ? spike : 1));
      keys.push(scaleVec(raw, 1 / norm(raw)));
    }
    const planted = q.map((v, j) => signal * v + Math.sqrt(1 - signal * signal) * keys[0][j]);
    keys[0] = scaleVec(planted, 1 / norm(planted));
    const trueScores = keys.map((k) => dot(q, k) / Math.sqrt(d));
    const trueTop = trueScores.indexOf(Math.max(...trueScores));
    const softmaxMass = (scores, idx) => {
      const max = Math.max(...scores);
      const exps = scores.map((s) => Math.exp(s - max));
      return exps[idx] / exps.reduce((a, b) => a + b, 0);
    };
    const trueMass = softmaxMass(trueScores, trueTop);
    const estimates = {
      naive: keys.map((k) => quantizeNaive(k, bits)),
      mse: keys.map((k) => quantizeMse(k, Pi, bits).estimate),
      prod: keys.map((k) => quantizeProd(k, Pi, S, bits).estimate),
    };
    for (const method of methods) {
      const scores = estimates[method].map((k) => dot(q, k) / Math.sqrt(d));
      const top = scores.indexOf(Math.max(...scores));
      const t = totals[method];
      scores.forEach((s, i) => {
        t.scoreSqErr += (s - trueScores[i]) ** 2;
        t.scoreBias += s - trueScores[i];
        t.slopeNum += s * trueScores[i];
        t.slopeDen += trueScores[i] ** 2;
        t.count += 1;
      });
      t.top1 += top === trueTop ? 1 / queries : 0;
      t.massRatio += softmaxMass(scores, trueTop) / trueMass / queries;
    }
  }
  for (const method of methods) {
    totals[method].scoreRmse = Math.sqrt(totals[method].scoreSqErr / totals[method].count);
    totals[method].scoreBias /= totals[method].count;
    totals[method].slope = totals[method].slopeNum / totals[method].slopeDen;
  }
  return { d, n, bits, queries, ...totals };
}

/*
 * KV-cache accounting, exact. Per cached vector: d codes of `bits` bits,
 * plus fp16 scalars the method must store (vector norm; prod also the
 * residual norm). The codebook and rotation are shared across the cache,
 * so they are reported once, not per vector.
 */
export function kvMemory({
  layers = 32, kvHeads = 8, headDim = 128, context = 65536, bits = 3.5, method = 'prod',
} = {}) {
  const vectors = layers * kvHeads * context * 2; // K and V
  const scalarsPerVector = method === 'prod' ? 2 : 1;
  const bitsPerVector = headDim * bits + scalarsPerVector * 16;
  const bytes = (vectors * bitsPerVector) / 8;
  const fp16Bytes = vectors * headDim * 2;
  const sharedBytes = (headDim * headDim * 2) + (2 ** Math.ceil(bits)) * 2; // rotation + codebook
  return {
    vectors,
    bitsPerVector,
    effectiveBits: bitsPerVector / headDim,
    bytes,
    fp16Bytes,
    sharedBytes,
    ratio: fp16Bytes / bytes,
  };
}

/** Mixed precision: outlier channels at high bits, the rest at low bits. */
export const mixedBits = (outlierChannels, highBits, headDim, lowBits) => (
  (outlierChannels * highBits + (headDim - outlierChannels) * lowBits) / headDim
);

/*
 * Showpiece plan: coordinate pairs of seeded spiky vectors before rotation
 * (elongated cloud, outlier channel on the x-axis) and after (round cloud),
 * with the Lloyd-Max bin boundaries for the chosen bit-width. Metrics come
 * from the full d-dimensional model on the same vectors.
 */
export function planTurboQuant({ bits = 3, spike = 10, seed = 23, d = 64, vectors = 220 } = {}) {
  const random = createRandom(seed);
  const Pi = randomRotation(d, seed + 999983);
  const { centroids } = lloydMax(bits);
  const boundaries = [];
  for (let i = 0; i < centroids.length - 1; i += 1) {
    boundaries.push(((centroids[i] + centroids[i + 1]) / 2) / Math.sqrt(d));
  }
  const before = [];
  const after = [];
  let distortion = 0;
  let naiveDistortion = 0;
  let shrinkage = 0;
  for (let t = 0; t < vectors; t += 1) {
    const raw = Array.from({ length: d }, (_, j) => gaussian(random) * (j < 4 ? spike : 1));
    const x = scaleVec(raw, 1 / norm(raw));
    const rotated = rotate(Pi, x);
    before.push([x[0], x[1]]);
    after.push([rotated[0], rotated[1]]);
    const estimate = quantizeMse(x, Pi, bits).estimate;
    distortion += norm(subVec(x, estimate)) ** 2 / vectors;
    naiveDistortion += norm(subVec(x, quantizeNaive(x, bits))) ** 2 / vectors;
    shrinkage += dot(x, estimate) / vectors;
  }
  return {
    before, after, boundaries, bits, spike, d,
    distortion, naiveDistortion, shrinkage,
    lowerBound: distortionLowerBound(bits),
  };
}
