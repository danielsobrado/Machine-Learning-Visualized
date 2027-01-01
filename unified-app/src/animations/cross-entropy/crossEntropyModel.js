function validateVector(values, name) {
  if (!Array.isArray(values) || values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty finite array`);
  }
}

function validateDistribution(probabilities, name) {
  validateVector(probabilities, name);
  if (probabilities.some((value) => value < 0 || value > 1)) throw new RangeError(`${name} must contain probabilities`);
  const total = probabilities.reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 1) > 1e-9) throw new RangeError(`${name} must sum to one`);
}

function validateBatchExamples(examples) {
  if (!Array.isArray(examples) || examples.length === 0) throw new TypeError('examples must be a non-empty array');
  examples.forEach((example, index) => {
    if (!example || !Number.isInteger(example.targetIndex)) throw new TypeError(`examples[${index}] must define targetIndex`);
    validateVector(example.logits, `examples[${index}].logits`);
    if (example.logits.length < 2) throw new RangeError(`examples[${index}] must contain at least two logits`);
    if (example.targetIndex < 0 || example.targetIndex >= example.logits.length) {
      throw new RangeError(`examples[${index}].targetIndex is out of range`);
    }
  });
}

export function logSumExp(logits) {
  validateVector(logits, 'logits');
  const max = Math.max(...logits);
  return max + Math.log(logits.reduce((sum, value) => sum + Math.exp(value - max), 0));
}

export function logSoftmax(logits) {
  const normalizer = logSumExp(logits);
  return logits.map((value) => value - normalizer);
}

export function softmax(logits) {
  return logSoftmax(logits).map((value) => Math.exp(value));
}

export function naiveSoftmax(logits) {
  validateVector(logits, 'logits');
  const exponentials = logits.map((value) => Math.exp(value));
  const total = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / total);
}

export function oneHot(classCount, targetIndex) {
  if (!Number.isInteger(classCount) || classCount < 2) throw new RangeError('classCount must be at least two');
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= classCount) throw new RangeError('targetIndex is out of range');
  return Array.from({ length: classCount }, (_, index) => index === targetIndex ? 1 : 0);
}

export function smoothTarget(target, smoothing) {
  validateDistribution(target, 'target');
  if (!Number.isFinite(smoothing) || smoothing < 0 || smoothing >= 1) throw new RangeError('smoothing must be in [0, 1)');
  const uniform = 1 / target.length;
  return target.map((value) => (1 - smoothing) * value + smoothing * uniform);
}

export function entropy(probabilities) {
  validateDistribution(probabilities, 'probabilities');
  return probabilities.reduce((sum, probability) => probability === 0 ? sum : sum - probability * Math.log(probability), 0);
}

export function categoricalCrossEntropy(target, prediction) {
  validateDistribution(target, 'target');
  validateDistribution(prediction, 'prediction');
  if (target.length !== prediction.length) throw new RangeError('target and prediction must have equal length');
  let total = 0;
  for (let index = 0; index < target.length; index += 1) {
    if (target[index] === 0) continue;
    if (prediction[index] === 0) return Number.POSITIVE_INFINITY;
    total -= target[index] * Math.log(prediction[index]);
  }
  return total;
}

export function crossEntropyFromLogits(target, logits) {
  validateDistribution(target, 'target');
  validateVector(logits, 'logits');
  if (target.length !== logits.length) throw new RangeError('target and logits must have equal length');
  const logProbabilities = logSoftmax(logits);
  return -target.reduce((sum, value, index) => sum + value * logProbabilities[index], 0);
}

export function klDivergence(target, prediction) {
  const ce = categoricalCrossEntropy(target, prediction);
  const h = entropy(target);
  // Gibbs: >= 0 for valid distributions; unclamped so bugs stay visible.
  return Number.isFinite(ce) ? ce - h : ce;
}

export function softmaxCrossEntropyGradient(target, prediction) {
  validateDistribution(target, 'target');
  validateDistribution(prediction, 'prediction');
  if (target.length !== prediction.length) throw new RangeError('target and prediction must have equal length');
  return prediction.map((value, index) => value - target[index]);
}

export function binaryCrossEntropy(target, probability) {
  if (target !== 0 && target !== 1) throw new RangeError('binary target must be zero or one');
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) throw new RangeError('probability must be in [0, 1]');
  if ((target === 1 && probability === 0) || (target === 0 && probability === 1)) return Number.POSITIVE_INFINITY;
  if ((target === 1 && probability === 1) || (target === 0 && probability === 0)) return 0;
  if (target === 1) return -Math.log(probability);
  return -Math.log(1 - probability);
}

export function batchCrossEntropy(examples, reduction = 'mean', sampleWeights = null) {
  validateBatchExamples(examples);
  if (!['none', 'sum', 'mean'].includes(reduction)) throw new RangeError(`Unknown reduction: ${reduction}`);
  const weights = sampleWeights ?? Array(examples.length).fill(1);
  if (!Array.isArray(weights) || weights.length !== examples.length || weights.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('sampleWeights must be non-negative finite values matching examples');
  }
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  if (reduction === 'mean' && weightSum <= 0) throw new RangeError('mean reduction requires positive total sample weight');

  const losses = examples.map((example) => crossEntropyFromLogits(oneHot(example.logits.length, example.targetIndex), example.logits));
  const weightedLosses = losses.map((loss, index) => loss * weights[index]);
  if (reduction === 'none') return weightedLosses;
  const total = weightedLosses.reduce((sum, value) => sum + value, 0);
  return reduction === 'sum' ? total : total / weightSum;
}

function sharedLogitScaleGradient(examples, reduction) {
  validateBatchExamples(examples);
  const contributions = examples.map((example) => {
    const target = oneHot(example.logits.length, example.targetIndex);
    const prediction = softmax(example.logits);
    const gradient = softmaxCrossEntropyGradient(target, prediction);
    return gradient.reduce((sum, value, index) => sum + value * example.logits[index], 0);
  });
  const total = contributions.reduce((sum, value) => sum + value, 0);
  if (reduction === 'sum') return total;
  if (reduction === 'mean') return total / examples.length;
  throw new RangeError(`Unknown reduction: ${reduction}`);
}

export function buildBatchReductionLab(examples) {
  validateBatchExamples(examples);
  const duplicated = [...examples, ...examples];
  const sumLoss = batchCrossEntropy(examples, 'sum');
  const meanLoss = batchCrossEntropy(examples, 'mean');
  const duplicatedSumLoss = batchCrossEntropy(duplicated, 'sum');
  const duplicatedMeanLoss = batchCrossEntropy(duplicated, 'mean');
  const sumGradient = sharedLogitScaleGradient(examples, 'sum');
  const meanGradient = sharedLogitScaleGradient(examples, 'mean');
  const duplicatedSumGradient = sharedLogitScaleGradient(duplicated, 'sum');
  const duplicatedMeanGradient = sharedLogitScaleGradient(duplicated, 'mean');

  return {
    exampleCount: examples.length,
    perExampleLosses: batchCrossEntropy(examples, 'none'),
    sumLoss,
    meanLoss,
    duplicatedSumLoss,
    duplicatedMeanLoss,
    sumLossRatio: duplicatedSumLoss / sumLoss,
    meanLossRatio: duplicatedMeanLoss / meanLoss,
    sumGradient,
    meanGradient,
    duplicatedSumGradient,
    duplicatedMeanGradient,
    sumGradientRatio: duplicatedSumGradient / sumGradient,
    meanGradientRatio: duplicatedMeanGradient / meanGradient,
  };
}

export function buildCrossEntropyLab({ scenario, logitScale, labelSmoothing }) {
  if (!scenario) throw new TypeError('scenario is required');
  if (!Number.isFinite(logitScale) || logitScale <= 0) throw new RangeError('logitScale must be positive');
  const logits = scenario.logits.map((value) => value * logitScale);
  const prediction = softmax(logits);
  const naivePrediction = naiveSoftmax(logits);
  const naiveSoftmaxFinite = naivePrediction.every(Number.isFinite);
  const hardTarget = oneHot(logits.length, scenario.targetIndex);
  const target = smoothTarget(hardTarget, labelSmoothing);
  const loss = crossEntropyFromLogits(target, logits);
  const probabilityLoss = categoricalCrossEntropy(target, prediction);
  const targetEntropy = entropy(target);
  const kl = Math.max(0, loss - targetEntropy);
  const gradient = softmaxCrossEntropyGradient(target, prediction);
  const predictedIndex = prediction.indexOf(Math.max(...prediction));

  return {
    logits,
    prediction,
    naivePrediction,
    naiveSoftmaxFinite,
    hardTarget,
    target,
    loss,
    probabilityLoss,
    targetEntropy,
    klDivergence: kl,
    decompositionResidual: loss - targetEntropy - kl,
    gradient,
    gradientSum: gradient.reduce((sum, value) => sum + value, 0),
    predictedIndex,
    correct: predictedIndex === scenario.targetIndex,
    trueClassProbability: prediction[scenario.targetIndex],
  };
}

// --- Audit additions: what the optimum actually is -------------------------
// Expected cross-entropy is minimised by reporting the distribution the
// labels are actually drawn from (proper scoring). Anything that changes
// that distribution -- label noise, class weights -- moves the optimum,
// and focal loss is not proper at all: its optimum is not the truth.

export function expectedCrossEntropy(trueDistribution, reported) {
  return categoricalCrossEntropy(trueDistribution, reported);
}

export function noisyLabelOptimum(trueProbability, flipRate) {
  if (!Number.isFinite(trueProbability) || trueProbability < 0 || trueProbability > 1) {
    throw new RangeError('trueProbability must be in [0, 1]');
  }
  if (!Number.isFinite(flipRate) || flipRate < 0 || flipRate > 0.5) {
    throw new RangeError('flipRate must be in [0, 0.5]');
  }
  // Symmetric flips: observed P(y=1) = p(1-eta) + (1-p)eta. Expected
  // cross-entropy against the noisy labels is minimised by reporting
  // exactly this, not the clean truth.
  return trueProbability * (1 - flipRate) + (1 - trueProbability) * flipRate;
}

export function weightedOptimum(probabilities, classWeights) {
  validateDistribution(probabilities, 'probabilities');
  if (!Array.isArray(classWeights) || classWeights.length !== probabilities.length
    || classWeights.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new RangeError('classWeights must be positive finite values matching probabilities');
  }
  // Minimising sum_c w_c p_c (-ln q_c) over the simplex gives q*_c ~ w_c p_c.
  const scaled = probabilities.map((value, index) => value * classWeights[index]);
  const total = scaled.reduce((sum, value) => sum + value, 0);
  return scaled.map((value) => value / total);
}

export function focalLoss(trueClassProbability, gamma) {
  if (!Number.isFinite(trueClassProbability) || trueClassProbability <= 0 || trueClassProbability > 1) {
    throw new RangeError('trueClassProbability must be in (0, 1]');
  }
  if (!Number.isFinite(gamma) || gamma < 0) throw new RangeError('gamma must be non-negative');
  return ((1 - trueClassProbability) ** gamma) * -Math.log(trueClassProbability);
}

export function focalOptimum(trueProbability, gamma) {
  if (!Number.isFinite(trueProbability) || trueProbability <= 0 || trueProbability >= 1) {
    throw new RangeError('trueProbability must be in (0, 1)');
  }
  if (!Number.isFinite(gamma) || gamma < 0) throw new RangeError('gamma must be non-negative');
  // Expected focal loss for reporting q when the truth is p. Minimised by
  // ternary search; at gamma = 0 this is cross-entropy and q* = p.
  const expected = (q) => trueProbability * focalLoss(q, gamma)
    + (1 - trueProbability) * focalLoss(1 - q, gamma);
  let low = 1e-12;
  let high = 1 - 1e-12;
  for (let iteration = 0; iteration < 200; iteration += 1) {
    const first = low + (high - low) / 3;
    const second = high - (high - low) / 3;
    if (expected(first) < expected(second)) high = second;
    else low = first;
  }
  return (low + high) / 2;
}

export function perplexity(meanCrossEntropyNats) {
  if (!Number.isFinite(meanCrossEntropyNats) || meanCrossEntropyNats < 0) {
    throw new RangeError('meanCrossEntropyNats must be non-negative');
  }
  return Math.exp(meanCrossEntropyNats);
}

export function buildOptimumLab({ flipRate = 0.2, positiveWeight = 10, focalGamma = 2 } = {}) {
  const truth = [0.7, 0.2, 0.1];
  const sharpenedRaw = truth.map((value) => value * value);
  const sharpenedTotal = sharpenedRaw.reduce((sum, value) => sum + value, 0);
  const reports = [
    { label: 'Report the truth', reported: truth },
    { label: 'Sharpen it (square, renormalise)', reported: sharpenedRaw.map((value) => value / sharpenedTotal) },
    { label: 'Report uniform', reported: truth.map(() => 1 / truth.length) },
  ].map((row) => ({
    ...row,
    expectedLoss: expectedCrossEntropy(truth, row.reported),
    excess: klDivergence(truth, row.reported),
  }));

  const cleanProbability = 0.9;
  const noisyOptimum = noisyLabelOptimum(cleanProbability, flipRate);
  const binaryExpected = (observed, reported) => -(
    observed * Math.log(reported) + (1 - observed) * Math.log(1 - reported)
  );

  const prevalence = 0.01;
  const weighted = weightedOptimum([prevalence, 1 - prevalence], [positiveWeight, 1]);

  const focalTruth = 0.9;

  // Same per-token losses, two reductions: token-mean weights long
  // sequences more; sequence-mean weights every sequence equally.
  const sequences = [
    { tokens: 2, meanLoss: 0.1 },
    { tokens: 10, meanLoss: 1.0 },
  ];
  const tokenMean = sequences.reduce((sum, seq) => sum + seq.tokens * seq.meanLoss, 0)
    / sequences.reduce((sum, seq) => sum + seq.tokens, 0);
  const sequenceMean = sequences.reduce((sum, seq) => sum + seq.meanLoss, 0) / sequences.length;

  return {
    truth,
    truthEntropy: entropy(truth),
    reports,
    labelNoise: {
      cleanProbability,
      flipRate,
      optimum: noisyOptimum,
      lossAtOptimum: binaryExpected(noisyOptimum, noisyOptimum),
      lossAtTruth: binaryExpected(noisyOptimum, cleanProbability),
    },
    classWeight: {
      prevalence,
      positiveWeight,
      optimum: weighted[0],
      impliedThreshold: 1 / (1 + positiveWeight),
    },
    focal: {
      trueProbability: focalTruth,
      gamma: focalGamma,
      optimum: focalOptimum(focalTruth, focalGamma),
      easyLoss: focalLoss(0.9, focalGamma),
      hardLoss: focalLoss(0.1, focalGamma),
      easyCrossEntropy: -Math.log(0.9),
      hardCrossEntropy: -Math.log(0.1),
    },
    reduction: { sequences, tokenMean, sequenceMean },
    perplexityRows: [0, Math.log(2), 1, Math.log(10)].map((loss) => ({
      loss,
      perplexity: perplexity(loss),
    })),
  };
}
