export const POLARITY_KERNEL = [
  [-1, 0, 1],
  [-2, 0, 2],
  [-1, 0, 1],
];

export const BRIGHT_RIGHT_PATCH = [
  [0, 0, 1],
  [0, 0, 1],
  [0, 0, 1],
];

export const BRIGHT_LEFT_PATCH = [
  [1, 0, 0],
  [1, 0, 0],
  [1, 0, 0],
];

function validateMatrix(matrix, name) {
  if (!Array.isArray(matrix) || matrix.length === 0 || !Array.isArray(matrix[0])) {
    throw new TypeError(`${name} must be a non-empty matrix.`);
  }

  const width = matrix[0].length;
  if (width === 0 || matrix.some((row) => !Array.isArray(row) || row.length !== width)) {
    throw new TypeError(`${name} must be rectangular.`);
  }

  if (matrix.flat().some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must contain only finite numbers.`);
  }
}

export function negateKernel(kernel) {
  validateMatrix(kernel, 'kernel');
  return kernel.map((row) => row.map((value) => -value));
}

export function filterResponse(patch, kernel, bias = 0) {
  validateMatrix(patch, 'patch');
  validateMatrix(kernel, 'kernel');

  if (!Number.isFinite(bias)) {
    throw new TypeError('bias must be finite.');
  }

  if (patch.length !== kernel.length || patch[0].length !== kernel[0].length) {
    throw new RangeError('patch and kernel must have identical shapes.');
  }

  return patch.reduce(
    (sum, row, rowIndex) => sum + row.reduce(
      (rowSum, value, columnIndex) => rowSum + value * kernel[rowIndex][columnIndex],
      0,
    ),
    bias,
  );
}

export function relu(value) {
  if (!Number.isFinite(value)) {
    throw new TypeError('value must be finite.');
  }
  return Math.max(0, value);
}

export function pairedPolarityResponse(patch, kernel = POLARITY_KERNEL) {
  const positiveResponse = filterResponse(patch, kernel);
  const negativeResponse = filterResponse(patch, negateKernel(kernel));
  const positiveChannel = relu(positiveResponse);
  const negativeChannel = relu(negativeResponse);

  return {
    positiveResponse,
    negativeResponse,
    positiveChannel,
    negativeChannel,
    combinedStrength: positiveChannel + negativeChannel,
  };
}

export function polarityExperiment({
  firstPatch = BRIGHT_RIGHT_PATCH,
  secondPatch = BRIGHT_LEFT_PATCH,
  kernel = POLARITY_KERNEL,
} = {}) {
  const first = pairedPolarityResponse(firstPatch, kernel);
  const second = pairedPolarityResponse(secondPatch, kernel);

  return {
    first,
    second,
    singleFilterDropsOnePolarity:
      (first.positiveChannel === 0 && second.positiveChannel > 0)
      || (second.positiveChannel === 0 && first.positiveChannel > 0),
    pairedStrengthMatches: Math.abs(first.combinedStrength - second.combinedStrength) < 1e-12,
  };
}

// --- Gating audit: exact Gaussian pre-activations, paired bias, BN folding ---

function erfApprox(x) {
  const sign = Math.sign(x);
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

export function normalCdf(x) {
  if (!Number.isFinite(x)) throw new TypeError('x must be finite.');
  return 0.5 * (1 + erfApprox(x / Math.SQRT2));
}

const normalPdf = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

// z ~ N(0, sigma^2); activation relu(z + bias). Exact moments.
export function gatingStats({ bias = 0, sigma = 1 } = {}) {
  if (!Number.isFinite(bias) || !Number.isFinite(sigma) || sigma <= 0) {
    throw new TypeError('bias must be finite and sigma positive.');
  }
  const a = bias / sigma;
  const activeShare = normalCdf(a);
  const meanActivation = sigma * normalPdf(a) + bias * activeShare;
  const secondMoment = (sigma * sigma + bias * bias) * activeShare + bias * sigma * normalPdf(a);
  return {
    bias,
    sigma,
    activeShare,
    sparsity: 1 - activeShare,
    meanActivation,
    // Share of E[(z+bias)^2] that survives the gate; gradient flows only
    // through the active share, so that is also the gradient share.
    energyKeptShare: secondMoment / (sigma * sigma + bias * bias),
    gradientShare: activeShare,
  };
}

// relu(z + b) + relu(-z + b): equals |z| only at b = 0. A negative bias opens
// a dead zone |z| <= -b where both channels are silent; a positive bias
// leaves a floor of 2b at z = 0 (flat areas fire).
export function pairedWithBias(z, bias = 0) {
  if (!Number.isFinite(z) || !Number.isFinite(bias)) throw new TypeError('z and bias must be finite.');
  return relu(z + bias) + relu(-z + bias);
}

export function deadChannelRisk({ bias = -3, sigma = 1, patches = 10000 } = {}) {
  const { activeShare } = gatingStats({ bias, sigma });
  return {
    activeShare,
    expectedActive: activeShare * patches,
    probNoneActive: (1 - activeShare) ** patches,
  };
}

// Inference-time BN folds into the conv: scale = gamma / sqrt(var + eps),
// w' = scale * w, b' = scale * (b - mean) + beta. Exact, not approximate.
export function foldBatchNorm({ weight, bias = 0, mean, variance, gamma, beta, eps = 0 }) {
  const values = [weight, bias, mean, variance, gamma, beta, eps];
  if (values.some((v) => !Number.isFinite(v)) || variance < 0 || eps < 0) {
    throw new TypeError('foldBatchNorm inputs must be finite, variance and eps non-negative.');
  }
  const scale = gamma / Math.sqrt(variance + eps);
  return { weight: scale * weight, bias: scale * (bias - mean) + beta, scale };
}

export function convBnRelu(x, conv, bn) {
  const z = conv.weight * x + conv.bias;
  const normalised = bn.gamma * ((z - bn.mean) / Math.sqrt(bn.variance + (bn.eps ?? 0))) + bn.beta;
  return relu(normalised);
}
