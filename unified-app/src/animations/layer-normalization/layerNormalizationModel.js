import {
  DEFAULT_EPSILON,
  SUBLAYER_BIASES,
  SUBLAYER_WEIGHTS,
} from './layerNormalizationConstants.js';

function requireVector(values, name) {
  if (!Array.isArray(values) || values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty array of finite numbers`);
  }
}

function requireSameLength(values, reference, name) {
  requireVector(values, name);
  if (values.length !== reference.length) {
    throw new RangeError(`${name} must match the feature dimension`);
  }
}

function requireEpsilon(epsilon) {
  if (!Number.isFinite(epsilon) || epsilon <= 0) {
    throw new RangeError('epsilon must be a finite positive number');
  }
}

export function mean(values) {
  requireVector(values, 'values');
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function populationVariance(values, mu = mean(values)) {
  requireVector(values, 'values');
  if (!Number.isFinite(mu)) throw new TypeError('mu must be finite');
  return values.reduce((sum, value) => sum + (value - mu) ** 2, 0) / values.length;
}

export function rootMeanSquare(values) {
  requireVector(values, 'values');
  return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
}

export function vectorStats(values) {
  const mu = mean(values);
  return {
    mean: mu,
    variance: populationVariance(values, mu),
  };
}

export function layerNormalize(values, {
  gamma = Array(values.length).fill(1),
  beta = Array(values.length).fill(0),
  epsilon = DEFAULT_EPSILON,
} = {}) {
  requireVector(values, 'values');
  requireSameLength(gamma, values, 'gamma');
  requireSameLength(beta, values, 'beta');
  requireEpsilon(epsilon);

  const inputStats = vectorStats(values);
  const denominator = Math.sqrt(inputStats.variance + epsilon);
  const centered = values.map((value) => value - inputStats.mean);
  const normalized = centered.map((value) => value / denominator);
  const output = normalized.map((value, index) => value * gamma[index] + beta[index]);

  return {
    kind: 'layernorm',
    inputStats,
    denominator,
    centered,
    normalized,
    normalizedStats: vectorStats(normalized),
    output,
    outputStats: vectorStats(output),
  };
}

export function rmsNormalize(values, {
  gamma = Array(values.length).fill(1),
  epsilon = DEFAULT_EPSILON,
} = {}) {
  requireVector(values, 'values');
  requireSameLength(gamma, values, 'gamma');
  requireEpsilon(epsilon);

  const inputStats = vectorStats(values);
  const rms = rootMeanSquare(values);
  const denominator = Math.sqrt(rms * rms + epsilon);
  const normalized = values.map((value) => value / denominator);
  const output = normalized.map((value, index) => value * gamma[index]);

  return {
    kind: 'rmsnorm',
    inputStats,
    rms,
    denominator,
    centered: [...values],
    normalized,
    normalizedStats: vectorStats(normalized),
    output,
    outputStats: vectorStats(output),
  };
}

function requireMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    throw new TypeError('matrix must be a non-empty array of rows');
  }
  requireVector(matrix[0], 'matrix row');
  const width = matrix[0].length;
  matrix.forEach((row) => {
    requireVector(row, 'matrix row');
    if (row.length !== width) throw new RangeError('matrix rows must have equal length');
  });
}

export function layerNormalizeRows(matrix, options = {}) {
  requireMatrix(matrix);
  return matrix.map((row) => layerNormalize(row, options));
}

export function batchNormalizeColumns(matrix, epsilon = DEFAULT_EPSILON) {
  requireMatrix(matrix);
  requireEpsilon(epsilon);

  const width = matrix[0].length;
  const columnStats = Array.from({ length: width }, (_, column) => {
    const values = matrix.map((row) => row[column]);
    const stats = vectorStats(values);
    return {
      ...stats,
      denominator: Math.sqrt(stats.variance + epsilon),
    };
  });

  return {
    columnStats,
    rows: matrix.map((row) => row.map((value, column) => {
      const stats = columnStats[column];
      return (value - stats.mean) / stats.denominator;
    })),
  };
}

export function sublayerTransform(values, strength = 1) {
  requireVector(values, 'values');
  if (values.length !== SUBLAYER_WEIGHTS.length || values.length !== SUBLAYER_BIASES.length) {
    throw new RangeError('values must match the configured sublayer feature dimension');
  }
  if (!Number.isFinite(strength) || strength < 0) {
    throw new RangeError('strength must be a finite non-negative number');
  }

  return values.map((value, index) => (
    Math.tanh(value * SUBLAYER_WEIGHTS[index] + SUBLAYER_BIASES[index]) * strength
  ));
}

export function addVectors(left, right) {
  requireVector(left, 'left');
  requireSameLength(right, left, 'right');
  return left.map((value, index) => value + right[index]);
}

export function transformerNormStep(values, {
  mode,
  gamma,
  beta,
  epsilon = DEFAULT_EPSILON,
  branchStrength = 1,
}) {
  if (mode !== 'pre' && mode !== 'post') {
    throw new RangeError(`Unknown normalization placement: ${mode}`);
  }

  if (mode === 'pre') {
    const normalization = layerNormalize(values, { gamma, beta, epsilon });
    const branchInput = normalization.output;
    const branchOutput = sublayerTransform(branchInput, branchStrength);
    const output = addVectors(values, branchOutput);
    return { normalization, branchInput, branchOutput, residualInput: values, output };
  }

  const branchInput = values;
  const branchOutput = sublayerTransform(branchInput, branchStrength);
  const residualInput = addVectors(values, branchOutput);
  const normalization = layerNormalize(residualInput, { gamma, beta, epsilon });
  return { normalization, branchInput, branchOutput, residualInput, output: normalization.output };
}

function dot(left, right) {
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
}

function normOf(values) {
  return Math.sqrt(dot(values, values));
}

function maxAbsDiff(left, right) {
  return Math.max(...left.map((value, index) => Math.abs(value - right[index])));
}

/**
 * Exact backward pass for one normalized vector.
 * LayerNorm projects the affine-scaled upstream gradient off both the
 * constant direction and the standardized vector. RMSNorm projects off
 * only the normalized vector, because it never removed the mean.
 */
export function normBackward(values, upstream, {
  kind = 'layernorm',
  gamma = Array(values.length).fill(1),
  epsilon = DEFAULT_EPSILON,
} = {}) {
  requireVector(values, 'values');
  requireSameLength(upstream, values, 'upstream');
  requireSameLength(gamma, values, 'gamma');
  requireEpsilon(epsilon);
  if (kind !== 'layernorm' && kind !== 'rmsnorm') {
    throw new RangeError(`Unknown normalization kind: ${kind}`);
  }

  const forward = kind === 'layernorm'
    ? layerNormalize(values, { gamma, epsilon })
    : rmsNormalize(values, { gamma, epsilon });
  const n = values.length;
  const scaledUpstream = upstream.map((value, index) => value * gamma[index]);
  const meanScaled = mean(scaledUpstream);
  const meanScaledTimesNormalized = dot(scaledUpstream, forward.normalized) / n;
  const inputGradient = scaledUpstream.map((value, index) => {
    const projection = kind === 'layernorm'
      ? meanScaled + forward.normalized[index] * meanScaledTimesNormalized
      : forward.normalized[index] * meanScaledTimesNormalized;
    return (value - projection) / forward.denominator;
  });

  return {
    kind,
    forward,
    inputGradient,
    gammaGradient: upstream.map((value, index) => value * forward.normalized[index]),
    betaGradient: kind === 'layernorm' ? [...upstream] : null,
    inputGradientNorm: normOf(inputGradient),
    upstreamNorm: normOf(upstream),
    gradientSum: inputGradient.reduce((sum, value) => sum + value, 0),
    gradientDotNormalized: dot(inputGradient, forward.normalized),
    gradientDotInput: dot(inputGradient, values),
  };
}

export function invarianceAudit(values, {
  shift = 5,
  scale = 3,
  epsilon = DEFAULT_EPSILON,
} = {}) {
  requireVector(values, 'values');
  if (!Number.isFinite(shift) || !Number.isFinite(scale) || scale === 0) {
    throw new RangeError('shift must be finite and scale finite and non-zero');
  }
  requireEpsilon(epsilon);
  const shifted = values.map((value) => value + shift);
  const scaled = values.map((value) => value * scale);
  const negated = values.map((value) => -value);
  const layer = layerNormalize(values, { epsilon }).normalized;
  const rms = rmsNormalize(values, { epsilon }).normalized;
  return {
    layerShiftDiff: maxAbsDiff(layer, layerNormalize(shifted, { epsilon }).normalized),
    layerScaleDiff: maxAbsDiff(layer, layerNormalize(scaled, { epsilon }).normalized),
    layerNegationSum: maxAbsDiff(layer, layerNormalize(negated, { epsilon }).normalized.map((v) => -v)),
    rmsShiftDiff: maxAbsDiff(rms, rmsNormalize(shifted, { epsilon }).normalized),
    rmsScaleDiff: maxAbsDiff(rms, rmsNormalize(scaled, { epsilon }).normalized),
    rmsNegationSum: maxAbsDiff(rms, rmsNormalize(negated, { epsilon }).normalized.map((v) => -v)),
  };
}

export function epsilonAudit(values, epsilon = DEFAULT_EPSILON) {
  requireVector(values, 'values');
  requireEpsilon(epsilon);
  const result = layerNormalize(values, { epsilon });
  const variance = result.inputStats.variance;
  return {
    variance,
    epsilon,
    normalizedVariance: result.normalizedStats.variance,
    expectedNormalizedVariance: variance / (variance + epsilon),
    denominator: result.denominator,
    localGradientScale: 1 / result.denominator,
  };
}

/** One planted outlier among otherwise-zero features. */
export function outlierAudit({ dimension = 64, magnitude = 100, epsilon = DEFAULT_EPSILON } = {}) {
  if (!Number.isInteger(dimension) || dimension < 2) throw new RangeError('dimension must be an integer >= 2');
  if (!Number.isFinite(magnitude) || magnitude === 0) throw new RangeError('magnitude must be finite and non-zero');
  requireEpsilon(epsilon);
  const values = Array(dimension).fill(0);
  values[0] = magnitude;
  const layer = layerNormalize(values, { epsilon });
  const rms = rmsNormalize(values, { epsilon });
  return {
    dimension,
    magnitude,
    layerOutlier: layer.normalized[0],
    layerOrdinary: layer.normalized[1],
    layerBound: Math.sqrt(dimension - 1),
    rmsOutlier: rms.normalized[0],
    rmsBound: Math.sqrt(dimension),
    layerDenominator: layer.denominator,
    gradientScale: 1 / layer.denominator,
  };
}
