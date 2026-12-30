// Exact 1-D Gaussian process regression and Bayesian optimization on a known
// ground-truth function. Posterior via Cholesky; no approximations except a
// 1e-10 diagonal jitter for numerical stability, and acquisition maximised
// over a stated grid.

export const GP_KERNELS = ['rbf', 'matern52', 'matern12'];
export const GP_OBS_X = [0.05, 0.2, 0.38, 0.55, 0.72, 0.9];
export const GP_GRID = Array.from({ length: 121 }, (_, i) => i / 120);

// Known ground truth: two sine components, minimum about -1.295 near x=0.79.
export function gpTruth(x) {
  return Math.sin(2 * Math.PI * x) + 0.35 * Math.sin(4 * Math.PI * x + 0.7);
}

export function kernelValue(a, b, { kernel = 'rbf', lengthscale = 0.15, signal = 1 } = {}) {
  if (!GP_KERNELS.includes(kernel)) throw new Error(`unknown kernel: ${kernel}`);
  if (!(lengthscale > 0)) throw new Error('lengthscale must be positive');
  if (!(signal > 0)) throw new Error('signal must be positive');
  const r = Math.abs(a - b) / lengthscale;
  if (kernel === 'rbf') return signal * signal * Math.exp(-0.5 * r * r);
  if (kernel === 'matern52') {
    const t = Math.sqrt(5) * r;
    return signal * signal * (1 + t + (t * t) / 3) * Math.exp(-t);
  }
  return signal * signal * Math.exp(-r); // matern12: rough, non-differentiable draws
}

function cholesky(matrix) {
  const n = matrix.length;
  const L = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = matrix[i][j];
      for (let k = 0; k < j; k += 1) sum -= L[i][k] * L[j][k];
      if (i === j) {
        if (!(sum > 0)) throw new Error('covariance is not positive definite');
        L[i][j] = Math.sqrt(sum);
      } else {
        L[i][j] = sum / L[j][j];
      }
    }
  }
  return L;
}

function solveWithCholesky(L, b) {
  const n = L.length;
  const y = Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    let sum = b[i];
    for (let k = 0; k < i; k += 1) sum -= L[i][k] * y[k];
    y[i] = sum / L[i][i];
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = y[i];
    for (let k = i + 1; k < n; k += 1) sum -= L[k][i] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}

export function gpPosterior(xs, ys, grid, { kernel = 'rbf', lengthscale = 0.15, signal = 1, noise = 0.05 } = {}) {
  if (xs.length !== ys.length || xs.length === 0) throw new Error('xs and ys must be non-empty and equal length');
  if (!(noise >= 0)) throw new Error('noise must be non-negative');
  const opts = { kernel, lengthscale, signal };
  const K = xs.map((a, i) => xs.map((b, j) => kernelValue(a, b, opts) + (i === j ? noise * noise + 1e-10 : 0)));
  const L = cholesky(K);
  const alpha = solveWithCholesky(L, ys);
  const mean = [];
  const sd = [];
  for (const g of grid) {
    const k = xs.map((a) => kernelValue(a, g, opts));
    mean.push(k.reduce((sum, v, i) => sum + v * alpha[i], 0));
    const v = solveWithCholesky(L, k);
    const variance = signal * signal - k.reduce((sum, ki, i) => sum + ki * v[i], 0);
    if (variance < -1e-9) throw new Error('negative posterior variance');
    sd.push(Math.sqrt(Math.max(0, variance)));
  }
  const logMarginal = -0.5 * ys.reduce((sum, y, i) => sum + y * alpha[i], 0)
    - L.reduce((sum, row, i) => sum + Math.log(row[i]), 0)
    - (xs.length / 2) * Math.log(2 * Math.PI);
  return { mean, sd, logMarginal };
}

// Abramowitz-Stegun erf, |error| < 1.5e-7.
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}

export const normalCdf = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
export const normalPdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

// Expected improvement for minimisation against the best observed value.
export function expectedImprovement(mu, sd, best) {
  if (!(sd >= 0)) throw new Error('sd must be non-negative');
  if (sd <= 1e-12) return Math.max(0, best - mu);
  const z = (best - mu) / sd;
  return (best - mu) * normalCdf(z) + sd * normalPdf(z);
}

// Lower confidence bound for minimisation; smaller is more attractive.
export const lowerConfidenceBound = (mu, sd, kappa = 2) => mu - kappa * sd;

// Cholesky factorisation is about n^3/3 flops: the cubic wall.
export const choleskyFlops = (n) => (n ** 3) / 3;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Bayesian optimization vs random search, paired: same seeded initial points
// and same total evaluation budget; neither sees the truth except through
// evaluated points. BO maximises EI over the grid with fixed hyperparameters.
export function boVsRandom({ lengthscale = 0.15, noise = 0.05, kernel = 'rbf', budget = 12, seeds = 24 } = {}) {
  if (budget < 4) throw new Error('budget must exceed the 3 initial points');
  const trueMin = Math.min(...GP_GRID.map(gpTruth));
  let boBest = 0;
  let randomBest = 0;
  for (let seed = 1; seed <= seeds; seed += 1) {
    const rand = seededRandom(seed * 7919);
    const initial = [rand(), rand(), rand()];
    const xs = [...initial];
    const ys = xs.map(gpTruth);
    while (xs.length < budget) {
      const { mean, sd } = gpPosterior(xs, ys, GP_GRID, { kernel, lengthscale, noise });
      const best = Math.min(...ys);
      let pick = 0;
      let pickValue = -Infinity;
      GP_GRID.forEach((g, i) => {
        const value = expectedImprovement(mean[i], sd[i], best);
        if (value > pickValue) { pickValue = value; pick = i; }
      });
      xs.push(GP_GRID[pick]);
      ys.push(gpTruth(GP_GRID[pick]));
    }
    boBest += Math.min(...ys);

    const rand2 = seededRandom(seed * 7919);
    const randomYs = [rand2(), rand2(), rand2()].map(gpTruth);
    while (randomYs.length < budget) randomYs.push(gpTruth(rand2()));
    randomBest += Math.min(...randomYs);
  }
  return {
    budget,
    seeds,
    trueMin,
    boMeanBest: boBest / seeds,
    randomMeanBest: randomBest / seeds,
    boRegret: boBest / seeds - trueMin,
    randomRegret: randomBest / seeds - trueMin,
  };
}

// Seeded posterior function draws on a coarse grid, for the showpiece.
// Exact joint Gaussian draw via Cholesky of the posterior covariance.
export function samplePosteriorFunctions({ kernel = 'rbf', lengthscale = 0.15, signal = 1, noise = 0.05, count = 5, seed = 7 } = {}) {
  const grid = Array.from({ length: 61 }, (_, i) => i / 60);
  const xs = GP_OBS_X;
  const ys = xs.map(gpTruth);
  const opts = { kernel, lengthscale, signal };
  const K = xs.map((a, i) => xs.map((b, j) => kernelValue(a, b, opts) + (i === j ? noise * noise + 1e-10 : 0)));
  const L = cholesky(K);
  const alpha = solveWithCholesky(L, ys);
  const Kxs = grid.map((g) => xs.map((a) => kernelValue(a, g, opts)));
  const mean = Kxs.map((k) => k.reduce((sum, v, i) => sum + v * alpha[i], 0));
  const solved = Kxs.map((k) => solveWithCholesky(L, k));
  const cov = grid.map((g, i) => grid.map((h, j) => kernelValue(g, h, opts)
    - Kxs[i].reduce((sum, v, t) => sum + v * solved[j][t], 0) + (i === j ? 1e-9 : 0)));
  const covL = cholesky(cov);
  const rand = seededRandom(seed * 104729);
  const gaussian = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const draws = Array.from({ length: count }, () => {
    const z = grid.map(gaussian);
    return grid.map((_, i) => mean[i] + covL[i].reduce((sum, v, j) => sum + v * z[j], 0));
  });
  return { grid, mean, draws };
}

export function buildGpLab({ kernel = 'rbf', lengthscale = 0.15, signal = 1, noise = 0.05, acquisition = 'ei' } = {}) {
  if (!['ei', 'lcb'].includes(acquisition)) throw new Error(`unknown acquisition: ${acquisition}`);
  const xs = GP_OBS_X;
  const ys = xs.map(gpTruth);
  const { mean, sd, logMarginal } = gpPosterior(xs, ys, GP_GRID, { kernel, lengthscale, signal, noise });
  const truth = GP_GRID.map(gpTruth);
  const rmse = Math.sqrt(GP_GRID.reduce((sum, _, i) => sum + (mean[i] - truth[i]) ** 2, 0) / GP_GRID.length);
  const coverage95 = GP_GRID.filter((_, i) => Math.abs(truth[i] - mean[i]) <= 1.96 * sd[i]).length / GP_GRID.length;
  const best = Math.min(...ys);
  const ei = GP_GRID.map((_, i) => expectedImprovement(mean[i], sd[i], best));
  const lcb = GP_GRID.map((_, i) => lowerConfidenceBound(mean[i], sd[i]));
  const scores = acquisition === 'ei' ? ei.map((v) => v) : lcb.map((v) => -v);
  let nextIndex = 0;
  scores.forEach((v, i) => { if (v > scores[nextIndex]) nextIndex = i; });
  return {
    xs, ys, grid: GP_GRID, truth, mean, sd, ei, lcb, logMarginal, rmse, coverage95, best,
    nextX: GP_GRID[nextIndex],
    nextMean: mean[nextIndex],
    nextSd: sd[nextIndex],
    nextTruth: truth[nextIndex],
    bo: boVsRandom({ kernel, lengthscale, noise }),
  };
}
