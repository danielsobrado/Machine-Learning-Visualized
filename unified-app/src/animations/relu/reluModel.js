export function relu(value) {
  if (!Number.isFinite(value)) throw new RangeError('value must be finite');
  return Math.max(0, value);
}

export function reluDerivative(value) {
  if (!Number.isFinite(value)) throw new RangeError('value must be finite');
  return value > 0 ? 1 : 0;
}

function requireFinite(value, name) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

function requirePositive(value, name) {
  requireFinite(value, name);
  if (value <= 0) throw new RangeError(`${name} must be positive`);
}

export function reluTrainingStep({ input, target, weight, bias, learningRate }) {
  [input, target, weight, bias].forEach((value, index) => {
    requireFinite(value, ['input', 'target', 'weight', 'bias'][index]);
  });
  requirePositive(learningRate, 'learningRate');

  const z = (weight * input) + bias;
  const activation = relu(z);
  const error = activation - target;
  const loss = 0.5 * error * error;
  const localSlope = reluDerivative(z);
  const dLossDz = error * localSlope || 0; // normalize -0 for a dead neuron
  const weightGradient = dLossDz * input;
  const biasGradient = dLossDz;
  const nextWeight = weight - (learningRate * weightGradient);
  const nextBias = bias - (learningRate * biasGradient);

  return {
    z,
    activation,
    error,
    loss,
    localSlope,
    dLossDz,
    weightGradient,
    biasGradient,
    nextWeight,
    nextBias,
    dead: z <= 0,
  };
}

export function simulateReluTraining({ input, target, weight, bias, learningRate, steps }) {
  if (!Number.isInteger(steps) || steps <= 0) throw new RangeError('steps must be a positive integer');
  let currentWeight = weight;
  let currentBias = bias;
  const history = [];

  for (let step = 1; step <= steps; step += 1) {
    const result = reluTrainingStep({
      input,
      target,
      weight: currentWeight,
      bias: currentBias,
      learningRate,
    });
    history.push({ step, weight: currentWeight, bias: currentBias, ...result });
    currentWeight = result.nextWeight;
    currentBias = result.nextBias;
  }

  return {
    history,
    firstDeadStep: history.find((entry) => entry.dead)?.step ?? null,
    final: history.at(-1),
  };
}

export function recoveryProbe({ input, target, weight, bias, learningRate, biasNudge }) {
  requireFinite(biasNudge, 'biasNudge');
  const before = reluTrainingStep({ input, target, weight, bias, learningRate });
  const after = reluTrainingStep({ input, target, weight, bias: bias + biasNudge, learningRate });
  return {
    before,
    after,
    revived: before.dead && !after.dead,
  };
}

// --- Audit additions: regions, dying conditions, He init, mean shift ---
// Everything below is exact arithmetic or seeded simulation, labelled as such
// in the lab. No trained network is involved.

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function binomial(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 0; i < k; i += 1) result = (result * (n - i)) / (i + 1);
  return result;
}

// Upper bound on linear regions one hidden layer of `units` ReLUs can carve
// in R^dimension (Zaslavsky): sum_{j=0}^{dimension} C(units, j). In 1-D that
// is units + 1 breakpoints segments; the bound is attained only in general
// position, so a seeded layer usually realises fewer.
export function regionBound(units, dimension) {
  if (!Number.isInteger(units) || units <= 0) throw new RangeError('units must be a positive integer');
  if (!Number.isInteger(dimension) || dimension <= 0) throw new RangeError('dimension must be a positive integer');
  let total = 0;
  for (let j = 0; j <= Math.min(dimension, units); j += 1) total += binomial(units, j);
  return total;
}

// Count distinct activation patterns of a seeded random layer on a grid over
// [-range, range]^2. A lower bound on the realised region count: regions
// smaller than a grid cell, or outside the window, are missed.
export function gridPatternCount({ units, seed = 7, grid = 161, range = 3 }) {
  if (!Number.isInteger(grid) || grid < 2) throw new RangeError('grid must be an integer >= 2');
  requirePositive(range, 'range');
  const rng = mulberry32(seed);
  const weights = Array.from({ length: units }, () => [gaussian(rng), gaussian(rng), 0.5 * gaussian(rng)]);
  const patterns = new Set();
  for (let i = 0; i < grid; i += 1) {
    const x = -range + (2 * range * i) / (grid - 1);
    for (let j = 0; j < grid; j += 1) {
      const y = -range + (2 * range * j) / (grid - 1);
      let key = '';
      for (const [wx, wy, b] of weights) key += wx * x + wy * y + b > 0 ? '1' : '0';
      patterns.add(key);
    }
  }
  return { patterns: patterns.size, bound: regionBound(units, 2), units };
}

// A unit is dead *on a dataset* iff its largest pre-activation over that
// dataset is <= 0. Then every example gives zero gradient to its incoming
// weights and bias, and (output identically 0) to its outgoing weights too.
// It is not a property of the unit alone: shifting the input distribution,
// or anything upstream, can revive it without its own gradient.
export function deadOnDataset({ weights, bias, dataset }) {
  if (!Array.isArray(weights) || weights.length === 0) throw new RangeError('weights must be a non-empty array');
  if (!Array.isArray(dataset) || dataset.length === 0) throw new RangeError('dataset must be a non-empty array');
  requireFinite(bias, 'bias');
  let maxZ = -Infinity;
  let activeCount = 0;
  for (const point of dataset) {
    if (!Array.isArray(point) || point.length !== weights.length) throw new RangeError('dataset points must match weights length');
    let z = bias;
    for (let i = 0; i < weights.length; i += 1) {
      requireFinite(weights[i], 'weight');
      requireFinite(point[i], 'dataset value');
      z += weights[i] * point[i];
    }
    if (z > maxZ) maxZ = z;
    if (z > 0) activeCount += 1;
  }
  return { maxZ, activeCount, total: dataset.length, dead: maxZ <= 0 };
}

// Fraction of seeded random units dead on a seeded Gaussian dataset, as the
// shared bias shifts down. Dying is mostly a bias/distribution statement.
export function deadFraction({ bias, units = 200, examples = 500, seed = 3 }) {
  requireFinite(bias, 'bias');
  const rng = mulberry32(seed);
  const dataset = Array.from({ length: examples }, () => [gaussian(rng), gaussian(rng)]);
  let dead = 0;
  for (let u = 0; u < units; u += 1) {
    const weights = [gaussian(rng), gaussian(rng)];
    if (deadOnDataset({ weights, bias, dataset }).dead) dead += 1;
  }
  return { bias, dead, units, fraction: dead / units };
}

// Second-moment propagation through a deep ReLU MLP at init. For symmetric
// zero-mean pre-activations E[ReLU(z)^2] = Var(z)/2, so weights with
// Var(w) = gain^2 / fan_in multiply E[x^2] by gain^2/2 per layer. He init
// (gain sqrt(2)) is the fixed point; gain 1 halves the signal every layer.
// Seeded finite-width simulation, biases zero.
export function signalPropagation({ gain, layers = 20, width = 256, seed = 11 }) {
  requirePositive(gain, 'gain');
  if (!Number.isInteger(layers) || layers <= 0) throw new RangeError('layers must be a positive integer');
  if (!Number.isInteger(width) || width <= 0) throw new RangeError('width must be a positive integer');
  const rng = mulberry32(seed);
  let x = Array.from({ length: width }, () => gaussian(rng));
  const secondMoments = [x.reduce((sum, v) => sum + v * v, 0) / width];
  const scale = gain / Math.sqrt(width);
  for (let layer = 0; layer < layers; layer += 1) {
    const y = new Array(width);
    for (let i = 0; i < width; i += 1) {
      let z = 0;
      for (let j = 0; j < width; j += 1) z += gaussian(rng) * scale * x[j];
      y[i] = z > 0 ? z : 0;
    }
    x = y;
    secondMoments.push(x.reduce((sum, v) => sum + v * v, 0) / width);
  }
  return { gain, layers, width, secondMoments, predictedPerLayer: (gain * gain) / 2 };
}

function erf(value) {
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value);
  const t = 1 / (1 + 0.3275911 * x);
  const poly = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-x * x));
}

export const SMOOTH_ACTIVATIONS = Object.freeze({
  relu: (x) => Math.max(0, x),
  gelu: (x) => 0.5 * x * (1 + erf(x / Math.SQRT2)),
  silu: (x) => x / (1 + Math.exp(-x)),
  leaky: (x) => (x > 0 ? x : 0.01 * x),
});

// Mean and variance of f(Z) for Z ~ N(0, 1), by deterministic quadrature.
// ReLU's are exact: mean 1/sqrt(2*pi), variance 1/2 - 1/(2*pi). The positive
// mean is the mean shift the next layer inherits; GELU/SiLU keep a small
// negative lobe instead of a hard zero, which lowers but does not remove it.
export function gaussianMoments(kind) {
  const f = SMOOTH_ACTIVATIONS[kind];
  if (!f) throw new RangeError(`Unknown activation: ${kind}`);
  const steps = 20000;
  const lo = -10;
  const hi = 10;
  const h = (hi - lo) / steps;
  let mean = 0;
  let second = 0;
  for (let i = 0; i <= steps; i += 1) {
    const x = lo + i * h;
    const density = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
    const weight = (i === 0 || i === steps ? 0.5 : 1) * h * density;
    const y = f(x);
    mean += weight * y;
    second += weight * y * y;
  }
  return { kind, mean, variance: second - mean * mean, secondMoment: second };
}

// Minimum output of a smooth activation on the negative side: GELU and SiLU
// dip below zero, ReLU and Leaky (alpha > 0) do not have a finite dip.
export function negativeDip(kind) {
  const f = SMOOTH_ACTIVATIONS[kind];
  if (!f) throw new RangeError(`Unknown activation: ${kind}`);
  let min = Infinity;
  let argmin = 0;
  for (let x = -6; x <= 0; x += 0.0005) {
    const y = f(x);
    if (y < min) {
      min = y;
      argmin = x;
    }
  }
  return { kind, min, argmin };
}
