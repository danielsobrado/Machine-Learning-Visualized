// Exact audit quantities for loss-as-likelihood. No simulation: closed forms,
// one deterministic Simpson integral for the Huber normalizer, and a golden
// search for the focal-loss optimum (which has no closed form).

function positive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}
function probability(value, name) {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) throw new RangeError(`${name} must lie in (0, 1)`);
}

export function huberRho(residual, delta) {
  positive(delta, 'delta');
  const size = Math.abs(residual);
  return size <= delta ? 0.5 * residual ** 2 : delta * (size - 0.5 * delta);
}

// Z(delta) = integral exp(-rho_delta(r)) dr. The tails are analytic:
// 2 * exp(-delta^2/2) / delta. The centre is Simpson-integrated.
export function huberNormalizer(delta) {
  positive(delta, 'delta');
  const steps = 2000;
  const h = (2 * delta) / steps;
  let sum = 0;
  for (let i = 0; i <= steps; i += 1) {
    const r = -delta + i * h;
    const weight = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * Math.exp(-0.5 * r * r);
  }
  const centre = (sum * h) / 3;
  return centre + (2 * Math.exp(-0.5 * delta * delta)) / delta;
}

export function pinballNormalizer(quantile) {
  probability(quantile, 'quantile');
  return 1 / (quantile * (1 - quantile));
}

export function poissonNll(count, lambda, { dropFactorial = false } = {}) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a non-negative integer');
  positive(lambda, 'lambda');
  let logFactorial = 0;
  for (let k = 2; k <= count; k += 1) logFactorial += Math.log(k);
  return lambda - count * Math.log(lambda) + (dropFactorial ? 0 : logFactorial);
}

export function labelSmoothingOptimum(classes, smoothing) {
  if (!Number.isInteger(classes) || classes < 2) throw new RangeError('classes must be an integer >= 2');
  if (!Number.isFinite(smoothing) || smoothing < 0 || smoothing >= 1) throw new RangeError('smoothing must lie in [0, 1)');
  const trueClass = 1 - smoothing + smoothing / classes;
  const other = smoothing / classes;
  const minCrossEntropy = smoothing === 0
    ? 0
    : -(trueClass * Math.log(trueClass) + (classes - 1) * other * Math.log(other));
  return { trueClass, other, minCrossEntropy };
}

export function classWeightOptimum(trueRate, positiveWeight) {
  probability(trueRate, 'trueRate');
  positive(positiveWeight, 'positiveWeight');
  return (positiveWeight * trueRate) / (positiveWeight * trueRate + (1 - trueRate));
}

export function focalOptimum(trueRate, gamma = 2) {
  probability(trueRate, 'trueRate');
  if (!Number.isFinite(gamma) || gamma < 0) throw new RangeError('gamma must be non-negative');
  const expected = (p) => -(
    trueRate * (1 - p) ** gamma * Math.log(p)
    + (1 - trueRate) * p ** gamma * Math.log(1 - p)
  );
  let lo = 1e-9;
  let hi = 1 - 1e-9;
  const invPhi = (Math.sqrt(5) - 1) / 2;
  let c = hi - invPhi * (hi - lo);
  let d = lo + invPhi * (hi - lo);
  for (let i = 0; i < 200; i += 1) {
    if (expected(c) < expected(d)) { hi = d; } else { lo = c; }
    c = hi - invPhi * (hi - lo);
    d = lo + invPhi * (hi - lo);
  }
  return (lo + hi) / 2;
}

// Excess expected score over reporting the truth: log score pays KL, Brier
// pays the squared gap. Both are proper; their price for the same lie differs.
export function properScoreExcess(trueRate, reported) {
  probability(trueRate, 'trueRate');
  probability(reported, 'reported');
  return {
    log: trueRate * Math.log(trueRate / reported)
      + (1 - trueRate) * Math.log((1 - trueRate) / (1 - reported)),
    brier: (reported - trueRate) ** 2,
  };
}

// Mean-of-means accumulation over unequal microbatches weights each example
// in the small batch more heavily than each example in the large one.
export function accumulationWeightRatio(smallBatch, largeBatch) {
  positive(smallBatch, 'smallBatch');
  positive(largeBatch, 'largeBatch');
  return largeBatch / smallBatch;
}

export function buildLossAudit({ sigma, delta, quantile, smoothing }) {
  positive(sigma, 'sigma');
  const huberZ = huberNormalizer(delta);
  const pinballZ = pinballNormalizer(quantile);
  const smoothed = labelSmoothingOptimum(10, smoothing);
  return {
    // Half-MSE is Gaussian NLL at sigma = 1 with constants dropped. At any
    // other sigma the NLL gradient wrt the mean is 1/sigma^2 times larger.
    gradientRatio: 1 / (sigma * sigma),
    huber: {
      normalizer: huberZ,
      logNormalizer: Math.log(huberZ),
      // Raw rho at a fixed residual r = 2, for tuning-delta comparisons.
      rawAtResidual2: huberRho(2, delta),
      nllAtResidual2: huberRho(2, delta) + Math.log(huberZ),
    },
    pinball: { normalizer: pinballZ, logNormalizer: Math.log(pinballZ) },
    poisson: {
      full: poissonNll(3, 2),
      dropped: poissonNll(3, 2, { dropFactorial: true }),
    },
    labelSmoothing: smoothed,
    focal: { trueRate: 0.1, optimum: focalOptimum(0.1, 2) },
    classWeight: { trueRate: 0.1, weight: 9, optimum: classWeightOptimum(0.1, 9) },
    proper: properScoreExcess(0.1, 0.5),
    accumulation: { small: 8, large: 32, ratio: accumulationWeightRatio(8, 32) },
  };
}
