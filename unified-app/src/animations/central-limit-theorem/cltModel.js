// Exact sampling-distribution toy for the CLT / LLN lesson.
//
// Honest scope: three discrete distributions whose sample-mean law is
// computed EXACTLY by convolution (dynamic programming over the sum
// lattice) -- no simulation anywhere in the headline numbers. The
// normal curve is the CLT limit Phi, evaluated with the
// Abramowitz-Stegun 7.1.26 erf approximation (|error| < 1.5e-7,
// disclosed, far below every gap reported). Berry-Esseen uses the
// Shevtsova constant C = 0.4748. The t critical value is computed by
// inverting the exact t CDF (regularised incomplete beta, continued
// fraction) by bisection -- not a table lookup. Cauchy facts are the
// exact stability identity: the mean of n iid Cauchy(0,1) is exactly
// Cauchy(0,1) for every n. The one simulated quantity is a seeded
// running-mean trace (mulberry32, seed an argument), labelled as such
// wherever it is shown. Ground truth (mu, sigma) is known because the
// toy plants it; it is used only in labelled evaluation (coverage,
// KS distance), never inside an interval a learner would compute.

export const BERRY_ESSEEN_C = 0.4748;
export const Z_975 = 1.959963984540054;

export const DISTRIBUTIONS = Object.freeze({
  die: Object.freeze({
    id: 'die', label: 'Fair die (symmetric)',
    values: Object.freeze([1, 2, 3, 4, 5, 6]),
    probs: Object.freeze([1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6]),
  }),
  bernoulli: Object.freeze({
    id: 'bernoulli', label: 'Rare event, p = 0.1 (skewed)',
    values: Object.freeze([0, 1]),
    probs: Object.freeze([0.9, 0.1]),
  }),
  payout: Object.freeze({
    id: 'payout', label: 'Payout 0 / 1 / 10 (very skewed)',
    values: Object.freeze([0, 1, 10]),
    probs: Object.freeze([0.8, 0.15, 0.05]),
  }),
});

function requireDist(id) {
  const dist = DISTRIBUTIONS[id];
  if (!dist) throw new RangeError(`unknown distribution: ${id}`);
  return dist;
}

function requireN(n, max = 400) {
  if (!Number.isInteger(n) || n < 1 || n > max) {
    throw new RangeError(`n must be an integer in [1, ${max}], got ${n}`);
  }
  return n;
}

function requireFinite(x, name) {
  if (!Number.isFinite(x)) throw new RangeError(`${name} must be finite, got ${x}`);
  return x;
}

// Population moments of a planted discrete distribution, exact.
export function moments(id) {
  const { values, probs } = requireDist(id);
  const mean = values.reduce((s, v, i) => s + v * probs[i], 0);
  const variance = values.reduce((s, v, i) => s + probs[i] * (v - mean) ** 2, 0);
  const sd = Math.sqrt(variance);
  const third = values.reduce((s, v, i) => s + probs[i] * (v - mean) ** 3, 0);
  const absThird = values.reduce((s, v, i) => s + probs[i] * Math.abs(v - mean) ** 3, 0);
  return {
    mean, variance, sd,
    skewness: third / sd ** 3,
    absThird,
    // Berry-Esseen ratio rho / sigma^3: the shape factor that prices
    // how slowly the normal approximation arrives.
    beRatio: absThird / sd ** 3,
  };
}

// Exact law of the sample mean by n-fold convolution of the sum.
// Returns atoms {mean, prob} sorted, probabilities summing to 1.
export function meanDistribution(id, n) {
  requireN(n);
  const { values, probs } = requireDist(id);
  let sums = new Map([[0, 1]]);
  for (let step = 0; step < n; step += 1) {
    const next = new Map();
    for (const [sum, p] of sums) {
      for (let i = 0; i < values.length; i += 1) {
        const key = sum + values[i];
        next.set(key, (next.get(key) ?? 0) + p * probs[i]);
      }
    }
    sums = next;
  }
  return [...sums.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([sum, prob]) => ({ mean: sum / n, prob }));
}

// Standard normal CDF via Abramowitz-Stegun 7.1.26 (|eps| < 1.5e-7).
export function normalCdf(z) {
  requireFinite(z, 'z');
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741
    + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

export function normalPdf(z) {
  requireFinite(z, 'z');
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
}

// Kolmogorov distance between the exact standardised mean law and
// Phi, checking both sides of every atom (the CDF jumps there).
export function ksDistance(id, n) {
  requireN(n);
  const { mean, sd } = moments(id);
  const se = sd / Math.sqrt(n);
  let cdf = 0;
  let ks = 0;
  for (const atom of meanDistribution(id, n)) {
    const phi = normalCdf((atom.mean - mean) / se);
    ks = Math.max(ks, Math.abs(cdf - phi));
    cdf += atom.prob;
    ks = Math.max(ks, Math.abs(cdf - phi));
  }
  return ks;
}

export function berryEsseenBound(id, n) {
  requireN(n);
  return (BERRY_ESSEEN_C * moments(id).beRatio) / Math.sqrt(n);
}

// LLN, priced exactly: P(|mean - mu| > epsilon) from the convolution,
// beside the Chebyshev bound sigma^2 / (n epsilon^2). The bound is
// returned raw; `vacuous` flags bound >= 1 instead of silently
// capping it at 1.
export function llnTail(id, n, epsilon) {
  requireN(n);
  requireFinite(epsilon, 'epsilon');
  if (epsilon <= 0) throw new RangeError(`epsilon must be positive, got ${epsilon}`);
  const { mean, variance } = moments(id);
  const exact = meanDistribution(id, n)
    .filter((atom) => Math.abs(atom.mean - mean) > epsilon)
    .reduce((s, atom) => s + atom.prob, 0);
  const chebyshev = variance / (n * epsilon * epsilon);
  return { exact, chebyshev, vacuous: chebyshev >= 1 };
}

// Exact coverage of the nominal-95% z interval that uses the TRUE
// sigma (labelled evaluation only): the CLT claim in its purest form.
export function knownSigmaCoverage(id, n) {
  requireN(n);
  const { mean, sd } = moments(id);
  const half = (Z_975 * sd) / Math.sqrt(n);
  return meanDistribution(id, n)
    .filter((atom) => Math.abs(atom.mean - mean) <= half)
    .reduce((s, atom) => s + atom.prob, 0);
}

// --- Student t critical value, exact CDF inverted by bisection. ---
function logGamma(x) {
  // Lanczos, g = 7.
  const c = [0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.507343278686905,
    -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const y = x - 1;
  let a = c[0];
  for (let i = 1; i < c.length; i += 1) a += c[i] / (y + i);
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

function incompleteBetaCf(a, b, x) {
  const MAXIT = 200; const EPS = 3e-14; const FPMIN = 1e-300;
  const qab = a + b; const qap = a + 1; const qam = a - 1;
  let c = 1; let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d; let h = d;
  for (let m = 1; m <= MAXIT; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularisedBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b)
    + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * incompleteBetaCf(a, b, x)) / a;
  return 1 - (bt * incompleteBetaCf(b, a, 1 - x)) / b;
}

export function tCdf(t, df) {
  requireFinite(t, 't');
  if (!Number.isInteger(df) || df < 1) throw new RangeError(`df must be a positive integer, got ${df}`);
  const x = df / (df + t * t);
  const ib = regularisedBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
}

export function tCritical(df, level = 0.95) {
  if (!Number.isInteger(df) || df < 1) throw new RangeError(`df must be a positive integer, got ${df}`);
  if (!(level > 0 && level < 1)) throw new RangeError(`level must be in (0, 1), got ${level}`);
  const target = 0.5 + level / 2;
  let lo = 0; let hi = 100;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// Exact coverage of the nominal-95% t interval (mean +- t * s/sqrt(n),
// s the sample sd) by enumerating every composition of counts over
// the support with its multinomial probability. Support <= 3 here,
// so compositions stay small; n is capped at 60 and throws beyond it
// rather than silently switching to simulation. Misses are split by
// direction: interval entirely below mu, or entirely above.
export function tIntervalCoverage(id, n) {
  requireN(n, 60);
  if (n < 2) throw new RangeError(`t interval needs n >= 2, got ${n}`);
  const { values, probs } = requireDist(id);
  const { mean: mu } = moments(id);
  const crit = tCritical(n - 1);
  const k = values.length;
  const counts = new Array(k).fill(0);
  const logFact = [0];
  for (let i = 1; i <= n; i += 1) logFact.push(logFact[i - 1] + Math.log(i));
  let coverage = 0; let missBelow = 0; let missAbove = 0; let zeroVariance = 0;
  const visit = () => {
    let logP = logFact[n];
    for (let i = 0; i < k; i += 1) logP += counts[i] * Math.log(probs[i]) - logFact[counts[i]];
    const p = Math.exp(logP);
    const mean = counts.reduce((s, c, i) => s + c * values[i], 0) / n;
    const ss = counts.reduce((s, c, i) => s + c * (values[i] - mean) ** 2, 0);
    if (ss === 0) zeroVariance += p;
    const half = crit * Math.sqrt(ss / (n - 1) / n);
    if (mean - half <= mu && mu <= mean + half) coverage += p;
    else if (mean + half < mu) missBelow += p;
    else missAbove += p;
  };
  const rec = (i, remaining) => {
    if (i === k - 1) { counts[i] = remaining; visit(); return; }
    for (let c = 0; c <= remaining; c += 1) { counts[i] = c; rec(i + 1, remaining - c); }
  };
  rec(0, n);
  return { coverage, missBelow, missAbove, zeroVariance, critical: crit };
}

// --- Dependence: variance of the mean when independence fails. ---
// Equicorrelated: every pair has correlation rho.
// Var(mean) = sigma^2/n * [1 + (n-1) rho]; effective sample size is
// the independent n that would give the same variance.
export function equicorrelatedMean(sigma, n, rho) {
  requireFinite(sigma, 'sigma');
  if (sigma <= 0) throw new RangeError(`sigma must be positive, got ${sigma}`);
  requireN(n, 100000);
  requireFinite(rho, 'rho');
  if (rho < 0 || rho >= 1) throw new RangeError(`rho must be in [0, 1), got ${rho}`);
  const varianceFactor = 1 + (n - 1) * rho;
  const variance = (sigma * sigma * varianceFactor) / n;
  return {
    variance,
    se: Math.sqrt(variance),
    varianceFactor,
    seInflation: Math.sqrt(varianceFactor),
    effectiveN: n / varianceFactor,
    // As n -> infinity the variance floors at rho * sigma^2: more of
    // the same correlated data cannot average the shared part away.
    varianceFloor: rho * sigma * sigma,
  };
}

// AR(1) with lag-1 correlation rho, exact finite-n variance factor.
export function ar1Mean(sigma, n, rho) {
  requireFinite(sigma, 'sigma');
  if (sigma <= 0) throw new RangeError(`sigma must be positive, got ${sigma}`);
  requireN(n, 100000);
  requireFinite(rho, 'rho');
  if (rho < 0 || rho >= 1) throw new RangeError(`rho must be in [0, 1), got ${rho}`);
  let pairSum = 0;
  for (let lag = 1; lag < n; lag += 1) pairSum += (n - lag) * rho ** lag;
  const varianceFactor = (n + 2 * pairSum) / n;
  const variance = (sigma * sigma * varianceFactor) / n;
  return {
    variance,
    se: Math.sqrt(variance),
    varianceFactor,
    seInflation: Math.sqrt(varianceFactor),
    effectiveN: n / varianceFactor,
    asymptoticFactor: (1 + rho) / (1 - rho),
  };
}

// --- Cauchy: no mean, no variance, no concentration. Exact facts. ---
export function cauchyMeanFacts(n) {
  requireN(n, 1000000);
  // Mean of n iid Cauchy(0,1) is exactly Cauchy(0,1) (stability), so
  // none of these move with n. P(|mean| > 1) = 1 - (2/pi) atan(1).
  return {
    n,
    pAbsGreaterThan1: 1 - (2 / Math.PI) * Math.atan(1),
    medianAbs: 1,
    iqr: 2,
    meanExists: false,
    varianceExists: false,
  };
}

export function cauchyPdf(x) {
  requireFinite(x, 'x');
  return 1 / (Math.PI * (1 + x * x));
}

// Pareto with tail index alpha: mean exists iff alpha > 1, variance
// iff alpha > 2. For 1 < alpha < 2 the LLN holds but fluctuations of
// the mean scale as n^(1/alpha - 1), slower than 1/sqrt(n), and the
// limit is a stable law, not the normal.
export function paretoFacts(alpha) {
  requireFinite(alpha, 'alpha');
  if (alpha <= 0) throw new RangeError(`alpha must be positive, got ${alpha}`);
  return {
    alpha,
    meanExists: alpha > 1,
    varianceExists: alpha > 2,
    // Fluctuation scale of the mean is n^exponent (for alpha >= 2 the
    // CLT exponent -1/2 takes over; reported separately, not blended).
    fluctuationExponent: alpha < 2 ? 1 / alpha - 1 : -0.5,
    normalLimit: alpha > 2,
  };
}

// Seeded running-mean trace: the one simulated object, for watching a
// single path. mulberry32; the seed is an argument, never ambient.
export function createRandom(seed) {
  if (!Number.isInteger(seed)) throw new RangeError(`seed must be an integer, got ${seed}`);
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runningMeanTrace(kind, steps, seed) {
  requireN(steps, 100000);
  const random = createRandom(seed);
  const draw = kind === 'cauchy'
    ? () => Math.tan(Math.PI * (random() - 0.5))
    : () => {
      const { values, probs } = requireDist(kind);
      const u = random();
      let acc = 0;
      for (let i = 0; i < values.length; i += 1) {
        acc += probs[i];
        if (u < acc) return values[i];
      }
      return values[values.length - 1];
    };
  const trace = [];
  let sum = 0;
  for (let i = 1; i <= steps; i += 1) {
    sum += draw();
    trace.push(sum / i);
  }
  return trace;
}

// Sample-size design under equicorrelation: smallest n whose
// 95% half-width 1.96 * SE(mean) fits the margin, or infeasible when
// the correlation floor rho*sigma^2 already busts the budget.
export function planSampleSize(sigma, margin, rho = 0) {
  requireFinite(sigma, 'sigma');
  requireFinite(margin, 'margin');
  requireFinite(rho, 'rho');
  if (sigma <= 0) throw new RangeError(`sigma must be positive, got ${sigma}`);
  if (margin <= 0) throw new RangeError(`margin must be positive, got ${margin}`);
  if (rho < 0 || rho >= 1) throw new RangeError(`rho must be in [0, 1), got ${rho}`);
  const targetVariance = (margin / Z_975) ** 2;
  const floor = rho * sigma * sigma;
  if (floor >= targetVariance) return { feasible: false, n: null, varianceFloor: floor, targetVariance };
  // Var(mean) = sigma^2 [rho + (1-rho)/n] <= target
  const n = Math.ceil(((1 - rho) * sigma * sigma) / (targetVariance - floor));
  return { feasible: true, n: Math.max(1, n), varianceFloor: floor, targetVariance };
}

export function buildCltLab() {
  const ids = Object.keys(DISTRIBUTIONS);
  const perDist = Object.fromEntries(ids.map((id) => [id, {
    moments: moments(id),
    ks: Object.fromEntries([1, 5, 10, 30, 100].map((n) => [n, ksDistance(id, n)])),
    berryEsseen: Object.fromEntries([1, 5, 10, 30, 100].map((n) => [n, berryEsseenBound(id, n)])),
    knownSigmaCoverage: Object.fromEntries([5, 10, 30, 100].map((n) => [n, knownSigmaCoverage(id, n)])),
    tCoverage: Object.fromEntries([5, 10, 30, 50].map((n) => [n, tIntervalCoverage(id, n)])),
    lln: Object.fromEntries([10, 30, 100].map((n) => [n, llnTail(id, n, 0.5)])),
  }]));
  return {
    perDist,
    cauchy: cauchyMeanFacts(1000),
    pareto15: paretoFacts(1.5),
    equicorr: equicorrelatedMean(1, 100, 0.1),
    equicorr30: equicorrelatedMean(1, 30, 0.1),
    ar1: ar1Mean(1, 100, 0.9),
    ar1Half: ar1Mean(1, 100, 0.5),
  };
}
