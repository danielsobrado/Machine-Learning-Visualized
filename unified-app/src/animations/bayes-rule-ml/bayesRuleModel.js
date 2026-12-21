function requireProbability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be in [0, 1]`);
}

function requireRate(value, name) {
  requireProbability(value, name);
  if (value === 0) throw new RangeError(`${name} must be greater than zero`);
}

export function computeBayes({ prior, sensitivity, falsePositive }) {
  requireProbability(prior, 'prior');
  requireProbability(sensitivity, 'sensitivity');
  requireProbability(falsePositive, 'falsePositive');

  const numerator = sensitivity * prior;
  const falseAlarmMass = falsePositive * (1 - prior);
  const evidence = numerator + falseAlarmMass;
  // Conditioning on an impossible signal is undefined, not 0.
  const posterior = evidence === 0 ? null : numerator / evidence;
  const priorOdds = prior === 1 ? Number.POSITIVE_INFINITY : prior / (1 - prior);
  const likelihoodRatioPositive = falsePositive === 0
    ? (sensitivity === 0 ? null : Number.POSITIVE_INFINITY)
    : sensitivity / falsePositive;
  const likelihoodRatioNegative = falsePositive === 1
    ? (sensitivity === 1 ? null : Number.POSITIVE_INFINITY)
    : (1 - sensitivity) / (1 - falsePositive);
  const posteriorOdds = posterior === null
    ? null
    : posterior === 1 ? Number.POSITIVE_INFINITY : posterior / (1 - posterior);
  const negativeEvidence = (1 - sensitivity) * prior + (1 - falsePositive) * (1 - prior);
  const posteriorNegative = negativeEvidence === 0
    ? null
    : ((1 - sensitivity) * prior) / negativeEvidence;

  return {
    prior,
    sensitivity,
    falsePositive,
    numerator,
    falseAlarmMass,
    evidence,
    posterior,
    posteriorNegative,
    priorOdds,
    likelihoodRatioPositive,
    likelihoodRatioNegative,
    posteriorOdds,
  };
}

export function maxFalsePositiveForPosterior({ prior, sensitivity, threshold }) {
  requireProbability(prior, 'prior');
  requireProbability(sensitivity, 'sensitivity');
  requireRate(threshold, 'threshold');
  if (prior === 1) return 1;
  if (prior === 0 || sensitivity === 0) return 0;

  const numerator = sensitivity * prior * (1 - threshold);
  const denominator = threshold * (1 - prior);
  return Math.min(1, Math.max(0, numerator / denominator));
}

export function posteriorAcrossPriors({ priors, sensitivity, falsePositive }) {
  if (!Array.isArray(priors) || priors.length === 0) throw new TypeError('priors must be non-empty');
  return priors.map((prior) => computeBayes({ prior, sensitivity, falsePositive }));
}

export function populationCounts({ prior, sensitivity, falsePositive, population }) {
  if (!Number.isInteger(population) || population <= 0) throw new RangeError('population must be a positive integer');
  const stats = computeBayes({ prior, sensitivity, falsePositive });
  const classCount = population * prior;
  const truePositive = classCount * sensitivity;
  const otherCount = population - classCount;
  const falseAlarm = otherCount * falsePositive;
  return {
    ...stats,
    population,
    classCount,
    otherCount,
    truePositive,
    falseAlarm,
    positiveTotal: truePositive + falseAlarm,
  };
}

export function logit(p) {
  requireProbability(p, 'p');
  if (p === 0) return Number.NEGATIVE_INFINITY;
  if (p === 1) return Number.POSITIVE_INFINITY;
  return Math.log(p / (1 - p));
}

export function sigmoid(z) {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

// Abramowitz-Stegun 7.1.26 via erf approximation (|error| < 1.5e-7).
export function normalCdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

function requirePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}

// Log-odds form: independent signals add. Each positive adds log LR+,
// each negative adds log LR-. Independence is the load-bearing assumption.
export function sequentialEvidence({ prior, sensitivity, falsePositive, positives, negatives }) {
  requireProbability(prior, 'prior');
  requireProbability(sensitivity, 'sensitivity');
  requireProbability(falsePositive, 'falsePositive');
  if (!Number.isInteger(positives) || positives < 0) throw new RangeError('positives must be a non-negative integer');
  if (!Number.isInteger(negatives) || negatives < 0) throw new RangeError('negatives must be a non-negative integer');
  const logLrPositive = Math.log(sensitivity / falsePositive);
  const logLrNegative = Math.log((1 - sensitivity) / (1 - falsePositive));
  const startLogOdds = logit(prior);
  const steps = [{ label: 'prior', logOdds: startLogOdds, posterior: prior }];
  let logOdds = startLogOdds;
  for (let i = 0; i < positives; i += 1) {
    logOdds += logLrPositive;
    steps.push({ label: `positive ${i + 1}`, logOdds, posterior: sigmoid(logOdds) });
  }
  for (let i = 0; i < negatives; i += 1) {
    logOdds += logLrNegative;
    steps.push({ label: `negative ${i + 1}`, logOdds, posterior: sigmoid(logOdds) });
  }
  return { logLrPositive, logLrNegative, startLogOdds, logOdds, posterior: sigmoid(logOdds), steps };
}

// Act when posterior > C_FP / (C_FP + C_FN). 0.5 is only the equal-cost case.
export function costOptimalThreshold({ costFalsePositive, costFalseNegative }) {
  requirePositive(costFalsePositive, 'costFalsePositive');
  requirePositive(costFalseNegative, 'costFalseNegative');
  return costFalsePositive / (costFalsePositive + costFalseNegative);
}

// 1D Gaussian score: class 1 ~ N(+d/2, 1), class 0 ~ N(-d/2, 1).
// Log likelihood ratio is exactly d*x, so a posterior threshold t is a score cut.
export function gaussianScorePolicy({ prior, separation, costRatio }) {
  requireProbability(prior, 'prior');
  requirePositive(separation, 'separation');
  requirePositive(costRatio, 'costRatio');
  const evaluate = (threshold) => {
    const cut = (logit(threshold) - logit(prior)) / separation;
    const falseNegativeRate = normalCdf(cut - separation / 2);
    const falsePositiveRate = 1 - normalCdf(cut + separation / 2);
    const errorRate = prior * falseNegativeRate + (1 - prior) * falsePositiveRate;
    // Cost in units of one false positive.
    const expectedCost = prior * costRatio * falseNegativeRate + (1 - prior) * falsePositiveRate;
    return { threshold, cut, falseNegativeRate, falsePositiveRate, errorRate, expectedCost };
  };
  const optimalThreshold = costOptimalThreshold({ costFalsePositive: 1, costFalseNegative: costRatio });
  return { optimalThreshold, atHalf: evaluate(0.5), atOptimal: evaluate(optimalThreshold), evaluate };
}

// Two Gaussian features, per-feature mean difference s, shared correlation rho.
// True log LR = s/(1+rho) * (x1+x2); naive Bayes (diagonal) uses s*(x1+x2),
// inflating log-odds by exactly (1+rho).
export function gaussianGenerative({ prior, separation, correlation }) {
  requireProbability(prior, 'prior');
  requirePositive(separation, 'separation');
  if (!Number.isFinite(correlation) || correlation <= -1 || correlation >= 1) {
    throw new RangeError('correlation must be in (-1, 1)');
  }
  const deltaSquared = (2 * separation * separation) / (1 + correlation);
  const delta = Math.sqrt(deltaSquared);
  const boundary = -logit(prior);
  const falseNegativeRate = normalCdf((boundary - deltaSquared / 2) / delta);
  const falsePositiveRate = 1 - normalCdf((boundary + deltaSquared / 2) / delta);
  return {
    delta,
    deltaSquared,
    naiveInflation: 1 + correlation,
    falseNegativeRate,
    falsePositiveRate,
    bayesError: prior * falseNegativeRate + (1 - prior) * falsePositiveRate,
  };
}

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

// Seeded calibration comparison: true joint posterior vs naive diagonal posterior
// on identical samples from the correlated Gaussian toy.
export function naiveCalibration({ prior, separation, correlation, seed = 20261221, samples = 4000 }) {
  requireProbability(prior, 'prior');
  requirePositive(separation, 'separation');
  if (!Number.isFinite(correlation) || correlation <= -1 || correlation >= 1) {
    throw new RangeError('correlation must be in (-1, 1)');
  }
  if (!Number.isInteger(samples) || samples <= 0) throw new RangeError('samples must be a positive integer');
  const rand = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const base = logit(prior);
  const bins = Array.from({ length: 10 }, () => ({ count: 0, predicted: 0, actual: 0 }));
  let trueLogLoss = 0;
  let naiveLogLoss = 0;
  let trueBrier = 0;
  let naiveBrier = 0;
  let trueCorrect = 0;
  let naiveCorrect = 0;
  const clip = (p) => Math.min(1 - 1e-12, Math.max(1e-12, p));
  for (let i = 0; i < samples; i += 1) {
    const y = rand() < prior ? 1 : 0;
    const mean = y === 1 ? separation / 2 : -separation / 2;
    const z1 = gauss();
    const z2 = gauss();
    const x1 = mean + z1;
    const x2 = mean + correlation * z1 + Math.sqrt(1 - correlation * correlation) * z2;
    const sum = x1 + x2;
    const truePosterior = sigmoid(base + (separation / (1 + correlation)) * sum);
    const naivePosterior = sigmoid(base + separation * sum);
    trueLogLoss += -(y * Math.log(clip(truePosterior)) + (1 - y) * Math.log(clip(1 - truePosterior)));
    naiveLogLoss += -(y * Math.log(clip(naivePosterior)) + (1 - y) * Math.log(clip(1 - naivePosterior)));
    trueBrier += (truePosterior - y) ** 2;
    naiveBrier += (naivePosterior - y) ** 2;
    if ((truePosterior > 0.5) === (y === 1)) trueCorrect += 1;
    if ((naivePosterior > 0.5) === (y === 1)) naiveCorrect += 1;
    const bin = Math.min(9, Math.floor(naivePosterior * 10));
    bins[bin].count += 1;
    bins[bin].predicted += naivePosterior;
    bins[bin].actual += y;
  }
  let ece = 0;
  const reliability = bins.map((bin, index) => {
    if (bin.count === 0) return { bin: index, count: 0, predicted: null, actual: null };
    const predicted = bin.predicted / bin.count;
    const actual = bin.actual / bin.count;
    ece += (bin.count / samples) * Math.abs(predicted - actual);
    return { bin: index, count: bin.count, predicted, actual };
  });
  return {
    samples,
    trueLogLoss: trueLogLoss / samples,
    naiveLogLoss: naiveLogLoss / samples,
    trueBrier: trueBrier / samples,
    naiveBrier: naiveBrier / samples,
    trueAccuracy: trueCorrect / samples,
    naiveAccuracy: naiveCorrect / samples,
    naiveEce: ece,
    reliability,
  };
}

// 1D QDA: unequal class variances make the log-odds quadratic, so the
// Bayes boundary can be two points (or none) instead of one.
export function qdaBoundary({ prior, separation, sd0, sd1 }) {
  requireProbability(prior, 'prior');
  requirePositive(separation, 'separation');
  requirePositive(sd0, 'sd0');
  requirePositive(sd1, 'sd1');
  const mu0 = -separation / 2;
  const mu1 = separation / 2;
  // log odds = a x^2 + b x + c
  const a = 1 / (2 * sd0 * sd0) - 1 / (2 * sd1 * sd1);
  const b = mu1 / (sd1 * sd1) - mu0 / (sd0 * sd0);
  const c = logit(prior) - Math.log(sd1 / sd0) - (mu1 * mu1) / (2 * sd1 * sd1) + (mu0 * mu0) / (2 * sd0 * sd0);
  const logOddsAt = (x) => a * x * x + b * x + c;
  let roots = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) roots = [-c / b];
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      roots = [(-b - sq) / (2 * a), (-b + sq) / (2 * a)].sort((p, q) => p - q);
    }
  }
  const edges = [Number.NEGATIVE_INFINITY, ...roots, Number.POSITIVE_INFINITY];
  let error = 0;
  for (let i = 0; i < edges.length - 1; i += 1) {
    const lo = edges[i];
    const hi = edges[i + 1];
    const probe = lo === Number.NEGATIVE_INFINITY ? hi - 1 : hi === Number.POSITIVE_INFINITY ? lo + 1 : (lo + hi) / 2;
    const classifyOne = logOddsAt(probe) > 0;
    const mass1 = normalCdf((hi - mu1) / sd1) - normalCdf((lo - mu1) / sd1);
    const mass0 = normalCdf((hi - mu0) / sd0) - normalCdf((lo - mu0) / sd0);
    error += classifyOne ? (1 - prior) * mass0 : prior * mass1;
  }
  // Error of the single linear cut at the midpoint, on the same unequal-variance data.
  const linearCutError = prior * normalCdf((0 - mu1) / sd1) + (1 - prior) * (1 - normalCdf((0 - mu0) / sd0));
  return { a, b, c, roots, bayesError: error, linearCutError, logOddsAt };
}

function betacf(a, b, x) {
  const MAXIT = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function logGamma(z) {
  const coefficients = [
    0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const zz = z - 1;
  let x = coefficients[0];
  for (let i = 1; i < coefficients.length; i += 1) x += coefficients[i] / (zz + i);
  const t = zz + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

export function regularizedIncompleteBeta(x, a, b) {
  requirePositive(a, 'a');
  requirePositive(b, 'b');
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b)
    + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function betaQuantile(probability, a, b) {
  requireProbability(probability, 'probability');
  requirePositive(a, 'a');
  requirePositive(b, 'b');
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 100; i += 1) {
    const mid = (lo + hi) / 2;
    if (regularizedIncompleteBeta(mid, a, b) < probability) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Beta prior with mean mu and strength kappa (pseudo-counts), updated by
// k successes in n trials. Posterior predictive = posterior mean.
export function betaPosterior({ priorMean, strength, successes, trials }) {
  requireProbability(priorMean, 'priorMean');
  requirePositive(strength, 'strength');
  if (!Number.isInteger(trials) || trials < 0) throw new RangeError('trials must be a non-negative integer');
  if (!Number.isInteger(successes) || successes < 0 || successes > trials) {
    throw new RangeError('successes must be an integer in [0, trials]');
  }
  const alphaPrior = strength * priorMean;
  const betaPrior = strength * (1 - priorMean);
  const alpha = alphaPrior + successes;
  const beta = betaPrior + (trials - successes);
  const posteriorMean = alpha / (alpha + beta);
  const map = alpha > 1 && beta > 1
    ? (alpha - 1) / (alpha + beta - 2)
    : alpha <= 1 && beta > 1 ? 0 : beta <= 1 && alpha > 1 ? 1 : posteriorMean;
  return {
    alphaPrior,
    betaPrior,
    alpha,
    beta,
    dataRate: trials === 0 ? null : successes / trials,
    posteriorMean,
    posteriorPredictive: posteriorMean,
    map,
    priorWeight: strength / (strength + trials),
    credible90: [betaQuantile(0.05, alpha, beta), betaQuantile(0.95, alpha, beta)],
  };
}
