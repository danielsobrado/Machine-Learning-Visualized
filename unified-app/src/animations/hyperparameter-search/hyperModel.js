// Hyperparameter search on known response surfaces with exact ground truth.
//
// Three disclosed toys, all seeded, no trained model anywhere:
// 1. A 6-D quadratic score in the unit cube whose weights decay fast, so
//    only the first two dimensions matter much (low effective dimension).
//    Grid and random search are compared at equal trial counts, paired by
//    seed for the random side; the grid is deterministic.
// 2. A smooth 2-D two-bump surface for GP Bayesian optimisation (exact GP
//    posterior by Cholesky, expected improvement over a candidate grid)
//    raced against random search from the same initial points and budget.
// 3. Planted learning curves for successive halving, and a pure
//    true-score-plus-validation-noise model for selection bias.
// Scores are maximised; regret is ground-truth optimum minus best true
// score actually evaluated (or selected, where stated).

export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  const gaussian = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u = 0; let v = 0; let s = 0;
    do { u = next() * 2 - 1; v = next() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const mul = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * mul;
    return u * mul;
  };
  return { next, gaussian };
}

// --- Toy 1: decaying-weight quadratic, low effective dimension ----------
export const DIM_WEIGHTS = [1, 0.7, 0.05, 0.03, 0.02, 0.01];
export const DIM_OPTIMUM = [0.37, 0.62, 0.5, 0.5, 0.5, 0.5];

export function surfaceScore(x, dims = 6) {
  let loss = 0;
  for (let d = 0; d < dims; d += 1) {
    loss += DIM_WEIGHTS[d] * (x[d] - DIM_OPTIMUM[d]) ** 2;
  }
  return -loss; // optimum score 0 at DIM_OPTIMUM
}

export function gridSearch({ dims = 6, levels = 3 } = {}) {
  const total = levels ** dims;
  let best = -Infinity;
  let bestX = null;
  const x = new Array(dims).fill(0);
  for (let i = 0; i < total; i += 1) {
    let rem = i;
    for (let d = dims - 1; d >= 0; d -= 1) {
      x[d] = ((rem % levels) + 0.5) / levels;
      rem = Math.floor(rem / levels);
    }
    const s = surfaceScore(x, dims);
    if (s > best) { best = s; bestX = [...x]; }
  }
  return { best, bestX, trials: total, distinctPerDim: levels };
}

export function randomSearch({ dims = 6, trials = 729, seed = 1 } = {}) {
  const rng = createRng(seed);
  let best = -Infinity;
  let bestX = null;
  const seenFirst = new Set();
  for (let i = 0; i < trials; i += 1) {
    const x = Array.from({ length: dims }, () => rng.next());
    seenFirst.add(x[0]);
    const s = surfaceScore(x, dims);
    if (s > best) { best = s; bestX = x; }
  }
  return { best, bestX, trials, distinctPerDim: seenFirst.size };
}

export function gridVsRandom({ dims = 6, levels = 3, seeds = 200 } = {}) {
  const grid = gridSearch({ dims, levels });
  const randomBests = [];
  for (let s = 1; s <= seeds; s += 1) {
    randomBests.push(randomSearch({ dims, trials: grid.trials, seed: 1000 + s }).best);
  }
  const meanRandom = randomBests.reduce((a, b) => a + b, 0) / seeds;
  const randomWins = randomBests.filter((b) => b > grid.best).length / seeds;
  return { grid, meanRandomBest: meanRandom, randomWinRate: randomWins, seeds };
}

// Exact probability that n iid trials hit a region of mass q at least once.
export function hitProbability(q, n) {
  return 1 - (1 - q) ** n;
}

// --- Log scale: a learning-rate-like parameter ---------------------------
// Range 1e-5..1e-1 (four decades); the good interval [5e-4, 2e-3] sits in
// one decade. Uniform sampling spends most mass on the top decade.
export const LR_RANGE = [1e-5, 1e-1];
export const LR_GOOD = [5e-4, 2e-3];

export function lrHitRates({ trials = 20, draws = 20000, seed = 5 } = {}) {
  const [lo, hi] = LR_RANGE;
  const [gLo, gHi] = LR_GOOD;
  const pUniform = (gHi - gLo) / (hi - lo);
  const pLog = Math.log10(gHi / gLo) / Math.log10(hi / lo);
  const rng = createRng(seed);
  let uniformHits = 0;
  let logHits = 0;
  for (let i = 0; i < draws; i += 1) {
    const u = lo + rng.next() * (hi - lo);
    if (u >= gLo && u <= gHi) uniformHits += 1;
    const l = 10 ** (Math.log10(lo) + rng.next() * Math.log10(hi / lo));
    if (l >= gLo && l <= gHi) logHits += 1;
  }
  return {
    pUniform,
    pLog,
    measuredUniform: uniformHits / draws,
    measuredLog: logHits / draws,
    hitUniform: hitProbability(pUniform, trials),
    hitLog: hitProbability(pLog, trials),
    trials,
  };
}

// --- Toy 2: 2-D surface + GP-EI Bayesian optimisation --------------------
export function boSurface(x, y) {
  const bump = (cx, cy, amp, width) => amp * Math.exp(-(((x - cx) ** 2) + ((y - cy) ** 2)) / width);
  return bump(0.72, 0.3, 1, 0.045) + bump(0.25, 0.78, 0.65, 0.09) + 0.15 * x;
}

export const BO_OPTIMUM = (() => {
  let best = -Infinity; let at = [0, 0];
  for (let i = 0; i <= 400; i += 1) {
    for (let j = 0; j <= 400; j += 1) {
      const v = boSurface(i / 400, j / 400);
      if (v > best) { best = v; at = [i / 400, j / 400]; }
    }
  }
  return { value: best, at };
})();

function cholesky(matrix) {
  const n = matrix.length;
  const L = Array.from({ length: n }, () => new Array(n).fill(0));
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
  const n = L.length;
  const x = new Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    let sum = b[i];
    for (let k = 0; k < i; k += 1) sum -= L[i][k] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}

function solveUpperFromLower(L, b) {
  const n = L.length;
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = b[i];
    for (let k = i + 1; k < n; k += 1) sum -= L[k][i] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}

const kernel = (a, b, lengthscale) => Math.exp(
  -(((a[0] - b[0]) ** 2) + ((a[1] - b[1]) ** 2)) / (2 * lengthscale ** 2),
);

function normalCdf(z) {
  return 0.5 * (1 + Math.tanh(0.7978845608 * z * (1 + 0.044715 * z * z)));
}
const normalPdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

// GP-EI sequential search. Observations may carry Gaussian noise; the
// incumbent for EI is the best observed value, regret is priced on true
// values of evaluated points. Candidate set is a fixed 17x17 grid.
export function runBO({
  budget = 30, seed = 1, noise = 0, lengthscale = 0.25, initial = 5,
} = {}) {
  const rng = createRng(seed);
  const noiseRng = createRng(seed + 999983);
  const points = [];
  const observed = [];
  const trueValues = [];
  const evaluate = (p) => {
    const truth = boSurface(p[0], p[1]);
    points.push(p);
    trueValues.push(truth);
    observed.push(truth + (noise > 0 ? noise * noiseRng.gaussian() : 0));
  };
  for (let i = 0; i < Math.min(initial, budget); i += 1) evaluate([rng.next(), rng.next()]);

  const candidates = [];
  for (let i = 0; i < 17; i += 1) {
    for (let j = 0; j < 17; j += 1) candidates.push([i / 16, j / 16]);
  }
  const regretCurve = [];
  const record = () => regretCurve.push(BO_OPTIMUM.value - Math.max(...trueValues));
  record();

  while (points.length < budget) {
    const n = points.length;
    const mean = observed.reduce((a, b) => a + b, 0) / n;
    const K = points.map((a, i) => points.map((b, j) => kernel(a, b, lengthscale)
      + (i === j ? noise ** 2 + 1e-8 : 0)));
    const L = cholesky(K);
    const alpha = solveUpperFromLower(L, solveLower(L, observed.map((v) => v - mean)));
    const incumbent = Math.max(...observed);
    let bestCandidate = candidates[0];
    let bestEI = -Infinity;
    for (const c of candidates) {
      const k = points.map((p) => kernel(p, c, lengthscale));
      const mu = mean + k.reduce((s, v, i) => s + v * alpha[i], 0);
      const v = solveLower(L, k);
      const variance = Math.max(0, 1 - v.reduce((s, x) => s + x * x, 0));
      const sigma = Math.sqrt(variance);
      let ei;
      if (sigma < 1e-9) {
        ei = Math.max(0, mu - incumbent);
      } else {
        const z = (mu - incumbent) / sigma;
        ei = (mu - incumbent) * normalCdf(z) + sigma * normalPdf(z);
      }
      if (ei > bestEI) { bestEI = ei; bestCandidate = c; }
    }
    evaluate(bestCandidate);
    record();
  }
  return {
    points, observed, trueValues, regretCurve,
    finalRegret: regretCurve[regretCurve.length - 1],
    bestTrue: Math.max(...trueValues),
  };
}

// Random search sharing BO's initial points (same seed stream) and budget.
export function runRandomBO({ budget = 30, seed = 1, noise = 0, initial = 5 } = {}) {
  const rng = createRng(seed);
  const points = [];
  const trueValues = [];
  const regretCurve = [];
  for (let i = 0; i < budget; i += 1) {
    const p = [rng.next(), rng.next()];
    points.push(p);
    trueValues.push(boSurface(p[0], p[1]));
    if (i >= initial - 1) regretCurve.push(BO_OPTIMUM.value - Math.max(...trueValues));
  }
  return {
    points, trueValues, regretCurve,
    finalRegret: BO_OPTIMUM.value - Math.max(...trueValues),
    bestTrue: Math.max(...trueValues),
  };
}

export function boRace({ budget = 30, seeds = 16, noise = 0, lengthscale = 0.25 } = {}) {
  let boRegret = 0; let randomRegret = 0; let boWins = 0;
  const boCurve = new Array(budget - 4).fill(0);
  const randomCurve = new Array(budget - 4).fill(0);
  for (let s = 1; s <= seeds; s += 1) {
    const bo = runBO({ budget, seed: 7000 + s, noise, lengthscale });
    const rand = runRandomBO({ budget, seed: 7000 + s, noise });
    boRegret += bo.finalRegret;
    randomRegret += rand.finalRegret;
    if (bo.finalRegret < rand.finalRegret) boWins += 1;
    bo.regretCurve.forEach((v, i) => { boCurve[i] += v / seeds; });
    rand.regretCurve.forEach((v, i) => { randomCurve[i] += v / seeds; });
  }
  return {
    meanBoRegret: boRegret / seeds,
    meanRandomRegret: randomRegret / seeds,
    boWinRate: boWins / seeds,
    boCurve, randomCurve, budget, seeds, noise, lengthscale,
  };
}

// --- Toy 3a: successive halving on planted learning curves ---------------
// Config i: final quality a_i, speed tau_i; score(t) = a_i (1 - exp(-t/tau)).
// Slow starters (large tau, high a) look mediocre at small budgets.
export function makeCurves({ configs = 81, seed = 1 } = {}) {
  const rng = createRng(seed);
  return Array.from({ length: configs }, () => ({
    quality: 0.55 + 0.45 * rng.next(),
    tau: Math.exp(rng.gaussian() * 0.9), // median 1, wide spread
  }));
}

export const curveScore = (curve, t) => curve.quality * (1 - Math.exp(-t / curve.tau));

export function successiveHalving(curves, { eta = 3, maxBudget = 27 } = {}) {
  const rungs = [];
  let budget = 1;
  while (budget < maxBudget) { rungs.push(budget); budget *= eta; }
  rungs.push(maxBudget);
  let alive = curves.map((_, i) => i);
  let cost = 0;
  let previousBudget = 0;
  let bestEliminatedAt = null;
  const trueBest = curves.reduce((bi, c, i) => (c.quality > curves[bi].quality ? i : bi), 0);
  const rungLog = [];
  for (const rungBudget of rungs) {
    cost += alive.length * (rungBudget - previousBudget);
    previousBudget = rungBudget;
    const ranked = [...alive].sort((a, b) => curveScore(curves[b], rungBudget) - curveScore(curves[a], rungBudget));
    const keep = rungBudget === maxBudget ? 1 : Math.max(1, Math.floor(alive.length / eta));
    const survivors = ranked.slice(0, keep);
    rungLog.push({ budget: rungBudget, alive: alive.length, kept: keep });
    if (bestEliminatedAt === null && !survivors.includes(trueBest)) bestEliminatedAt = rungBudget;
    alive = survivors;
    if (alive.length === 1 && rungBudget === maxBudget) break;
  }
  const selected = alive[0];
  return {
    selected,
    selectedQuality: curves[selected].quality,
    trueBest,
    trueBestQuality: curves[trueBest].quality,
    bestEliminatedAt,
    cost,
    fullCost: curves.length * maxBudget,
    rungLog,
  };
}

export function halvingSweep({ eta = 3, seeds = 200, configs = 81 } = {}) {
  let cost = 0; let fullCost = 0; let eliminated = 0; let selectedQuality = 0; let bestQuality = 0;
  for (let s = 1; s <= seeds; s += 1) {
    const curves = makeCurves({ configs, seed: 31000 + s });
    const run = successiveHalving(curves, { eta });
    cost += run.cost; fullCost += run.fullCost;
    if (run.bestEliminatedAt !== null && run.bestEliminatedAt < 27) eliminated += 1;
    selectedQuality += run.selectedQuality;
    bestQuality += run.trueBestQuality;
  }
  return {
    eta,
    meanCost: cost / seeds,
    meanFullCost: fullCost / seeds,
    costFraction: cost / fullCost,
    bestEliminatedRate: eliminated / seeds,
    meanSelectedQuality: selectedQuality / seeds,
    meanBestQuality: bestQuality / seeds,
    seeds,
  };
}

// --- Toy 3b: validation selection bias -----------------------------------
// True scores spread sigmaTrue around 0.80; validation adds noise sigma.
// Picking the max observed inflates the reported score; re-evaluating the
// winner on fresh data (held-out / nested correction) removes the bias in
// expectation but not the regret of having picked a lucky config.
export function selectionBias({
  configs = 100, noise = 0.02, sigmaTrue = 0.01, reps = 1000, seed = 9,
} = {}) {
  const rng = createRng(seed);
  let inflation = 0; let winnerTrue = 0; let bestTrue = 0; let heldOut = 0; let reported = 0;
  for (let r = 0; r < reps; r += 1) {
    let bestObserved = -Infinity; let winner = 0; let maxTrue = -Infinity;
    const truths = new Array(configs);
    for (let i = 0; i < configs; i += 1) {
      truths[i] = 0.8 + sigmaTrue * rng.gaussian();
      if (truths[i] > maxTrue) maxTrue = truths[i];
      const observedScore = truths[i] + noise * rng.gaussian();
      if (observedScore > bestObserved) { bestObserved = observedScore; winner = i; }
    }
    inflation += bestObserved - truths[winner];
    reported += bestObserved;
    winnerTrue += truths[winner];
    bestTrue += maxTrue;
    heldOut += truths[winner] + noise * rng.gaussian(); // fresh evaluation
  }
  return {
    configs, noise,
    meanInflation: inflation / reps,
    meanReported: reported / reps,
    meanWinnerTrue: winnerTrue / reps,
    meanBestTrue: bestTrue / reps,
    meanHeldOut: heldOut / reps,
    selectionRegret: (bestTrue - winnerTrue) / reps,
    reps,
  };
}

export function buildHyperLab({ trials = 30, noise = 0.02, eta = 3, dims = 6 } = {}) {
  const levels = 3;
  return {
    gridRandom: gridVsRandom({ dims, levels, seeds: 120 }),
    gridRandomLowDim: gridVsRandom({ dims: 2, levels: 27, seeds: 120 }),
    hit: { q: 0.05, atTrials: hitProbability(0.05, trials), trials },
    lr: lrHitRates({ trials: 20 }),
    bo: boRace({ budget: trials, seeds: 12, noise: 0 }),
    boNoise: noise * 7.5,
    boNoisy: boRace({ budget: trials, seeds: 12, noise: noise * 7.5 }),
    boMisspecified: boRace({ budget: trials, seeds: 12, noise: 0, lengthscale: 1.2 }),
    boBroken: boRace({ budget: trials, seeds: 12, noise: 0.3, lengthscale: 1.2 }),
    halving: [2, 3, 4].map((e) => halvingSweep({ eta: e, seeds: 200 })),
    halvingChosen: halvingSweep({ eta, seeds: 200 }),
    selection: [1, 10, 100, 1000].map((configs) => selectionBias({ configs, noise, reps: 400 })),
  };
}
