function requireMatrix(matrix, name) {
  if (!Array.isArray(matrix) || matrix.length === 0 || !Array.isArray(matrix[0]) || matrix[0].length === 0) {
    throw new TypeError(`${name} must be a non-empty matrix`);
  }
  const width = matrix[0].length;
  if (matrix.some((row) => !Array.isArray(row) || row.length !== width || row.some((value) => !Number.isFinite(value)))) {
    throw new TypeError(`${name} must be a rectangular finite matrix`);
  }
}

function requirePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer`);
}

function requireNonNegativeInteger(value, name) {
  if (!Number.isInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative integer`);
}

export function effectiveKernelSize(kernelSize, dilation = 1) {
  requirePositiveInteger(kernelSize, 'kernelSize');
  requirePositiveInteger(dilation, 'dilation');
  return dilation * (kernelSize - 1) + 1;
}

export function convOutputSize({ inputSize, kernelSize, stride = 1, padding = 0, dilation = 1 }) {
  requirePositiveInteger(inputSize, 'inputSize');
  requirePositiveInteger(kernelSize, 'kernelSize');
  requirePositiveInteger(stride, 'stride');
  requireNonNegativeInteger(padding, 'padding');
  requirePositiveInteger(dilation, 'dilation');
  const effectiveKernel = effectiveKernelSize(kernelSize, dilation);
  const numerator = inputSize + (2 * padding) - effectiveKernel;
  if (numerator < 0) throw new RangeError('effective kernel cannot exceed the padded input');
  return Math.floor(numerator / stride) + 1;
}

export function stackedReceptiveField(layers) {
  if (!Array.isArray(layers) || layers.length === 0) throw new TypeError('layers must be a non-empty array');
  let receptiveField = 1;
  let jump = 1;
  const trace = layers.map((layer, index) => {
    if (!layer || typeof layer !== 'object') throw new TypeError(`layer ${index + 1} must be an object`);
    const { kernelSize, stride = 1, dilation = 1 } = layer;
    const effectiveKernel = effectiveKernelSize(kernelSize, dilation);
    requirePositiveInteger(stride, `layer ${index + 1} stride`);
    receptiveField += (effectiveKernel - 1) * jump;
    jump *= stride;
    return {
      layer: index + 1,
      effectiveKernel,
      receptiveField,
      jump,
    };
  });
  return { receptiveField, jump, trace };
}

export function conv2dParameterCount({
  inputChannels,
  outputChannels,
  kernelHeight,
  kernelWidth,
  useBias = true,
}) {
  [inputChannels, outputChannels, kernelHeight, kernelWidth].forEach((value, index) => {
    requirePositiveInteger(value, ['inputChannels', 'outputChannels', 'kernelHeight', 'kernelWidth'][index]);
  });
  if (typeof useBias !== 'boolean') throw new TypeError('useBias must be boolean');
  const weights = outputChannels * inputChannels * kernelHeight * kernelWidth;
  const biases = useBias ? outputChannels : 0;
  return { weights, biases, total: weights + biases };
}

export function conv2dLayerSummary({
  batchSize,
  inputChannels,
  inputHeight,
  inputWidth,
  outputChannels,
  kernelSize,
  stride = 1,
  padding = 0,
  dilation = 1,
  useBias = true,
}) {
  [batchSize, inputChannels, inputHeight, inputWidth, outputChannels].forEach((value, index) => {
    requirePositiveInteger(value, ['batchSize', 'inputChannels', 'inputHeight', 'inputWidth', 'outputChannels'][index]);
  });
  const effectiveKernel = effectiveKernelSize(kernelSize, dilation);
  const outputHeight = convOutputSize({ inputSize: inputHeight, kernelSize, stride, padding, dilation });
  const outputWidth = convOutputSize({ inputSize: inputWidth, kernelSize, stride, padding, dilation });
  const parameters = conv2dParameterCount({
    inputChannels,
    outputChannels,
    kernelHeight: kernelSize,
    kernelWidth: kernelSize,
    useBias,
  });

  return {
    inputShape: [batchSize, inputChannels, inputHeight, inputWidth],
    weightShape: [outputChannels, inputChannels, kernelSize, kernelSize],
    outputShape: [batchSize, outputChannels, outputHeight, outputWidth],
    effectiveKernel,
    parameters,
  };
}

export function padInput(input, padding) {
  requireMatrix(input, 'input');
  requireNonNegativeInteger(padding, 'padding');
  if (padding === 0) return input.map((row) => [...row]);
  const width = input[0].length + padding * 2;
  const border = () => Array(width).fill(0);
  return [
    ...Array.from({ length: padding }, border),
    ...input.map((row) => [...Array(padding).fill(0), ...row, ...Array(padding).fill(0)]),
    ...Array.from({ length: padding }, border),
  ];
}

export function flipKernel180(kernel) {
  requireMatrix(kernel, 'kernel');
  return [...kernel].reverse().map((row) => [...row].reverse());
}

export function outputShape(input, kernel, stride = 1) {
  requireMatrix(input, 'input');
  requireMatrix(kernel, 'kernel');
  requirePositiveInteger(stride, 'stride');
  if (kernel.length > input.length || kernel[0].length > input[0].length) {
    throw new RangeError('kernel cannot be larger than input');
  }
  return {
    rows: Math.floor((input.length - kernel.length) / stride) + 1,
    cols: Math.floor((input[0].length - kernel[0].length) / stride) + 1,
  };
}

export function crossCorrelate2d(input, kernel, stride = 1) {
  requireMatrix(input, 'input');
  requireMatrix(kernel, 'kernel');
  requirePositiveInteger(stride, 'stride');
  const shape = outputShape(input, kernel, stride);

  return Array.from({ length: shape.rows }, (_, outRow) => (
    Array.from({ length: shape.cols }, (_, outCol) => {
      let sum = 0;
      const startRow = outRow * stride;
      const startCol = outCol * stride;
      for (let kr = 0; kr < kernel.length; kr += 1) {
        for (let kc = 0; kc < kernel[0].length; kc += 1) {
          sum += input[startRow + kr][startCol + kc] * kernel[kr][kc];
        }
      }
      return sum;
    })
  ));
}

export function mathematicalConvolve2d(input, kernel, stride = 1) {
  return crossCorrelate2d(input, flipKernel180(kernel), stride);
}

export function extractPatch(input, startRow, startCol, rows, cols) {
  requireMatrix(input, 'input');
  [startRow, startCol].forEach((value, index) => {
    if (!Number.isInteger(value) || value < 0) throw new RangeError(`${index === 0 ? 'startRow' : 'startCol'} must be a non-negative integer`);
  });
  requirePositiveInteger(rows, 'rows');
  requirePositiveInteger(cols, 'cols');
  if (startRow + rows > input.length || startCol + cols > input[0].length) throw new RangeError('patch exceeds input bounds');
  return input.slice(startRow, startRow + rows).map((row) => row.slice(startCol, startCol + cols));
}

export function conventionExperiment({ input, kernel }) {
  requireMatrix(input, 'input');
  requireMatrix(kernel, 'kernel');
  const correlation = crossCorrelate2d(input, kernel, 1);
  const convolution = mathematicalConvolve2d(input, kernel, 1);
  return {
    correlation,
    convolution,
    flippedKernel: flipKernel180(kernel),
    identical: correlation.every((row, rowIndex) => row.every((value, colIndex) => value === convolution[rowIndex][colIndex])),
  };
}

// --- Audit additions: where equivariance stops ---

const AUDIT_KERNEL = [[1, 2, 0], [0, -1, 1], [2, 0, -1]];

function auditPattern(size = 14) {
  return Array.from({ length: size }, (_, i) => (
    Array.from({ length: size }, (_, j) => ((i * 7 + j * 13 + i * j) % 5) - 2)
  ));
}

function shiftRight(input, shift) {
  return input.map((row) => row.map((_, j) => (j >= shift ? row[j - shift] : 0)));
}

function maxShiftError(baseOut, shiftedOut, outShift) {
  let worst = 0;
  for (let i = 1; i < baseOut.length - 1; i += 1) {
    for (let j = outShift + 1; j < baseOut[0].length - 1; j += 1) {
      worst = Math.max(worst, Math.abs(shiftedOut[i][j] - baseOut[i][j - outShift]));
    }
  }
  return worst;
}

export function shiftEquivariance() {
  const input = auditPattern();
  const stride1 = crossCorrelate2d(input, AUDIT_KERNEL, 1);
  const stride1Shifted = crossCorrelate2d(shiftRight(input, 1), AUDIT_KERNEL, 1);
  const stride2 = crossCorrelate2d(input, AUDIT_KERNEL, 2);
  const stride2Shift1 = crossCorrelate2d(shiftRight(input, 1), AUDIT_KERNEL, 2);
  const stride2Shift2 = crossCorrelate2d(shiftRight(input, 2), AUDIT_KERNEL, 2);
  return {
    stride1Shift1Error: maxShiftError(stride1, stride1Shifted, 1),
    stride2Shift2Error: maxShiftError(stride2, stride2Shift2, 1),
    // A one-pixel shift has no integer output shift at stride 2; compare
    // against the unshifted output, the best a reader could hope for.
    stride2Shift1Error: maxShiftError(stride2, stride2Shift1, 0),
  };
}

export function strideAliasing() {
  const checker = [Array.from({ length: 16 }, (_, j) => (j % 2 === 0 ? 1 : -1))];
  const shifted = [checker[0].map((_, j) => (j === 0 ? 0 : checker[0][j - 1]))];
  const sample = (row) => crossCorrelate2d(row, [[1]], 2)[0];
  const blur = (row) => crossCorrelate2d(row, [[0.5, 0.5]], 2)[0];
  return {
    sampledPhase0: sample(checker),
    sampledPhase1: sample(shifted).slice(1),
    blurredPhase0: blur(checker),
    blurredPhase1: blur(shifted).slice(1),
  };
}

export function padInputReplicate(input, padding) {
  requireMatrix(input, 'input');
  requireNonNegativeInteger(padding, 'padding');
  const clamp = (value, max) => Math.min(Math.max(value, 0), max);
  return Array.from({ length: input.length + padding * 2 }, (_, i) => (
    Array.from({ length: input[0].length + padding * 2 }, (_, j) => (
      input[clamp(i - padding, input.length - 1)][clamp(j - padding, input[0].length - 1)]
    ))
  ));
}

export function borderResponse() {
  const constant = Array.from({ length: 8 }, () => Array(8).fill(1));
  const meanKernel = Array.from({ length: 3 }, () => Array(3).fill(1 / 9));
  const zero = crossCorrelate2d(padInput(constant, 1), meanKernel, 1);
  const replicate = crossCorrelate2d(padInputReplicate(constant, 1), meanKernel, 1);
  return {
    zeroCorner: zero[0][0],
    zeroEdge: zero[0][4],
    zeroInterior: zero[4][4],
    replicateCorner: replicate[0][0],
    replicateEdge: replicate[0][4],
  };
}

export function dilationCoverage(dilations) {
  if (!Array.isArray(dilations) || dilations.length === 0) throw new TypeError('dilations must be a non-empty array');
  let offsets = new Set([0]);
  dilations.forEach((dilation) => {
    requirePositiveInteger(dilation, 'dilation');
    const next = new Set();
    offsets.forEach((offset) => {
      [-dilation, 0, dilation].forEach((tap) => next.add(offset + tap));
    });
    offsets = next;
  });
  const sorted = [...offsets].sort((a, b) => a - b);
  const width = sorted[sorted.length - 1] - sorted[0] + 1;
  return {
    offsets: sorted,
    width,
    reachable: offsets.size * offsets.size,
    footprint: width * width,
    coverage: (offsets.size * offsets.size) / (width * width),
  };
}

export function depthwiseSeparableCost({ inputChannels, outputChannels, kernelSize }) {
  [inputChannels, outputChannels, kernelSize].forEach((value, index) => {
    requirePositiveInteger(value, ['inputChannels', 'outputChannels', 'kernelSize'][index]);
  });
  const standard = outputChannels * inputChannels * kernelSize * kernelSize;
  const separable = inputChannels * kernelSize * kernelSize + inputChannels * outputChannels;
  return { standard, separable, ratio: separable / standard, saving: standard / separable };
}

export function effectiveReceptiveField(layers) {
  requirePositiveInteger(layers, 'layers');
  // Equal-weight 3-tap stack: exact influence distribution of one output
  // over input offsets in one dimension.
  let distribution = [1];
  for (let layer = 0; layer < layers; layer += 1) {
    const next = Array(distribution.length + 2).fill(0);
    distribution.forEach((mass, index) => {
      [-1, 0, 1].forEach((tap) => { next[index + tap + 1] += mass / 3; });
    });
    distribution = next;
  }
  const centre = layers;
  const variance = distribution.reduce((sum, mass, index) => sum + mass * (index - centre) ** 2, 0);
  const centralMass = distribution.reduce(
    (sum, mass, index) => (Math.abs(index - centre) <= 2 ? sum + mass : sum),
    0,
  );
  return {
    theoreticalWidth: 2 * layers + 1,
    standardDeviation: Math.sqrt(variance),
    centralMass,
    centreMass: distribution[centre],
  };
}
