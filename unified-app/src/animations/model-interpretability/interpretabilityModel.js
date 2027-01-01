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

function checkFinite(name, value) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}
function checkRho(rho) {
  // |rho| = 1 makes the joint Gaussian degenerate: conditional coalitions
  // are singular there, so refuse it instead of returning NaN attributions.
  if (!Number.isFinite(rho) || Math.abs(rho) >= 1) {
    throw new RangeError('rho must lie strictly between -1 and 1');
  }
}
function checkInstance(instance) {
  if (!Array.isArray(instance) || instance.length !== 4 || !instance.every(Number.isFinite)) {
    throw new RangeError('instance must hold four finite feature values');
  }
}
function checkCount(name, value, min) {
  if (!Number.isInteger(value) || value < min) throw new RangeError(`${name} must be an integer >= ${min}`);
}

export function covariance(rho) {
  if (!Number.isFinite(rho) || Math.abs(rho) > 1) throw new RangeError('rho must lie between -1 and 1');
  return [
    [1, rho, 0, rho],
    [rho, 1, 0, rho * rho],
    [0, 0, 1, 0],
    [rho, rho * rho, 0, 1],
  ];
}

export function predict(x, interaction) {
  checkInstance(x);
  checkFinite('interaction', interaction);
  return COEF.a * x[0] + COEF.b * x[1] + COEF.c * x[2] + interaction * x[0] * x[2];
}

export function trueGradient(x, interaction) {
  checkInstance(x);
  checkFinite('interaction', interaction);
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
    if (Math.abs(diag) < 1e-12) throw new RangeError('singular system: the conditional distribution is degenerate');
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
  checkRho(rho);
  checkFinite('interaction', interaction);
  checkFinite('backgroundMean', backgroundMean);
  checkFinite('baseline', baseline);
  checkInstance(instance);
  if (!['conditional', 'interventional', 'reference'].includes(mode)) {
    throw new RangeError(`unknown value-function mode: ${mode}`);
  }
  if (!Array.isArray(subset) || new Set(subset).size !== subset.length
    || !subset.every((i) => Number.isInteger(i) && i >= 0 && i < 4)) {
    throw new RangeError('subset must list distinct feature indices 0..3');
  }
  const sigma = covariance(rho);
  const inS = new Set(subset);
  if (mode === 'reference') {
    const x = instance.map((v, i) => (inS.has(i) ? v : baseline));
    return predict(x, interaction);
  }
  if (mode === 'interventional') {
    const mu = instance.map((v, i) => (inS.has(i) ? v : backgroundMean));
    // do(x_S): the complement keeps its joint marginal, correlations included.
    // (Independent per-feature marginals would be a different value function;
    // here they coincide numerically only because x1 and x3 are independent.)
    const cov = sigma.map((row, i) => row.map((v, j) => (inS.has(i) || inS.has(j) ? 0 : v)));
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
  checkRho(rho);
  checkFinite('backgroundMean', backgroundMean);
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
  checkRho(rho);
  checkFinite('interaction', interaction);
  checkCount('sampleSize', sampleSize, 2);
  if (!Number.isInteger(seed)) throw new RangeError('seed must be an integer');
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
  // Exact expectations of the same quantities (background mean 0), so the
  // seeded numbers can be read against ground truth instead of as truth:
  // permuting x1 costs 2*E[(a + d*x3)^2], x2 costs 2*b^2, x3 costs
  // 2*E[(c + d*x1)^2], the proxy costs 0, and the joint block keeps its
  // internal correlation, which is where the rho term enters.
  const d = interaction;
  return {
    perFeature: [0, 1, 2, 3].map((i) => mseIncrease([i])),
    groupedCorrelated: mseIncrease([0, 1, 3]),
    outputVariance: variance,
    expectedPerFeature: [
      2 * (COEF.a ** 2 + d ** 2), 2 * COEF.b ** 2, 2 * (COEF.c ** 2 + d ** 2), 0,
    ],
    expectedGroupedCorrelated: 2 * (COEF.a ** 2 + COEF.b ** 2 + 2 * COEF.a * COEF.b * rho + d ** 2),
    expectedOutputVariance: COEF.a ** 2 + COEF.b ** 2 + 2 * COEF.a * COEF.b * rho + COEF.c ** 2 + d ** 2,
  };
}

// PDP / conditional curve / ALE for x1, all exact, plus ICE slope spread and
// the share of PDP evaluation points that sit off the correlation manifold.
export function pdpAle({ rho, interaction, backgroundMean = 0 }) {
  checkRho(rho);
  checkFinite('interaction', interaction);
  checkFinite('backgroundMean', backgroundMean);
  const m = backgroundMean;
  const grid = [-2, -1, 0, 1, 2];
  const pdpSlope = COEF.a + interaction * m;
  const conditionalSlope = COEF.a + COEF.b * rho + interaction * m;
  const aleSlope = COEF.a + interaction * m;
  const rows = grid.map((v) => ({
    v,
    pdp: pdpSlope * v + (COEF.b + COEF.c) * m,
    conditional: conditionalSlope * v + (COEF.b * (1 - rho) + COEF.c) * m,
    // ALE is centred at the background mean: slope * (v - m), not slope * v.
    ale: aleSlope * (v - m),
  }));
  // Exact, not simulated: pairing x1 = 2 with a marginal draw of x2 ~ N(m, 1),
  // the share landing more than 2 residual SDs from E[x2 | x1 = 2] is a
  // Gaussian tail. ICE slope is a + d*x3 with x3 ~ N(m, 1), so its SD is |d|.
  const centre = rho * (2 - m); // E[x2 | x1 = 2] - m
  const band = 2 * Math.sqrt(1 - rho * rho);
  const offManifoldShare = normalCdf(centre - band) + 1 - normalCdf(centre + band);
  return {
    rows,
    pdpSlope,
    conditionalSlope,
    aleSlope,
    iceSlopeSd: Math.abs(interaction),
    offManifoldShare,
  };
}

// Standard normal CDF via the Abramowitz-Stegun erf approximation (|err| < 1e-7).
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * poly;
  return z >= 0 ? 1 - tail : tail;
}

// LIME-style local linear surrogate: independent perturbations around the
// instance (so rho deliberately does not enter), kernel-weighted ridge.
// Repeated over seeds to expose instability; compared against the true
// gradient, which is known exactly.
export function limeLab({ interaction, kernelWidth, repetitions = 40, draws = 600, seed = 3 }) {
  checkFinite('interaction', interaction);
  if (!Number.isFinite(kernelWidth) || kernelWidth <= 0) throw new RangeError('kernelWidth must be positive');
  checkCount('repetitions', repetitions, 2);
  checkCount('draws', draws, 10);
  if (!Number.isInteger(seed)) throw new RangeError('seed must be an integer');
  const coefs = [];
  let fidelityTotal = 0;
  let inSampleTotal = 0;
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
    const weightedR2 = (sample) => {
      const wSum = sample.reduce((s, p) => s + p.w, 0);
      const yMean = sample.reduce((s, p) => s + p.w * p.y, 0) / wSum;
      let ssRes = 0;
      let ssTot = 0;
      sample.forEach(({ z, y, w }) => {
        const fitted = beta[0] + z.reduce((s, v, j) => s + beta[j + 1] * v, 0);
        ssRes += w * (y - fitted) ** 2;
        ssTot += w * (y - yMean) ** 2;
      });
      return 1 - ssRes / ssTot;
    };
    inSampleTotal += weightedR2(points);
    // Fidelity on fresh perturbations the fit never saw. Scoring a surrogate
    // on its own training points flatters narrow kernels, whose effective
    // sample is tiny; the held-out number is the honest one.
    const evalRng = mulberry32(seed + 7919 + rep * 101);
    const evalPoints = [];
    for (let i = 0; i < draws; i += 1) {
      const z = INSTANCE.map((v) => v + gaussian(evalRng));
      const dist2 = z.reduce((s, v, j) => s + (v - INSTANCE[j]) ** 2, 0);
      evalPoints.push({ z, y: predict(z, interaction), w: Math.exp(-dist2 / (2 * kernelWidth ** 2)) });
    }
    fidelityTotal += weightedR2(evalPoints);
  }
  const mean = [0, 1, 2, 3].map((j) => coefs.reduce((s, c) => s + c[j], 0) / repetitions);
  const sd = [0, 1, 2, 3].map((j) => Math.sqrt(
    coefs.reduce((s, c) => s + (c[j] - mean[j]) ** 2, 0) / repetitions,
  ));
  return {
    mean,
    sd,
    fidelity: fidelityTotal / repetitions,
    inSampleFidelity: inSampleTotal / repetitions,
    truth: trueGradient(INSTANCE, interaction),
  };
}

// Cheapest single-feature change that flips the sign of f, per feature, plus
// a manifold-respecting move of x1 (x2 and x4 follow their conditional mean).
export function counterfactuals({ rho, interaction }) {
  checkRho(rho);
  const f = predict(INSTANCE, interaction);
  const grad = trueGradient(INSTANCE, interaction);
  // A zero gradient (or already sitting on the boundary) has no finite
  // sign-flipping move: report null, never Infinity or a silent 0.
  const perFeature = grad.map((g) => (g === 0 || f === 0 ? null : -f / g));
  const manifoldRate = grad[0] + COEF.b * rho;
  const manifoldDelta = manifoldRate === 0 || f === 0 ? null : -f / manifoldRate;
  return {
    prediction: f,
    perFeature,
    manifoldDelta,
    manifoldCost: manifoldDelta === null ? null : Math.abs(manifoldDelta) * Math.sqrt(1 + 2 * rho * rho),
  };
}

// Deletion faithfulness: replace features with the background mean in
// attribution order and watch f fall. A faithful ranking drops f fastest.
export function deletionCurve(phi, { interaction, backgroundMean = 0 }) {
  checkInstance(phi);
  checkFinite('backgroundMean', backgroundMean);
  const order = [0, 1, 2, 3].sort((i, j) => Math.abs(phi[j]) - Math.abs(phi[i]));
  const x = [...INSTANCE];
  const curve = [predict(x, interaction)];
  order.forEach((i) => {
    x[i] = backgroundMean;
    curve.push(predict(x, interaction));
  });
  return { order, curve };
}
