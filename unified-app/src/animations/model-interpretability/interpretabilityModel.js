// Exact-ground-truth toy for model interpretability.
//
// Features are jointly Gaussian with unit variances:
//   x1 = z1
//   x2 = rho*z1 + sqrt(1-rho^2)*z2     (correlated with x1)
//   x3 = z3                            (independent)
//   x4 = rho*z1 + sqrt(1-rho^2)*z4     (a pure proxy of x1)
// The model is known exactly and never reads x4:
//   f(x) = a*x1 + b*x2 + c*x3 + d*x1*x3
// Because everything is Gaussian/polynomial, conditional expectations,
// interventional expectations and exact Shapley values are closed form.
// Permutation importance and LIME are seeded simulations on identical draws.

export const COEF = { a: 1.0, b: 0.7, c: 0.6 };
export const INSTANCE = [1.2, 1.0, 0.8, 1.1];
export const FEATURE_NAMES = ['x₁ (used)', 'x₂ (used, corr. x₁)', 'x₃ (used, indep.)', 'x₄ (proxy, never read)'];

export function covariance(rho) {
  return [
    [1, rho, 0, rho],
    [rho, 1, 0, rho * rho],
    [0, 0, 1, 0],
    [rho, rho * rho, 0, 1],
  ];
}

export function predict(x, interaction) {
  return COEF.a * x[0] + COEF.b * x[1] + COEF.c * x[2] + interaction * x[0] * x[2];
}

export function trueGradient(x, interaction) {
  return [COEF.a + interaction * x[2], COEF.b, COEF.c + interaction * x[0], 0];
}

// E[f] when x ~ N(mu, cov): only the x1*x3 term needs the covariance.
function expectedF(mu, cov, interaction) {
  return COEF.a * mu[0] + COEF.b * mu[1] + COEF.c * mu[2]
    + interaction * (mu[0] * mu[2] + cov[0][2]);
}

function solve(matrix, rhs) {
  const n = rhs.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const diag = aug[col][col];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = aug[r][col] / diag;
      for (let c = col; c <= n; c += 1) aug[r][c] -= factor * aug[col][c];
    }
  }
  return aug.map((row, i) => row[n] / row[i]);
}

// Value of coalition S (array of indices fixed at the instance).
// mode 'conditional':    E[f(X) | X_S = x_S] under the joint Gaussian.
// mode 'interventional': complement drawn from its marginal, independently.
// mode 'reference':      complement pinned at the baseline point.
export function coalitionValue(subset, { rho, interaction, backgroundMean = 0, mode, baseline = 0, instance = INSTANCE }) {
  const sigma = covariance(rho);
  const inS = new Set(subset);
  if (mode === 'reference') {
    const x = instance.map((v, i) => (inS.has(i) ? v : baseline));
    return predict(x, interaction);
  }
  if (mode === 'interventional') {
    const mu = instance.map((v, i) => (inS.has(i) ? v : backgroundMean));
    const cov = sigma.map((row, i) => row.map((v, j) => (inS.has(i) || inS.has(j) ? 0 : (i === j ? 1 : 0))));
    return expectedF(mu, cov, interaction);
  }
  // conditional Gaussian: mu = m + Sigma_.S Sigma_SS^-1 (x_S - m)
  //                     cov = Sigma - Sigma_.S Sigma_SS^-1 Sigma_S.
  const m = backgroundMean;
  if (subset.length === 0) {
    return expectedF([m, m, m, m], sigma, interaction);
  }
  const sub = subset.map((i) => subset.map((j) => sigma[i][j]));
  const weights = solve(sub, subset.map((i) => instance[i] - m));
  const mu = [0, 1, 2, 3].map((i) => m + subset.reduce((s, j, k) => s + sigma[i][j] * weights[k], 0));
  // cov[0][2] is the only entry expectedF needs beyond mu.
  const w0 = solve(sub, subset.map((j) => sigma[j][0]));
  const cov02 = sigma[0][2] - subset.reduce((s, j, k) => s + sigma[2][j] * w0[k], 0);
  const cov = [[0, 0, cov02, 0], [0, 0, 0, 0], [cov02, 0, 0, 0], [0, 0, 0, 0]];
  return expectedF(mu, cov, interaction);
}

const FACTORIAL = [1, 1, 2, 6, 24];

export function shapley(options) {
  const n = 4;
  const values = new Map();
  const valueOf = (mask) => {
    if (!values.has(mask)) {
      const subset = [0, 1, 2, 3].filter((i) => mask & (1 << i));
      values.set(mask, coalitionValue(subset, options));
    }
    return values.get(mask);
  };
  const phi = [0, 0, 0, 0];
  for (let i = 0; i < n; i += 1) {
    for (let mask = 0; mask < 16; mask += 1) {
      if (mask & (1 << i)) continue;
      const s = [0, 1, 2, 3].filter((j) => mask & (1 << j)).length;
      const weight = (FACTORIAL[s] * FACTORIAL[n - s - 1]) / FACTORIAL[n];
      phi[i] += weight * (valueOf(mask | (1 << i)) - valueOf(mask));
    }
  }
  return { phi, empty: valueOf(0), full: valueOf(15) };
}

// --- seeded simulation -------------------------------------------------------

export function mulberry32(seed) {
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
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export function sampleFeatures(rng, rho, backgroundMean = 0) {
  const z1 = gaussian(rng);
  const spread = Math.sqrt(1 - rho * rho);
  return [
    backgroundMean + z1,
    backgroundMean + rho * z1 + spread * gaussian(rng),
    backgroundMean + gaussian(rng),
    backgroundMean + rho * z1 + spread * gaussian(rng),
  ];
}

// Permutation importance as MSE increase (the model is the truth, so the
// unpermuted MSE is 0). Identical sample for every feature; grouped
// permutation shuffles the correlated block jointly with one permutation.
export function permutationImportance({ rho, interaction, sampleSize, seed = 7 }) {
  const rng = mulberry32(seed);
  const rows = Array.from({ length: sampleSize }, () => sampleFeatures(rng, rho));
  const y = rows.map((x) => predict(x, interaction));
  const mseIncrease = (columns) => {
    const perm = rows.map((_, i) => i);
    for (let i = perm.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    let total = 0;
    rows.forEach((x, i) => {
      const shuffled = [...x];
      columns.forEach((c) => { shuffled[c] = rows[perm[i]][c]; });
      total += (y[i] - predict(shuffled, interaction)) ** 2;
    });
    return total / rows.length;
  };
  const variance = y.reduce((s, v) => s + v * v, 0) / y.length
    - (y.reduce((s, v) => s + v, 0) / y.length) ** 2;
  return {
    perFeature: [0, 1, 2, 3].map((i) => mseIncrease([i])),
    groupedCorrelated: mseIncrease([0, 1, 3]),
    outputVariance: variance,
  };
}

// PDP / conditional curve / ALE for x1, all exact, plus ICE slope spread and
// the share of PDP evaluation points that sit off the correlation manifold.
export function pdpAle({ rho, interaction, backgroundMean = 0, seed = 11 }) {
  const m = backgroundMean;
  const grid = [-2, -1, 0, 1, 2];
  const pdpSlope = COEF.a + interaction * m;
  const conditionalSlope = COEF.a + COEF.b * rho + interaction * m;
  const aleSlope = COEF.a + interaction * m;
  const rows = grid.map((v) => ({
    v,
    pdp: pdpSlope * v + (COEF.b + COEF.c) * m,
    conditional: conditionalSlope * v + (COEF.b * (1 - rho) + COEF.c) * m,
    ale: aleSlope * v,
  }));
  const rng = mulberry32(seed);
  const draws = 4000;
  let offManifold = 0;
  let iceSlopeSq = 0;
  const residSd = Math.sqrt(1 - rho * rho);
  for (let i = 0; i < draws; i += 1) {
    const x = sampleFeatures(rng, rho, m);
    // PDP pairs grid value v=2 with this row's x2: how implausible is the pair?
    if (Math.abs(x[1] - (m + rho * (2 - m))) > 2 * residSd) offManifold += 1;
    iceSlopeSq += (COEF.a + interaction * x[2]) ** 2;
  }
  const iceMeanSlope = COEF.a + interaction * m;
  return {
    rows,
    pdpSlope,
    conditionalSlope,
    aleSlope,
    iceSlopeSd: Math.sqrt(Math.max(0, iceSlopeSq / draws - iceMeanSlope ** 2)),
    offManifoldShare: offManifold / draws,
  };
}

// LIME-style local linear surrogate: independent perturbations around the
// instance, kernel-weighted ridge. Repeated over seeds to expose instability;
// compared against the true gradient, which is known exactly.
export function limeLab({ rho, interaction, kernelWidth, repetitions = 40, draws = 600, seed = 3 }) {
  const coefs = [];
  let fidelityTotal = 0;
  for (let rep = 0; rep < repetitions; rep += 1) {
    const rng = mulberry32(seed + rep * 101);
    const points = [];
    for (let i = 0; i < draws; i += 1) {
      const z = INSTANCE.map((v) => v + gaussian(rng));
      const dist2 = z.reduce((s, v, j) => s + (v - INSTANCE[j]) ** 2, 0);
      points.push({ z, y: predict(z, interaction), w: Math.exp(-dist2 / (2 * kernelWidth ** 2)) });
    }
    // Weighted ridge with intercept, tiny penalty for stability.
    const dim = 5;
    const ata = Array.from({ length: dim }, () => Array(dim).fill(0));
    const aty = Array(dim).fill(0);
    points.forEach(({ z, y, w }) => {
      const row = [1, ...z];
      for (let i = 0; i < dim; i += 1) {
        aty[i] += w * row[i] * y;
        for (let j = 0; j < dim; j += 1) ata[i][j] += w * row[i] * row[j];
      }
    });
    for (let i = 1; i < dim; i += 1) ata[i][i] += 1e-6;
    const beta = solve(ata, aty);
    coefs.push(beta.slice(1));
    const wSum = points.reduce((s, p) => s + p.w, 0);
    const yMean = points.reduce((s, p) => s + p.w * p.y, 0) / wSum;
    let ssRes = 0;
    let ssTot = 0;
    points.forEach(({ z, y, w }) => {
      const fitted = beta[0] + z.reduce((s, v, j) => s + beta[j + 1] * v, 0);
      ssRes += w * (y - fitted) ** 2;
      ssTot += w * (y - yMean) ** 2;
    });
    fidelityTotal += 1 - ssRes / ssTot;
  }
  const mean = [0, 1, 2, 3].map((j) => coefs.reduce((s, c) => s + c[j], 0) / repetitions);
  const sd = [0, 1, 2, 3].map((j) => Math.sqrt(
    coefs.reduce((s, c) => s + (c[j] - mean[j]) ** 2, 0) / repetitions,
  ));
  return { mean, sd, fidelity: fidelityTotal / repetitions, truth: trueGradient(INSTANCE, interaction) };
}

// Cheapest single-feature change that flips the sign of f, per feature, plus
// a manifold-respecting move of x1 (x2 and x4 follow their conditional mean).
export function counterfactuals({ rho, interaction }) {
  const f = predict(INSTANCE, interaction);
  const grad = trueGradient(INSTANCE, interaction);
  const perFeature = grad.map((g) => (g === 0 ? null : -f / g));
  const manifoldRate = grad[0] + COEF.b * rho;
  return {
    prediction: f,
    perFeature,
    manifoldDelta: -f / manifoldRate,
    manifoldCost: Math.abs(-f / manifoldRate) * Math.sqrt(1 + 2 * rho * rho),
  };
}

// Deletion faithfulness: replace features with the background mean in
// attribution order and watch f fall. A faithful ranking drops f fastest.
export function deletionCurve(phi, { interaction, backgroundMean = 0 }) {
  const order = [0, 1, 2, 3].sort((i, j) => Math.abs(phi[j]) - Math.abs(phi[i]));
  const x = [...INSTANCE];
  const curve = [predict(x, interaction)];
  order.forEach((i) => {
    x[i] = backgroundMean;
    curve.push(predict(x, interaction));
  });
  return { order, curve };
}
