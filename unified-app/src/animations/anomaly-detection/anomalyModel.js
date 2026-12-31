// Anomaly detection on a planted 2-D toy with known labels. Normals are a
// correlated Gaussian (rho 0.7); anomalies are planted three ways: point
// (far ring), contextual (each coordinate plausible, the combination
// breaks the correlation) and collective (a tight cluster of individually
// plausible points). Four real scorers run on the same train/test split:
// isolation forest (random axis splits, average path length, c(psi)
// normalisation), kNN distance, Mahalanobis distance from the sample
// covariance, and PCA reconstruction error -- which is exactly a linear
// autoencoder with a one-unit bottleneck, disclosed as a stand-in for a
// trained neural autoencoder, not one. Everything is seeded; every
// number on the page is computed here from planted ground truth.

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand) {
  let u = 0; let v = 0;
  while (!u) u = rand();
  while (!v) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const RHO = 0.7;
const S = Math.sqrt(1 - RHO * RHO);
export const COLLECTIVE_CENTRE = [1.8, 1.8];
export const MASKING_CENTRE = [2.8, -1.96];

export const SCORERS = {
  isolation: { label: 'Isolation forest' },
  knn: { label: 'kNN distance (k = 5)' },
  mahalanobis: { label: 'Mahalanobis' },
  reconstruction: { label: 'Reconstruction (PCA-1)' },
};

export const ANOMALY_KINDS = {
  point: { label: 'Point anomalies (far ring)' },
  contextual: { label: 'Contextual (breaks correlation)' },
  collective: { label: 'Collective (tight plausible cluster)' },
};

export function makeNormals(n, seed) {
  const rand = createRandom(seed);
  return Array.from({ length: n }, () => {
    const z1 = gauss(rand); const z2 = gauss(rand);
    return [z1, RHO * z1 + S * z2];
  });
}

export function makeAnomalies(kind, n, seed) {
  const rand = createRandom(seed);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    if (kind === 'contextual') {
      // Each marginal is plausible (|x| in [1.2, 2.2], |y| up to ~1.6);
      // only the sign combination breaks the planted correlation.
      const x = (1.2 + rand()) * (rand() < 0.5 ? -1 : 1);
      out.push([x, -RHO * x + 0.08 * gauss(rand)]);
    } else if (kind === 'collective') {
      out.push([
        COLLECTIVE_CENTRE[0] + 0.06 * gauss(rand),
        COLLECTIVE_CENTRE[1] + 0.06 * gauss(rand),
      ]);
    } else {
      const t = 2 * Math.PI * rand();
      const r = 3.2 + 1.3 * rand();
      out.push([r * Math.cos(t), r * Math.sin(t)]);
    }
  }
  return out;
}

export function makeCluster(n, seed, centre = MASKING_CENTRE, sd = 0.15) {
  const rand = createRandom(seed);
  return Array.from({ length: n }, () => [
    centre[0] + sd * gauss(rand),
    centre[1] + sd * gauss(rand),
  ]);
}

// Train set of fixed size 800; contamination replaces the tail with a
// tight cluster at MASKING_CENTRE, so sweeps are paired on the same
// normals. The cluster is the masking story: repeated similar anomalies
// in training teach the scorer that this place is normal.
const trainCache = new Map();
export function makeTrain(contamination = 0, seed = 7) {
  const key = `${contamination}:${seed}`;
  if (trainCache.has(key)) return trainCache.get(key);
  const normals = makeNormals(800, seed);
  const nBad = Math.round(800 * contamination);
  const train = nBad === 0
    ? normals
    : [...normals.slice(0, 800 - nBad), ...makeCluster(nBad, 707)];
  trainCache.set(key, train);
  return train;
}

// --- Isolation forest (Liu, Ting & Zhou 2008), implemented for real. ---
export function cFactor(n) {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const harmonic = Math.log(n - 1) + 0.5772156649015329;
  return 2 * harmonic - (2 * (n - 1)) / n;
}

function buildTree(points, depth, limit, rand) {
  if (points.length <= 1 || depth >= limit) return { leaf: points.length };
  const feature = rand() < 0.5 ? 0 : 1;
  let mn = Infinity; let mx = -Infinity;
  for (const p of points) {
    if (p[feature] < mn) mn = p[feature];
    if (p[feature] > mx) mx = p[feature];
  }
  if (mx <= mn) return { leaf: points.length };
  const split = mn + rand() * (mx - mn);
  const left = points.filter((p) => p[feature] < split);
  const right = points.filter((p) => p[feature] >= split);
  if (!left.length || !right.length) return { leaf: points.length };
  return {
    feature, split,
    left: buildTree(left, depth + 1, limit, rand),
    right: buildTree(right, depth + 1, limit, rand),
  };
}

function pathLength(node, point, depth = 0) {
  if (node.leaf !== undefined) return depth + cFactor(node.leaf);
  return pathLength(point[node.feature] < node.split ? node.left : node.right, point, depth + 1);
}

export function fitIsolationForest(train, { seed = 11, trees = 200, subsample = 256 } = {}) {
  const rand = createRandom(seed);
  const psi = Math.min(subsample, train.length);
  const limit = Math.ceil(Math.log2(psi));
  const forest = [];
  for (let t = 0; t < trees; t += 1) {
    const idx = new Set();
    while (idx.size < psi) idx.add(Math.floor(rand() * train.length));
    forest.push(buildTree([...idx].map((i) => train[i]), 0, limit, rand));
  }
  const normaliser = cFactor(psi);
  return (points) => points.map((p) => {
    const avg = forest.reduce((sum, tree) => sum + pathLength(tree, p), 0) / forest.length;
    return 2 ** (-avg / normaliser);
  });
}

// --- kNN distance: distance to the k-th nearest training point. ---
export function knnScores(train, points, k = 5) {
  return points.map((p) => {
    // Bounded top-k insertion: k is tiny, sorting all distances is not.
    const best = [];
    for (const q of train) {
      const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
      if (best.length < k || d2 < best[best.length - 1]) {
        let i = best.length;
        while (i > 0 && best[i - 1] > d2) i -= 1;
        best.splice(i, 0, d2);
        if (best.length > k) best.pop();
      }
    }
    return Math.sqrt(best[best.length - 1]);
  });
}

// --- Mahalanobis and PCA reconstruction from the sample covariance. ---
export function meanCov(points) {
  const n = points.length;
  const mean = [0, 0];
  points.forEach((p) => { mean[0] += p[0] / n; mean[1] += p[1] / n; });
  const cov = [[0, 0], [0, 0]];
  points.forEach((p) => {
    const dx = p[0] - mean[0]; const dy = p[1] - mean[1];
    cov[0][0] += (dx * dx) / n; cov[0][1] += (dx * dy) / n;
    cov[1][0] += (dx * dy) / n; cov[1][1] += (dy * dy) / n;
  });
  return { mean, cov };
}

export function mahalanobisScores(train, points) {
  const { mean, cov } = meanCov(train);
  const det = cov[0][0] * cov[1][1] - cov[0][1] * cov[1][0];
  const inv = [
    [cov[1][1] / det, -cov[0][1] / det],
    [-cov[1][0] / det, cov[0][0] / det],
  ];
  return points.map((p) => {
    const dx = p[0] - mean[0]; const dy = p[1] - mean[1];
    return dx * (inv[0][0] * dx + inv[0][1] * dy)
      + dy * (inv[1][0] * dx + inv[1][1] * dy);
  });
}

// Reconstruction error after projecting onto the top principal axis.
// A linear autoencoder with a one-unit bottleneck computes exactly
// this; a trained nonlinear autoencoder would differ, and the page
// says so.
export function reconstructionScores(train, points) {
  const { mean, cov } = meanCov(train);
  const theta = 0.5 * Math.atan2(2 * cov[0][1], cov[0][0] - cov[1][1]);
  let v = [Math.cos(theta), Math.sin(theta)];
  const lambda = v[0] * (cov[0][0] * v[0] + cov[0][1] * v[1])
    + v[1] * (cov[1][0] * v[0] + cov[1][1] * v[1]);
  if (cov[0][0] + cov[1][1] - lambda > lambda) v = [-v[1], v[0]];
  return points.map((p) => {
    const dx = p[0] - mean[0]; const dy = p[1] - mean[1];
    const proj = dx * v[0] + dy * v[1];
    const rx = dx - proj * v[0]; const ry = dy - proj * v[1];
    return rx * rx + ry * ry;
  });
}

const scorerCache = new WeakMap();
export function fitScorers(train) {
  if (scorerCache.has(train)) return scorerCache.get(train);
  const isolation = fitIsolationForest(train);
  const scorers = {
    isolation,
    knn: (points) => knnScores(train, points),
    mahalanobis: (points) => mahalanobisScores(train, points),
    reconstruction: (points) => reconstructionScores(train, points),
  };
  scorerCache.set(train, scorers);
  return scorers;
}

// --- Evaluation against planted truth. ---
export function auc(normalScores, anomalyScores) {
  const sorted = [...normalScores].sort((a, b) => a - b);
  let wins = 0;
  for (const s of anomalyScores) {
    let lo = 0; let hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < s) lo = mid + 1; else hi = mid; }
    let lo2 = lo; let hi2 = sorted.length;
    while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (sorted[mid] <= s) lo2 = mid + 1; else hi2 = mid; }
    wins += lo + 0.5 * (lo2 - lo);
  }
  return wins / (normalScores.length * anomalyScores.length);
}

export function quantile(scores, q) {
  const sorted = [...scores].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

// Operating point at a target false-positive rate, thresholded on the
// test normals so the FPR is the measured one, not the nominal one.
export function operatingPoint(normalScores, anomalyScores, targetFpr = 0.01) {
  const threshold = quantile(normalScores, 1 - targetFpr);
  const fpr = normalScores.filter((s) => s > threshold).length / normalScores.length;
  const tpr = anomalyScores.filter((s) => s > threshold).length / anomalyScores.length;
  return { threshold, fpr, tpr };
}

// Bayes: precision at a given prevalence from measured TPR/FPR. This is
// the base-rate collapse in one line -- AUC never sees prevalence.
export function precisionAtPrevalence(tpr, fpr, prevalence) {
  const tp = prevalence * tpr;
  const fp = (1 - prevalence) * fpr;
  return tp + fp === 0 ? 0 : tp / (tp + fp);
}

export function alertsPer10k(tpr, fpr, prevalence) {
  return {
    tp: 10000 * prevalence * tpr,
    fp: 10000 * (1 - prevalence) * fpr,
  };
}

// Choose the threshold that spends an alert budget: the threshold whose
// prevalence-weighted alert rate is closest to budget/10000. Recall and
// precision then follow from the measured score distributions.
export function alertBudgetOutcome(normalScores, anomalyScores, prevalence, budgetPer10k) {
  const target = budgetPer10k / 10000;
  const candidates = [...new Set([...normalScores, ...anomalyScores])].sort((a, b) => b - a);
  const sortedN = [...normalScores].sort((a, b) => a - b);
  const sortedA = [...anomalyScores].sort((a, b) => a - b);
  const fracAbove = (sorted, t) => {
    let lo = 0; let hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= t) lo = mid + 1; else hi = mid; }
    return (sorted.length - lo) / sorted.length;
  };
  let best = null;
  for (const t of candidates) {
    const tpr = fracAbove(sortedA, t);
    const fpr = fracAbove(sortedN, t);
    const rate = prevalence * tpr + (1 - prevalence) * fpr;
    if (!best || Math.abs(rate - target) < Math.abs(best.rate - target)) {
      best = { threshold: t, tpr, fpr, rate };
    }
    if (rate > target * 1.5 && best.rate >= target) break;
  }
  return {
    ...best,
    precision: precisionAtPrevalence(best.tpr, best.fpr, prevalence),
    ...alertsPer10k(best.tpr, best.fpr, prevalence),
    maxRecall: Math.min(1, budgetPer10k / (10000 * prevalence)),
    maxPrecision: Math.min(1, (10000 * prevalence) / budgetPer10k),
  };
}

// Collective test: count points in a small ball and compare with the
// count expected under the fitted Gaussian (density at the centre times
// ball area -- a disclosed approximation, good for a small ball). The
// centre is the planted one; scanning for it would need a multiple-
// testing correction, which the page states.
export function collectiveCountTest(train, points, centre = COLLECTIVE_CENTRE, radius = 0.15) {
  const { mean, cov } = meanCov(train);
  const det = cov[0][0] * cov[1][1] - cov[0][1] * cov[1][0];
  const dx = centre[0] - mean[0]; const dy = centre[1] - mean[1];
  const d2 = (cov[1][1] * dx * dx - 2 * cov[0][1] * dx * dy + cov[0][0] * dy * dy) / det;
  const density = Math.exp(-d2 / 2) / (2 * Math.PI * Math.sqrt(det));
  const expected = points.length * density * Math.PI * radius * radius;
  const count = points.filter(
    (p) => (p[0] - centre[0]) ** 2 + (p[1] - centre[1]) ** 2 < radius * radius,
  ).length;
  return { count, expected, z: (count - expected) / Math.sqrt(expected) };
}

const TEST_NORMALS = 4000;
const TEST_ANOMALIES = 400;

const normalScoreCache = new WeakMap();
function evaluateAll(train, kind) {
  const scorers = fitScorers(train);
  const normals = makeNormals(TEST_NORMALS, 101);
  const anomalies = kind === 'masking'
    ? makeCluster(TEST_ANOMALIES, 606)
    : makeAnomalies(kind, TEST_ANOMALIES, 202);
  const out = {};
  for (const id of Object.keys(SCORERS)) {
    if (!normalScoreCache.has(scorers[id])) normalScoreCache.set(scorers[id], scorers[id](normals));
    const sn = normalScoreCache.get(scorers[id]);
    const sa = scorers[id](anomalies);
    const op = operatingPoint(sn, sa, 0.01);
    out[id] = { auc: auc(sn, sa), ...op, normalScores: sn, anomalyScores: sa };
  }
  return { scorers, normals, anomalies, results: out };
}

// The lab the page and showpiece share. Sweeps are computed once and
// cached by the caller; the main evaluation follows the controls.
export function buildAnomalyLab({
  scorer = 'mahalanobis',
  kind = 'point',
  prevalence = 0.001,
  contamination = 0,
  budgetPer10k = 100,
} = {}) {
  const train = makeTrain(contamination);
  const { normals, anomalies, results } = evaluateAll(train, kind);
  const main = results[scorer];
  const budget = alertBudgetOutcome(main.normalScores, main.anomalyScores, prevalence, budgetPer10k);
  return {
    train,
    normals,
    anomalies,
    results,
    main: {
      scorer,
      kind,
      auc: main.auc,
      tpr: main.tpr,
      fpr: main.fpr,
      precision: precisionAtPrevalence(main.tpr, main.fpr, prevalence),
      ...alertsPer10k(main.tpr, main.fpr, prevalence),
    },
    budget,
    // Scatter sample in true prevalence proportion is useless at 0.1%
    // (one anomaly in a thousand), so the plot oversamples anomalies
    // and the page discloses it; readouts stay prevalence-weighted.
    scatter: [
      ...normals.slice(0, 500).map((p, i) => ({ p, label: 0, score: main.normalScores[i] })),
      ...anomalies.slice(0, 120).map((p, i) => ({ p, label: 1, score: main.anomalyScores[i] })),
    ],
    threshold: main.threshold,
  };
}

export function baseRateCurve(scorer = 'mahalanobis', kind = 'point') {
  const { results } = evaluateAll(makeTrain(0), kind);
  const r = results[scorer];
  return [0.05, 0.01, 0.001, 0.0001].map((prevalence) => ({
    prevalence,
    auc: r.auc,
    tpr: r.tpr,
    fpr: r.fpr,
    precision: precisionAtPrevalence(r.tpr, r.fpr, prevalence),
    ...alertsPer10k(r.tpr, r.fpr, prevalence),
  }));
}

export function typeBreakdown() {
  const train = makeTrain(0);
  const rows = {};
  for (const kind of Object.keys(ANOMALY_KINDS)) {
    const { results } = evaluateAll(train, kind);
    rows[kind] = Object.fromEntries(
      Object.entries(results).map(([id, r]) => [id, { auc: r.auc, tpr: r.tpr }]),
    );
  }
  // Collective count test on a stream that is 1% collective anomalies.
  const stream = [...makeNormals(4000, 101), ...makeAnomalies('collective', 40, 505)];
  const cleanStream = makeNormals(4000, 101);
  rows.collectiveCount = {
    withCluster: collectiveCountTest(train, stream),
    clean: collectiveCountTest(train, cleanStream),
  };
  return rows;
}

export function contaminationSweep() {
  return [0, 0.01, 0.02, 0.05, 0.1, 0.2].map((contamination) => {
    const { results } = evaluateAll(makeTrain(contamination), 'masking');
    return {
      contamination,
      ...Object.fromEntries(
        Object.entries(results).map(([id, r]) => [id, { auc: r.auc, tpr: r.tpr }]),
      ),
    };
  });
}

export function budgetSweep(scorer = 'mahalanobis', prevalence = 0.001) {
  const { results } = evaluateAll(makeTrain(0), 'point');
  const r = results[scorer];
  return [10, 50, 100, 500].map((budgetPer10k) => ({
    budgetPer10k,
    ...alertBudgetOutcome(r.normalScores, r.anomalyScores, prevalence, budgetPer10k),
  }));
}

// Threshold set the sklearn way: assume a contamination rate and cut
// train scores at that quantile. Priced at the true prevalence.
export function assumedRateThresholds(scorer = 'mahalanobis', prevalence = 0.001) {
  const train = makeTrain(0);
  const scorers = fitScorers(train);
  const trainScores = scorers[scorer](train);
  const sn = scorers[scorer](makeNormals(TEST_NORMALS, 101));
  const sa = scorers[scorer](makeAnomalies('point', TEST_ANOMALIES, 202));
  return [0.05, 0.01, 0.001].map((assumed) => {
    const threshold = quantile(trainScores, 1 - assumed);
    const fpr = sn.filter((s) => s > threshold).length / sn.length;
    const tpr = sa.filter((s) => s > threshold).length / sa.length;
    return {
      assumed,
      tpr,
      fpr,
      precision: precisionAtPrevalence(tpr, fpr, prevalence),
      alerts: 10000 * (prevalence * tpr + (1 - prevalence) * fpr),
    };
  });
}
