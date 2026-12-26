import {
  ACTIVATION_PROFILES,
  GAUSSIAN_INTEGRATION,
  HEALTH_THRESHOLDS,
  INITIALIZATION_METHODS,
} from './initializationConstants.js';

function requirePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer`);
}

function requireFinite(value, name) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

function requireKnownKey(collection, key, name) {
  if (!Object.hasOwn(collection, key)) throw new RangeError(`Unknown ${name}: ${key}`);
}

export function weightVariance(method, { fanIn, fanOut }) {
  requireKnownKey(INITIALIZATION_METHODS, method, 'initialization method');
  requirePositiveInteger(fanIn, 'fanIn');
  requirePositiveInteger(fanOut, 'fanOut');

  switch (method) {
    case 'tiny': return 0.0064 / fanIn;
    case 'xavier': return 2 / (fanIn + fanOut);
    case 'heFanIn': return 2 / fanIn;
    case 'heFanOut': return 2 / fanOut;
    case 'huge': return 9 / fanIn;
    default: throw new RangeError(`Unknown initialization method: ${method}`);
  }
}

export function buildWidthSchedule({ inputWidth, hiddenWidth, layers }) {
  requirePositiveInteger(inputWidth, 'inputWidth');
  requirePositiveInteger(hiddenWidth, 'hiddenWidth');
  requirePositiveInteger(layers, 'layers');
  return [inputWidth, ...Array.from({ length: layers }, () => hiddenWidth)];
}

export function classifyScale(scale) {
  if (!Number.isFinite(scale) || scale < 0) throw new RangeError('scale must be a finite non-negative number');
  if (scale < HEALTH_THRESHOLDS.vanishing) return 'vanishing';
  if (scale > HEALTH_THRESHOLDS.exploding) return 'exploding';
  return 'stable';
}

function gaussianExpectation(fn) {
  const { minStandardDeviations: min, maxStandardDeviations: max, steps } = GAUSSIAN_INTEGRATION;
  const h = (max - min) / steps;
  let weightedSum = 0;

  for (let index = 0; index <= steps; index += 1) {
    const x = min + (index * h);
    const density = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
    const coefficient = index === 0 || index === steps ? 1 : index % 2 === 0 ? 2 : 4;
    weightedSum += coefficient * fn(x) * density;
  }

  return (h / 3) * weightedSum;
}

export function activationMoments(activation, preActivationSecondMoment) {
  requireKnownKey(ACTIVATION_PROFILES, activation, 'activation');
  requireFinite(preActivationSecondMoment, 'preActivationSecondMoment');
  if (preActivationSecondMoment < 0) throw new RangeError('preActivationSecondMoment must be non-negative');

  if (activation === 'linear') {
    return { activationSecondMoment: preActivationSecondMoment, derivativeSecondMoment: 1 };
  }

  if (activation === 'relu') {
    return { activationSecondMoment: 0.5 * preActivationSecondMoment, derivativeSecondMoment: 0.5 };
  }

  const standardDeviation = Math.sqrt(preActivationSecondMoment);
  const activationSecondMoment = gaussianExpectation((standardNormal) => {
    const value = Math.tanh(standardDeviation * standardNormal);
    return value * value;
  });
  const derivativeSecondMoment = gaussianExpectation((standardNormal) => {
    const value = Math.tanh(standardDeviation * standardNormal);
    const derivative = 1 - (value * value);
    return derivative * derivative;
  });

  return { activationSecondMoment, derivativeSecondMoment };
}

export function analyzeInitialization({ method, activation, inputWidth, hiddenWidth, layers }) {
  requireKnownKey(INITIALIZATION_METHODS, method, 'initialization method');
  requireKnownKey(ACTIVATION_PROFILES, activation, 'activation');
  const widths = buildWidthSchedule({ inputWidth, hiddenWidth, layers });
  let activationSecondMoment = 1;

  const forwardLayers = widths.slice(0, -1).map((fanIn, index) => {
    const fanOut = widths[index + 1];
    const variance = weightVariance(method, { fanIn, fanOut });
    const preActivationSecondMoment = fanIn * variance * activationSecondMoment;
    const moments = activationMoments(activation, preActivationSecondMoment);
    const forwardGain = activationSecondMoment === 0 ? 0 : moments.activationSecondMoment / activationSecondMoment;
    const layer = {
      layerNumber: index + 1,
      fanIn,
      fanOut,
      weightVariance: variance,
      weightStd: Math.sqrt(variance),
      inputActivationSecondMoment: activationSecondMoment,
      preActivationSecondMoment,
      activationSecondMoment: moments.activationSecondMoment,
      derivativeSecondMoment: moments.derivativeSecondMoment,
      forwardGain,
      forwardHealth: classifyScale(moments.activationSecondMoment),
    };
    activationSecondMoment = moments.activationSecondMoment;
    return layer;
  });

  let gradientSecondMoment = 1;
  const backwardSeries = [];
  const layersWithBackward = [...forwardLayers];

  for (let index = layersWithBackward.length - 1; index >= 0; index -= 1) {
    const layer = layersWithBackward[index];
    const backwardGain = layer.fanOut * layer.weightVariance * layer.derivativeSecondMoment;
    const gradientInSecondMoment = gradientSecondMoment * backwardGain;
    layersWithBackward[index] = {
      ...layer,
      gradientOutSecondMoment: gradientSecondMoment,
      gradientInSecondMoment,
      backwardGain,
      backwardHealth: classifyScale(gradientInSecondMoment),
    };
    backwardSeries.push({
      depth: layersWithBackward.length - index,
      layerNumber: layer.layerNumber,
      fanIn: layer.fanIn,
      fanOut: layer.fanOut,
      gain: backwardGain,
      scale: gradientInSecondMoment,
      health: classifyScale(gradientInSecondMoment),
    });
    gradientSecondMoment = gradientInSecondMoment;
  }

  const forwardSeries = layersWithBackward.map((layer) => ({
    depth: layer.layerNumber,
    layerNumber: layer.layerNumber,
    fanIn: layer.fanIn,
    fanOut: layer.fanOut,
    gain: layer.forwardGain,
    scale: layer.activationSecondMoment,
    health: layer.forwardHealth,
  }));
  const finalForward = activationSecondMoment;
  const finalBackward = gradientSecondMoment;
  const forwardHealth = classifyScale(finalForward);
  const backwardHealth = classifyScale(finalBackward);
  const saturatedLayerCount = activation === 'tanh'
    ? layersWithBackward.filter((layer) => layer.derivativeSecondMoment < HEALTH_THRESHOLDS.tanhDerivativeSaturated).length
    : 0;

  return {
    method,
    activation,
    widths,
    layers: layersWithBackward,
    forwardSeries,
    backwardSeries,
    finalForward,
    finalBackward,
    forwardHealth,
    backwardHealth,
    healthAgreement: forwardHealth === backwardHealth,
    hiddenGradientFailure: forwardHealth === 'stable' && backwardHealth !== 'stable',
    saturatedLayerCount,
  };
}

export function compareInitializers({ activation, inputWidth, hiddenWidth, layers }) {
  return Object.keys(INITIALIZATION_METHODS).map((method) => analyzeInitialization({
    method,
    activation,
    inputWidth,
    hiddenWidth,
    layers,
  }));
}

export function symmetryStep({ input, target, hiddenWeight, outputWeight, learningRate, perturbation = 0 }) {
  [input, target, hiddenWeight, outputWeight, learningRate, perturbation].forEach((value, index) => {
    requireFinite(value, ['input', 'target', 'hiddenWeight', 'outputWeight', 'learningRate', 'perturbation'][index]);
  });
  if (learningRate <= 0) throw new RangeError('learningRate must be positive');

  const hiddenWeights = [hiddenWeight, hiddenWeight + perturbation];
  const outputWeights = [outputWeight, outputWeight];
  const hidden = hiddenWeights.map((weight) => Math.tanh(weight * input));
  const prediction = hidden.reduce((sum, value, index) => sum + (value * outputWeights[index]), 0);
  const error = prediction - target;
  const hiddenGradients = hidden.map((value, index) => error * outputWeights[index] * (1 - (value * value)) * input);
  const outputGradients = hidden.map((value) => error * value);
  const nextHiddenWeights = hiddenWeights.map((weight, index) => weight - (learningRate * hiddenGradients[index]));
  const nextOutputWeights = outputWeights.map((weight, index) => weight - (learningRate * outputGradients[index]));

  return {
    hiddenWeights,
    outputWeights,
    hidden,
    prediction,
    loss: 0.5 * error * error,
    hiddenGradients,
    outputGradients,
    nextHiddenWeights,
    nextOutputWeights,
    symmetryBrokenBefore: Math.abs(hiddenWeights[0] - hiddenWeights[1]) > 1e-12,
    symmetryBrokenAfter: Math.abs(nextHiddenWeights[0] - nextHiddenWeights[1]) > 1e-12,
  };
}

export function scaleToPercent(scale) {
  if (!Number.isFinite(scale) || scale < 0) return 100;
  if (scale === 0) return 4;
  const logScale = Math.log10(scale);
  return Math.min(100, Math.max(4, 50 + logScale * 24));
}

// --- Depth, residual and correlation additions (audit) ---

function erfApprox(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

const GAIN_ACTIVATIONS = {
  linear: { fn: (z) => z, derivative: () => 1 },
  relu: { fn: (z) => Math.max(0, z), derivative: (z) => (z > 0 ? 1 : 0) },
  leaky01: { fn: (z) => (z > 0 ? z : 0.1 * z), derivative: (z) => (z > 0 ? 1 : 0.1) },
  gelu: {
    fn: (z) => z * 0.5 * (1 + erfApprox(z / Math.SQRT2)),
    derivative: (z) => 0.5 * (1 + erfApprox(z / Math.SQRT2)) + z * Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI),
  },
  silu: {
    fn: (z) => z / (1 + Math.exp(-z)),
    derivative: (z) => { const s = 1 / (1 + Math.exp(-z)); return s + z * s * (1 - s); },
  },
  tanh: { fn: (z) => Math.tanh(z), derivative: (z) => 1 - Math.tanh(z) ** 2 },
  sigmoid: {
    fn: (z) => 1 / (1 + Math.exp(-z)),
    derivative: (z) => { const s = 1 / (1 + Math.exp(-z)); return s * (1 - s); },
  },
};

// Moments of f(z), z ~ N(0,1), by the same Gaussian quadrature as tanh above.
// `multiplier` is the local std multiplier restoring the second moment at
// this operating point; for mean-shifted activations it does not remove the mean.
export function activationGain(name) {
  requireKnownKey(GAIN_ACTIVATIONS, name, 'gain activation');
  const { fn, derivative } = GAIN_ACTIVATIONS[name];
  if (name === 'relu' || name === 'leaky01') {
    const a = name === 'relu' ? 0 : 0.1;
    const secondMoment = (1 + a * a) / 2;
    return {
      name, mean: (1 - a) / Math.sqrt(2 * Math.PI), secondMoment,
      variance: secondMoment - ((1 - a) / Math.sqrt(2 * Math.PI)) ** 2,
      derivativeSecondMoment: secondMoment, multiplier: 1 / Math.sqrt(secondMoment),
    };
  }
  const mean = gaussianExpectation(fn);
  const secondMoment = gaussianExpectation((z) => fn(z) ** 2);
  const derivativeSecondMoment = gaussianExpectation((z) => derivative(z) ** 2);
  return {
    name,
    mean,
    secondMoment,
    variance: secondMoment - mean * mean,
    derivativeSecondMoment,
    multiplier: 1 / Math.sqrt(secondMoment),
  };
}

export function activationGainTable() {
  return Object.keys(GAIN_ACTIVATIONS).map(activationGain);
}

// Residual stream x <- x + scale * F(x), branch output second moment 1 and
// uncorrelated with the stream: variance adds, it does not multiply.
export function residualVariance({ blocks, addsPerBlock = 2, mode = 'unscaled' }) {
  requirePositiveInteger(blocks, 'blocks');
  requirePositiveInteger(addsPerBlock, 'addsPerBlock');
  const scale = mode === 'unscaled' ? 1
    : mode === 'depthScaled' ? 1 / Math.sqrt(addsPerBlock * blocks)
      : mode === 'zeroBranch' ? 0
        : (() => { throw new RangeError(`Unknown residual mode: ${mode}`); })();
  return { blocks, addsPerBlock, mode, scale, variance: 1 + addsPerBlock * blocks * scale * scale };
}

// Arc-cosine map: correlation of ReLU outputs for unit-variance Gaussian
// pre-activations with input correlation c. Fixed point c = 1.
export function reluCorrelation(c) {
  requireFinite(c, 'c');
  if (c < -1 || c > 1) throw new RangeError('c must lie in [-1, 1]');
  const theta = Math.acos(Math.min(1, Math.max(-1, c)));
  return (Math.sin(theta) + (Math.PI - theta) * Math.cos(theta)) / Math.PI;
}

export function correlationAfterDepth(c0, depth) {
  requirePositiveInteger(depth, 'depth');
  let c = c0;
  const series = [c];
  for (let i = 0; i < depth; i += 1) { c = reluCorrelation(c); series.push(c); }
  return series;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seeded depth propagation of a unit vector through linear layers.
// Gaussian weights Var = 1/width preserve E||x||^2 but not ||x||;
// Householder-orthogonal layers preserve the norm exactly.
export function depthNormSpread({ width = 64, depth = 50, trials = 24, seed = 7 } = {}) {
  requirePositiveInteger(width, 'width');
  requirePositiveInteger(depth, 'depth');
  requirePositiveInteger(trials, 'trials');
  const random = mulberry32(seed);
  const gaussian = () => {
    const u = Math.max(random(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  };
  const gaussianNorms = [];
  const orthogonalNorms = [];
  for (let trial = 0; trial < trials; trial += 1) {
    let x = Array.from({ length: width }, gaussian);
    const xNorm = Math.hypot(...x);
    x = x.map((v) => v / xNorm);
    let y = [...x];
    for (let layer = 0; layer < depth; layer += 1) {
      const next = new Array(width).fill(0);
      for (let i = 0; i < width; i += 1) {
        let sum = 0;
        for (let j = 0; j < width; j += 1) sum += gaussian() * x[j];
        next[i] = sum / Math.sqrt(width);
      }
      x = next;
      const v = Array.from({ length: width }, gaussian);
      const vNorm = Math.hypot(...v);
      const unit = v.map((value) => value / vNorm);
      const dot = unit.reduce((sum, value, i) => sum + value * y[i], 0);
      y = y.map((value, i) => value - 2 * dot * unit[i]);
    }
    gaussianNorms.push(Math.hypot(...x));
    orthogonalNorms.push(Math.hypot(...y));
  }
  const logSd = Math.sqrt(depth / (2 * width));
  return {
    width, depth, trials, gaussianNorms, orthogonalNorms,
    gaussianMin: Math.min(...gaussianNorms),
    gaussianMax: Math.max(...gaussianNorms),
    logNormSdApprox: logSd,
  };
}
