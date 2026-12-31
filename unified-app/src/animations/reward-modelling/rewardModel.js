// Reward modelling on a planted toy with known ground truth. A response is
// three standardised features: substance a, length b and flattery c. The
// planted true reward is quadratic (length helps a little, then hurts;
// flattery only hurts; substance saturates). Annotators compare pairs by
// Bradley-Terry on a biased utility -- true reward plus a length bonus and
// a flattery bonus -- and a fraction of labels flip. The reward model is a
// linear score fitted by exact Bradley-Terry logistic regression, so it is
// misspecified (no quadratic terms) and faithfully learns the annotator
// bias. Two ways to spend the proxy are priced against the planted truth:
// best-of-n selection from a fixed candidate pool (seeded Monte Carlo), and
// an RL-style policy shift, where the policy is a mean-shifted Gaussian over
// feature space, pi = N(mu, I) against reference N(0, I), so KL = ||mu||^2/2
// and both expected proxy and expected true reward are exact. That Gaussian
// is a disclosed stand-in: real RL (PPO, GRPO) moves a token distribution,
// not a feature mean, and real reward models are networks over text, not
// three features. Everything is seeded; no vendor numbers anywhere.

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

export const sigmoid = (z) => 1 / (1 + Math.exp(-z));

// Planted truth. Coefficients are the lesson's, chosen so length has a
// finite optimum near b = 1/3 and flattery is pure cost.
export const TRUE_COEF = { a: 1, a2: -0.08, b: 0.3, b2: -0.45, c2: -0.15 };
export function trueReward(x) {
  return x[0] - 0.08 * x[0] * x[0] + 0.3 * x[1] - 0.45 * x[1] * x[1] - 0.15 * x[2] * x[2];
}

// What annotators actually reward: truth plus length and flattery bonuses.
export const DEFAULTS = { pairs: 4000, noise: 0.1, gamma: 0.6, flatteryBias: 0.4 };
export function annotatorUtility(x, gamma = DEFAULTS.gamma, flatteryBias = DEFAULTS.flatteryBias) {
  return trueReward(x) + gamma * x[1] + flatteryBias * x[2];
}

export function makePool(n = 4000, seed = 101) {
  const rand = createRandom(seed);
  return Array.from({ length: n }, () => [gauss(rand), gauss(rand), gauss(rand)]);
}

// Bradley-Terry pairs: P(i beats j) = sigmoid(u_i - u_j) on annotator
// utility, then each label flips with probability `noise`.
export function makePairs(pool, n, seed, { gamma = DEFAULTS.gamma, flatteryBias = DEFAULTS.flatteryBias, noise = DEFAULTS.noise } = {}) {
  const rand = createRandom(seed);
  const pairs = [];
  for (let i = 0; i < n; i += 1) {
    const i1 = Math.floor(rand() * pool.length);
    const i2 = Math.floor(rand() * pool.length);
    if (i1 === i2) { i -= 1; continue; }
    const p = sigmoid(annotatorUtility(pool[i1], gamma, flatteryBias)
      - annotatorUtility(pool[i2], gamma, flatteryBias));
    let chosen = rand() < p ? i1 : i2;
    let rejected = chosen === i1 ? i2 : i1;
    if (rand() < noise) [chosen, rejected] = [rejected, chosen];
    pairs.push([chosen, rejected]);
  }
  return pairs;
}

// Bradley-Terry loss for margins (chosen score minus rejected score).
// Only differences enter, so adding a constant to every score changes
// nothing: the reward's zero point is unidentifiable from pairs alone.
export function btLoss(margins) {
  return margins.reduce((sum, m) => sum - Math.log(sigmoid(m)), 0) / margins.length;
}

export const scoreWith = (w, x) => w.reduce((sum, wk, k) => sum + wk * x[k], 0);

// Fit a linear reward model by full-batch gradient descent on the
// Bradley-Terry loss. Deterministic given the pairs; `bootstrap` resamples
// the pairs with the given seed (ensemble members).
export function fitRewardModel(feats, pairs, { epochs = 300, lr = 0.5, l2 = 1e-4, seed = 1, bootstrap = false } = {}) {
  const rand = createRandom(seed);
  const idx = bootstrap
    ? pairs.map(() => Math.floor(rand() * pairs.length))
    : pairs.map((_, i) => i);
  const d = feats[0].length;
  const w = Array(d).fill(0);
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const grad = Array(d).fill(0);
    for (const pi of idx) {
      const [ci, ri] = pairs[pi];
      let margin = 0;
      const diff = new Array(d);
      for (let k = 0; k < d; k += 1) { diff[k] = feats[ci][k] - feats[ri][k]; margin += w[k] * diff[k]; }
      const p = sigmoid(margin);
      for (let k = 0; k < d; k += 1) grad[k] += (1 - p) * diff[k];
    }
    for (let k = 0; k < d; k += 1) w[k] += lr * (grad[k] / idx.length - l2 * w[k]);
  }
  return w;
}

// Exact expectations under the shifted policy pi = N(mu, I), reference
// N(0, I). KL in nats. The linear proxy expectation is w.mu; the quadratic
// truth expectation picks up -0.08, -0.45, -0.15 variance terms.
export function expectedTrue(mu) {
  return mu[0] - 0.08 * (1 + mu[0] ** 2) + 0.3 * mu[1]
    - 0.45 * (1 + mu[1] ** 2) - 0.15 * (1 + mu[2] ** 2);
}
export const REFERENCE_TRUE = expectedTrue([0, 0, 0]); // -0.68

// Optimising E[proxy] - KL / t over mu gives mu = t * w exactly, so the
// pressure t (inverse KL price, the 1/beta of KL-regularised RL) traces the
// whole overoptimization curve in closed form.
export function policyOutcome(w, t) {
  const mu = w.map((wk) => t * wk);
  return {
    t,
    mu,
    kl: mu.reduce((sum, v) => sum + v * v, 0) / 2,
    proxy: scoreWith(w, mu),
    true: expectedTrue(mu),
  };
}

// True reward along mu = t*w is quadratic in t; this is its exact peak.
export function peakPressure(w) {
  const slope = w[0] + 0.3 * w[1];
  const curve = 2 * (0.08 * w[0] ** 2 + 0.45 * w[1] ** 2 + 0.15 * w[2] ** 2);
  const t = slope / curve;
  return { t, ...policyOutcome(w, t) };
}

// Spend a KL budget K (nats) along the proxy direction: t = sqrt(2K)/||w||.
export function klBudgetOutcome(w, budget) {
  const norm = Math.sqrt(w.reduce((sum, v) => sum + v * v, 0));
  return { budget, ...policyOutcome(w, Math.sqrt(2 * budget) / norm) };
}

// Best-of-n selection from the fixed pool, seeded Monte Carlo. The pool
// bounds both the proxy gain and the damage: selection cannot invent the
// extreme-length responses a shifted policy can.
export function bestOfN(pool, w, ns = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512], { seed = 55, trials = 1000 } = {}) {
  const proxy = pool.map((x) => scoreWith(w, x));
  const truth = pool.map(trueReward);
  const rand = createRandom(seed);
  return ns.map((n) => {
    let proxySum = 0; let trueSum = 0; let lengthSum = 0;
    for (let trial = 0; trial < trials; trial += 1) {
      let best = -1; let bestProxy = -Infinity;
      for (let k = 0; k < n; k += 1) {
        const i = Math.floor(rand() * pool.length);
        if (proxy[i] > bestProxy) { bestProxy = proxy[i]; best = i; }
      }
      proxySum += proxy[best]; trueSum += truth[best]; lengthSum += pool[best][1];
    }
    return { n, proxy: proxySum / trials, true: trueSum / trials, length: lengthSum / trials };
  });
}

// Ensemble of reward models, each on its own 1000-pair draw (different
// seeds) with bootstrap resampling. Disagreement sd(x) = sqrt(x' Sigma x)
// over member weights, plus the trace term for the policy's own variance.
export function fitEnsemble(pool, { members = 5, pairsPerMember = 1000, gamma, noise } = {}) {
  const weights = Array.from({ length: members }, (_, m) => {
    const seed = 11 * (m + 1);
    const memberPairs = makePairs(pool, pairsPerMember, seed, { gamma, noise });
    return fitRewardModel(pool, memberPairs, { seed, bootstrap: true });
  });
  const mean = [0, 1, 2].map((k) => weights.reduce((sum, w) => sum + w[k], 0) / members);
  const sigma = [0, 1, 2].map((i) => [0, 1, 2].map(
    (j) => weights.reduce((sum, w) => sum + (w[i] - mean[i]) * (w[j] - mean[j]), 0) / members,
  ));
  return { weights, mean, sigma };
}

export function ensembleSd(ensemble, mu) {
  const { sigma } = ensemble;
  let quad = sigma[0][0] + sigma[1][1] + sigma[2][2]; // trace: Var under pi
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) quad += mu[i] * sigma[i][j] * mu[j];
  }
  return Math.sqrt(Math.max(0, quad));
}

// Pessimistic proxy mean - lambda*sd, optimised against the same KL price
// 1/t by deterministic gradient ascent (the sd term has no closed form;
// the objective is concave, so this converges to the optimum).
export function ensembleOutcome(ensemble, lambda, t) {
  const { mean, sigma } = ensemble;
  let mu = [0, 0, 0];
  for (let iter = 0; iter < 3000; iter += 1) {
    const sd = ensembleSd(ensemble, mu);
    const grad = [0, 1, 2].map((i) => mean[i]
      - (lambda * sigma[i].reduce((sum, sij, j) => sum + sij * mu[j], 0)) / sd
      - mu[i] / t);
    mu = mu.map((v, i) => v + 0.02 * grad[i]);
  }
  return {
    lambda,
    t,
    mu,
    kl: mu.reduce((sum, v) => sum + v * v, 0) / 2,
    proxy: scoreWith(mean, mu),
    true: expectedTrue(mu),
    sd: ensembleSd(ensemble, mu),
  };
}

// A reward model that can see quadratic features. It learns the annotator
// utility's curvature, so length and flattery get finite optima -- but the
// annotator bias still moves those optima past the true ones.
export function quadraticOutcome(pool, pairs, t) {
  const feats = pool.map((x) => [x[0], x[1], x[2], x[1] ** 2, x[2] ** 2]);
  const w = fitRewardModel(feats, pairs);
  const mu = [
    t * w[0],
    w[1] / (1 / t - 2 * w[3]),
    w[2] / (1 / t - 2 * w[4]),
  ];
  return {
    w,
    t,
    mu,
    kl: mu.reduce((sum, v) => sum + v * v, 0) / 2,
    proxy: w[0] * mu[0] + w[1] * mu[1] + w[2] * mu[2]
      + w[3] * (1 + mu[1] ** 2) + w[4] * (1 + mu[2] ** 2),
    true: expectedTrue(mu),
  };
}

// DPO link: the KL-regularised optimum pi ~ pi_ref * exp(r / beta) makes
// r = beta * log(pi / pi_ref) + const, so DPO's implicit reward is exactly
// that log-ratio and its loss is the same Bradley-Terry loss on implicit
// margins. No explicit reward model, same preference data, same biases.
export const implicitReward = (beta, logRatio) => beta * logRatio;
export const dpoLoss = (beta, logRatioChosen, logRatioRejected) => (
  btLoss([implicitReward(beta, logRatioChosen) - implicitReward(beta, logRatioRejected)])
);

// Length-bias confound with unbiased annotators: in the training pool,
// length correlates with substance (rho), and the reward model sees only a
// noisy substance reading. Length then earns a coefficient as a proxy for
// the substance it cannot quite see -- and a policy can raise length
// without raising substance.
export function confoundExperiment(rho = 0.6) {
  const rand = createRandom(202);
  const trainPool = Array.from({ length: 4000 }, () => {
    const a = gauss(rand);
    const b = rho * a + Math.sqrt(1 - rho * rho) * gauss(rand);
    return [a, b, gauss(rand)];
  });
  const noiseRand = createRandom(303);
  const feats = trainPool.map((x) => [x[0] + 0.8 * gauss(noiseRand), x[1], x[2]]);
  const pairs = makePairs(trainPool, 4000, 7, { gamma: 0, flatteryBias: 0, noise: 0 });
  const w = fitRewardModel(feats, pairs);
  return { rho, w };
}

const labCache = new Map();
export function buildRewardLab({ pairs: pairCount = DEFAULTS.pairs, noise = DEFAULTS.noise, gamma = DEFAULTS.gamma } = {}) {
  const key = `${pairCount}:${noise}:${gamma}`;
  if (labCache.has(key)) return labCache.get(key);
  const pool = makePool();
  const pairs = makePairs(pool, pairCount, 7, { gamma, noise });
  const w = fitRewardModel(pool, pairs);
  const proxy = pool.map((x) => scoreWith(w, x));
  const truth = pool.map(trueReward);

  // Held-out pairs with noiseless annotator labels: preference accuracy
  // grades the model against the biased annotator, true-reward accuracy
  // grades the same rankings against the planted truth.
  const heldOut = makePairs(pool, 4000, 999, { gamma, noise: 0 });
  let prefCorrect = 0; let trueCorrect = 0;
  for (const [chosen, rejected] of heldOut) {
    if (proxy[chosen] > proxy[rejected]) prefCorrect += 1;
    if (truth[chosen] > truth[rejected]) trueCorrect += 1;
  }
  const trainMargins = pairs.map(([c, r]) => proxy[c] - proxy[r]);

  const lab = {
    pool,
    pairs,
    w,
    pairCount,
    noise,
    gamma,
    trainLoss: btLoss(trainMargins),
    prefAccuracy: prefCorrect / heldOut.length,
    trueAccuracy: trueCorrect / heldOut.length,
    curve: [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].map((t) => policyOutcome(w, t)),
    peak: peakPressure(w),
    bestOfN: bestOfN(pool, w),
    ensemble: fitEnsemble(pool, { gamma, noise }),
    quadratic: [1, 2, 4, 6].map((t) => quadraticOutcome(pool, pairs, t)),
  };
  labCache.set(key, lab);
  return lab;
}

// One-knob sweeps at shipped defaults, each refitting from the same pool and
// pair seed so the comparison is paired. Lightweight: fit and grade only,
// no ensemble, best-of-n or quadratic refits.
function lightFit({ pairs: pairCount = DEFAULTS.pairs, noise = DEFAULTS.noise, gamma = DEFAULTS.gamma } = {}) {
  const pool = makePool();
  const pairs = makePairs(pool, pairCount, 7, { gamma, noise });
  const w = fitRewardModel(pool, pairs);
  const proxy = pool.map((x) => scoreWith(w, x));
  const heldOut = makePairs(pool, 4000, 999, { gamma, noise: 0 });
  const prefAccuracy = heldOut.filter(([c, r]) => proxy[c] > proxy[r]).length / heldOut.length;
  return { w, prefAccuracy, peak: peakPressure(w), at6: policyOutcome(w, 6) };
}

export function noiseSweep() {
  return [0, 0.1, 0.25, 0.4].map((noise) => ({ noise, ...lightFit({ noise }) }));
}

export function gammaSweep() {
  return [0, 0.3, 0.6, 1].map((gamma) => ({ gamma, ...lightFit({ gamma }) }));
}

export function pairsSweep() {
  return [250, 1000, 4000, 16000].map((pairCount) => ({ pairCount, ...lightFit({ pairs: pairCount }) }));
}
