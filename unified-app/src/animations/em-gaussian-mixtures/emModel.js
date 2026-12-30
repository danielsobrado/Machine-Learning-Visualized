// Exact EM for Gaussian mixtures on seeded planted data with known labels.
// Everything here computes: responsibilities, M-step updates for four
// covariance types, log-likelihood trace, ARI against planted labels,
// BIC/AIC sweeps, and the singular-component failure (variance -> 0,
// likelihood -> infinity) when regularisation is removed.

export function createRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussian(random) {
  // Box-Muller, seeded.
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const DATASETS = {
  separated: {
    label: 'Separated blobs',
    components: [
      { weight: 0.4, mean: [-1.6, 0.9], cov: [[0.16, 0.05], [0.05, 0.12]] },
      { weight: 0.35, mean: [1.5, 1.1], cov: [[0.13, -0.04], [-0.04, 0.18]] },
      { weight: 0.25, mean: [0.1, -1.6], cov: [[0.2, 0], [0, 0.1]] },
    ],
  },
  overlapping: {
    label: 'Overlapping pair',
    components: [
      { weight: 0.5, mean: [-0.55, 0], cov: [[0.36, 0], [0, 0.36]] },
      { weight: 0.5, mean: [0.55, 0], cov: [[0.36, 0], [0, 0.36]] },
    ],
  },
  elongated: {
    label: 'Elongated, rotated',
    components: [
      { weight: 0.5, mean: [-1.1, 0.7], cov: [[0.85, 0.62], [0.62, 0.55]] },
      { weight: 0.5, mean: [1.2, -0.8], cov: [[0.8, -0.58], [-0.58, 0.5]] },
    ],
  },
  singularity: {
    label: 'Blobs plus exact duplicates',
    components: [
      { weight: 0.47, mean: [-1.5, 0.8], cov: [[0.18, 0], [0, 0.18]] },
      { weight: 0.47, mean: [1.5, 0.8], cov: [[0.18, 0], [0, 0.18]] },
      { weight: 0.06, mean: [0, -1.9], cov: [[0, 0], [0, 0]] },
    ],
  },
};

export const EM_DATASETS = Object.keys(DATASETS);

export function generateMixture({ dataset = 'separated', seed = 11, n = 240 } = {}) {
  const spec = DATASETS[dataset];
  if (!spec) throw new Error(`unknown dataset ${dataset}`);
  const random = createRandom(seed);
  const points = [];
  const labels = [];
  for (let i = 0; i < n; i += 1) {
    let r = random();
    let k = 0;
    while (k < spec.components.length - 1 && r > spec.components[k].weight) {
      r -= spec.components[k].weight;
      k += 1;
    }
    const { mean, cov } = spec.components[k];
    // Cholesky of the 2x2 covariance.
    const l00 = Math.sqrt(Math.max(cov[0][0], 0));
    const l10 = l00 > 0 ? cov[1][0] / l00 : 0;
    const l11 = Math.sqrt(Math.max(cov[1][1] - l10 * l10, 0));
    const z0 = gaussian(random);
    const z1 = gaussian(random);
    points.push([mean[0] + l00 * z0, mean[1] + l10 * z0 + l11 * z1]);
    labels.push(k);
  }
  return { points, labels, truth: spec.components, trueK: spec.components.length };
}

function logGaussianPdf(point, mean, cov) {
  const det = cov[0][0] * cov[1][1] - cov[0][1] * cov[1][0];
  if (!(det > 0)) return -Infinity;
  const dx = point[0] - mean[0];
  const dy = point[1] - mean[1];
  const quad = (cov[1][1] * dx * dx - 2 * cov[0][1] * dx * dy + cov[0][0] * dy * dy) / det;
  return -Math.log(2 * Math.PI) - 0.5 * Math.log(det) - 0.5 * quad;
}

export function responsibilities(points, weights, means, covs) {
  return points.map((point) => {
    const logs = weights.map((w, k) => Math.log(Math.max(w, 1e-300)) + logGaussianPdf(point, means[k], covs[k]));
    const max = Math.max(...logs);
    if (!Number.isFinite(max)) return weights.map(() => 1 / weights.length);
    const exps = logs.map((l) => Math.exp(l - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map((e) => e / sum);
  });
}

export function logLikelihood(points, weights, means, covs) {
  let total = 0;
  for (const point of points) {
    const logs = weights.map((w, k) => Math.log(Math.max(w, 1e-300)) + logGaussianPdf(point, means[k], covs[k]));
    const max = Math.max(...logs);
    total += max + Math.log(logs.reduce((a, l) => a + Math.exp(l - max), 0));
  }
  return total;
}

function constrainCovariances(rawCovs, counts, type, reg) {
  const k = rawCovs.length;
  const floor = Math.max(reg, 1e-12);
  if (type === 'tied') {
    const total = counts.reduce((a, b) => a + b, 0);
    const tied = [[0, 0], [0, 0]];
    rawCovs.forEach((cov, j) => {
      for (let a = 0; a < 2; a += 1) for (let b = 0; b < 2; b += 1) tied[a][b] += (counts[j] / total) * cov[a][b];
    });
    tied[0][0] += floor;
    tied[1][1] += floor;
    return Array.from({ length: k }, () => tied.map((row) => [...row]));
  }
  return rawCovs.map((cov) => {
    if (type === 'full') return [[cov[0][0] + floor, cov[0][1]], [cov[1][0], cov[1][1] + floor]];
    if (type === 'diag') return [[cov[0][0] + floor, 0], [0, cov[1][1] + floor]];
    if (type === 'spherical') {
      const v = (cov[0][0] + cov[1][1]) / 2 + floor;
      return [[v, 0], [0, v]];
    }
    throw new Error(`unknown covariance type ${type}`);
  });
}

function initialMeans(points, k, init, seed) {
  const random = createRandom(seed * 7919 + k * 104729);
  if (init === 'bad') {
    // Identical means: symmetry never breaks, EM stays one component
    // duplicated k times however long it runs.
    const sorted = [...points].sort((a, b) => a[0] - b[0]);
    return Array.from({ length: k }, () => [...sorted[0]]);
  }
  if (init === 'random') {
    const chosen = new Set();
    while (chosen.size < k) chosen.add(Math.floor(random() * points.length));
    return [...chosen].map((i) => [...points[i]]);
  }
  // k-means++ style seeding.
  const means = [[...points[Math.floor(random() * points.length)]]];
  while (means.length < k) {
    const dists = points.map((p) => Math.min(...means.map((m) => (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2)));
    const total = dists.reduce((a, b) => a + b, 0);
    let r = random() * total;
    let idx = 0;
    while (idx < dists.length - 1 && r > dists[idx]) { r -= dists[idx]; idx += 1; }
    means.push([...points[idx]]);
  }
  return means;
}

export function fitGmm(points, {
  k = 3, covarianceType = 'full', init = 'plusplus', seed = 11, reg = 1e-6, maxIter = 150, tol = 1e-6,
} = {}) {
  if (!Number.isInteger(k) || k < 1) throw new Error('k must be a positive integer');
  const n = points.length;
  let means = initialMeans(points, k, init, seed);
  let weights = Array.from({ length: k }, () => 1 / k);
  // Start from the global covariance, shared.
  const gm = [0, 1].map((d) => points.reduce((a, p) => a + p[d], 0) / n);
  const gcov = [[0, 0], [0, 0]];
  for (const p of points) {
    gcov[0][0] += (p[0] - gm[0]) ** 2 / n;
    gcov[0][1] += (p[0] - gm[0]) * (p[1] - gm[1]) / n;
    gcov[1][1] += (p[1] - gm[1]) ** 2 / n;
  }
  gcov[1][0] = gcov[0][1];
  let covs = constrainCovariances(
    Array.from({ length: k }, () => gcov.map((row) => [...row])),
    Array.from({ length: k }, () => n / k), covarianceType, reg,
  );
  const trace = [logLikelihood(points, weights, means, covs)];
  const snapshots = [{ weights: [...weights], means: means.map((m) => [...m]), covs, logLik: trace[0] }];
  let resp = null;
  for (let iter = 0; iter < maxIter; iter += 1) {
    resp = responsibilities(points, weights, means, covs);
    const counts = Array.from({ length: k }, (_, j) => resp.reduce((a, r) => a + r[j], 0));
    weights = counts.map((c) => c / n);
    means = means.map((_, j) => [0, 1].map((d) => (
      counts[j] > 1e-12 ? points.reduce((a, p, i) => a + resp[i][j] * p[d], 0) / counts[j] : means[j][d]
    )));
    const rawCovs = means.map((mean, j) => {
      const cov = [[0, 0], [0, 0]];
      points.forEach((p, i) => {
        const dx = p[0] - mean[0];
        const dy = p[1] - mean[1];
        cov[0][0] += resp[i][j] * dx * dx;
        cov[0][1] += resp[i][j] * dx * dy;
        cov[1][1] += resp[i][j] * dy * dy;
      });
      const denom = Math.max(counts[j], 1e-12);
      cov[0][0] /= denom; cov[0][1] /= denom; cov[1][1] /= denom;
      cov[1][0] = cov[0][1];
      return cov;
    });
    covs = constrainCovariances(rawCovs, counts, covarianceType, reg);
    const ll = logLikelihood(points, weights, means, covs);
    trace.push(ll);
    snapshots.push({ weights: [...weights], means: means.map((m) => [...m]), covs, logLik: ll });
    if (Math.abs(ll - trace[trace.length - 2]) < tol * (Math.abs(ll) + 1)) break;
  }
  resp = responsibilities(points, weights, means, covs);
  const minEigen = Math.min(...covs.map((cov) => {
    const tr = cov[0][0] + cov[1][1];
    const det = cov[0][0] * cov[1][1] - cov[0][1] ** 2;
    return tr / 2 - Math.sqrt(Math.max(0, (tr / 2) ** 2 - det));
  }));
  return {
    weights, means, covs, resp, trace, snapshots,
    logLik: trace[trace.length - 1],
    iterations: trace.length - 1,
    converged: trace.length - 1 < maxIter,
    minEigen,
    singular: minEigen < 1e-8,
  };
}

export function parameterCount(k, covarianceType, d = 2) {
  const covParams = {
    full: k * d * (d + 1) / 2,
    diag: k * d,
    spherical: k,
    tied: d * (d + 1) / 2,
  }[covarianceType];
  if (covParams === undefined) throw new Error(`unknown covariance type ${covarianceType}`);
  return (k - 1) + k * d + covParams;
}

export function adjustedRandIndex(trueLabels, predLabels) {
  const n = trueLabels.length;
  const contingency = new Map();
  const trueCounts = new Map();
  const predCounts = new Map();
  for (let i = 0; i < n; i += 1) {
    const key = `${trueLabels[i]}|${predLabels[i]}`;
    contingency.set(key, (contingency.get(key) || 0) + 1);
    trueCounts.set(trueLabels[i], (trueCounts.get(trueLabels[i]) || 0) + 1);
    predCounts.set(predLabels[i], (predCounts.get(predLabels[i]) || 0) + 1);
  }
  const choose2 = (m) => m * (m - 1) / 2;
  const sumCells = [...contingency.values()].reduce((a, c) => a + choose2(c), 0);
  const sumTrue = [...trueCounts.values()].reduce((a, c) => a + choose2(c), 0);
  const sumPred = [...predCounts.values()].reduce((a, c) => a + choose2(c), 0);
  const expected = sumTrue * sumPred / choose2(n);
  const max = (sumTrue + sumPred) / 2;
  return max === expected ? 1 : (sumCells - expected) / (max - expected);
}

// Bayes error of the planted mixture: 1 - E[max_k pi_k f_k(x)] by grid
// integration over the planted densities. The floor no clustering can beat.
export function bayesError(components) {
  const lo = -6;
  const hi = 6;
  const steps = 160;
  const h = (hi - lo) / steps;
  let integral = 0;
  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < steps; j += 1) {
      const point = [lo + (i + 0.5) * h, lo + (j + 0.5) * h];
      const densities = components.map((c) => (
        c.cov[0][0] === 0 && c.cov[1][1] === 0
          ? 0
          : c.weight * Math.exp(logGaussianPdf(point, c.mean, c.cov))
      ));
      integral += Math.max(...densities) * h * h;
    }
  }
  // Zero-covariance components are point masses: perfectly identified.
  const pointMass = components
    .filter((c) => c.cov[0][0] === 0 && c.cov[1][1] === 0)
    .reduce((a, c) => a + c.weight, 0);
  return 1 - integral - pointMass;
}

export function buildEmLab({
  dataset = 'separated', k = 3, covarianceType = 'full', init = 'plusplus', seed = 11, initSeed = null, reg = 1e-6,
} = {}) {
  const { points, labels, truth, trueK } = generateMixture({ dataset, seed });
  const fit = fitGmm(points, { k, covarianceType, init, seed: initSeed ?? seed, reg });
  const hard = fit.resp.map((r) => r.indexOf(Math.max(...r)));
  const ari = adjustedRandIndex(labels, hard);
  const meanMaxResp = fit.resp.reduce((a, r) => a + Math.max(...r), 0) / points.length;
  const entropy = -fit.resp.reduce(
    (a, r) => a + r.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0), 0,
  ) / points.length;
  const n = points.length;
  const params = parameterCount(k, covarianceType);
  const bic = -2 * fit.logLik + params * Math.log(n);
  const aic = -2 * fit.logLik + 2 * params;
  // Component-count sweep at the same covariance type and init.
  const sweep = [1, 2, 3, 4, 5].map((kk) => {
    const f = fitGmm(points, { k: kk, covarianceType, init: 'plusplus', seed, reg });
    const p = parameterCount(kk, covarianceType);
    return {
      k: kk,
      logLik: f.logLik,
      params: p,
      bic: -2 * f.logLik + p * Math.log(n),
      aic: -2 * f.logLik + 2 * p,
    };
  });
  const bicPick = sweep.reduce((best, s) => (s.bic < best.bic ? s : best)).k;
  const aicPick = sweep.reduce((best, s) => (s.aic < best.aic ? s : best)).k;
  return {
    points, labels, truth, trueK, fit, hard, ari, meanMaxResp, entropy,
    bic, aic, params, sweep, bicPick, aicPick,
    bayes: bayesError(truth),
    monotone: fit.trace.every((v, i) => i === 0 || v >= fit.trace[i - 1] - 1e-6),
  };
}
