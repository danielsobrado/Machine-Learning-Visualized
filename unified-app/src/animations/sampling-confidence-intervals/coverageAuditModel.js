import { inverseNormalCdf, proportionInterval } from './confidenceModel.js';

// Exact coverage audit. Coverage of a binomial interval procedure at true
// rate p is a finite sum over the n+1 possible outcomes, so it is computed
// exactly here -- no simulation, no sampling noise in the audit itself.
// The simulated laboratory above can only estimate these numbers, with a
// Monte Carlo error of its own.

function logGamma(value) {
  // Lanczos approximation.
  const coefficients = [
    0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.507343278686905,
    -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ];
  if (value < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * value)) - logGamma(1 - value);
  }
  const shifted = value - 1;
  let sum = coefficients[0];
  for (let index = 1; index < coefficients.length; index += 1) {
    sum += coefficients[index] / (shifted + index);
  }
  const t = shifted + coefficients.length - 1.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

function betaContinuedFraction(a, b, x) {
  const maxIterations = 300;
  const epsilon = 3e-14;
  const tiny = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let result = d;
  for (let m = 1; m <= maxIterations; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    result *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    result *= delta;
    if (Math.abs(delta - 1) < epsilon) break;
  }
  return result;
}

export function regularizedIncompleteBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b)
    + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (front * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

export function betaQuantile(probability, a, b) {
  let low = 0;
  let high = 1;
  for (let step = 0; step < 90; step += 1) {
    const mid = (low + high) / 2;
    if (regularizedIncompleteBeta(mid, a, b) < probability) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export function binomialPmf(successes, sampleSize, rate) {
  if (rate === 0) return successes === 0 ? 1 : 0;
  if (rate === 1) return successes === sampleSize ? 1 : 0;
  const logPmf = logGamma(sampleSize + 1) - logGamma(successes + 1)
    - logGamma(sampleSize - successes + 1)
    + successes * Math.log(rate) + (sampleSize - successes) * Math.log(1 - rate);
  return Math.exp(logPmf);
}

// Clopper-Pearson: invert the exact binomial test. Coverage is at least
// nominal for every p by construction; the price is width.
export function clopperPearsonInterval(successes, sampleSize, confidence = 95) {
  const alpha = 1 - confidence / 100;
  const low = successes === 0
    ? 0
    : betaQuantile(alpha / 2, successes, sampleSize - successes + 1);
  const high = successes === sampleSize
    ? 1
    : betaQuantile(1 - alpha / 2, successes + 1, sampleSize - successes);
  return { low, high, width: high - low };
}

// Percentile bootstrap for a proportion, computed exactly: resamples from
// the observed sample are Binomial(n, pHat), so the bootstrap interval is
// two quantiles of that distribution. At pHat = 0 it collapses to [0, 0],
// exactly like Wald.
export function bootstrapPercentileInterval(successes, sampleSize, confidence = 95) {
  const pHat = successes / sampleSize;
  const alpha = 1 - confidence / 100;
  let cumulative = 0;
  let low = null;
  let high = null;
  for (let count = 0; count <= sampleSize; count += 1) {
    cumulative += binomialPmf(count, sampleSize, pHat);
    if (low === null && cumulative >= alpha / 2) low = count / sampleSize;
    if (high === null && cumulative >= 1 - alpha / 2) high = count / sampleSize;
  }
  return { low: low ?? 1, high: high ?? 1, width: (high ?? 1) - (low ?? 1) };
}

export const AUDIT_METHODS = ['wald', 'wilson', 'clopper-pearson', 'bootstrap'];

function intervalFor(method, successes, sampleSize, confidence) {
  if (method === 'clopper-pearson') return clopperPearsonInterval(successes, sampleSize, confidence);
  if (method === 'bootstrap') return bootstrapPercentileInterval(successes, sampleSize, confidence);
  return proportionInterval(successes, sampleSize, confidence, method);
}

export function exactCoverage(method, trueRate, sampleSize, confidence = 95) {
  let coverage = 0;
  let expectedWidth = 0;
  let collapsed = 0;
  for (let successes = 0; successes <= sampleSize; successes += 1) {
    const probability = binomialPmf(successes, sampleSize, trueRate);
    if (probability === 0) continue;
    const interval = intervalFor(method, successes, sampleSize, confidence);
    if (interval.low <= trueRate && trueRate <= interval.high) coverage += probability;
    expectedWidth += probability * interval.width;
    if (interval.width === 0) collapsed += probability;
  }
  return { coverage, expectedWidth, collapsedProbability: collapsed };
}

// Worst exact coverage over a grid of true rates. Intervals per outcome are
// built once, so the sweep is cheap.
export function minimumCoverage(method, sampleSize, confidence = 95) {
  const intervals = Array.from(
    { length: sampleSize + 1 },
    (_, successes) => intervalFor(method, successes, sampleSize, confidence),
  );
  let minimum = { coverage: 1, trueRate: 0 };
  for (let grid = 1; grid < 1000; grid += 1) {
    const trueRate = grid / 1000;
    let coverage = 0;
    for (let successes = 0; successes <= sampleSize; successes += 1) {
      const interval = intervals[successes];
      if (interval.low <= trueRate && trueRate <= interval.high) {
        coverage += binomialPmf(successes, sampleSize, trueRate);
      }
    }
    if (coverage < minimum.coverage) minimum = { coverage, trueRate };
  }
  return minimum;
}

// Coverage conditional on the observed interval being in the narrower half
// of outcomes (by probability mass). A narrow Wald interval is not good
// news: it usually means pHat landed near a boundary, where Wald misses.
export function conditionalWidthCoverage(method, trueRate, sampleSize, confidence = 95) {
  const rows = [];
  for (let successes = 0; successes <= sampleSize; successes += 1) {
    const interval = intervalFor(method, successes, sampleSize, confidence);
    rows.push({
      probability: binomialPmf(successes, sampleSize, trueRate),
      width: interval.width,
      captures: interval.low <= trueRate && trueRate <= interval.high,
    });
  }
  rows.sort((left, right) => left.width - right.width);
  let mass = 0;
  const narrow = [];
  for (const row of rows) {
    if (mass >= 0.5) break;
    narrow.push(row);
    mass += row.probability;
  }
  const wide = rows.slice(narrow.length);
  const conditional = (group) => {
    const total = group.reduce((sum, row) => sum + row.probability, 0);
    const covered = group.reduce((sum, row) => sum + (row.captures ? row.probability : 0), 0);
    return total > 0 ? covered / total : null;
  };
  return { narrow: conditional(narrow), wide: conditional(wide) };
}

// Using z = 1.96 with an estimated sigma: for normal data the pivot is
// t with n-1 degrees of freedom, so exact coverage is P(|T| <= z).
export function studentTCdf(value, degreesOfFreedom) {
  const x = degreesOfFreedom / (degreesOfFreedom + value * value);
  const tail = 0.5 * regularizedIncompleteBeta(x, degreesOfFreedom / 2, 0.5);
  return value >= 0 ? 1 - tail : tail;
}

export function zWithEstimatedSigmaCoverage(sampleSize, confidence = 95) {
  const z = inverseNormalCdf(0.5 + confidence / 200);
  return 2 * studentTCdf(z, sampleSize - 1) - 1;
}

export function studentTCritical(sampleSize, confidence = 95) {
  const target = 0.5 + confidence / 200;
  let low = 0;
  let high = 100;
  for (let step = 0; step < 90; step += 1) {
    const mid = (low + high) / 2;
    if (studentTCdf(mid, sampleSize - 1) < target) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export function buildCoverageAudit({ trueRatePercent, sampleSize, meanSampleSize }) {
  const trueRate = trueRatePercent / 100;
  const methods = {};
  for (const method of AUDIT_METHODS) {
    methods[method] = {
      ...exactCoverage(method, trueRate, sampleSize),
      minimum: minimumCoverage(method, sampleSize),
    };
  }
  return {
    trueRate,
    methods,
    conditionalWald: conditionalWidthCoverage('wald', trueRate, sampleSize),
    conditionalWilson: conditionalWidthCoverage('wilson', trueRate, sampleSize),
    zCoverage: zWithEstimatedSigmaCoverage(meanSampleSize),
    tCritical: studentTCritical(meanSampleSize),
    zCritical: inverseNormalCdf(0.975),
  };
}
