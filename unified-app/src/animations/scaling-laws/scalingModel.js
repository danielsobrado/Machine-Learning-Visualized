// Exact scaling-law arithmetic. Coefficients are published fits, cited on the
// page: Hoffmann et al. (2022) approach 3 as printed, and the Besiroglu et al.
// (2024) replication refit. Everything else is derived, not asserted.

export const COEFFICIENTS = {
  hoffmann: { label: 'Hoffmann 2022 (printed)', E: 1.693, A: 406.4, B: 410.7, alpha: 0.339, beta: 0.285 },
  besiroglu: { label: 'Besiroglu 2024 (refit)', E: 1.8172, A: 482.01, B: 2085.43, alpha: 0.3478, beta: 0.3658 },
};

export function scalingLoss(N, D, coeff = COEFFICIENTS.besiroglu) {
  if (!(N > 0) || !(D > 0)) throw new Error('N and D must be positive');
  return coeff.E + coeff.A / N ** coeff.alpha + coeff.B / D ** coeff.beta;
}

export function trainFlops(N, D) {
  return 6 * N * D;
}

// Minimise L subject to 6ND = C. Lagrange: alpha*A/N^alpha = beta*B/D^beta,
// giving N* = G (C/6)^(beta/(alpha+beta)), G = (alpha A / (beta B))^(1/(alpha+beta)).
export function optimalAllocation(C, coeff = COEFFICIENTS.besiroglu) {
  if (!(C > 0)) throw new Error('C must be positive');
  const { A, B, alpha, beta } = coeff;
  const G = ((alpha * A) / (beta * B)) ** (1 / (alpha + beta));
  const N = G * (C / 6) ** (beta / (alpha + beta));
  const D = C / (6 * N);
  return { N, D, ratio: D / N, loss: scalingLoss(N, D, coeff), exponentN: beta / (alpha + beta) };
}

// Loss along an isoFLOP curve, parameterised by tokens-per-parameter r = D/N.
export function isoFlopPoint(C, ratio, coeff = COEFFICIENTS.besiroglu) {
  const N = Math.sqrt(C / (6 * ratio));
  const D = ratio * N;
  return { N, D, ratio, loss: scalingLoss(N, D, coeff) };
}

export function isoFlopCurve(C, coeff = COEFFICIENTS.besiroglu, points = 61) {
  return Array.from({ length: points }, (_, i) => {
    const ratio = 10 ** (-0.3 + (3.0 * i) / (points - 1)); // 0.5 .. 500
    return isoFlopPoint(C, ratio, coeff);
  });
}

// Kaplan et al. (2020): N_opt ~ C^0.73, D_opt ~ C^0.27. Anchored to agree with
// the Chinchilla optimum at C0 so the disagreement is purely the exponent.
export function kaplanAllocation(C, coeff = COEFFICIENTS.besiroglu) {
  const C0 = 1e19;
  const anchor = optimalAllocation(C0, coeff);
  const N = anchor.N * (C / C0) ** 0.73;
  const D = C / (6 * N);
  return { N, D, ratio: D / N, loss: scalingLoss(N, D, coeff) };
}

// Deterministic seeded noise for the synthetic fitting exercise.
function seededNoise(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296 - 0.5;
  };
}

// Generate synthetic runs from known coefficients, then refit all five
// parameters (Nelder-Mead on log loss, Hoffmann printed values as the start,
// as in the replication). Few runs over a narrow compute range leave the
// parameters weakly identified; the bill arrives when extrapolating.
function nelderMead(objective, x0, step = 0.08, iterations = 1200) {
  const n = x0.length;
  let simplex = [x0, ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? step : 0)))];
  let values = simplex.map(objective);
  for (let iter = 0; iter < iterations; iter += 1) {
    const order = values.map((v, i) => i).sort((a, b) => values[a] - values[b]);
    simplex = order.map((i) => simplex[i]);
    values = order.map((i) => values[i]);
    const centroid = x0.map((_, j) => simplex.slice(0, n).reduce((sum, p) => sum + p[j], 0) / n);
    const worst = simplex[n];
    const reflected = centroid.map((c, j) => c + (c - worst[j]));
    const reflectedValue = objective(reflected);
    if (reflectedValue < values[0]) {
      const expanded = centroid.map((c, j) => c + 2 * (c - worst[j]));
      if (objective(expanded) < reflectedValue) { simplex[n] = expanded; values[n] = objective(expanded); }
      else { simplex[n] = reflected; values[n] = reflectedValue; }
    } else if (reflectedValue < values[n - 1]) {
      simplex[n] = reflected; values[n] = reflectedValue;
    } else {
      const contracted = centroid.map((c, j) => c + 0.5 * (worst[j] - c));
      if (objective(contracted) < values[n]) { simplex[n] = contracted; values[n] = objective(contracted); }
      else {
        for (let i = 1; i <= n; i += 1) {
          simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]));
          values[i] = objective(simplex[i]);
        }
      }
    }
  }
  return simplex[values.indexOf(Math.min(...values))];
}

export function fitExponents({ decades = 1, runs: runCount = 12, noise = 0.02, seeds = 8 } = {}) {
  const truth = COEFFICIENTS.besiroglu;
  const start = COEFFICIENTS.hoffmann;
  const x0 = [start.E, Math.log(start.A), Math.log(start.B), start.alpha, start.beta];
  const Ctest = 10 ** (20 + decades); // extrapolate 100x past the fit range
  const trueOpt = optimalAllocation(Ctest, truth);
  let errorSum = 0;
  let lastFit = null;
  for (let seed = 0; seed < seeds; seed += 1) {
    const rand = seededNoise(seed * 7919 + 7);
    const runs = [];
    for (let i = 0; i < runCount; i += 1) {
      const C = 10 ** (18 + (decades * i) / (runCount - 1));
      const { N, D } = isoFlopPoint(C, [10, 20, 40][i % 3], truth);
      runs.push({ N, D, loss: scalingLoss(N, D, truth) + noise * rand() });
    }
    const objective = (x) => {
      const coeff = { E: x[0], A: Math.exp(x[1]), B: Math.exp(x[2]), alpha: x[3], beta: x[4] };
      if (coeff.alpha <= 0.02 || coeff.beta <= 0.02 || coeff.E <= 0) return 1e9;
      return runs.reduce((sum, r) => sum + (Math.log(scalingLoss(r.N, r.D, coeff)) - Math.log(r.loss)) ** 2, 0);
    };
    const x = nelderMead(objective, x0);
    lastFit = { E: x[0], A: Math.exp(x[1]), B: Math.exp(x[2]), alpha: x[3], beta: x[4] };
    errorSum += Math.abs(scalingLoss(trueOpt.N, trueOpt.D, lastFit) - trueOpt.loss);
  }
  return {
    alpha: lastFit.alpha,
    beta: lastFit.beta,
    trueAlpha: truth.alpha,
    trueBeta: truth.beta,
    meanExtrapolationError: errorSum / seeds,
    trueRatio: trueOpt.ratio,
  };
}

// Data repetition (Muennighoff et al. 2023 shape): each extra epoch is worth
// a decaying fraction of fresh data. Marginal value of epoch e (1-indexed)
// decays exponentially; effective tokens saturate instead of growing linearly.
export function effectiveTokens(uniqueTokens, epochs, decay = 6) {
  if (!(uniqueTokens > 0) || !(epochs >= 1)) throw new Error('need positive tokens and epochs >= 1');
  let multiplier = 0;
  for (let e = 1; e <= Math.floor(epochs); e += 1) multiplier += Math.exp(-(e - 1) / decay);
  const frac = epochs - Math.floor(epochs);
  if (frac > 0) multiplier += frac * Math.exp(-Math.floor(epochs) / decay);
  return { tokens: uniqueTokens * multiplier, multiplier, saturation: 1 / (1 - Math.exp(-1 / decay)) };
}

// Inference-aware allocation: total budget covers training (6ND) plus serving
// T tokens (2N per token). Minimising loss over that combined budget shifts
// the optimum to a smaller model trained longer, Llama-style.
export function inferenceAwareAllocation(totalBudget, servedTokens, coeff = COEFFICIENTS.besiroglu) {
  let best = null;
  for (let logN = 7; logN <= 13.001; logN += 0.01) {
    const N = 10 ** logN;
    const remaining = totalBudget - 2 * N * servedTokens;
    if (remaining <= 0) continue;
    const D = remaining / (6 * N);
    const loss = scalingLoss(N, D, coeff);
    if (!best || loss < best.loss) best = { N, D, ratio: D / N, loss, trainFlops: 6 * N * D };
  }
  return best;
}

export function buildScalingLab({ logC = 23.77, ratio = 20, coeffSet = 'besiroglu', servedLog = 12 } = {}) {
  const coeff = COEFFICIENTS[coeffSet];
  if (!coeff) throw new Error(`unknown coefficient set ${coeffSet}`);
  const C = 10 ** logC;
  const optimal = optimalAllocation(C, coeff);
  const chosen = isoFlopPoint(C, ratio, coeff);
  const kaplan = kaplanAllocation(C, coeff);
  const other = optimalAllocation(C, COEFFICIENTS[coeffSet === 'besiroglu' ? 'hoffmann' : 'besiroglu']);
  const served = 10 ** servedLog;
  const inferenceAware = inferenceAwareAllocation(C + 2 * optimal.N * served, served, coeff);
  return {
    C,
    coeff,
    curve: isoFlopCurve(C, coeff),
    frontier: [19, 20, 21, 22, 23, 24, 25].map((e) => ({ C: 10 ** e, ...optimalAllocation(10 ** e, coeff) })),
    optimal,
    chosen,
    chosenPenalty: chosen.loss - optimal.loss,
    kaplan,
    kaplanPenalty: kaplan.loss - optimal.loss,
    other,
    chinchilla: { N: 70e9, D: 1.4e12, loss: scalingLoss(70e9, 1.4e12, coeff) },
    gopher: { N: 280e9, D: 300e9, loss: scalingLoss(280e9, 300e9, coeff) },
    fitNarrow: fitExponents({ decades: 1 }),
    fitWide: fitExponents({ decades: 4, runs: 36 }),
    repetition: [1, 2, 4, 8, 16, 32].map((epochs) => ({ epochs, ...effectiveTokens(1, epochs) })),
    served,
    inferenceAware,
  };
}
