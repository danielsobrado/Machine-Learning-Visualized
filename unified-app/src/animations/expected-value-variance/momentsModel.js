function validateDistribution(outcomes, probabilities) {
  if (!Array.isArray(outcomes) || !Array.isArray(probabilities) || outcomes.length === 0 || outcomes.length !== probabilities.length) {
    throw new TypeError('outcomes and probabilities must be non-empty arrays of equal length');
  }
  const total = probabilities.reduce((sum, value) => sum + value, 0);
  if (probabilities.some((value) => !Number.isFinite(value) || value < 0) || Math.abs(total - 1) > 1e-9) {
    throw new RangeError('probabilities must be non-negative and sum to one');
  }
}

export function exactMoments(outcomes, probabilities) {
  validateDistribution(outcomes, probabilities);
  const mean = outcomes.reduce((sum, value, index) => sum + value * probabilities[index], 0);
  const secondMoment = outcomes.reduce((sum, value, index) => sum + value ** 2 * probabilities[index], 0);
  const variance = Math.max(0, secondMoment - mean ** 2);
  return { mean, secondMoment, variance, standardDeviation: Math.sqrt(variance) };
}

export function affineDistribution(outcomes, scale, shift) {
  if (!Number.isFinite(scale) || !Number.isFinite(shift)) throw new TypeError('scale and shift must be finite');
  return outcomes.map((value) => scale * value + shift);
}

export function probabilityAtOrBelow(outcomes, probabilities, threshold) {
  validateDistribution(outcomes, probabilities);
  return outcomes.reduce((sum, value, index) => sum + (value <= threshold ? probabilities[index] : 0), 0);
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function sampleCategorical(outcomes, probabilities, random) {
  const draw = random();
  let cumulative = 0;
  for (let index = 0; index < outcomes.length; index += 1) {
    cumulative += probabilities[index];
    if (draw <= cumulative || index === outcomes.length - 1) return outcomes[index];
  }
  return outcomes[outcomes.length - 1];
}

export function simulateMoments(outcomes, probabilities, sampleSize, seed) {
  validateDistribution(outcomes, probabilities);
  if (!Number.isInteger(sampleSize) || sampleSize <= 0) throw new RangeError('sampleSize must be positive');
  const random = mulberry32(seed);
  const values = [];
  const runningMean = [];
  let sum = 0;
  for (let index = 0; index < sampleSize; index += 1) {
    const value = sampleCategorical(outcomes, probabilities, random);
    values.push(value);
    sum += value;
    if (index < 25 || (index + 1) % Math.max(1, Math.floor(sampleSize / 40)) === 0 || index === sampleSize - 1) {
      runningMean.push({ n: index + 1, mean: sum / (index + 1) });
    }
  }
  const mean = sum / sampleSize;
  const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / sampleSize;
  return { values, mean, variance, runningMean };
}

export function independentAverageMoments(moments, copies) {
  if (!Number.isInteger(copies) || copies <= 0) throw new RangeError('copies must be positive');
  return {
    mean: moments.mean,
    variance: moments.variance / copies,
    standardDeviation: moments.standardDeviation / Math.sqrt(copies),
  };
}

export function buildMomentsLab({ preset, scale, shift, independentCopies, lossThreshold, sampleSize, seed }) {
  const baseMoments = exactMoments(preset.outcomes, preset.probabilities);
  const transformedOutcomes = affineDistribution(preset.outcomes, scale, shift);
  const moments = exactMoments(transformedOutcomes, preset.probabilities);
  const simulation = simulateMoments(transformedOutcomes, preset.probabilities, sampleSize, seed);
  const average = independentAverageMoments(moments, independentCopies);
  const downsideProbability = probabilityAtOrBelow(transformedOutcomes, preset.probabilities, lossThreshold);
  const meanIsPossibleOutcome = transformedOutcomes.some((value) => Math.abs(value - moments.mean) < 1e-10);

  return {
    baseMoments,
    transformedOutcomes,
    moments,
    simulation,
    average,
    downsideProbability,
    meanIsPossibleOutcome,
    affineIdentity: {
      expected: scale * baseMoments.mean + shift,
      variance: scale ** 2 * baseMoments.variance,
    },
  };
}

// --- Extended labs: dependence, Jensen, decomposition, estimators, tails ---

export function discreteMedian(outcomes, probabilities) {
  validateDistribution(outcomes, probabilities);
  const pairs = outcomes.map((value, i) => [value, probabilities[i]]).sort((a, b) => a[0] - b[0]);
  let cumulative = 0;
  for (const [value, p] of pairs) { cumulative += p; if (cumulative >= 0.5) return value; }
  return pairs[pairs.length - 1][0];
}

export function correlatedAverageMoments(moments, copies, rho) {
  if (!Number.isInteger(copies) || copies <= 0) throw new RangeError('copies must be positive');
  if (!(rho >= -1 / Math.max(1, copies - 1) - 1e-12 && rho <= 1)) throw new RangeError('rho out of range for equicorrelated copies');
  const factor = (1 + (copies - 1) * rho) / copies;
  const variance = moments.variance * factor;
  return { mean: moments.mean, variance, standardDeviation: Math.sqrt(Math.max(0, variance)), effectiveCopies: factor > 0 ? 1 / factor : Infinity };
}

export const TRANSFORMS = {
  square: { label: 'g(x) = x²', convex: true, apply: (x) => x ** 2 },
  exp: { label: 'g(x) = exp(x/10)', convex: true, apply: (x) => Math.exp(x / 10) },
  abs: { label: 'g(x) = |x|', convex: true, apply: (x) => Math.abs(x) },
  sqrt: { label: 'g(x) = √(x+25)', convex: false, apply: (x) => Math.sqrt(x + 25) },
  log: { label: 'g(x) = ln(x+25)', convex: false, apply: (x) => Math.log(x + 25) },
};

export function jensenLab(outcomes, probabilities, transformId) {
  const t = TRANSFORMS[transformId];
  if (!t) throw new RangeError('unknown transform');
  const { mean } = exactMoments(outcomes, probabilities);
  const expectedOfG = outcomes.reduce((s, x, i) => s + t.apply(x) * probabilities[i], 0);
  const gOfExpected = t.apply(mean);
  return { label: t.label, convex: t.convex, mean, expectedOfG, gOfExpected, gap: expectedOfG - gOfExpected };
}

export function lawOfTotalVariance(groups) {
  // groups: [{weight, mean, variance}]
  const totalWeight = groups.reduce((s, g) => s + g.weight, 0);
  if (Math.abs(totalWeight - 1) > 1e-9) throw new RangeError('weights must sum to one');
  const mean = groups.reduce((s, g) => s + g.weight * g.mean, 0);
  const within = groups.reduce((s, g) => s + g.weight * g.variance, 0);
  const between = groups.reduce((s, g) => s + g.weight * (g.mean - mean) ** 2, 0);
  return { mean, within, between, total: within + between };
}

export function estimatorLab(outcomes, probabilities, n, reps, seed) {
  const truth = exactMoments(outcomes, probabilities);
  if (!Number.isInteger(n) || n < 2) throw new RangeError('n must be at least 2');
  const random = mulberry32(seed);
  let sumBiased = 0; let sumUnbiased = 0; let sumMean = 0;
  for (let r = 0; r < reps; r += 1) {
    const sample = Array.from({ length: n }, () => sampleCategorical(outcomes, probabilities, random));
    const m = sample.reduce((s, v) => s + v, 0) / n;
    const ss = sample.reduce((s, v) => s + (v - m) ** 2, 0);
    sumMean += m; sumBiased += ss / n; sumUnbiased += ss / (n - 1);
  }
  return {
    trueVariance: truth.variance,
    meanOfSampleMeans: sumMean / reps,
    biasedAverage: sumBiased / reps,
    unbiasedAverage: sumUnbiased / reps,
    biasedExpectation: truth.variance * (n - 1) / n,
    sampleMeanVariance: truth.variance / n,
  };
}

function normalCdf(z) {
  // Abramowitz-Stegun via erf approximation
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const upper = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * poly;
  return z >= 0 ? 1 - upper : upper;
}

export function tailLab(outcomes, probabilities, k) {
  const { mean, standardDeviation } = exactMoments(outcomes, probabilities);
  const exact = outcomes.reduce((s, x, i) => s + (Math.abs(x - mean) >= k * standardDeviation ? probabilities[i] : 0), 0);
  return { k, exact, chebyshev: Math.min(1, 1 / (k * k)), gaussian: 2 * (1 - normalCdf(k)) };
}

export function paretoMoments(alpha, xm = 1) {
  if (!(alpha > 0)) throw new RangeError('alpha must be positive');
  return {
    alpha,
    mean: alpha > 1 ? alpha * xm / (alpha - 1) : null,
    variance: alpha > 2 ? alpha * xm ** 2 / ((alpha - 1) ** 2 * (alpha - 2)) : null,
    median: xm * 2 ** (1 / alpha),
  };
}

export function heavyTailSample(kind, alpha, n, seed) {
  const random = mulberry32(seed);
  const draw = () => {
    const u = Math.max(1e-12, random());
    if (kind === 'normal') {
      const v = Math.max(1e-12, random());
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
    if (kind === 'lognormal') {
      const v = Math.max(1e-12, random());
      return Math.exp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
    }
    if (kind === 'pareto') return u ** (-1 / alpha);
    if (kind === 'cauchy') return Math.tan(Math.PI * (u - 0.5));
    throw new RangeError('unknown kind');
  };
  const values = []; const running = []; let sum = 0; let maxAbs = 0;
  for (let i = 0; i < n; i += 1) {
    const value = draw(); values.push(value); sum += value; maxAbs = Math.max(maxAbs, Math.abs(value));
    if (i < 20 || (i + 1) % Math.max(1, Math.floor(n / 60)) === 0 || i === n - 1) running.push({ n: i + 1, mean: sum / (i + 1) });
  }
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(n / 2)];
  const totalAbs = values.reduce((s, v) => s + Math.abs(v), 0);
  return { running, finalMean: sum / n, sampleMedian: median, maxShare: maxAbs / totalAbs, maxAbs };
}
