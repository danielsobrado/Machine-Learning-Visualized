// Fisher information, exact closed forms only. Shipped toy: Bernoulli
// p = 0.3, n = 100. Score, Fisher information (expected and observed),
// Cramer-Rao bound, reparametrisation, sufficiency, natural gradient,
// KL curvature and the Uniform(0, theta) regularity counterexample are
// all computed, never simulated. Invalid inputs throw RangeError.

export const SHIPPED = Object.freeze({ p: 0.3, n: 100, delta: 0.05, theta: 2, uniformN: 10 });

function checkP(p) {
  if (!Number.isFinite(p) || p <= 0 || p >= 1) throw new RangeError(`p must lie in (0, 1), got ${p}`);
}
function checkN(n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`n must be a positive integer, got ${n}`);
}
function checkPositive(name, v) {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(`${name} must be positive, got ${v}`);
}

// Score of one Bernoulli draw: d/dp log f(x; p).
export function bernoulliScore(x, p) {
  checkP(p);
  if (x !== 0 && x !== 1) throw new RangeError(`x must be 0 or 1, got ${x}`);
  return x / p - (1 - x) / (1 - p);
}

export function bernoulliFacts(p = SHIPPED.p, n = SHIPPED.n) {
  checkP(p); checkN(n);
  const score1 = bernoulliScore(1, p);
  const score0 = bernoulliScore(0, p);
  const scoreMean = p * score1 + (1 - p) * score0;
  const scoreVariance = p * score1 ** 2 + (1 - p) * score0 ** 2;
  const infoPerObs = 1 / (p * (1 - p));
  const infoTotal = n * infoPerObs;
  const crlbVariance = 1 / infoTotal; // = p(1-p)/n, attained by p-hat
  return {
    p, n, score1, score0, scoreMean, scoreVariance,
    infoPerObs, infoTotal, crlbVariance, crlbSd: Math.sqrt(crlbVariance),
    mleVariance: (p * (1 - p)) / n,
  };
}

// Observed information from a realised count k, against expected
// information at the true p and at p-hat. For Bernoulli, observed at
// p-hat equals expected at p-hat exactly; it need not equal expected
// at the truth.
export function observedVsExpected(k, n, pTrue) {
  checkN(n); checkP(pTrue);
  if (!Number.isInteger(k) || k < 0 || k > n) throw new RangeError(`k must be an integer in [0, n], got ${k}`);
  if (k === 0 || k === n) throw new RangeError('observed information is undefined at a boundary MLE (k = 0 or k = n)');
  const pHat = k / n;
  const observed = k / pHat ** 2 + (n - k) / (1 - pHat) ** 2;
  return {
    k, n, pHat, observed,
    expectedAtHat: n / (pHat * (1 - pHat)),
    expectedAtTrue: n / (pTrue * (1 - pTrue)),
    observedSe: 1 / Math.sqrt(observed),
    expectedSe: Math.sqrt((pTrue * (1 - pTrue)) / n),
  };
}

// Reparametrisation: I transforms by the squared Jacobian, the CRLB by
// the delta method, and the two agree exactly. Logit and p^2 shown.
export function reparametrisationFacts(p = SHIPPED.p, n = SHIPPED.n) {
  checkP(p); checkN(n);
  const base = bernoulliFacts(p, n);
  // phi = logit(p), dp/dphi = p(1-p)
  const logitInfoPerObs = base.infoPerObs * (p * (1 - p)) ** 2; // = p(1-p)
  const logitCrlbVariance = 1 / (n * logitInfoPerObs);
  // theta = p^2, dtheta/dp = 2p
  const squareInfoPerObs = base.infoPerObs / (2 * p) ** 2;
  const squareCrlbVariance = 1 / (n * squareInfoPerObs);
  const squareDeltaVariance = (2 * p) ** 2 * base.crlbVariance;
  return {
    logit: Math.log(p / (1 - p)), logitInfoPerObs, logitCrlbVariance,
    logitCrlbSd: Math.sqrt(logitCrlbVariance),
    squareInfoPerObs, squareCrlbVariance, squareDeltaVariance,
    squareCrlbSd: Math.sqrt(squareCrlbVariance),
  };
}

// KL(p || p + delta) against its quadratic Fisher approximation
// delta^2 * I(p) / 2. Exact KL is asymmetric; the approximation is not.
export function klCurvature(p = SHIPPED.p, delta = SHIPPED.delta) {
  checkP(p);
  if (!Number.isFinite(delta) || delta === 0 || p + delta <= 0 || p + delta >= 1) {
    throw new RangeError(`delta must keep p + delta in (0, 1) and be nonzero, got ${delta}`);
  }
  const q = p + delta;
  const exact = p * Math.log(p / q) + (1 - p) * Math.log((1 - p) / (1 - q));
  const approx = (delta ** 2) / (2 * p * (1 - p));
  const reverse = q * Math.log(q / p) + (1 - q) * Math.log((1 - q) / (1 - p));
  return { p, delta, exact, approx, reverse, ratio: exact / approx };
}

// Expected log-likelihood per observation at candidate q when truth is
// p; its curvature at q = p is -I(p). Used by page and showpiece.
export function expectedLogLik(p, q) {
  checkP(p); checkP(q);
  return p * Math.log(q) + (1 - p) * Math.log(1 - q);
}
export function quadraticApprox(p, q) {
  checkP(p); checkP(q);
  return expectedLogLik(p, p) - ((q - p) ** 2) / (2 * p * (1 - p));
}

// Natural gradient in p-coordinates: I(p)^-1 times the ordinary
// gradient. In logit coordinates the same step is the plain gradient.
export function naturalGradient(p, gradP) {
  checkP(p);
  if (!Number.isFinite(gradP)) throw new RangeError(`gradP must be finite, got ${gradP}`);
  return p * (1 - p) * gradP;
}

// Other families, one line each: information per observation and the
// CRLB the MLE attains.
export function familyFacts() {
  return {
    normalMean: { sigma: 2, n: 25, infoPerObs: 1 / 4, crlbVariance: 4 / 25, crlbSd: 0.4 },
    poisson: { lambda: 2, n: 50, infoPerObs: 1 / 2, crlbVariance: 2 / 50, crlbSd: 0.2 },
    // Sample median of normal data: asymptotic variance pi sigma^2/(2n)
    // against the mean's sigma^2/n, efficiency 2/pi.
    medianEfficiency: 2 / Math.PI,
    medianVarianceRatio: Math.PI / 2,
  };
}

// Uniform(0, theta): support depends on theta, regularity fails, and
// the naive CRLB theta^2/n is beaten by an order of magnitude. The max
// is sufficient; the unbiased (n+1)/n * max has variance
// theta^2 / (n (n+2)), converging at rate 1/n^2, not 1/n.
export function uniformFacts(theta = SHIPPED.theta, n = SHIPPED.uniformN) {
  checkPositive('theta', theta); checkN(n);
  const maxMean = (n / (n + 1)) * theta;
  const maxVariance = (n * theta ** 2) / ((n + 1) ** 2 * (n + 2));
  const unbiasedVariance = theta ** 2 / (n * (n + 2));
  const naiveCrlb = theta ** 2 / n;
  return {
    theta, n, maxMean, maxBias: maxMean - theta, maxVariance,
    maxSd: Math.sqrt(maxVariance), unbiasedVariance,
    unbiasedSd: Math.sqrt(unbiasedVariance), naiveCrlb,
    beatFactor: naiveCrlb / unbiasedVariance, // exactly n + 2
  };
}

// Sufficiency, priced: for Bernoulli the count k is sufficient, so the
// order of draws carries no information about p. Number of sequences
// collapsing onto each count, and the log-likelihood depending only
// on k.
export function sufficiencyFacts(n = 10, k = 3) {
  checkN(n);
  if (!Number.isInteger(k) || k < 0 || k > n) throw new RangeError(`k must be an integer in [0, n], got ${k}`);
  let sequences = 1;
  const r = Math.min(k, n - k);
  for (let i = 1; i <= r; i += 1) sequences = (sequences * (n - r + i)) / i;
  return { n, k, sequences, totalSequences: 2 ** n };
}

export function fisherFacts({ p = SHIPPED.p, n = SHIPPED.n, delta = SHIPPED.delta } = {}) {
  return {
    bernoulli: bernoulliFacts(p, n),
    reparam: reparametrisationFacts(p, n),
    kl: klCurvature(p, delta),
    uniform: uniformFacts(),
  };
}

export function buildFisherLab() {
  return {
    shipped: fisherFacts(),
    observed: observedVsExpected(40, 100, SHIPPED.p),
    families: familyFacts(),
    sufficiency: sufficiencyFacts(10, 3),
    klSmall: klCurvature(SHIPPED.p, 0.01),
    klLarge: klCurvature(SHIPPED.p, 0.1),
    uniformLarge: uniformFacts(2, 100),
  };
}
