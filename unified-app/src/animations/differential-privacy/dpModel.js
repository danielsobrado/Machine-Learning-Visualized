// Differential privacy on exact seeded toys.
//
// Everything here is computed, nothing is decorative. Neighbouring
// datasets differ in ONE record (replace-one / bounded neighbours,
// stated wherever it matters; the subsampling amplification formula
// is the add/remove Poisson version and is labelled as such).
// Estimators and attackers never see the planted truth; ground truth
// is read only in labelled evaluation fields (attack success, MSE
// against the planted mean gradient). Comparisons are paired: the
// same seeded draws feed every clip threshold, every accountant sees
// the same mechanism, and the differencing attacker faces the same
// base counts under exact, rounded and noisy release.
//
// Disclosed simplifications: the classic Gaussian sigma formula is
// the textbook sufficient condition (epsilon < 1), not the analytic
// optimum; RDP accounting for the Gaussian mechanism uses the exact
// rho(alpha) = alpha * sens^2 / (2 sigma^2) and the standard
// RDP -> (epsilon, delta) conversion, minimised over alpha on a
// stated grid. The DP-SGD accountant is a simplified illustration:
// it uses the small-q approximation rho_step ~ q^2 alpha / (2 z^2),
// ignoring higher-order terms, so its epsilon is NOT a production
// guarantee -- real deployments use a vetted accountant (moments /
// RDP / PRV) with the exact sampling scheme. What transfers is the
// shape: clipping bounds sensitivity, noise scales with the clip,
// and composition plus amplification decide the budget.

export function createRandom(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0; let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

function requirePositive(name, value) {
  if (!(Number.isFinite(value) && value > 0)) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}
function requireProbability(name, value, { open = true } = {}) {
  const ok = open ? value > 0 && value < 1 : value >= 0 && value <= 1;
  if (!ok) throw new RangeError(`${name} must be in ${open ? '(0, 1)' : '[0, 1]'}, got ${value}`);
}

// ------------------------------------------------------------ sensitivity
// Replace-one neighbours, values known to lie in an interval of the
// stated width ("range"). An unbounded sum has infinite sensitivity:
// no finite noise scale privatises it, and the function says so
// instead of returning a plausible number.
export function sensitivityCount() { return 1; }
export function sensitivityMean(range, n) {
  requirePositive('range', range);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`n must be a positive integer, got ${n}`);
  return range / n;
}
export function sensitivitySum(range = null) {
  if (range === null || range === undefined) return Infinity;
  requirePositive('range', range);
  return range;
}
export function clipValue(value, lo, hi) {
  if (!(lo <= hi)) throw new RangeError(`clip bounds must satisfy lo <= hi, got [${lo}, ${hi}]`);
  return Math.min(hi, Math.max(lo, value));
}

// ------------------------------------------------------------ Laplace
export function laplaceScale(sensitivity, epsilon) {
  requirePositive('sensitivity', sensitivity);
  requirePositive('epsilon', epsilon);
  return sensitivity / epsilon;
}
export function laplacePdf(x, mu, b) {
  requirePositive('b', b);
  return Math.exp(-Math.abs(x - mu) / b) / (2 * b);
}
export function laplaceCdf(x, mu, b) {
  requirePositive('b', b);
  const z = (x - mu) / b;
  return z < 0 ? 0.5 * Math.exp(z) : 1 - 0.5 * Math.exp(-z);
}
export function laplaceSample(random, mu, b) {
  requirePositive('b', b);
  const u = random() - 0.5;
  if (!(u > -0.5 && u < 0.5)) {
    throw new RangeError('laplaceSample drew an endpoint uniform; refusing to clamp it into a finite draw');
  }
  return mu - b * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
}
export const laplaceSd = (b) => { requirePositive('b', b); return Math.SQRT2 * b; };
export const laplaceMae = (b) => { requirePositive('b', b); return b; };
// Sup over outputs of the log density ratio between two centres:
// exactly |mu1 - mu2| / b, which is epsilon when b = sens / epsilon.
export function laplaceMaxLogRatio(mu1, mu2, b) {
  requirePositive('b', b);
  return Math.abs(mu1 - mu2) / b;
}
// Exact total variation distance between Laplace(mu, b) and
// Laplace(mu + d, b): 1 - exp(-d / (2b)).
export function laplaceTv(distance, b) {
  requirePositive('b', b);
  if (!(distance >= 0)) throw new RangeError(`distance must be >= 0, got ${distance}`);
  return 1 - Math.exp(-distance / (2 * b));
}

// ------------------------------------------------------------ Gaussian
// Classic sufficient condition (Dwork-Roth Thm 3.22): sigma >=
// sens * sqrt(2 ln(1.25 / delta)) / epsilon gives (epsilon, delta)-DP
// for epsilon in (0, 1). Outside that range this formula is not the
// theorem, so it throws rather than extrapolating silently.
export function gaussianSigma(sensitivity, epsilon, delta) {
  requirePositive('sensitivity', sensitivity);
  requireProbability('delta', delta);
  if (!(epsilon > 0 && epsilon < 1)) {
    throw new RangeError(`classic Gaussian mechanism formula needs epsilon in (0, 1), got ${epsilon}; use RDP accounting outside it`);
  }
  return sensitivity * Math.sqrt(2 * Math.log(1.25 / delta)) / epsilon;
}
export function gaussianPdf(x, mu, sigma) {
  requirePositive('sigma', sigma);
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}
// Abramowitz-Stegun 7.1.26 erf, |error| <= 1.5e-7.
export function normalCdf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

// ------------------------------------------------------------ composition
export function basicComposition(epsilons) {
  if (!Array.isArray(epsilons) || epsilons.length === 0) {
    throw new RangeError('basicComposition needs at least one epsilon');
  }
  epsilons.forEach((e) => requirePositive('epsilon', e));
  return epsilons.reduce((s, e) => s + e, 0);
}
// Advanced composition (Dwork-Roth Thm 3.20): k mechanisms each
// (epsilon, delta)-DP compose to (epsilon', k*delta + delta') with
// epsilon' = sqrt(2 k ln(1/delta')) epsilon + k epsilon (e^epsilon - 1).
export function advancedComposition(epsilon, k, deltaPrime, deltaPerQuery = 0) {
  requirePositive('epsilon', epsilon);
  if (!Number.isInteger(k) || k < 1) throw new RangeError(`k must be a positive integer, got ${k}`);
  requireProbability('deltaPrime', deltaPrime);
  if (!(deltaPerQuery >= 0 && deltaPerQuery < 1)) {
    throw new RangeError(`deltaPerQuery must be in [0, 1), got ${deltaPerQuery}`);
  }
  return {
    epsilon: Math.sqrt(2 * k * Math.log(1 / deltaPrime)) * epsilon
      + k * epsilon * (Math.exp(epsilon) - 1),
    delta: k * deltaPerQuery + deltaPrime,
  };
}
// Exact RDP of the Gaussian mechanism at order alpha > 1.
export function rdpGaussian(alpha, sensitivity, sigma) {
  if (!(alpha > 1)) throw new RangeError(`alpha must be > 1, got ${alpha}`);
  requirePositive('sensitivity', sensitivity);
  requirePositive('sigma', sigma);
  return alpha * sensitivity * sensitivity / (2 * sigma * sigma);
}
// RDP -> (epsilon, delta): epsilon = rho + ln(1/delta) / (alpha - 1).
export function rdpToEpsilon(rho, alpha, delta) {
  if (!(alpha > 1)) throw new RangeError(`alpha must be > 1, got ${alpha}`);
  requireProbability('delta', delta);
  if (!(rho >= 0)) throw new RangeError(`rho must be >= 0, got ${rho}`);
  return rho + Math.log(1 / delta) / (alpha - 1);
}
const ALPHA_GRID = Array.from({ length: 240 }, (_, i) => 1.05 * (1.02 ** i));
// Compose `steps` Gaussian mechanisms (same sens/sigma) under RDP and
// convert at the stated delta, minimising over the alpha grid.
export function rdpAccountant({ steps, sensitivity, sigma, delta }) {
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError(`steps must be a positive integer, got ${steps}`);
  requireProbability('delta', delta);
  let best = null;
  for (const alpha of ALPHA_GRID) {
    const rho = steps * rdpGaussian(alpha, sensitivity, sigma);
    const epsilon = rdpToEpsilon(rho, alpha, delta);
    if (!best || epsilon < best.epsilon) best = { epsilon, alpha, rho };
  }
  return { ...best, delta };
}

// Amplification by Poisson subsampling (add/remove neighbours): an
// (epsilon, delta)-DP mechanism run on a q-subsample is
// (ln(1 + q (e^epsilon - 1)), q delta)-DP.
export function amplifiedEpsilon(epsilon, q) {
  requirePositive('epsilon', epsilon);
  requireProbability('q', q, { open: false });
  if (q === 0) return 0;
  return Math.log(1 + q * (Math.exp(epsilon) - 1));
}

// ------------------------------------------------------------ local DP
// Randomised response: answer truthfully with probability p.
export function randomizedResponseEpsilon(p) {
  requireProbability('p', p);
  if (p === 0.5) return 0;
  return Math.abs(Math.log(p / (1 - p)));
}
export function randomizedResponseEstimate(observedRate, p) {
  requireProbability('p', p);
  if (p === 0.5) throw new RangeError('p = 0.5 carries no signal; the unbiased estimator is undefined');
  return (observedRate - (1 - p)) / (2 * p - 1);
}
export function randomizedResponseSd(p, n) {
  requireProbability('p', p);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`n must be a positive integer, got ${n}`);
  if (p === 0.5) throw new RangeError('p = 0.5 carries no signal; estimator sd is infinite, not zero');
  return Math.sqrt(p * (1 - p) / n) / Math.abs(2 * p - 1);
}

// ------------------------------------------------------------ attacks
export const COUNT_WITHOUT = 72; // others with the condition; target flips it to 73

// Optimal membership guess from one noisy count, prior 1/2, attacker
// knows the others' count exactly. Exact via the Laplace CDF.
export function membershipSuccess(epsilon) {
  const b = laplaceScale(sensitivityCount(), epsilon);
  const threshold = COUNT_WITHOUT + 0.5;
  const whenIn = 1 - laplaceCdf(threshold, COUNT_WITHOUT + 1, b);
  const whenOut = laplaceCdf(threshold, COUNT_WITHOUT, b);
  return (whenIn + whenOut) / 2;
}

// Differencing: attacker asks count(everyone) and count(everyone
// except target) and subtracts. Exact release reveals the bit with
// probability 1. Rounding each answer to the nearest `roundTo` still
// leaks whenever the base count sits at a rounding boundary; exact
// enumeration over base counts 0..99 and both bits.
export function roundedDifferencingSuccess(roundTo = 5) {
  if (!Number.isInteger(roundTo) || roundTo < 1) throw new RangeError(`roundTo must be a positive integer, got ${roundTo}`);
  let correct = 0; let total = 0;
  for (let base = 0; base < 100; base += 1) {
    for (const bit of [0, 1]) {
      const diff = Math.round((base + bit) / roundTo) * roundTo
        - Math.round(base / roundTo) * roundTo;
      const guess = diff > 0 ? 1 : 0;
      if (guess === bit) correct += 1;
      total += 1;
    }
  }
  return correct / total;
}
// Same attack against Laplace releases: total budget split evenly
// across the two queries (basic composition), seeded simulation.
// The attacker never sees the bit; success is the labelled score.
export function noisyDifferencingSuccess({ totalEpsilon, reps = 20000, seed = 11 } = {}) {
  requirePositive('totalEpsilon', totalEpsilon);
  const b = laplaceScale(1, totalEpsilon / 2);
  const random = createRandom(seed);
  let correct = 0;
  for (let i = 0; i < reps; i += 1) {
    const base = Math.floor(random() * 100);
    const bit = random() < 0.5 ? 0 : 1;
    const withTarget = base + bit + laplaceSample(random, 0, b);
    const withoutTarget = base + laplaceSample(random, 0, b);
    const guess = withTarget - withoutTarget > 0.5 ? 1 : 0;
    if (guess === bit) correct += 1;
  }
  return correct / reps;
}

// Naive anonymisation: drop names, keep quasi-identifiers (zip area,
// age decade, sex) and the sensitive bit. Measure how many records
// are unique on the quasi-identifiers, and how many sit in groups
// where every member shares the sensitive bit (attribute disclosure
// even when the group is large). Seeded planted population.
export function anonymisationAudit({ seed = 5, n = 2000 } = {}) {
  const random = createRandom(seed);
  const groups = new Map();
  const records = [];
  for (let i = 0; i < n; i += 1) {
    const zip = Math.floor(random() * 12);
    const decade = Math.floor(random() * 14);
    const sex = random() < 0.5 ? 0 : 1;
    // Condition rate varies by area, so some groups are homogeneous.
    const rate = 0.03 + 0.04 * zip;
    const bit = random() < rate ? 1 : 0;
    const key = `${zip}|${decade}|${sex}`;
    records.push({ key, bit });
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(bit);
  }
  let unique = 0; let homogeneous = 0; let inSmallGroup = 0;
  for (const record of records) {
    const group = groups.get(record.key);
    if (group.length === 1) unique += 1;
    if (group.length < 5) inSmallGroup += 1;
    if (group.every((bit) => bit === group[0])) homogeneous += 1;
  }
  return {
    n,
    groups: groups.size,
    uniqueShare: unique / n,
    smallGroupShare: inSmallGroup / n,
    homogeneousShare: homogeneous / n,
  };
}

// ------------------------------------------------------------ DP-SGD toy
// Planted per-example gradients in d=8 around a true mean gradient.
// Clip each to norm C (bounding one record's influence), average over
// a lot of size L, add Gaussian noise with sd z*C/L per coordinate
// (noise multiplier z on the clipped sum). MSE against the planted
// mean is the labelled evaluation; the estimator never sees it.
// Paired: the same gradient draws and unit noise draws feed every C.
export const DPSGD = Object.freeze({ dim: 8, lot: 256, dataset: 25600, reps: 120 });
export function dpsgdClipSweep({ seed = 3, clips = [0.1, 0.25, 0.5, 1, 2, 4, 8], z = 1 } = {}) {
  requirePositive('z', z);
  const { dim, lot, reps } = DPSGD;
  const trueMean = Array.from({ length: dim }, (_, j) => 0.35 / (j + 1));
  const random = createRandom(seed);
  // Pre-draw paired material: per rep, lot gradients + unit noise.
  const material = [];
  for (let r = 0; r < reps; r += 1) {
    const grads = [];
    for (let i = 0; i < lot; i += 1) {
      const scale = Math.exp(gaussian(random) * 0.9); // heavy-tailed norms
      grads.push(trueMean.map((mu) => mu + gaussian(random) * 0.55 * scale));
    }
    const unitNoise = Array.from({ length: dim }, () => gaussian(random));
    material.push({ grads, unitNoise });
  }
  const norms = material.flatMap(({ grads }) => grads.map((g) => Math.hypot(...g)));
  return clips.map((clip) => {
    requirePositive('clip', clip);
    let mse = 0; let biasSq = 0; let clipped = 0; let total = 0;
    const estimates = [];
    for (const { grads, unitNoise } of material) {
      const avg = new Array(dim).fill(0);
      for (const g of grads) {
        const norm = Math.hypot(...g);
        const factor = Math.min(1, clip / norm);
        if (norm > clip) clipped += 1;
        total += 1;
        for (let j = 0; j < dim; j += 1) avg[j] += (g[j] * factor) / lot;
      }
      const estimate = avg.map((v, j) => v + unitNoise[j] * z * clip / lot);
      estimates.push(estimate);
      mse += estimate.reduce((s, v, j) => s + (v - trueMean[j]) ** 2, 0);
    }
    const meanEstimate = trueMean.map((_, j) => mean(estimates.map((e) => e[j])));
    biasSq = meanEstimate.reduce((s, v, j) => s + (v - trueMean[j]) ** 2, 0);
    return {
      clip,
      mse: mse / reps,
      biasSq,
      noiseVar: dim * (z * clip / lot) ** 2,
      clippedShare: clipped / total,
      medianNorm: [...norms].sort((a, b2) => a - b2)[Math.floor(norms.length / 2)],
    };
  });
}
// Simplified DP-SGD accounting illustration (see header): small-q
// RDP approximation, NOT a production guarantee.
export function dpsgdEpsilonApprox({ steps, lot, dataset, z, delta = 1e-5 }) {
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError(`steps must be a positive integer, got ${steps}`);
  requirePositive('z', z);
  requireProbability('delta', delta);
  const q = lot / dataset;
  requireProbability('sampling rate q', q);
  let best = null;
  for (const alpha of ALPHA_GRID) {
    const rho = steps * q * q * alpha / (2 * z * z);
    const epsilon = rdpToEpsilon(rho, alpha, delta);
    if (!best || epsilon < best.epsilon) best = { epsilon, alpha, rho };
  }
  return { ...best, q, delta, simplified: true };
}

// ------------------------------------------------------------ the lab
export function buildDpLab() {
  const epsilons = [0.1, 0.5, 1, 2, 4];
  const neighbour = epsilons.map((epsilon) => {
    const b = laplaceScale(1, epsilon);
    return {
      epsilon,
      b,
      sd: laplaceSd(b),
      tv: laplaceTv(1, b),
      maxRatio: Math.exp(laplaceMaxLogRatio(COUNT_WITHOUT, COUNT_WITHOUT + 1, b)),
      membership: membershipSuccess(epsilon),
    };
  });
  const meanUtility = [20, 200, 2000].map((n) => {
    const sens = sensitivityMean(100, n);
    const b = laplaceScale(sens, 1);
    return { n, sens, b, rmse: laplaceSd(b) };
  });
  // Same Gaussian mechanism (sens 1, sigma ~57.2, k=100, delta 1e-5),
  // three accountants. Basic/advanced go through the classic
  // per-query conversion at delta_q = delta/k; RDP accounts the
  // mechanism directly. Same mechanism, same delta target.
  const k = 100; const delta = 1e-5;
  const perQueryEpsilon = 0.1;
  const sigma = Math.sqrt(2 * Math.log(1.25 / (delta / k))) / perQueryEpsilon;
  const accountants = {
    k, sigma, delta, perQueryEpsilon,
    basic: basicComposition(new Array(k).fill(perQueryEpsilon)),
    advanced: advancedComposition(perQueryEpsilon, k, delta / 2, delta / (2 * k)),
    rdp: rdpAccountant({ steps: k, sensitivity: 1, sigma, delta }),
  };
  const amplification = [1, 0.1, 0.01, 0.001].map((q) => ({
    q, epsilon: amplifiedEpsilon(1, q),
  }));
  const attacks = {
    exact: 1,
    rounded5: roundedDifferencingSuccess(5),
    rounded10: roundedDifferencingSuccess(10),
    noisyEps1: noisyDifferencingSuccess({ totalEpsilon: 1 }),
    noisyEps02: noisyDifferencingSuccess({ totalEpsilon: 0.2 }),
    anon: anonymisationAudit(),
  };
  const localDp = [0.9, 0.75, 0.6].map((p) => ({
    p,
    epsilon: randomizedResponseEpsilon(p),
    sdAt1000: randomizedResponseSd(p, 1000),
    centralSdAt1000: laplaceSd(laplaceScale(1 / 1000, randomizedResponseEpsilon(p))),
  }));
  const clipSweep = dpsgdClipSweep();
  const dpsgd = {
    clipSweep,
    bestClip: clipSweep.reduce((best, row) => (row.mse < best.mse ? row : best)),
    accounting: [100, 1000, 5000].map((steps) => ({
      steps,
      ...dpsgdEpsilonApprox({ steps, lot: DPSGD.lot, dataset: DPSGD.dataset, z: 1 }),
    })),
    noiseSdPerCoord: (clip) => clip / DPSGD.lot,
  };
  // Budget drain: k count queries sharing total epsilon 1 evenly.
  const budgetDrain = [1, 10, 100].map((queries) => ({
    queries,
    perQueryEpsilon: 1 / queries,
    perQueryRmse: laplaceSd(laplaceScale(1, 1 / queries)),
  }));
  return { neighbour, meanUtility, accountants, amplification, attacks, localDp, dpsgd, budgetDrain };
}
