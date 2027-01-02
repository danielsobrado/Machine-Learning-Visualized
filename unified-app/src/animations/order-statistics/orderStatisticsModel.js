// Exact order-statistics toy. Conventions disclosed: X_(1) <= ... <= X_(n)
// are the sorted values of n iid draws; ranks are 1-based. The exact toy is
// Uniform(0,1), where X_(k) ~ Beta(k, n+1-k) and the n+1 spacings (including
// both edges) are Dirichlet(1,...,1). General continuous laws enter only
// through F and f. No silent caps or fallbacks: invalid inputs, a zero
// density where a quantile variance needs 1/f, and a conformal rank beyond
// the sample all throw RangeError. Approximations return their measured
// error against the exact value beside the approximate value.
export const SHIPPED = Object.freeze({
  n: 9, k: 5, seed: 67, tankN: 1000, tankSample: 10, quantileN: 100, quantileP: 0.5,
});

function check(cond, msg) { if (!cond) throw new RangeError(msg); }
function finite(x, name) { check(Number.isFinite(x), `${name} must be finite`); }
function posInt(n, name) { check(Number.isInteger(n) && n > 0, `${name} must be a positive integer`); }
function rank(n, k) {
  posInt(n, 'n'); posInt(k, 'k');
  check(k <= n, `rank k=${k} exceeds sample size n=${n}`);
}
function unit(x, name, open = false) {
  finite(x, name);
  check(open ? (x > 0 && x < 1) : (x >= 0 && x <= 1),
    `${name} must be in ${open ? '(0,1)' : '[0,1]'}`);
}
function logFactorial(m) {
  let s = 0;
  for (let i = 2; i <= m; i += 1) s += Math.log(i);
  return s;
}
// Binomial pmf by recurrence from P(0); exact enough for the toy sizes here
// and never forms a factorial that can overflow.
export function binomialPmf(n, p, j) {
  posInt(n, 'n'); unit(p, 'p');
  check(Number.isInteger(j) && j >= 0 && j <= n, 'j must be an integer in [0,n]');
  if (p === 0) return j === 0 ? 1 : 0;
  if (p === 1) return j === n ? 1 : 0;
  let term = (1 - p) ** n;
  for (let i = 1; i <= j; i += 1) term *= ((n - i + 1) / i) * (p / (1 - p));
  return term;
}
export function binomialTail(n, p, atLeast) {
  posInt(n, 'n'); unit(p, 'p');
  check(Number.isInteger(atLeast) && atLeast >= 0 && atLeast <= n + 1,
    'atLeast must be an integer in [0,n+1]');
  let s = 0;
  for (let j = atLeast; j <= n; j += 1) s += binomialPmf(n, p, j);
  return s;
}

// Uniform(0,1): X_(k) ~ Beta(k, n+1-k).
export function uniformOrderMean(n, k) { rank(n, k); return k / (n + 1); }
export function uniformOrderVariance(n, k) {
  rank(n, k);
  return (k * (n + 1 - k)) / ((n + 1) ** 2 * (n + 2));
}
export function uniformOrderPdf(n, k, x) {
  rank(n, k); unit(x, 'x');
  const logNorm = logFactorial(n) - logFactorial(k - 1) - logFactorial(n - k);
  // Endpoint limits: density is 0 unless the Beta shape on that side is 1.
  if (x === 0) return k === 1 ? Math.exp(logNorm) : 0;
  if (x === 1) return k === n ? Math.exp(logNorm) : 0;
  return Math.exp(logNorm + (k - 1) * Math.log(x) + (n - k) * Math.log(1 - x));
}
// CDF via the Beta-binomial identity: P(X_(k) <= x) = P(Bin(n,x) >= k).
export function uniformOrderCdf(n, k, x) {
  rank(n, k); unit(x, 'x');
  return binomialTail(n, x, k);
}
// Spacings S_0 = X_(1), S_i = X_(i+1)-X_(i), S_n = 1-X_(n):
// Dirichlet(1,...,1), exchangeable, each marginally Beta(1,n).
export function spacingMean(n) { posInt(n, 'n'); return 1 / (n + 1); }
export function spacingVariance(n) {
  posInt(n, 'n');
  return n / ((n + 1) ** 2 * (n + 2));
}
export function spacingCovariance(n) {
  posInt(n, 'n');
  check(n >= 1, 'need at least two spacings');
  return -1 / ((n + 1) ** 2 * (n + 2));
}
// General continuous law: pdf of X_(k) at a point with cdf F and density f.
export function generalOrderPdf(n, k, cdfAtX, densityAtX) {
  rank(n, k); unit(cdfAtX, 'F(x)');
  finite(densityAtX, 'f(x)'); check(densityAtX >= 0, 'f(x) must be nonnegative');
  const logNorm = logFactorial(n) - logFactorial(k - 1) - logFactorial(n - k);
  const logF = cdfAtX === 0 ? (k === 1 ? 0 : -Infinity) : (k - 1) * Math.log(cdfAtX);
  const log1mF = cdfAtX === 1 ? (n - k === 0 ? 0 : -Infinity) : (n - k) * Math.log(1 - cdfAtX);
  if (logF === -Infinity || log1mF === -Infinity) return 0;
  return Math.exp(logNorm + logF + log1mF) * densityAtX;
}
export function generalOrderCdf(n, k, cdfAtX) {
  rank(n, k); unit(cdfAtX, 'F(x)');
  return binomialTail(n, cdfAtX, k);
}

// Quantile estimator variance, asymptotic: p(1-p) / (n f(q_p)^2).
// Density at the quantile is the whole story; f = 0 throws, never caps.
export function quantileAsymptoticVariance(p, n, densityAtQuantile) {
  unit(p, 'p', true); posInt(n, 'n');
  finite(densityAtQuantile, 'f(q_p)');
  check(densityAtQuantile > 0,
    'f(q_p) must be positive: at zero density the sqrt(n) quantile variance is infinite/undefined');
  return (p * (1 - p)) / (n * densityAtQuantile ** 2);
}
// Measured error of that approximation on the one case with an exact
// variance at the same p: Uniform(0,1), k = (n+1)p exactly (p=1/2, n odd).
export function quantileApproximationError(n) {
  posInt(n, 'n');
  check(n % 2 === 1, 'exact median comparison needs odd n so k=(n+1)/2 is a rank');
  const k = (n + 1) / 2;
  const exact = uniformOrderVariance(n, k);
  const approximate = quantileAsymptoticVariance(0.5, n, 1);
  return { n, k, exact, approximate, relativeError: approximate / exact - 1 };
}

// German tank: serials 1..N, sample n without replacement, m = max.
// E[m] = n(N+1)/(n+1); unbiased estimator (n+1)/n * m - 1.
export function germanTank(N, n) {
  posInt(N, 'N'); posInt(n, 'n');
  check(n <= N, `sample n=${n} exceeds population N=${N}`);
  const expectedMax = (n * (N + 1)) / (n + 1);
  const varUnbiased = ((N - n) * (N + 1)) / (n * (n + 2));
  const varMax = varUnbiased * (n / (n + 1)) ** 2;
  const biasNaive = expectedMax - N;
  return {
    N, n, expectedMax, biasNaive, varMax,
    mseNaive: varMax + biasNaive ** 2,
    rmseNaive: Math.sqrt(varMax + biasNaive ** 2),
    unbiasedScale: (n + 1) / n, unbiasedShift: -1,
    varUnbiased, rmseUnbiased: Math.sqrt(varUnbiased),
  };
}
export function germanTankEstimate(maxSeen, n) {
  posInt(maxSeen, 'maxSeen'); posInt(n, 'n');
  check(maxSeen >= n, 'maxSeen must be at least n distinct serials from 1..N');
  return ((n + 1) / n) * maxSeen - 1;
}
// Continuous twin: Uniform(0,theta), max mean n theta/(n+1), MLE = max is
// biased low; (n+1)/n * max is unbiased with variance theta^2/(n(n+2)).
export function uniformEndpoint(theta, n) {
  finite(theta, 'theta'); check(theta > 0, 'theta must be positive'); posInt(n, 'n');
  const expectedMax = (n * theta) / (n + 1);
  const varMax = (n * theta ** 2) / ((n + 1) ** 2 * (n + 2));
  const biasNaive = expectedMax - theta;
  const varUnbiased = theta ** 2 / (n * (n + 2));
  return {
    theta, n, expectedMax, biasNaive, varMax,
    mseNaive: varMax + biasNaive ** 2,
    varUnbiased, rmseUnbiased: Math.sqrt(varUnbiased),
    rmseNaive: Math.sqrt(varMax + biasNaive ** 2),
  };
}

// Records: iid continuous draws, k-th draw is a record with prob 1/k
// (symmetry among the first k; ties have probability 0). Indicators are
// independent, so mean and variance are harmonic sums.
export function recordProbability(k) { posInt(k, 'k'); return 1 / k; }
export function expectedRecords(n) {
  posInt(n, 'n');
  let s = 0;
  for (let k = 1; k <= n; k += 1) s += 1 / k;
  return s;
}
export function recordVariance(n) {
  posInt(n, 'n');
  let s = 0;
  for (let k = 1; k <= n; k += 1) s += 1 / k - 1 / (k * k);
  return s;
}

// Max of n Exp(1): CDF (1-e^-x)^n, mean H_n, variance sum 1/k^2
// (independent exponential spacings with rates n, n-1, ..., 1).
export function expMaxCdf(n, x) {
  posInt(n, 'n'); finite(x, 'x');
  if (x < 0) return 0;
  return (1 - Math.exp(-x)) ** n;
}
export function expMaxMean(n) { return expectedRecords(n); }
export function expMaxVariance(n) {
  posInt(n, 'n');
  let s = 0;
  for (let k = 1; k <= n; k += 1) s += 1 / (k * k);
  return s;
}
// Gumbel approximation max - ln n, with measured error at x = ln n and in
// the mean (ln n + gamma against exact H_n). Labelled approximation.
export function gumbelApproximationError(n) {
  posInt(n, 'n');
  const gamma = 0.5772156649015329;
  const exactCdfAtLogN = expMaxCdf(n, Math.log(n));
  const gumbelCdfAtZero = Math.exp(-1);
  const exactMean = expMaxMean(n);
  const approxMean = Math.log(n) + gamma;
  return {
    n, exactCdfAtLogN, gumbelCdfAtZero,
    cdfError: exactCdfAtLogN - gumbelCdfAtZero,
    exactMean, approxMean, meanError: exactMean - approxMean,
  };
}

// Distribution-free coverage from ranks alone (exchangeability):
// a fresh draw lands in [X_(1), X_(n)] with probability (n-1)/(n+1).
export function minMaxCoverage(n) {
  posInt(n, 'n');
  check(n >= 2, 'min-max interval needs n >= 2');
  return (n - 1) / (n + 1);
}
// Split-conformal rank: ceil((n+1)(1-alpha)); expected coverage rank/(n+1).
// If the rank exceeds n the finite-sample quantile is infinite: throw.
export function conformalRank(n, alpha) {
  posInt(n, 'n'); unit(alpha, 'alpha', true);
  const rankNeeded = Math.ceil((n + 1) * (1 - alpha));
  check(rankNeeded <= n,
    `conformal rank ${rankNeeded} exceeds n=${n}: the (1-alpha) quantile is infinite at this n and alpha, collect more calibration data`);
  return { rank: rankNeeded, expectedCoverage: rankNeeded / (n + 1) };
}
// Exact coverage of [X_(lower), X_(upper)] for the population median:
// sum_{j=lower}^{upper-1} C(n,j) / 2^n.
export function medianIntervalCoverage(n, lower, upper) {
  rank(n, lower); rank(n, upper);
  check(lower < upper, 'lower rank must be below upper rank');
  let s = 0;
  for (let j = lower; j <= upper - 1; j += 1) s += binomialPmf(n, 0.5, j);
  return s;
}

// Deterministic seeded RNG (mulberry32, same algorithm as the showpiece
// terrain helper). No Math.random anywhere in this lesson.
export function createSeededRandom(seed) {
  check(Number.isInteger(seed) && seed >= 0, 'seed must be a nonnegative integer');
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededSortedSample(n, seed) {
  posInt(n, 'n');
  const random = createSeededRandom(seed);
  const draws = Array.from({ length: n }, () => random());
  const sorted = [...draws].sort((a, b) => a - b);
  const spacings = sorted.map((v, i) => v - (i === 0 ? 0 : sorted[i - 1]));
  spacings.push(1 - sorted[n - 1]);
  return { draws, sorted, spacings, largestSpacing: Math.max(...spacings) };
}

export function buildOrderStatisticsLab() {
  const { n, k } = SHIPPED;
  const densities = [
    { name: 'Uniform(0,1)', f: 1 },
    { name: 'Laplace(0,1)', f: 0.5 },
    { name: 'Normal(0,1)', f: 1 / Math.sqrt(2 * Math.PI) },
    { name: 'Cauchy(0,1)', f: 1 / Math.PI },
  ].map((d) => ({
    ...d,
    variance: quantileAsymptoticVariance(0.5, SHIPPED.quantileN, d.f),
    sd: Math.sqrt(quantileAsymptoticVariance(0.5, SHIPPED.quantileN, d.f)),
  }));
  return {
    shipped: {
      n, k,
      mean: uniformOrderMean(n, k),
      variance: uniformOrderVariance(n, k),
      sd: Math.sqrt(uniformOrderVariance(n, k)),
      pdfAtMean: uniformOrderPdf(n, k, 0.5),
      probMedianInBand: uniformOrderCdf(n, k, 0.6) - uniformOrderCdf(n, k, 0.4),
      minMean: uniformOrderMean(n, 1),
      maxMean: uniformOrderMean(n, n),
      probMaxBelowPoint9: uniformOrderCdf(n, n, 0.9),
      probMinAbovePoint1: 1 - uniformOrderCdf(n, 1, 0.1),
      spacingMean: spacingMean(n),
      spacingSd: Math.sqrt(spacingVariance(n)),
      spacingCovariance: spacingCovariance(n),
      coverage: minMaxCoverage(n),
      sample: seededSortedSample(n, SHIPPED.seed),
    },
    densities,
    quantileError: quantileApproximationError(99),
    tank: germanTank(SHIPPED.tankN, SHIPPED.tankSample),
    endpoint: uniformEndpoint(100, 9),
    records: {
      expected100: expectedRecords(100),
      sd100: Math.sqrt(recordVariance(100)),
      expected10: expectedRecords(10),
    },
    expMax: {
      mean100: expMaxMean(100),
      sd100: Math.sqrt(expMaxVariance(100)),
      gumbel: gumbelApproximationError(100),
    },
    conformal: conformalRank(99, 0.1),
    medianInterval: medianIntervalCoverage(20, 6, 15),
  };
}
