/*
 * A seeded linear-Gaussian VAE toy with exact ground truth.
 *
 * Data: a mixture of four Gaussians in R^6 (centres on a ring in a
 * planted 2-d plane), so the data density is known exactly.
 * Model: z ~ N(0, I_L), x | z ~ N(W z + b, sigmaX^2 I), encoder
 * q(z | x) = N(A x + c, diag(s^2)) with a per-dimension scale s that
 * does not depend on x (a stated simplification).
 *
 * Because the decoder is linear-Gaussian, everything usually estimated
 * is exact here: the model marginal p(x) is Gaussian, the true
 * posterior p(z | x) is Gaussian, E_q[log p(x | z)] and the KL term
 * are closed form, and the identity
 *   log p(x) = ELBO(x) + KL(q(z|x) || p(z|x))
 * can be checked to machine precision. Training maximises the exact
 * expected objective (data moments, no minibatch noise) with Adam and
 * analytic gradients; the reparameterisation estimator is measured
 * separately against the score-function estimator.
 *
 * The linear decoder cannot represent the four-mode data density, so
 * the model log-likelihood sits below the data density's: that
 * misspecification gap is reported separately from the inference gap.
 */

export const DATA_DIM = 6;
export const CLUSTERS = 4;
export const SIGMA_DATA = 0.4;
export const RING_RADIUS = 2.4;

export function createRng(seed) {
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
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const matVec = (matrix, vector) => matrix.map((row) => dot(row, vector));
const transpose = (matrix) => matrix[0].map((_, j) => matrix.map((row) => row[j]));
const matMul = (a, b) => a.map((row) => transpose(b).map((col) => dot(row, col)));

function cholesky(matrix) {
  const n = matrix.length;
  const L = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = matrix[i][j];
      for (let k = 0; k < j; k += 1) sum -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / L[j][j];
    }
  }
  return L;
}

function solveLower(L, b) {
  const x = Array(b.length).fill(0);
  for (let i = 0; i < b.length; i += 1) {
    let sum = b[i];
    for (let k = 0; k < i; k += 1) sum -= L[i][k] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}

function solveUpperFromLower(L, b) {
  const n = b.length;
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = b[i];
    for (let k = i + 1; k < n; k += 1) sum -= L[k][i] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}

function invertSymmetric(matrix) {
  const L = cholesky(matrix);
  const n = matrix.length;
  const inverse = Array.from({ length: n }, () => Array(n).fill(0));
  for (let j = 0; j < n; j += 1) {
    const e = Array(n).fill(0);
    e[j] = 1;
    const column = solveUpperFromLower(L, solveLower(L, e));
    column.forEach((value, i) => { inverse[i][j] = value; });
  }
  return inverse;
}

function logDetSymmetric(matrix) {
  const L = cholesky(matrix);
  return 2 * L.reduce((sum, row, i) => sum + Math.log(row[i]), 0);
}

export function makeData(seed = 11, count = 512) {
  const rng = createRng(seed);
  // Planted orthonormal plane in R^6.
  const basis = [];
  for (let j = 0; j < 2; j += 1) {
    let v = Array.from({ length: DATA_DIM }, () => gaussian(rng));
    basis.forEach((u) => {
      const d = dot(v, u);
      v = v.map((value, i) => value - d * u[i]);
    });
    const length = Math.hypot(...v);
    basis.push(v.map((value) => value / length));
  }
  const centres = Array.from({ length: CLUSTERS }, (_, k) => {
    const angle = (k / CLUSTERS) * Math.PI * 2 + Math.PI / 4;
    const ring = [Math.cos(angle) * RING_RADIUS, Math.sin(angle) * RING_RADIUS];
    return Array.from({ length: DATA_DIM }, (_, i) => ring[0] * basis[0][i] + ring[1] * basis[1][i]);
  });
  const sample = (n) => Array.from({ length: n }, () => {
    const label = Math.floor(rng() * CLUSTERS);
    return {
      label,
      x: centres[label].map((value) => value + gaussian(rng) * SIGMA_DATA),
    };
  });
  const train = sample(count);
  const test = sample(count);
  return { centres, train, test, basis };
}

export function dataLogDensity(data, x) {
  const terms = data.centres.map((centre) => {
    const dist2 = x.reduce((sum, value, i) => sum + (value - centre[i]) ** 2, 0);
    return -0.5 * dist2 / SIGMA_DATA ** 2;
  });
  const max = Math.max(...terms);
  const logMean = max + Math.log(terms.reduce((sum, t) => sum + Math.exp(t - max), 0) / CLUSTERS);
  return logMean - (DATA_DIM / 2) * Math.log(2 * Math.PI * SIGMA_DATA ** 2);
}

function moments(points) {
  const mean = Array(DATA_DIM).fill(0);
  points.forEach(({ x }) => x.forEach((value, i) => { mean[i] += value / points.length; }));
  const second = Array.from({ length: DATA_DIM }, () => Array(DATA_DIM).fill(0));
  points.forEach(({ x }) => {
    for (let i = 0; i < DATA_DIM; i += 1) {
      for (let j = 0; j < DATA_DIM; j += 1) second[i][j] += (x[i] * x[j]) / points.length;
    }
  });
  return { mean, second };
}

export function initParams(latentDim = 4, seed = 5) {
  const rng = createRng(seed);
  const small = (rows, cols, scale) => Array.from({ length: rows }, () => (
    Array.from({ length: cols }, () => gaussian(rng) * scale)
  ));
  return {
    latentDim,
    A: small(latentDim, DATA_DIM, 0.15),
    c: Array(latentDim).fill(0),
    logS: Array(latentDim).fill(Math.log(0.7)),
    W: small(DATA_DIM, latentDim, 0.15),
    b: Array(DATA_DIM).fill(0),
  };
}

const encoderMean = (params, x) => matVec(params.A, x).map((value, j) => value + params.c[j]);
const decoderMean = (params, z) => matVec(params.W, z).map((value, i) => value + params.b[i]);
const scales = (params) => params.logS.map((value) => Math.exp(value));

export function klPerDim(params, x) {
  const mu = encoderMean(params, x);
  const s = scales(params);
  return mu.map((value, j) => 0.5 * (value ** 2 + s[j] ** 2 - 1 - 2 * params.logS[j]));
}

export function elboFor(params, x, { sigmaX = 0.5 } = {}) {
  const mu = encoderMean(params, x);
  const s = scales(params);
  const mean = decoderMean(params, mu);
  const resid2 = x.reduce((sum, value, i) => sum + (value - mean[i]) ** 2, 0);
  const trace = s.reduce((sum, sj, j) => (
    sum + sj ** 2 * params.W.reduce((col, row) => col + row[j] ** 2, 0)
  ), 0);
  const recon = -(DATA_DIM / 2) * Math.log(2 * Math.PI * sigmaX ** 2)
    - (resid2 + trace) / (2 * sigmaX ** 2);
  const klDims = klPerDim(params, x);
  const kl = klDims.reduce((sum, value) => sum + value, 0);
  return { mu, recon, kl, klDims, elbo: recon - kl, reconMse: resid2 / DATA_DIM };
}

export function modelLogLik(params, x, { sigmaX = 0.5 } = {}) {
  const cov = matMul(params.W, transpose(params.W)).map((row, i) => (
    row.map((value, j) => value + (i === j ? sigmaX ** 2 : 0))
  ));
  const L = cholesky(cov);
  const centred = x.map((value, i) => value - params.b[i]);
  const solved = solveLower(L, centred);
  const quad = dot(solved, solved);
  const logDet = 2 * L.reduce((sum, row, i) => sum + Math.log(row[i]), 0);
  return -0.5 * (DATA_DIM * Math.log(2 * Math.PI) + logDet + quad);
}

export function truePosterior(params, x, { sigmaX = 0.5 } = {}) {
  const precision = matMul(transpose(params.W), params.W).map((row, i) => (
    row.map((value, j) => value / sigmaX ** 2 + (i === j ? 1 : 0))
  ));
  const cov = invertSymmetric(precision);
  const centred = x.map((value, i) => value - params.b[i]);
  const mean = matVec(cov, matVec(transpose(params.W), centred).map((v) => v / sigmaX ** 2));
  return { mean, cov };
}

/** KL(q(z|x) || p(z|x)) with both Gaussians exact. */
export function inferenceGap(params, x, { sigmaX = 0.5 } = {}) {
  const mu = encoderMean(params, x);
  const s = scales(params);
  const post = truePosterior(params, x, { sigmaX });
  const postPrecision = invertSymmetric(post.cov);
  const diff = mu.map((value, j) => value - post.mean[j]);
  const quad = dot(diff, matVec(postPrecision, diff));
  const trace = s.reduce((sum, sj, j) => sum + sj ** 2 * postPrecision[j][j], 0);
  const logDetQ = 2 * params.logS.reduce((sum, value) => sum + value, 0);
  return 0.5 * (trace + quad - params.latentDim + logDetSymmetric(post.cov) - logDetQ);
}

/*
 * Exact expected objective F = E_x[ E_q log p(x|z) - beta KL(q||prior) ]
 * (up to the constant -(D/2) log(2 pi sigmaX^2)) and its analytic
 * gradient, from data moments. Maximised by trainVae.
 */
export function objectiveAndGradient(params, dataMoments, { beta = 1, sigmaX = 0.5 } = {}) {
  const { A, c, W, b } = params;
  const s = scales(params);
  const { mean: m, second: M } = dataMoments;
  const invVar = 1 / sigmaX ** 2;

  const muMean = matVec(A, m).map((value, j) => value + c[j]);
  const AM = matMul(A, M);
  const muSecond = matMul(AM, transpose(A)).map((row, i) => row.map((value, j) => (
    value + (matVec(A, m)[i] * c[j]) + (c[i] * matVec(A, m)[j]) + c[i] * c[j]
  )));
  const xMu = matMul(M, transpose(A)).map((row, i) => row.map((value, j) => value + m[i] * c[j]));
  const rMu = xMu.map((row, i) => row.map((value, j) => (
    value - b[i] * muMean[j] - dot(W[i], muSecond.map((r) => r[j]))
  )));
  const rMean = m.map((value, i) => value - b[i] - dot(W[i], muMean));
  const rSecondTrace = (() => {
    // E||r||^2 = E||x||^2 - 2 E[x^T (b + W mu)] + E||b + W mu||^2
    const ex2 = M.reduce((sum, row, i) => sum + row[i], 0);
    // E[x^T (b + W mu)] = m.b + sum_ij W_ij E[x_i mu_j]
    const cross = dot(m, b)
      + W.reduce((sum, row, i) => sum + row.reduce((inner, w, j) => inner + w * xMu[i][j], 0), 0);
    const wMuSecond = matMul(matMul(W, muSecond), transpose(W));
    const fitted = dot(b, b) + 2 * dot(b, matVec(W, muMean))
      + wMuSecond.reduce((sum, row, i) => sum + row[i], 0);
    return ex2 - 2 * cross + fitted;
  })();
  const traceTerm = s.reduce((sum, sj, j) => (
    sum + sj ** 2 * W.reduce((col, row) => col + row[j] ** 2, 0)
  ), 0);
  const klMean = muSecond.reduce((sum, row, j) => (
    sum + 0.5 * (row[j] + s[j] ** 2 - 1 - 2 * params.logS[j])
  ), 0);
  const objective = -(rSecondTrace + traceTerm) * invVar / 2 - beta * klMean;

  const gradW = rMu.map((row, i) => row.map((value, j) => (
    value * invVar - s[j] ** 2 * W[i][j] * invVar
  )));
  const gradB = rMean.map((value) => value * invVar);
  // delta = W^T r / sigma^2 - beta mu ; gradA = E[delta x^T], gradC = E[delta]
  const rX = M.map((row, i) => row.map((value, j) => (
    value - b[i] * m[j] - dot(W[i], AM.map((r) => r[j])) - dot(W[i], c) * m[j]
  )));
  const muX = AM.map((row, i) => row.map((value, j) => value + c[i] * m[j]));
  const gradA = transpose(W).map((row, j) => M[0].map((_, k) => (
    row.reduce((sum, w, i) => sum + w * rX[i][k], 0) * invVar - beta * muX[j][k]
  )));
  const gradC = transpose(W).map((row, j) => (
    dot(row, rMean) * invVar - beta * muMean[j]
  ));
  const gradLogS = s.map((sj, j) => (
    -(sj ** 2) * W.reduce((col, row) => col + row[j] ** 2, 0) * invVar
    - beta * (sj ** 2 - 1)
  ));
  return { objective, grad: { A: gradA, c: gradC, logS: gradLogS, W: gradW, b: gradB } };
}

function flattenParams(params) {
  return [
    ...params.A.flat(), ...params.c, ...params.logS, ...params.W.flat(), ...params.b,
  ];
}

function unflattenParams(params, flat) {
  const L = params.latentDim;
  let at = 0;
  const take = (n) => { const part = flat.slice(at, at + n); at += n; return part; };
  const matrix = (rows, cols) => Array.from({ length: rows }, () => take(cols));
  return {
    latentDim: L,
    A: matrix(L, DATA_DIM),
    c: take(L),
    logS: take(L).map((value) => Math.max(-4, Math.min(1, value))),
    W: matrix(DATA_DIM, L),
    b: take(DATA_DIM),
  };
}

export function trainVae({
  data, beta = 1, sigmaX = 0.5, latentDim = 4, steps = 900, lr = 0.03, seed = 5,
} = {}) {
  const dataMoments = moments(data.train);
  let params = initParams(latentDim, seed);
  let flat = flattenParams(params);
  const mAdam = Array(flat.length).fill(0);
  const vAdam = Array(flat.length).fill(0);
  let firstObjective = null;
  for (let step = 1; step <= steps; step += 1) {
    params = unflattenParams(params, flat);
    const { objective, grad } = objectiveAndGradient(params, dataMoments, { beta, sigmaX });
    if (firstObjective === null) firstObjective = objective;
    const gradFlat = flattenParams({ ...params, ...grad });
    flat = flat.map((value, i) => {
      mAdam[i] = 0.9 * mAdam[i] + 0.1 * gradFlat[i];
      vAdam[i] = 0.999 * vAdam[i] + 0.001 * gradFlat[i] ** 2;
      const mHat = mAdam[i] / (1 - 0.9 ** step);
      const vHat = vAdam[i] / (1 - 0.999 ** step);
      return value + (lr * mHat) / (Math.sqrt(vHat) + 1e-8);
    });
  }
  params = unflattenParams(params, flat);
  const { objective } = objectiveAndGradient(params, dataMoments, { beta, sigmaX });
  return { params, firstObjective, lastObjective: objective };
}

export function evaluateVae(params, data, points, { sigmaX = 0.5 } = {}) {
  const rows = points.map(({ x }) => ({
    ...elboFor(params, x, { sigmaX }),
    logLik: modelLogLik(params, x, { sigmaX }),
    gap: inferenceGap(params, x, { sigmaX }),
    dataLogLik: dataLogDensity(data, x),
  }));
  const avg = (key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  const klDims = params.logS.map((_, j) => (
    rows.reduce((sum, row) => sum + row.klDims[j], 0) / rows.length
  ));
  return {
    elbo: avg('elbo'),
    recon: avg('recon'),
    rate: avg('kl'),
    logLik: avg('logLik'),
    gap: avg('gap'),
    dataLogLik: avg('dataLogLik'),
    reconMse: avg('reconMse'),
    klDims,
    activeUnits: klDims.filter((value) => value > 0.01).length,
  };
}

/*
 * Aggregate posterior q(z) = mean_i q(z | x_i) against the prior.
 * KL(q(z) || p(z)) by seeded Monte Carlo with the exact mixture
 * density; mutual information follows from rate = I(x;z) + that KL.
 * A prior draw is a "hole" when its decoded mean sits where the data
 * density is at least `holeDrop` nats below a cluster centre.
 */
export function aggregateStats(params, data, points, {
  seed = 23, samples = 1500, holeDrop = 6,
} = {}) {
  const rng = createRng(seed);
  const s = scales(params);
  const mus = points.map(({ x }) => encoderMean(params, x));
  const centreLogDensity = dataLogDensity(data, data.centres[0]);
  const logAggregate = (z) => {
    const terms = mus.map((mu) => -0.5 * z.reduce((sum, value, j) => (
      sum + ((value - mu[j]) / s[j]) ** 2 + 2 * params.logS[j]
    ), 0));
    const max = Math.max(...terms);
    return max + Math.log(terms.reduce((sum, t) => sum + Math.exp(t - max), 0) / mus.length)
      - (params.latentDim / 2) * Math.log(2 * Math.PI);
  };
  const logPrior = (z) => -0.5 * dot(z, z) - (params.latentDim / 2) * Math.log(2 * Math.PI);
  let aggKl = 0;
  let aggHoles = 0;
  let priorHoles = 0;
  let priorDecoded = 0;
  let aggDecoded = 0;
  for (let i = 0; i < samples; i += 1) {
    const mu = mus[Math.floor(rng() * mus.length)];
    const zAgg = mu.map((value, j) => value + gaussian(rng) * s[j]);
    aggKl += (logAggregate(zAgg) - logPrior(zAgg)) / samples;
    const aggDensity = dataLogDensity(data, decoderMean(params, zAgg));
    aggDecoded += aggDensity / samples;
    if (aggDensity < centreLogDensity - holeDrop) aggHoles += 1;
    const zPrior = Array.from({ length: params.latentDim }, () => gaussian(rng));
    const priorDensity = dataLogDensity(data, decoderMean(params, zPrior));
    priorDecoded += priorDensity / samples;
    if (priorDensity < centreLogDensity - holeDrop) priorHoles += 1;
  }
  return {
    aggKl,
    priorHoleShare: priorHoles / samples,
    aggHoleShare: aggHoles / samples,
    priorDecodedLogDensity: priorDecoded,
    aggDecodedLogDensity: aggDecoded,
  };
}

/** IWAE bound averaged over points, seeded; K = 1 is the ELBO estimate. */
export function iwaeBound(params, points, {
  sigmaX = 0.5, K = 50, seed = 31, reps = 8,
} = {}) {
  const rng = createRng(seed);
  const s = scales(params);
  let total = 0;
  points.forEach(({ x }) => {
    const mu = encoderMean(params, x);
    for (let rep = 0; rep < reps; rep += 1) {
      const logWeights = Array.from({ length: K }, () => {
        const z = mu.map((value, j) => value + gaussian(rng) * s[j]);
        const mean = decoderMean(params, z);
        const logPxz = -(DATA_DIM / 2) * Math.log(2 * Math.PI * sigmaX ** 2)
          - x.reduce((sum, value, i) => sum + (value - mean[i]) ** 2, 0) / (2 * sigmaX ** 2)
          - 0.5 * dot(z, z) - (params.latentDim / 2) * Math.log(2 * Math.PI);
        const logQ = -0.5 * z.reduce((sum, value, j) => (
          sum + ((value - mu[j]) / s[j]) ** 2 + 2 * params.logS[j]
        ), 0) - (params.latentDim / 2) * Math.log(2 * Math.PI);
        return logPxz - logQ;
      });
      const max = Math.max(...logWeights);
      total += (max + Math.log(logWeights.reduce((sum, w) => sum + Math.exp(w - max), 0) / K))
        / (points.length * reps);
    }
  });
  return total;
}

/*
 * Gradient of the ELBO wrt the first encoder mean coordinate, estimated
 * two ways over the same seeded noise: reparameterisation (pathwise)
 * and score function with the analytic mean as baseline. The exact
 * gradient is known, so both bias and variance are measured.
 */
export function gradientEstimators(params, x, {
  sigmaX = 0.5, draws = 4000, seed = 41,
} = {}) {
  const rng = createRng(seed);
  const mu = encoderMean(params, x);
  const s = scales(params);
  const exact = (() => {
    const mean = decoderMean(params, mu);
    const resid = x.map((value, i) => value - mean[i]);
    return dot(transpose(params.W)[0], resid) / sigmaX ** 2 - mu[0];
  })();
  const baseline = elboFor(params, x, { sigmaX }).recon;
  const reparam = [];
  const score = [];
  for (let i = 0; i < draws; i += 1) {
    const eps = Array.from({ length: params.latentDim }, () => gaussian(rng));
    const z = mu.map((value, j) => value + s[j] * eps[j]);
    const mean = decoderMean(params, z);
    const resid = x.map((value, k) => value - mean[k]);
    reparam.push(dot(transpose(params.W)[0], resid) / sigmaX ** 2 - mu[0]);
    const logP = -(DATA_DIM / 2) * Math.log(2 * Math.PI * sigmaX ** 2)
      - dot(resid, resid) / (2 * sigmaX ** 2);
    score.push((logP - baseline) * (eps[0] / s[0]) - mu[0]);
  }
  const stats = (values) => {
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
    return { mean, std: Math.sqrt(variance), bias: mean - exact };
  };
  return { exact, reparam: stats(reparam), score: stats(score) };
}

/*
 * Two-mode blur, exact: a code that cannot tell x = +a from x = -a.
 * The MSE-optimal decoder output is the conditional mean 0; sampling
 * one mode is sharper and twice as wrong in expectation.
 */
export function blurTradeoff(a = 2) {
  return {
    meanOutput: 0,
    meanMse: a ** 2,
    sampledMse: 2 * a ** 2,
    dataVariance: a ** 2,
    meanVariance: 0,
  };
}

/** Plan for the showpiece plate: 2-d latent, posterior clouds vs prior. */
export function planLatent({ beta = 1, sigmaX = 0.5, seed = 11 } = {}) {
  const data = makeData(seed);
  const { params } = trainVae({ data, beta, sigmaX, latentDim: 2, seed: 5 });
  const metrics = evaluateVae(params, data, data.test, { sigmaX });
  const agg = aggregateStats(params, data, data.test.slice(0, 256), { seed: 23, samples: 800 });
  const rng = createRng(seed + 100);
  const s = scales(params);
  const posterior = [];
  data.test.slice(0, 160).forEach(({ x, label }) => {
    const mu = encoderMean(params, x);
    for (let k = 0; k < 3; k += 1) {
      posterior.push({
        label,
        z: mu.map((value, j) => value + gaussian(rng) * s[j]),
      });
    }
  });
  const centreLogDensity = dataLogDensity(data, data.centres[0]);
  const prior = Array.from({ length: 320 }, () => {
    const z = [gaussian(rng), gaussian(rng)];
    return {
      z,
      hole: dataLogDensity(data, decoderMean(params, z)) < centreLogDensity - 6,
    };
  });
  const means = data.test.slice(0, 160).map(({ x, label }) => ({
    label, z: encoderMean(params, x),
  }));
  return { params, metrics, agg, posterior, prior, means, scales: s };
}
