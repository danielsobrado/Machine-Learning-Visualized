// Exact audit quantities for the overfitting lesson. Conventions are stated
// per function; nothing here is read off a fitted curve.

function requirePositive(name, value) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive.`);
}

// Pure-noise linear regression, X entries iid N(0,1), noise variance sigma2,
// no signal. Expected test MSE of OLS (p < n-1) is sigma2 * (1 + p/(n-p-1));
// of the minimum-norm interpolator (p > n+1) sigma2 * (1 + n/(p-n-1)).
// At p in [n-1, n+1] the expectation does not exist (inverse-Wishart mean
// diverges) — returned as null, never as a large finite stand-in.
export function interpolationRisk({ examples, parameters, sigma2 = 1 }) {
  requirePositive('examples', examples);
  requirePositive('parameters', parameters);
  requirePositive('sigma2', sigma2);
  const n = examples;
  const p = parameters;
  if (p <= n - 2) {
    const excess = sigma2 * (p / (n - p - 1));
    return { regime: 'classical', excess, total: sigma2 + excess, train: sigma2 * (1 - p / n) };
  }
  if (p >= n + 2) {
    const excess = sigma2 * (n / (p - n - 1));
    return { regime: 'interpolating', excess, total: sigma2 + excess, train: 0 };
  }
  return { regime: 'threshold', excess: null, total: null, train: p >= n ? 0 : sigma2 * (1 - p / n) };
}

// Covariance-penalty identity for a linear smoother with df effective
// degrees of freedom: E[test MSE] - E[train MSE] = 2 * sigma2 * df / n.
export function optimismGap({ degreesOfFreedom, examples, sigma2 = 1 }) {
  requirePositive('examples', examples);
  requirePositive('sigma2', sigma2);
  if (!Number.isFinite(degreesOfFreedom) || degreesOfFreedom < 0) {
    throw new RangeError('degreesOfFreedom must be non-negative.');
  }
  return (2 * sigma2 * degreesOfFreedom) / examples;
}

// Ridge effective degrees of freedom from singular values d_i:
// df(lambda) = sum d_i^2 / (d_i^2 + lambda). Parameter count is the lambda=0
// limit only when every direction is present in the data.
export function effectiveDegreesOfFreedom(singularValues, lambda) {
  if (!Array.isArray(singularValues) || singularValues.length === 0) {
    throw new RangeError('singularValues must be a non-empty array.');
  }
  if (!Number.isFinite(lambda) || lambda < 0) throw new RangeError('lambda must be non-negative.');
  return singularValues.reduce((sum, d) => {
    if (!Number.isFinite(d) || d < 0) throw new RangeError('singular values must be non-negative.');
    return sum + (d * d) / (d * d + lambda);
  }, 0);
}

// Label-noise memorisation. True label is deterministic in x; training labels
// flip independently with probability eta. A k-nearest-neighbour vote whose
// neighbours all share the query's true class errs exactly when a majority of
// the k labels flipped: P(Binomial(k, eta) > k/2). k=1 memorises: training
// error is 0 by construction (each point is its own neighbour) while test
// error is eta.
export function labelNoiseVoteError(neighbours, flipRate) {
  if (!Number.isInteger(neighbours) || neighbours < 1 || neighbours % 2 === 0) {
    throw new RangeError('neighbours must be a positive odd integer.');
  }
  if (!Number.isFinite(flipRate) || flipRate < 0 || flipRate > 1) {
    throw new RangeError('flipRate must be between 0 and 1.');
  }
  let tail = 0;
  for (let flips = Math.floor(neighbours / 2) + 1; flips <= neighbours; flips += 1) {
    tail += binomialPmf(neighbours, flips, flipRate);
  }
  return tail;
}

function binomialPmf(n, k, p) {
  let coefficient = 1;
  for (let i = 0; i < k; i += 1) coefficient = (coefficient * (n - i)) / (i + 1);
  return coefficient * (p ** k) * ((1 - p) ** (n - k));
}

// Early stopping as a spectral filter. Gradient descent with step alpha on a
// quadratic with curvatures lambda_i fits direction i by the factor
// 1 - (1 - alpha*lambda_i)^t after t steps; the sum is the effective df.
export function earlyStoppingFilter(curvatures, stepSize, steps) {
  if (!Array.isArray(curvatures) || curvatures.length === 0) {
    throw new RangeError('curvatures must be a non-empty array.');
  }
  requirePositive('stepSize', stepSize);
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer.');
  const filters = curvatures.map((curvature) => {
    requirePositive('curvature', curvature);
    const contraction = 1 - stepSize * curvature;
    if (Math.abs(contraction) >= 1) {
      throw new RangeError('stepSize * curvature must be below 2 for stable descent.');
    }
    return 1 - contraction ** steps;
  });
  return { filters, degreesOfFreedom: filters.reduce((sum, f) => sum + f, 0) };
}

function normalPdf(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normalCdf(x) {
  // Abramowitz-Stegun 7.1.26 via erf approximation, |error| < 1.5e-7.
  const sign = x < 0 ? -1 : 1;
  const t = Math.abs(x) / Math.SQRT2;
  const poly = 1 + 0.278393 * t + 0.230389 * t ** 2 + 0.000972 * t ** 3 + 0.078108 * t ** 4;
  const erf = 1 - 1 / poly ** 4;
  return 0.5 * (1 + sign * erf);
}

// Selection overfitting on a reused validation set. `models` candidates all
// have the same true accuracy; each validation score is modelled as Gaussian
// with sd sqrt(a(1-a)/valSize) (independent scores — shared validation rows
// correlate them, which shrinks the bias, so this is the clean upper shape).
// Expected best reported score by numeric integration of the max density.
export function selectionBias({ models, validationSize, trueAccuracy }) {
  if (!Number.isInteger(models) || models < 1) throw new RangeError('models must be a positive integer.');
  requirePositive('validationSize', validationSize);
  if (!Number.isFinite(trueAccuracy) || trueAccuracy <= 0 || trueAccuracy >= 1) {
    throw new RangeError('trueAccuracy must be between 0 and 1.');
  }
  const sd = Math.sqrt((trueAccuracy * (1 - trueAccuracy)) / validationSize);
  if (models === 1) return { sd, expectedReported: trueAccuracy, bias: 0 };
  const lo = -6;
  const hi = 8;
  const slices = 4000;
  const h = (hi - lo) / slices;
  let integral = 0;
  for (let i = 0; i <= slices; i += 1) {
    const z = lo + i * h;
    const density = models * normalPdf(z) * normalCdf(z) ** (models - 1);
    const weight = i === 0 || i === slices ? 0.5 : 1;
    integral += weight * z * density;
  }
  const expectedZ = integral * h;
  return { sd, expectedReported: trueAccuracy + expectedZ * sd, bias: expectedZ * sd };
}

// Seeded double-descent simulation: n=40, signal in the first 5 of maxP
// unit-variance Gaussian features (signal variance 1, noise variance 1),
// nested feature sets, ridge solved in the dual. Test risk is exact for the
// fitted weights: sigma2 + ||w - beta||^2. One seed, labelled as such; the
// shape (peak at p=n, second descent that need not beat the classical side)
// is the claim, and interpolationRisk above gives the exact pure-noise mean.
export function seededDoubleDescent({ seed = 7, examples = 40, lambda = 1e-6 } = {}) {
  const maxP = 400;
  const random = mulberry32(seed);
  const gauss = () => {
    let u = 0;
    let v = 0;
    while (u === 0) u = random();
    while (v === 0) v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const features = Array.from({ length: examples }, () => Array.from({ length: maxP }, gauss));
  const beta = Array.from({ length: maxP }, (_, i) => (i < 5 ? 1 / Math.sqrt(5) : 0));
  const targets = features.map(
    (row) => row.slice(0, 5).reduce((sum, value) => sum + value / Math.sqrt(5), 0) + gauss(),
  );
  const widths = [5, 10, 20, 30, 35, 40, 45, 60, 80, 120, 200, 400];
  return widths.map((p) => {
    const gram = Array.from({ length: examples }, (_, i) => Array.from({ length: examples }, (_, j) => {
      let sum = i === j ? lambda : 0;
      for (let k = 0; k < p; k += 1) sum += features[i][k] * features[j][k];
      return sum;
    }));
    const alpha = solveLinearSystem(gram, targets);
    const weights = Array.from({ length: p }, (_, k) => features.reduce((sum, row, i) => sum + row[k] * alpha[i], 0));
    let testRisk = 1;
    for (let k = 0; k < maxP; k += 1) testRisk += ((weights[k] ?? 0) - beta[k]) ** 2;
    let trainMse = 0;
    for (let i = 0; i < examples; i += 1) {
      let prediction = 0;
      for (let k = 0; k < p; k += 1) prediction += features[i][k] * weights[k];
      trainMse += (targets[i] - prediction) ** 2;
    }
    return { parameters: p, trainMse: trainMse / examples, testRisk };
  });
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function solveLinearSystem(matrix, vector) {
  const size = vector.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < size; column += 1) {
    let pivotRow = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivotRow][column])) pivotRow = row;
    }
    if (Math.abs(augmented[pivotRow][column]) < 1e-14) throw new Error('Singular system.');
    [augmented[column], augmented[pivotRow]] = [augmented[pivotRow], augmented[column]];
    const pivot = augmented[column][column];
    for (let index = column; index <= size; index += 1) augmented[column][index] /= pivot;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let index = column; index <= size; index += 1) augmented[row][index] -= factor * augmented[column][index];
    }
  }
  return augmented.map((row) => row[size]);
}
