function validateVector(values, name) {
  if (!Array.isArray(values) || values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty finite array`);
  }
}

export function softmax(logits) {
  validateVector(logits, 'logits');
  const max = Math.max(...logits);
  const exps = logits.map((value) => Math.exp(value - max));
  const total = exps.reduce((sum, value) => sum + value, 0);
  return exps.map((value) => value / total);
}

export function expectedReturn(probabilities, returns) {
  validateVector(probabilities, 'probabilities');
  validateVector(returns, 'returns');
  if (probabilities.length !== returns.length) throw new RangeError('vector lengths must match');
  return probabilities.reduce((sum, probability, index) => sum + probability * returns[index], 0);
}

export function scoreFunctionGradient(probabilities, actionIndex) {
  validateVector(probabilities, 'probabilities');
  if (!Number.isInteger(actionIndex) || actionIndex < 0 || actionIndex >= probabilities.length) throw new RangeError('actionIndex out of range');
  return probabilities.map((probability, index) => (index === actionIndex ? 1 : 0) - probability);
}

export function reinforceGradient(logits, actionIndex, advantage) {
  if (!Number.isFinite(advantage)) throw new TypeError('advantage must be finite');
  const probabilities = softmax(logits);
  return scoreFunctionGradient(probabilities, actionIndex).map((value) => advantage * value);
}

export function applyGradientAscent(logits, gradient, learningRate) {
  validateVector(logits, 'logits');
  validateVector(gradient, 'gradient');
  if (logits.length !== gradient.length) throw new RangeError('vector lengths must match');
  if (!Number.isFinite(learningRate) || learningRate < 0) throw new RangeError('learningRate must be non-negative');
  return logits.map((value, index) => value + learningRate * gradient[index]);
}

export function exactPolicyGradient(logits, actionReturns) {
  const probabilities = softmax(logits);
  validateVector(actionReturns, 'actionReturns');
  if (probabilities.length !== actionReturns.length) throw new RangeError('vector lengths must match');
  const objective = expectedReturn(probabilities, actionReturns);
  return {
    probabilities,
    objective,
    gradient: probabilities.map((probability, index) => probability * (actionReturns[index] - objective)),
  };
}

export function expectedReinforceGradient(logits, actionReturns, baseline = 0) {
  if (!Number.isFinite(baseline)) throw new TypeError('baseline must be finite');
  const probabilities = softmax(logits);
  const gradient = Array.from({ length: logits.length }, () => 0);
  probabilities.forEach((probability, actionIndex) => {
    const sampleGradient = scoreFunctionGradient(probabilities, actionIndex);
    const advantage = actionReturns[actionIndex] - baseline;
    sampleGradient.forEach((value, index) => {
      gradient[index] += probability * advantage * value;
    });
  });
  return gradient;
}

export function reinforceGradientVariance(logits, actionReturns, baseline = 0) {
  const probabilities = softmax(logits);
  const mean = expectedReinforceGradient(logits, actionReturns, baseline);
  let variance = 0;
  probabilities.forEach((probability, actionIndex) => {
    const sample = scoreFunctionGradient(probabilities, actionIndex).map((value) => value * (actionReturns[actionIndex] - baseline));
    const squaredDistance = sample.reduce((sum, value, index) => sum + (value - mean[index]) ** 2, 0);
    variance += probability * squaredDistance;
  });
  return variance;
}

export function buildPolicyGradientStep({ logits, actionReturns, sampledAction, sampledReturn, baseline, learningRate }) {
  const before = softmax(logits);
  const advantage = sampledReturn - baseline;
  const gradient = reinforceGradient(logits, sampledAction, advantage);
  const nextLogits = applyGradientAscent(logits, gradient, learningRate);
  const after = softmax(nextLogits);
  const exact = exactPolicyGradient(logits, actionReturns);
  const zeroBaselineVariance = reinforceGradientVariance(logits, actionReturns, 0);
  const selectedBaselineVariance = reinforceGradientVariance(logits, actionReturns, baseline);
  return {
    before,
    after,
    advantage,
    gradient,
    nextLogits,
    exactGradient: exact.gradient,
    objective: exact.objective,
    zeroBaselineVariance,
    selectedBaselineVariance,
    gradientSum: gradient.reduce((sum, value) => sum + value, 0),
  };
}

// --- Seeded Monte Carlo estimator lab -------------------------------------
// Toy bandit: action a pays G = scale * mu[a] + offset + noiseStd * eps.
// The exact gradient is scale * pi * (mu - J): the offset cancels in
// expectation for any action-independent baseline, but not in variance.

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function sampleAction(probabilities, uniform) {
  let cumulative = 0;
  for (let index = 0; index < probabilities.length; index += 1) {
    cumulative += probabilities[index];
    if (uniform < cumulative) return index;
  }
  return probabilities.length - 1;
}

function validateRewardParams({ scale = 1, offset = 0, noiseStd = 0 }) {
  if (!Number.isFinite(scale) || !Number.isFinite(offset)) throw new TypeError('scale and offset must be finite');
  if (!Number.isFinite(noiseStd) || noiseStd < 0) throw new RangeError('noiseStd must be non-negative');
}

export function meanReward(logits, actionMeans, { scale = 1, offset = 0 } = {}) {
  validateRewardParams({ scale, offset });
  return scale * expectedReturn(softmax(logits), actionMeans) + offset;
}

// Baseline minimising trace variance E||(G-b) s||^2: b* = E[G||s||^2]/E||s||^2.
// This is not J in general; J is merely a good, interpretable choice.
export function optimalBaseline(logits, actionMeans, { scale = 1, offset = 0 } = {}) {
  validateRewardParams({ scale, offset });
  const probabilities = softmax(logits);
  let numerator = 0;
  let denominator = 0;
  probabilities.forEach((probability, actionIndex) => {
    const score = scoreFunctionGradient(probabilities, actionIndex);
    const normSquared = score.reduce((sum, value) => sum + value ** 2, 0);
    numerator += probability * (scale * actionMeans[actionIndex] + offset) * normSquared;
    denominator += probability * normSquared;
  });
  return numerator / denominator;
}

// Exact trace variance of one sampled gradient (G - b) * s_a.
export function exactEstimatorVariance(logits, actionMeans, { scale = 1, offset = 0, noiseStd = 0, baseline = 0 } = {}) {
  validateRewardParams({ scale, offset, noiseStd });
  if (!Number.isFinite(baseline)) throw new TypeError('baseline must be finite');
  const probabilities = softmax(logits);
  const exact = exactPolicyGradient(logits, actionMeans).gradient.map((value) => scale * value);
  let secondMoment = 0;
  probabilities.forEach((probability, actionIndex) => {
    const score = scoreFunctionGradient(probabilities, actionIndex);
    const normSquared = score.reduce((sum, value) => sum + value ** 2, 0);
    const centred = scale * actionMeans[actionIndex] + offset - baseline;
    secondMoment += probability * (centred ** 2 + noiseStd ** 2) * normSquared;
  });
  return secondMoment - exact.reduce((sum, value) => sum + value ** 2, 0);
}

export function monteCarloGradientEstimates({
  logits, actionMeans, scale = 1, offset = 0, noiseStd = 1,
  batchSize = 16, replicates = 400, seed = 7,
}) {
  validateRewardParams({ scale, offset, noiseStd });
  if (!Number.isInteger(batchSize) || batchSize <= 0) throw new RangeError('batchSize must be a positive integer');
  if (!Number.isInteger(replicates) || replicates <= 0) throw new RangeError('replicates must be a positive integer');
  const probabilities = softmax(logits);
  const exactGradient = exactPolicyGradient(logits, actionMeans).gradient.map((value) => scale * value);
  const baselines = {
    none: 0,
    mean: meanReward(logits, actionMeans, { scale, offset }),
    optimal: optimalBaseline(logits, actionMeans, { scale, offset }),
  };
  const random = mulberry32(seed);
  const sums = Object.fromEntries(Object.keys(baselines).map((key) => [key, new Array(logits.length).fill(0)]));
  const squaredErrors = Object.fromEntries(Object.keys(baselines).map((key) => [key, 0]));
  for (let replicate = 0; replicate < replicates; replicate += 1) {
    const batch = Object.fromEntries(Object.keys(baselines).map((key) => [key, new Array(logits.length).fill(0)]));
    for (let sample = 0; sample < batchSize; sample += 1) {
      const action = sampleAction(probabilities, random());
      const reward = scale * actionMeans[action] + offset + noiseStd * gaussian(random);
      const score = scoreFunctionGradient(probabilities, action);
      for (const [key, baseline] of Object.entries(baselines)) {
        score.forEach((value, index) => { batch[key][index] += ((reward - baseline) * value) / batchSize; });
      }
    }
    for (const key of Object.keys(baselines)) {
      batch[key].forEach((value, index) => {
        sums[key][index] += value / replicates;
        squaredErrors[key] += ((value - exactGradient[index]) ** 2) / replicates;
      });
    }
  }
  const estimators = {};
  for (const [key, baseline] of Object.entries(baselines)) {
    estimators[key] = {
      baseline,
      meanGradient: sums[key],
      empiricalMse: squaredErrors[key],
      exactVariance: exactEstimatorVariance(logits, actionMeans, { scale, offset, noiseStd, baseline }) / batchSize,
    };
  }
  return { exactGradient, estimators };
}

// --- Return-to-go vs full return (two steps, same policy both steps) ------
// Objective E[r0 + gamma r1]; exact gradient (1 + gamma) * g.
// Full return credits a1 with r0 it cannot influence; return-to-go drops it.
// Exact enumeration over (a0, a1) plus analytic reward-noise moments.
export function returnToGoComparison({ logits, actionMeans, noiseStd = 1, gamma = 1 }) {
  if (!Number.isFinite(noiseStd) || noiseStd < 0) throw new RangeError('noiseStd must be non-negative');
  if (!Number.isFinite(gamma) || gamma < 0 || gamma > 1) throw new RangeError('gamma must be in [0, 1]');
  const probabilities = softmax(logits);
  const objective = expectedReturn(probabilities, actionMeans);
  const exactGradient = exactPolicyGradient(logits, actionMeans).gradient.map((value) => (1 + gamma) * value);
  const variants = {
    full: { baseline0: 0, baseline1: 0, creditPast: true },
    returnToGo: { baseline0: 0, baseline1: 0, creditPast: false },
    returnToGoBaseline: { baseline0: (1 + gamma) * objective, baseline1: objective, creditPast: false },
  };
  const results = {};
  for (const [key, variant] of Object.entries(variants)) {
    const mean = new Array(logits.length).fill(0);
    let secondMoment = 0;
    probabilities.forEach((p0, a0) => {
      probabilities.forEach((p1, a1) => {
        const weight = p0 * p1;
        const s0 = scoreFunctionGradient(probabilities, a0);
        const s1 = scoreFunctionGradient(probabilities, a1);
        const return0 = actionMeans[a0] + gamma * actionMeans[a1];
        const return1 = variant.creditPast ? return0 : actionMeans[a1];
        const estimate = s0.map((value, index) => (
          value * (return0 - variant.baseline0)
          + gamma * s1[index] * (return1 - variant.baseline1)
        ));
        estimate.forEach((value, index) => { mean[index] += weight * value; });
        // Noise: eps0 enters with coefficient s0 (+ gamma*s1 if credited past),
        // eps1 with gamma*s0 + gamma*s1 (full) or gamma*s0 + gamma*s1 (rtg too:
        // s0 sees gamma*r1, gamma*s1 sees r1). Only eps0 differs.
        const coeff0 = s0.map((value, index) => value + (variant.creditPast ? gamma * s1[index] : 0));
        const coeff1 = s0.map((value, index) => gamma * value + gamma * s1[index]);
        const noiseSecond = noiseStd ** 2 * (
          coeff0.reduce((sum, value) => sum + value ** 2, 0)
          + coeff1.reduce((sum, value) => sum + value ** 2, 0)
        );
        secondMoment += weight * (estimate.reduce((sum, value) => sum + value ** 2, 0) + noiseSecond);
      });
    });
    results[key] = {
      mean,
      variance: secondMoment - mean.reduce((sum, value) => sum + value ** 2, 0),
    };
  }
  return { exactGradient, objective, variants: results };
}

// --- Entropy bonus and Gaussian policy ------------------------------------
export function policyEntropy(probabilities) {
  validateVector(probabilities, 'probabilities');
  return -probabilities.reduce((sum, p) => (p > 0 ? sum + p * Math.log(p) : sum), 0);
}

export function entropyGradient(logits) {
  const probabilities = softmax(logits);
  const entropy = policyEntropy(probabilities);
  return probabilities.map((p) => -p * (Math.log(Math.max(p, 1e-300)) + entropy));
}

export function gaussianScore(mu, sigma, action) {
  if (!Number.isFinite(mu) || !Number.isFinite(action)) throw new TypeError('mu and action must be finite');
  if (!Number.isFinite(sigma) || sigma <= 0) throw new RangeError('sigma must be positive');
  return {
    dLogProbDMu: (action - mu) / sigma ** 2,
    dLogProbDSigma: ((action - mu) ** 2) / sigma ** 3 - 1 / sigma,
    entropy: 0.5 * Math.log(2 * Math.PI * Math.E * sigma ** 2),
  };
}

// --- Seeded softmax training, common random numbers across strategies -----
export function trainSoftmaxPolicy({
  initialLogits, actionMeans, offset = 0, noiseStd = 1, batchSize = 8,
  learningRate = 0.1, iterations = 120, useBaseline = true, entropyBeta = 0, seed = 11,
}) {
  validateRewardParams({ offset, noiseStd });
  if (!Number.isInteger(batchSize) || batchSize <= 0) throw new RangeError('batchSize must be a positive integer');
  if (!Number.isInteger(iterations) || iterations <= 0) throw new RangeError('iterations must be a positive integer');
  if (!Number.isFinite(learningRate) || learningRate < 0) throw new RangeError('learningRate must be non-negative');
  if (!Number.isFinite(entropyBeta) || entropyBeta < 0) throw new RangeError('entropyBeta must be non-negative');
  const random = mulberry32(seed);
  const draws = Array.from({ length: iterations * batchSize }, () => ({ uniform: random(), noise: gaussian(random) }));
  let logits = [...initialLogits];
  const history = [];
  for (let iteration = 0; iteration <= iterations; iteration += 1) {
    const probabilities = softmax(logits);
    history.push({
      iteration,
      objective: expectedReturn(probabilities, actionMeans),
      probabilities: [...probabilities],
      entropy: policyEntropy(probabilities),
    });
    if (iteration === iterations) break;
    const baseline = useBaseline ? meanReward(logits, actionMeans, { offset }) : 0;
    const gradient = new Array(logits.length).fill(0);
    for (let sample = 0; sample < batchSize; sample += 1) {
      const draw = draws[iteration * batchSize + sample];
      const action = sampleAction(probabilities, draw.uniform);
      const reward = actionMeans[action] + offset + noiseStd * draw.noise;
      const score = scoreFunctionGradient(probabilities, action);
      score.forEach((value, index) => { gradient[index] += ((reward - baseline) * value) / batchSize; });
    }
    if (entropyBeta > 0) {
      entropyGradient(logits).forEach((value, index) => { gradient[index] += entropyBeta * value; });
    }
    logits = applyGradientAscent(logits, gradient, learningRate);
  }
  return history;
}
