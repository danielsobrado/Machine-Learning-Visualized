function validateSeries(values, name) {
  if (!Array.isArray(values) || values.length < 2 || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must contain at least two finite values`);
  }
}

function validatePair(x, y) {
  validateSeries(x, 'x');
  validateSeries(y, 'y');
  if (x.length !== y.length) throw new RangeError('x and y must have equal length');
}

export function averageRanks(values) {
  validateSeries(values, 'values');
  const indexed = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = Array(values.length);
  let start = 0;
  while (start < indexed.length) {
    let end = start;
    while (end + 1 < indexed.length && indexed[end + 1].value === indexed[start].value) end += 1;
    const average = ((start + 1) + (end + 1)) / 2;
    for (let index = start; index <= end; index += 1) ranks[indexed[index].index] = average;
    start = end + 1;
  }
  return ranks;
}

export function hasTies(values) {
  validateSeries(values, 'values');
  return new Set(values).size !== values.length;
}

export function pearsonCorrelation(x, y) {
  validatePair(x, y);
  const meanX = x.reduce((sum, value) => sum + value, 0) / x.length;
  const meanY = y.reduce((sum, value) => sum + value, 0) / y.length;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (let index = 0; index < x.length; index += 1) {
    const dx = x[index] - meanX;
    const dy = y[index] - meanY;
    covariance += dx * dy;
    varianceX += dx ** 2;
    varianceY += dy ** 2;
  }
  if (varianceX === 0 || varianceY === 0) return null;
  return covariance / Math.sqrt(varianceX * varianceY);
}

export function spearmanCorrelation(x, y) {
  validatePair(x, y);
  return pearsonCorrelation(averageRanks(x), averageRanks(y));
}

export function noTiesShortcut(x, y) {
  validatePair(x, y);
  if (hasTies(x) || hasTies(y)) return null;
  const rankX = averageRanks(x);
  const rankY = averageRanks(y);
  const sumD2 = rankX.reduce((sum, value, index) => sum + (value - rankY[index]) ** 2, 0);
  const n = x.length;
  return 1 - (6 * sumD2) / (n * (n ** 2 - 1));
}

export function rankRows(x, y) {
  validatePair(x, y);
  const rankX = averageRanks(x);
  const rankY = averageRanks(y);
  return x.map((value, index) => {
    const d = rankX[index] - rankY[index];
    return { index, x: value, y: y[index], rankX: rankX[index], rankY: rankY[index], d, d2: d ** 2 };
  });
}

export function strictlyIncreasingTransform(values) {
  validateSeries(values, 'values');
  return values.map((value) => Math.exp(value / 10));
}

export function buildSpearmanLab({ x, y, outlierMultiplier = 1 }) {
  validatePair(x, y);
  if (!Number.isFinite(outlierMultiplier) || outlierMultiplier <= 0) throw new RangeError('outlierMultiplier must be positive');
  const adjustedY = [...y];
  if (outlierMultiplier !== 1) adjustedY[adjustedY.length - 1] *= outlierMultiplier;
  const rows = rankRows(x, adjustedY);
  const pearson = pearsonCorrelation(x, adjustedY);
  const spearman = spearmanCorrelation(x, adjustedY);
  const transformedX = strictlyIncreasingTransform(x);
  const transformedSpearman = spearmanCorrelation(transformedX, adjustedY);
  const shortcut = noTiesShortcut(x, adjustedY);

  return {
    x,
    y: adjustedY,
    rows,
    pearson,
    spearman,
    shortcut,
    hasTies: hasTies(x) || hasTies(adjustedY),
    transformedX,
    transformedSpearman,
    sumD2: rows.reduce((sum, row) => sum + row.d2, 0),
  };
}

// --- Kendall tau-b: concordant vs discordant pairs, tie-corrected ---
export function kendallTauB(x, y) {
  validatePair(x, y);
  let concordant = 0;
  let discordant = 0;
  let tiesXOnly = 0;
  let tiesYOnly = 0;
  for (let i = 0; i < x.length; i += 1) {
    for (let j = i + 1; j < x.length; j += 1) {
      const dx = Math.sign(x[i] - x[j]);
      const dy = Math.sign(y[i] - y[j]);
      if (dx === 0 && dy === 0) continue;
      if (dx === 0) tiesXOnly += 1;
      else if (dy === 0) tiesYOnly += 1;
      else if (dx * dy > 0) concordant += 1;
      else discordant += 1;
    }
  }
  const pairs = (x.length * (x.length - 1)) / 2;
  const denom = Math.sqrt((pairs - tiesXOnly) * (pairs - tiesYOnly));
  return {
    tau: denom === 0 ? null : (concordant - discordant) / denom,
    concordant,
    discordant,
    tiesXOnly,
    tiesYOnly,
    pairs,
  };
}

// The d2 shortcut evaluated even when ties make it invalid, so the page can
// show the size of the error instead of only refusing.
export function naiveShortcutValue(x, y) {
  validatePair(x, y);
  const rankX = averageRanks(x);
  const rankY = averageRanks(y);
  const sumD2 = rankX.reduce((sum, value, index) => sum + (value - rankY[index]) ** 2, 0);
  const n = x.length;
  return 1 - (6 * sumD2) / (n * (n ** 2 - 1));
}

export const TRANSFORMS = {
  none: { label: 'none', apply: (v) => v, increasing: true },
  cube: { label: 'x³', apply: (v) => v ** 3, increasing: true },
  exp: { label: 'exp(x/3)', apply: (v) => Math.exp(v / 3), increasing: true },
  negate: { label: '−x (decreasing)', apply: (v) => -v, increasing: false },
};

export function applyTransform(values, kind) {
  validateSeries(values, 'values');
  const transform = TRANSFORMS[kind];
  if (!transform) throw new RangeError(`unknown transform ${kind}`);
  return values.map(transform.apply);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// Seeded generated data: shape linear / curved (exp) / u, Gaussian noise.
export function generateData({ n = 24, noise = 0.6, shape = 'curved', seed = 7 } = {}) {
  if (!Number.isInteger(n) || n < 4 || n > 200) throw new RangeError('n must be an integer in [4, 200]');
  if (!Number.isFinite(noise) || noise < 0) throw new RangeError('noise must be non-negative');
  const rng = mulberry32(seed);
  const x = [];
  const y = [];
  for (let i = 0; i < n; i += 1) {
    const xi = -2 + (4 * i) / (n - 1) + 0.15 * gaussian(rng);
    let base;
    if (shape === 'linear') base = xi;
    else if (shape === 'curved') base = Math.exp(xi);
    else if (shape === 'u') base = xi * xi;
    else throw new RangeError(`unknown shape ${shape}`);
    x.push(xi);
    y.push(base + noise * gaussian(rng));
  }
  return { x, y };
}

// Permutation null: shuffle Y against fixed X. Under independence with no
// ties Var(rho) = 1/(n-1) exactly; the simulation needs no such assumption.
export function permutationTest(x, y, { shuffles = 2000, seed = 11 } = {}) {
  validatePair(x, y);
  const observed = spearmanCorrelation(x, y);
  if (observed === null) return { observed, pValue: null, nullSd: null, exactNullSd: null, shuffles };
  const rng = mulberry32(seed);
  const shuffled = [...y];
  let extreme = 0;
  let sumSq = 0;
  for (let s = 0; s < shuffles; s += 1) {
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const rho = spearmanCorrelation(x, shuffled);
    sumSq += rho * rho;
    if (Math.abs(rho) >= Math.abs(observed)) extreme += 1;
  }
  return {
    observed,
    pValue: (extreme + 1) / (shuffles + 1),
    nullSd: Math.sqrt(sumSq / shuffles),
    exactNullSd: 1 / Math.sqrt(x.length - 1),
    shuffles,
  };
}

// Robustness limit: a perfect line plus ONE discordant point at the extreme
// rank (largest x, smallest y). Magnitude cannot move rho further; the rank
// position alone does the damage, and small n suffers most.
export function discordantPointSweep(ns = [5, 8, 12, 20, 50]) {
  return ns.map((n) => {
    const x = Array.from({ length: n }, (_, i) => i + 1);
    const y = [...x];
    return {
      n,
      rhoWithPoint: spearmanCorrelation([...x, n + 1], [...y, 0]),
      pearsonHugeMagnitude: pearsonCorrelation([...x, n + 1], [...y, -1000]),
    };
  });
}

// Population grade correlation for a bivariate normal (Gaussian copula):
// Spearman and Kendall are deterministic functions of Pearson r there.
export function gaussianCopulaRelations(r) {
  if (!Number.isFinite(r) || r < -1 || r > 1) throw new RangeError('r must be in [-1, 1]');
  return {
    pearson: r,
    spearman: (6 / Math.PI) * Math.asin(r / 2),
    kendall: (2 / Math.PI) * Math.asin(r),
  };
}
