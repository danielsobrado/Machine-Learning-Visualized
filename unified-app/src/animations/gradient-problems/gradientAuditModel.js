// Exact audit quantities for gradient-problems. No simulation: diagonal
// Jacobian products, second-moment identities, a two-point clipping
// distribution, IEEE-754 binary16 limits and checkpoint accounting.

export function jacobianSpectrum({ depth = 100, gain = 1.02 } = {}) {
  // Each layer Jacobian is diag(gain, 2 - gain): mean gain exactly 1,
  // determinant near 1, yet the product's singular values separate.
  const top = gain ** depth;
  const bottom = (2 - gain) ** depth;
  return { top, bottom, condition: top / bottom };
}

export function residualGrowth({ depth = 100, branchVariance = 0.1 } = {}) {
  // Independent zero-mean branch Jacobians: E||(I+J)v||^2 = (1+var)||v||^2
  // per block, compounding. Forward stream variance only adds.
  const expectedSquaredNorm = (1 + branchVariance) ** depth;
  return {
    expectedSquaredNorm,
    rmsNorm: Math.sqrt(expectedSquaredNorm),
    streamStd: Math.sqrt(1 + depth * branchVariance),
    scaledRmsNorm: Math.sqrt((1 + branchVariance / depth) ** depth),
  };
}

export function clippingBias() {
  // g = (10, 0) with probability 0.1, (0, 1) with probability 0.9.
  const mean = [1, 0.9];
  const clippedMean = [0.1, 0.9]; // global-norm clip to 1, per sample
  const angle = ([x, y]) => (Math.atan2(y, x) * 180) / Math.PI;
  return { mean, clippedMean, meanAngle: angle(mean), clippedAngle: angle(clippedMean) };
}

export function fp16Range() {
  const minNormal = 2 ** -14;
  const minSubnormal = 2 ** -24;
  const max = 65504;
  const lossScale = 2 ** 15;
  return {
    minNormal,
    minSubnormal,
    max,
    dynamicRange: max / minNormal,
    scaledSmall: lossScale * 1e-7,
    scaledLarge: lossScale * 10,
    lossScale,
  };
}

export function noiseScale({ criticalBatch = 4096, batch = 16384 } = {}) {
  // Steps to fixed loss scale as (1 + Bcrit/B); examples as B + Bcrit.
  return {
    criticalBatch,
    batch,
    stepFactor: 1 + criticalBatch / batch,
    exampleFactor: (batch + criticalBatch) / criticalBatch,
    snr: Math.sqrt(batch / criticalBatch),
  };
}

export function checkpointing({ depth = 100 } = {}) {
  const segment = Math.round(Math.sqrt(depth));
  return {
    segment,
    storedActivations: Math.ceil(depth / segment) + segment,
    uncheckpointed: depth,
    computeRatio: 4 / 3, // one extra forward: fwd+bwd 3 units -> 4
  };
}

export function sigmoidCompensation() {
  // w = 4 exactly cancels sigmoid's max slope 0.25 at z = 0, but the
  // forward pass saturates: fixed point x = sigmoid(4x) has slope ~0.076.
  let x = 0.5;
  for (let i = 0; i < 200; i += 1) x = 1 / (1 + Math.exp(-4 * x));
  return { fixedPoint: x, localDerivative: 4 * x * (1 - x) };
}

export function buildGradientAudit({ depth = 100, gain = 1.02, branchVariance = 0.1 } = {}) {
  return {
    spectrum: jacobianSpectrum({ depth, gain }),
    residual: residualGrowth({ depth, branchVariance }),
    clipping: clippingBias(),
    fp16: fp16Range(),
    noise: noiseScale(),
    checkpoint: checkpointing({ depth }),
    sigmoid: sigmoidCompensation(),
  };
}
