// Exact audit quantities for residual-stream. No simulation: random-direction
// second moments, a fixed direct-logit-attribution example, norm invariance
// identities, a deterministic outlier-dimension vector and linear-toy
// pre/post-norm retention.

export function superposition({ width = 1024, ratio = 8, sparsity = 0.01 } = {}) {
  // m = ratio * width unit feature directions, each active with probability
  // `sparsity` at unit strength. Reading feature i by dotting with its
  // direction gives its own activation plus sum_j a_j (v_i . v_j) over the
  // other active features. For random directions E[cos^2] = 1/width, so the
  // interference variance is (m - 1) * sparsity / width: at fixed ratio it
  // does not fall as the stream widens.
  const features = ratio * width;
  const interferenceSd = Math.sqrt(((features - 1) * sparsity) / width);
  const denseSd = Math.sqrt((features - 1) / width);
  return {
    features,
    active: features * sparsity,
    interferenceSd,
    snr: 1 / interferenceSd,
    denseSd,
  };
}

export function directLogitAttribution() {
  // Components sum to x; the final norm is RMSNorm and the unembedding is w.
  // Freezing the norm denominator at its final value makes contributions add
  // up exactly. Normalizing each component on its own does not.
  const components = [[2, 0, 0, 0], [0, 1, 0, 0], [0, 0, 3, 0]];
  const w = [1, 2, 1, 0.5];
  const x = [0, 1, 2, 3].map((i) => components.reduce((sum, c) => sum + c[i], 0));
  const rms = (v) => Math.sqrt(v.reduce((sum, a) => sum + a * a, 0) / v.length);
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const denominator = rms(x);
  const logit = dot(w, x) / denominator;
  const frozen = components.map((c) => dot(w, c) / denominator);
  const naive = components.map((c) => dot(w, c) / rms(c));
  return {
    logit,
    frozen,
    frozenSum: frozen.reduce((a, b) => a + b, 0),
    naive,
    naiveSum: naive.reduce((a, b) => a + b, 0),
  };
}

export function normInvariance() {
  // LN is invariant to positive scaling and to adding a constant to every
  // dimension; RMSNorm only to scaling. With epsilon the invariance is
  // approximate, by an amount that vanishes as the stream grows.
  const x = [2, 1, 3, 0];
  const eps = 1e-5;
  const ln = (v) => {
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const variance = v.reduce((sum, a) => sum + (a - mean) ** 2, 0) / v.length;
    return v.map((a) => (a - mean) / Math.sqrt(variance + eps));
  };
  const rmsNorm = (v) => {
    const denom = Math.sqrt(v.reduce((sum, a) => sum + a * a, 0) / v.length + eps);
    return v.map((a) => a / denom);
  };
  const maxDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  return {
    lnScaleDiff: maxDiff(ln(x), ln(x.map((a) => 10 * a))),
    lnShiftDiff: maxDiff(ln(x), ln(x.map((a) => a + 10))),
    rmsScaleDiff: maxDiff(rmsNorm(x), rmsNorm(x.map((a) => 10 * a))),
    rmsShiftDiff: maxDiff(rmsNorm(x), rmsNorm(x.map((a) => a + 10))),
  };
}

export function outlierDimension({ width = 1024, amplitude = 50 } = {}) {
  // One dimension at `amplitude`, the rest alternating +-1. Exact mean and
  // variance of that deterministic vector; LayerNorm then compresses every
  // ordinary dimension by 1/sd.
  const rest = width - 1;
  const restSum = rest % 2 === 0 ? 0 : 1; // alternating +1, -1, ... starting +1
  const mean = (amplitude + restSum) / width;
  const sumSqDev = (amplitude - mean) ** 2 + rest * (1 + mean * mean) - 2 * mean * restSum;
  const sd = Math.sqrt(sumSqDev / width);
  return {
    mean,
    sd,
    typicalAfterNorm: 1 / sd,
    outlierAfterNorm: (amplitude - mean) / sd,
    varianceShare: (amplitude - mean) ** 2 / sumSqDev,
  };
}

export function ablation() {
  // Projecting out direction v also removes the part of every other feature
  // along v: a feature at cosine c to v keeps 1 - c^2 of its readout.
  const cosine = 0.3;
  // Stream norm 10 with an orthogonal component of size 6 (rest: 8).
  // Zero ablation drops the norm to 8; mean ablation (component mean 4)
  // drops it to sqrt(64 + 16).
  return {
    cosine,
    retainedReadout: 1 - cosine * cosine,
    zeroAblatedNorm: 8,
    meanAblatedNorm: Math.sqrt(80),
    originalNorm: 10,
  };
}

export function normGrowth({ depth = 48, branchVariance = 0.1 } = {}) {
  // Linear toy, independent zero-mean branches. Pre-norm: the embedding's
  // coefficient stays exactly 1 while stream std grows, so its relative
  // share falls. Post-norm: each block rescales by 1/sqrt(1 + var), so the
  // original coefficient itself decays exponentially with depth.
  const streamStd = Math.sqrt(1 + depth * branchVariance);
  const perBlockRetention = 1 / Math.sqrt(1 + branchVariance);
  return {
    depth,
    streamStd,
    preNormRelativeShare: 1 / streamStd,
    perBlockRetention,
    postNormCoefficient: perBlockRetention ** depth,
    steeringRelative: 1 / streamStd, // unit steering vector vs grown stream
  };
}

export function buildResidualAudit({ width = 1024, ratio = 8, amplitude = 50 } = {}) {
  return {
    superposition: superposition({ width, ratio }),
    attribution: directLogitAttribution(),
    invariance: normInvariance(),
    outlier: outlierDimension({ width, amplitude }),
    ablation: ablation(),
    growth: normGrowth(),
  };
}
