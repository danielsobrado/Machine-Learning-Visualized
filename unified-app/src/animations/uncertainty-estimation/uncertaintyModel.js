import { CALIBRATION_POOL_SIZE, TEST_SIZE } from './uncertaintyConfig.js';

function hash01(value, salt = 0) {
  const x = Math.sin((value + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function gaussianish(index, salt) {
  const u1 = Math.max(1e-6, hash01(index, salt));
  const u2 = hash01(index, salt + 1);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function truthFunction(x) {
  return 50 + 12 * Math.sin(x) + 4 * x;
}

function modelPrediction(x, distributionShift) {
  const base = 50 + 11.5 * Math.sin(x) + 3.8 * x;
  const extrapolation = Math.max(0, Math.abs(x) - 2.5);
  return base - distributionShift * (0.45 + extrapolation * 0.18);
}

function estimatedScale(x, noiseScale) {
  return Math.max(0.5, noiseScale * (0.75 + 0.22 * Math.abs(x)));
}

function makePoint(index, count, noiseScale, distributionShift, salt) {
  const fraction = (index + 0.5) / count;
  const shiftedCenter = distributionShift * 0.13;
  const x = -2.5 + fraction * 5 + shiftedCenter;
  const scale = estimatedScale(x, noiseScale);
  const noise = gaussianish(index, salt) * scale * 0.72;
  const truth = truthFunction(x) + noise;
  const prediction = modelPrediction(x, distributionShift);
  return { x, truth, prediction, scale };
}

export function conformalQuantile(scores, targetCoverage) {
  const sorted = [...scores].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((sorted.length + 1) * targetCoverage);
  // Rank above n means no finite quantile can promise this coverage: q̂ = ∞.
  if (rank > sorted.length) return Infinity;
  return sorted[Math.max(0, rank - 1)];
}

export function calibrateConformal({ calibrationSize, noiseScale, targetCoverage }) {
  const points = Array.from({ length: CALIBRATION_POOL_SIZE }, (_, index) => (
    makePoint(index, CALIBRATION_POOL_SIZE, noiseScale, 0, 101)
  )).slice(0, calibrationSize);
  const scores = points.map((point) => Math.abs(point.truth - point.prediction) / point.scale);
  return { points, scores, qHat: conformalQuantile(scores, targetCoverage) };
}

export function buildConformalLab(scenario) {
  const calibration = calibrateConformal(scenario);
  const test = Array.from({ length: TEST_SIZE }, (_, index) => (
    makePoint(index, TEST_SIZE, scenario.noiseScale, scenario.distributionShift, 211)
  )).map((point, index) => {
    const halfWidth = calibration.qHat * point.scale;
    const lower = point.prediction - halfWidth;
    const upper = point.prediction + halfWidth;
    const covered = point.truth >= lower && point.truth <= upper;
    const width = upper - lower;
    const deferred = width > scenario.abstainWidth;
    return { ...point, index, lower, upper, width, covered, deferred, absoluteError: Math.abs(point.truth - point.prediction) };
  });

  const served = test.filter((point) => !point.deferred);
  const covered = test.filter((point) => point.covered).length;
  const servedCovered = served.filter((point) => point.covered).length;
  const meanWidth = test.reduce((sum, point) => sum + point.width, 0) / test.length;
  const servedMae = served.length === 0 ? null : served.reduce((sum, point) => sum + point.absoluteError, 0) / served.length;
  const allMae = test.reduce((sum, point) => sum + point.absoluteError, 0) / test.length;

  const groupOf = (point) => (Math.abs(point.x) <= 1.25 ? 'central |x| ≤ 1.25' : 'edge |x| > 1.25');
  const groups = ['central |x| ≤ 1.25', 'edge |x| > 1.25'].map((label) => {
    const rows = test.filter((point) => groupOf(point) === label);
    return {
      label,
      n: rows.length,
      coverage: rows.length ? rows.filter((point) => point.covered).length / rows.length : null,
      meanWidth: rows.length ? rows.reduce((sum, point) => sum + point.width, 0) / rows.length : null,
    };
  });
  const byWidth = [...test].sort((a, b) => a.width - b.width);
  const riskCoverage = [0.5, 0.8, 0.9, 1].map((fraction) => {
    const rows = byWidth.slice(0, Math.max(1, Math.round(fraction * byWidth.length)));
    return {
      fraction,
      mae: rows.reduce((sum, point) => sum + point.absoluteError, 0) / rows.length,
      coverage: rows.filter((point) => point.covered).length / rows.length,
    };
  });

  return {
    calibration,
    test,
    sampleRows: test.filter((_, index) => index % 30 === 0).slice(0, 8),
    metrics: {
      empiricalCoverage: covered / test.length,
      meanWidth,
      deferRate: 1 - served.length / test.length,
      servedCoverage: served.length === 0 ? null : servedCovered / served.length,
      servedMae,
      allMae,
      groups,
      riskCoverage,
    },
  };
}

// ---------------------------------------------------------------------------
// Ensemble decomposition lab (seeded toy with known ground truth).
// Truth f(x) = sin(1.5x) + 0.3x on train x ∈ [-2, 2], heteroscedastic noise
// σ(x) = noise·(0.25 + 0.12|x|). Each member is a cubic ridge fit on a
// bootstrap resample; its aleatoric variance is its train residual variance.
// Total predictive variance = mean member variance (aleatoric)
//                           + variance of member means (epistemic).
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianFrom(rng) {
  let u = 0; let v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const ensembleTruth = (x) => Math.sin(1.5 * x) + 0.3 * x;
export const ensembleNoiseSd = (x, noise) => noise * (0.25 + 0.12 * Math.abs(x));

function fitCubic(data, lambda = 1e-3) {
  const d = 4;
  const A = Array.from({ length: d }, () => Array(d).fill(0));
  const b = Array(d).fill(0);
  for (const point of data) {
    const phi = [1, point.x, point.x ** 2, point.x ** 3];
    for (let i = 0; i < d; i += 1) {
      b[i] += phi[i] * point.y;
      for (let j = 0; j < d; j += 1) A[i][j] += phi[i] * phi[j];
    }
  }
  for (let i = 0; i < d; i += 1) A[i][i] += lambda;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < d; c += 1) {
    let pivot = c;
    for (let r = c; r < d; r += 1) if (Math.abs(M[r][c]) > Math.abs(M[pivot][c])) pivot = r;
    [M[c], M[pivot]] = [M[pivot], M[c]];
    for (let r = 0; r < d; r += 1) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= d; j += 1) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((row, i) => row[d] / row[i]);
}

const cubicPredict = (w, x) => w[0] + w[1] * x + w[2] * x ** 2 + w[3] * x ** 3;

export function buildEnsembleLab({ trainSize, ensembleSize, noiseScale, distributionShift }) {
  const noise = noiseScale / 4; // slider 4 = noise 1
  const shiftX = distributionShift * 0.15;
  const rng = mulberry32(42);
  const data = Array.from({ length: trainSize }, () => {
    const x = -2 + 4 * rng();
    return { x, y: ensembleTruth(x) + gaussianFrom(rng) * ensembleNoiseSd(x, noise) };
  });
  const members = Array.from({ length: ensembleSize }, () => {
    const boot = Array.from({ length: trainSize }, () => data[Math.floor(rng() * trainSize)]);
    const w = fitCubic(boot);
    const residualVar = data.reduce((sum, p) => sum + (p.y - cubicPredict(w, p.x)) ** 2, 0) / trainSize;
    return { w, residualVar };
  });

  const at = (x) => {
    const means = members.map((m) => cubicPredict(m.w, x));
    const mean = means.reduce((a, b) => a + b, 0) / ensembleSize;
    const epistemic = means.reduce((sum, v) => sum + (v - mean) ** 2, 0) / ensembleSize;
    const aleatoric = members.reduce((sum, m) => sum + m.residualVar, 0) / ensembleSize;
    return { x, mean, truth: ensembleTruth(x), aleatoric, epistemic, total: aleatoric + epistemic };
  };

  const evaluate = (shift) => {
    const testRng = mulberry32(7);
    const N = 2000;
    let nllTotal = 0; let nllAleatoric = 0; let covered = 0; let sharpness = 0; let mae = 0;
    for (let i = 0; i < N; i += 1) {
      const x = -2 + shift + 4 * testRng();
      const y = ensembleTruth(x) + gaussianFrom(testRng) * ensembleNoiseSd(x, noise);
      const a = at(x);
      nllTotal += 0.5 * Math.log(2 * Math.PI * a.total) + (y - a.mean) ** 2 / (2 * a.total);
      nllAleatoric += 0.5 * Math.log(2 * Math.PI * a.aleatoric) + (y - a.mean) ** 2 / (2 * a.aleatoric);
      if (Math.abs(y - a.mean) <= 1.645 * Math.sqrt(a.total)) covered += 1;
      sharpness += Math.sqrt(a.total);
      mae += Math.abs(y - a.mean);
    }
    return {
      nllTotal: nllTotal / N,
      nllAleatoric: nllAleatoric / N,
      coverage90: covered / N,
      sharpness: sharpness / N,
      mae: mae / N,
    };
  };

  return {
    probes: [0, 1.5, 2.8].map(at),
    inDistribution: evaluate(0),
    shifted: evaluate(shiftX),
    shiftX,
  };
}

// Predictive entropy decomposition for a classification ensemble (BALD):
// H[y|x] = E_m H[y|x,m]  (aleatoric)  +  I(y;m|x)  (epistemic).
export function entropyDecomposition(probs) {
  const entropy = (p) => {
    const q = Math.min(1 - 1e-12, Math.max(1e-12, p));
    return -(q * Math.log(q) + (1 - q) * Math.log(1 - q));
  };
  const meanP = probs.reduce((a, b) => a + b, 0) / probs.length;
  const predictive = entropy(meanP);
  const aleatoric = probs.reduce((sum, p) => sum + entropy(p), 0) / probs.length;
  return { meanP, predictive, aleatoric, epistemic: predictive - aleatoric };
}

// Repeated split-conformal coverage over fresh calibration/test scores.
// Scores are iid uniform, so exact expected coverage is rank/(n+1).
export function conformalCoverageSimulation({ calibrationSize, targetCoverage, trials = 400 }) {
  const rng = mulberry32(1234);
  const rank = Math.ceil((calibrationSize + 1) * targetCoverage);
  let covered = 0;
  for (let t = 0; t < trials; t += 1) {
    const scores = Array.from({ length: calibrationSize }, () => rng()).sort((a, b) => a - b);
    const qHat = rank > calibrationSize ? Infinity : scores[rank - 1];
    if (rng() <= qHat) covered += 1;
  }
  return {
    empirical: covered / trials,
    exact: Math.min(1, rank / (calibrationSize + 1)),
    rank,
    trials,
  };
}
