// Exact audit quantities for training-loop dynamics: schedules, batch noise,
// clipping, EMA, data order, overfitting gap and checkpoint selection bias.

function positive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}
function nonNegative(value, name) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} must be non-negative`);
}
function positiveInt(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer`);
}

// Linear warmup to peak, then cosine decay to floorRatio * peak.
export function scheduleLearningRate({ step, totalSteps, warmupSteps, peak, floorRatio = 0.1 }) {
  nonNegative(step, 'step'); positiveInt(totalSteps, 'totalSteps');
  nonNegative(warmupSteps, 'warmupSteps'); positive(peak, 'peak');
  if (floorRatio < 0 || floorRatio > 1) throw new RangeError('floorRatio must lie in [0, 1]');
  if (warmupSteps >= totalSteps) throw new RangeError('warmupSteps must be below totalSteps');
  if (step < warmupSteps) return peak * (step / warmupSteps);
  const progress = Math.min(1, (step - warmupSteps) / (totalSteps - warmupSteps));
  return peak * (floorRatio + (1 - floorRatio) * (1 + Math.cos(Math.PI * progress)) / 2);
}

// Integral of the schedule in units of peak * steps. Warmup is a triangle;
// the cosine phase averages exactly (1 + floorRatio) / 2 of peak.
export function scheduleArea({ totalSteps, warmupSteps, floorRatio = 0.1 }) {
  positiveInt(totalSteps, 'totalSteps'); nonNegative(warmupSteps, 'warmupSteps');
  if (floorRatio < 0 || floorRatio > 1) throw new RangeError('floorRatio must lie in [0, 1]');
  if (warmupSteps >= totalSteps) throw new RangeError('warmupSteps must be below totalSteps');
  return 0.5 * warmupSteps + (totalSteps - warmupSteps) * (1 + floorRatio) / 2;
}

export function epochAccounting({ examples, batchSize, accumulation = 1, dropLast = false }) {
  positiveInt(examples, 'examples'); positiveInt(batchSize, 'batchSize'); positiveInt(accumulation, 'accumulation');
  const microBatches = dropLast ? Math.floor(examples / batchSize) : Math.ceil(examples / batchSize);
  const optimizerSteps = Math.ceil(microBatches / accumulation);
  const examplesSeen = dropLast ? microBatches * batchSize : examples;
  return {
    microBatches,
    optimizerSteps,
    effectiveBatch: batchSize * accumulation,
    examplesSeen,
    examplesDropped: examples - examplesSeen,
    lastMicroBatchSize: dropLast ? batchSize : examples - (microBatches - 1) * batchSize,
  };
}

// Per-example gradient noise with std sigma averages down as sigma / sqrt(B).
export function gradientNoiseStd(sigma, batchSize) {
  nonNegative(sigma, 'sigma'); positiveInt(batchSize, 'batchSize');
  return sigma / Math.sqrt(batchSize);
}

// Gradient noise scale (McCandlish et al.): batch size where noise and signal
// contribute equally, B_crit = tr(Sigma) / |g|^2.
export function criticalBatchSize(traceCovariance, gradientNormSquared) {
  nonNegative(traceCovariance, 'traceCovariance'); positive(gradientNormSquared, 'gradientNormSquared');
  return traceCovariance / gradientNormSquared;
}

function norm(vector) {
  return Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
}
function angleDegrees(a, b) {
  const cos = a.reduce((sum, v, i) => sum + v * b[i], 0) / (norm(a) * norm(b));
  return Math.acos(Math.min(1, Math.max(-1, cos))) * 180 / Math.PI;
}

// Global-norm clipping rescales the whole vector: direction is preserved.
export function clipGlobalNorm(gradient, maxNorm) {
  positive(maxNorm, 'maxNorm');
  const gradientNorm = norm(gradient);
  const factor = gradientNorm > maxNorm ? maxNorm / gradientNorm : 1;
  const clipped = gradient.map((v) => v * factor);
  return { gradientNorm, factor, clipped, clippedNorm: norm(clipped), angleDegrees: gradientNorm === 0 ? 0 : angleDegrees(gradient, clipped) };
}

// Per-coordinate clipping bounds each component separately and rotates the update.
export function clipPerCoordinate(gradient, limit) {
  positive(limit, 'limit');
  const clipped = gradient.map((v) => Math.min(limit, Math.max(-limit, v)));
  return { clipped, clippedNorm: norm(clipped), angleDegrees: angleDegrees(gradient, clipped) };
}

export function emaHalfLife(decay) {
  if (!(decay > 0 && decay < 1)) throw new RangeError('decay must lie in (0, 1)');
  return Math.log(0.5) / Math.log(decay);
}
export function emaEffectiveWindow(decay) {
  if (!(decay > 0 && decay < 1)) throw new RangeError('decay must lie in (0, 1)');
  return 1 / (1 - decay);
}
// Mean age of the weights inside the EMA, in steps.
export function emaMeanAge(decay) {
  if (!(decay > 0 && decay < 1)) throw new RangeError('decay must lie in (0, 1)');
  return decay / (1 - decay);
}
// Fraction of the EMA still sitting on its initial value after t updates.
export function emaInitialWeight(decay, steps) {
  if (!(decay > 0 && decay < 1)) throw new RangeError('decay must lie in (0, 1)');
  nonNegative(steps, 'steps');
  return decay ** steps;
}

// One spiked gradient displaces the parameter; on a quadratic the excess then
// shrinks by |1 - alpha*lambda| per clean step.
export function spikeDisplacement({ learningRate, spikeGradient, clipNorm = null }) {
  positive(learningRate, 'learningRate'); nonNegative(spikeGradient, 'spikeGradient');
  const effective = clipNorm === null ? spikeGradient : Math.min(spikeGradient, clipNorm);
  return learningRate * effective;
}
export function recoverySteps({ learningRate, curvature, shrinkTo = 0.1 }) {
  positive(learningRate, 'learningRate'); positive(curvature, 'curvature');
  if (!(shrinkTo > 0 && shrinkTo < 1)) throw new RangeError('shrinkTo must lie in (0, 1)');
  const factor = Math.abs(1 - learningRate * curvature);
  if (factor >= 1) return Infinity;
  if (factor === 0) return 1;
  return Math.ceil(Math.log(shrinkTo) / Math.log(factor));
}

// Exact parameter excursion under a given order of per-batch gradients.
export function orderExcursion({ gradients, learningRate }) {
  positive(learningRate, 'learningRate');
  let parameter = 0;
  let maxAbs = 0;
  for (const gradient of gradients) {
    parameter -= learningRate * gradient;
    maxAbs = Math.max(maxAbs, Math.abs(parameter));
  }
  return { finalParameter: parameter, maxExcursion: maxAbs };
}

// OLS with p parameters on n examples, noise variance sigma^2, random design:
// E[train MSE] = sigma^2 (1 - p/n), E[test MSE] = sigma^2 (1 + p/(n-p-1)).
export function olsExpectedErrors({ examples, parameters, noiseVariance = 1 }) {
  positiveInt(examples, 'examples'); positiveInt(parameters, 'parameters'); positive(noiseVariance, 'noiseVariance');
  if (parameters >= examples - 1) throw new RangeError('expected test error is undefined for p >= n - 1');
  return {
    train: noiseVariance * (1 - parameters / examples),
    test: noiseVariance * (1 + parameters / (examples - parameters - 1)),
  };
}

// Expected minimum of k checkpoint scores whose noise is N(0, sigma^2) around
// a common true value: picking the best checkpoint reports a biased score.
export function expectedBestCheckpointBias({ checkpoints, sigma }) {
  positiveInt(checkpoints, 'checkpoints'); nonNegative(sigma, 'sigma');
  if (checkpoints === 1 || sigma === 0) return 0;
  const lo = -8; const hi = 8; const intervals = 8000;
  const h = (hi - lo) / intervals;
  const phi = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  // Cumulative trapezoid CDF on the same grid.
  const cdf = new Float64Array(intervals + 1);
  for (let i = 1; i <= intervals; i += 1) {
    cdf[i] = cdf[i - 1] + h * (phi(lo + (i - 1) * h) + phi(lo + i * h)) / 2;
  }
  let integral = 0;
  for (let i = 0; i <= intervals; i += 1) {
    const x = lo + i * h;
    const weight = i === 0 || i === intervals ? 1 : (i % 2 === 1 ? 4 : 2);
    integral += weight * x * checkpoints * phi(x) * (1 - cdf[i]) ** (checkpoints - 1);
  }
  return sigma * integral * h / 3;
}
