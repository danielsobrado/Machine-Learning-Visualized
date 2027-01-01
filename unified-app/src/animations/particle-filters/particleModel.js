// Particle filter (sequential Monte Carlo) toy model.
//
// Honestly disclosed exact toy. The hidden state is one-dimensional with
// double-well dynamics x' = 1.15 x - 0.04 x^3 + w, w ~ N(0, 0.25^2): fixed
// points at 0 (unstable) and +/-sqrt(0.15/0.04) = +/-1.94 (stable wells).
// The sensor reports only magnitude, y = |x| + v, v ~ N(0, 0.15^2), so the
// sign of x is unobservable: with a symmetric prior N(0, 2^2) the exact
// posterior is exactly symmetric and bimodal at every step, half its mass
// in each well, posterior mean exactly 0. That symmetry is the planted
// ambiguity -- a range-only sensor cannot tell left from right, and no
// amount of filtering fixes what the sensor never measured.
//
// Ground truth for evaluation is the exact posterior computed on a grid
// (spacing 0.05 over [-6, 6]) by the predict/update recursion. The grid is
// used only to score the particle filter (total-variation distance, mode
// mass); the filter itself sees only the observations, never the grid and
// never the planted true state. The planted truth (seeded, starting in the
// right well) is used only to generate observations and to price point
// estimates.
//
// The proposals compared are real: bootstrap (propose from the dynamics,
// weight by the likelihood), auxiliary (pre-select ancestors by predictive
// likelihood, then correct), and the exact optimal proposal
// p(x' | x, y), which for this sensor is a two-piece truncated-Gaussian
// mixture and is sampled exactly; its incremental weight is the predictive
// likelihood p(y | x), also exact. Resampling schemes are multinomial and
// systematic. Everything is seeded; comparisons share observations and
// differ only in the mechanism under test. Impossible observations (total
// weight underflows to zero) throw instead of silently renormalising
// garbage into a plausible posterior.

export const TOY = Object.freeze({
  processSd: 0.25,
  sensorSd: 0.15,
  priorSd: 2,
  truthStart: 1.8,
  horizon: 40,
  gridMin: -6,
  gridMax: 6,
  gridStep: 0.05,
  seed: 20270101,
  particleCounts: [50, 200, 1000],
  resampleThreshold: 0.5, // resample when ESS < threshold * N
});

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0;
  while (u === 0) u = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

// Standard normal CDF via the Abramowitz-Stegun erf approximation
// (|error| < 1.5e-7); tested against known values.
export function normCdf(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t
    - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

export function normInvCdf(p) {
  if (!(p > 0 && p < 1)) throw new Error(`normInvCdf probability ${p} outside (0, 1)`);
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    if (normCdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const dynamics = (x) => 1.15 * x - 0.04 * x ** 3;
export const WELL = Math.sqrt(0.15 / 0.04); // 1.9365, stable fixed point

function checkSd(name, value) {
  if (!(value > 0)) throw new Error(`${name} ${value} must be positive`);
}

export function simulateTruth({
  seed = TOY.seed,
  horizon = TOY.horizon,
  processSd = TOY.processSd,
  sensorSd = TOY.sensorSd,
} = {}) {
  checkSd('processSd', processSd);
  checkSd('sensorSd', sensorSd);
  const random = createRandom(seed);
  let x = TOY.truthStart;
  const states = [];
  const observations = [];
  for (let t = 0; t < horizon; t += 1) {
    x = dynamics(x) + processSd * gaussian(random);
    states.push(x);
    observations.push(Math.abs(x) + sensorSd * gaussian(random));
  }
  return { states, observations };
}

export const gridPoints = () => {
  const points = [];
  for (let x = TOY.gridMin; x <= TOY.gridMax + 1e-9; x += TOY.gridStep) {
    points.push(Number(x.toFixed(10)));
  }
  return points;
};

// Exact posterior on the grid: predict through the dynamics kernel,
// update with the magnitude likelihood, renormalise. Throws when an
// observation is impossible under the model (all likelihoods underflow).
export function gridFilter(observations, {
  processSd = TOY.processSd,
  sensorSd = TOY.sensorSd,
} = {}) {
  checkSd('processSd', processSd);
  checkSd('sensorSd', sensorSd);
  const grid = gridPoints();
  let posterior = grid.map((x) => Math.exp(-(x ** 2) / (2 * TOY.priorSd ** 2)));
  let total = posterior.reduce((a, b) => a + b, 0);
  posterior = posterior.map((v) => v / total);
  const history = [];
  const snapshots = [];
  for (const y of observations) {
    const predicted = grid.map((x) => {
      let acc = 0;
      for (let j = 0; j < grid.length; j += 1) {
        const m = dynamics(grid[j]);
        acc += posterior[j] * Math.exp(-((x - m) ** 2) / (2 * processSd ** 2));
      }
      return acc;
    });
    const updated = predicted.map(
      (v, i) => v * Math.exp(-((y - Math.abs(grid[i])) ** 2) / (2 * sensorSd ** 2)),
    );
    total = updated.reduce((a, b) => a + b, 0);
    if (!(total > 0)) {
      throw new Error(`observation ${y} is impossible under the sensor model`);
    }
    posterior = updated.map((v) => v / total);
    let mean = 0;
    let rightMass = 0;
    let mode = grid[0];
    let modeMass = -1;
    grid.forEach((x, i) => {
      mean += x * posterior[i];
      if (x > 0) rightMass += posterior[i];
      if (posterior[i] > modeMass) { modeMass = posterior[i]; mode = x; }
    });
    history.push({ posterior, mean, rightMass, mode });
  }
  return { grid, history };
}

export function effectiveSampleSize(weights) {
  if (!weights.length) throw new Error('ESS of an empty weight set is undefined');
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new Error('ESS undefined: weights sum to zero');
  const sumSquares = weights.reduce((a, w) => a + (w / total) ** 2, 0);
  return 1 / sumSquares;
}

export function resampleIndices(weights, scheme, random) {
  const n = weights.length;
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new Error('cannot resample: weights sum to zero');
  const indices = [];
  if (scheme === 'systematic') {
    const start = random() / n;
    let cumulative = weights[0] / total;
    let i = 0;
    for (let k = 0; k < n; k += 1) {
      const u = start + k / n;
      while (u > cumulative && i < n - 1) {
        i += 1;
        cumulative += weights[i] / total;
      }
      indices.push(i);
    }
    return indices;
  }
  if (scheme === 'multinomial') {
    const cumulative = [];
    let acc = 0;
    for (const w of weights) { acc += w / total; cumulative.push(acc); }
    for (let k = 0; k < n; k += 1) {
      const u = random();
      let i = cumulative.findIndex((v) => u < v);
      if (i < 0) i = n - 1;
      indices.push(i);
    }
    return indices;
  }
  throw new Error(`unknown resampling scheme ${scheme}`);
}

// Exact predictive likelihood p(y | ancestor x): the integral of
// N(x'; f(x), processSd^2) * N(y; |x'|, sensorSd^2) over x', which splits
// at x' = 0 into two Gaussian-product pieces.
export function predictiveLikelihood(y, x, {
  processSd = TOY.processSd,
  sensorSd = TOY.sensorSd,
} = {}) {
  checkSd('processSd', processSd);
  checkSd('sensorSd', sensorSd);
  const m = dynamics(x);
  const s2 = processSd ** 2 + sensorSd ** 2;
  const sd = Math.sqrt((processSd ** 2 * sensorSd ** 2) / s2);
  const muPlus = (m * sensorSd ** 2 + y * processSd ** 2) / s2;
  const muMinus = (m * sensorSd ** 2 - y * processSd ** 2) / s2;
  const piecePlus = Math.exp(-((y - m) ** 2) / (2 * s2)) * normCdf(muPlus / sd);
  const pieceMinus = Math.exp(-((y + m) ** 2) / (2 * s2)) * normCdf(-muMinus / sd);
  return (piecePlus + pieceMinus) / (Math.sqrt(2 * Math.PI * s2));
}

// Exact optimal proposal p(x' | x, y): choose the sign piece with its exact
// posterior probability, then draw from that piece's truncated Gaussian.
export function sampleOptimalProposal(random, y, x, {
  processSd = TOY.processSd,
  sensorSd = TOY.sensorSd,
} = {}) {
  checkSd('processSd', processSd);
  checkSd('sensorSd', sensorSd);
  const m = dynamics(x);
  const s2 = processSd ** 2 + sensorSd ** 2;
  const sd = Math.sqrt((processSd ** 2 * sensorSd ** 2) / s2);
  const muPlus = (m * sensorSd ** 2 + y * processSd ** 2) / s2;
  const muMinus = (m * sensorSd ** 2 - y * processSd ** 2) / s2;
  // Log-space piece weights: a far-tail ancestor has predictive likelihood
  // that underflows to zero (its weight correctly dies), but the proposal
  // distribution itself is still well defined and must still be sampled.
  const logPlus = -((y - m) ** 2) / (2 * s2) + Math.log(Math.max(normCdf(muPlus / sd), 1e-300));
  const logMinus = -((y + m) ** 2) / (2 * s2) + Math.log(Math.max(normCdf(-muMinus / sd), 1e-300));
  const logTotal = Math.max(logPlus, logMinus)
    + Math.log(Math.exp(logPlus - Math.max(logPlus, logMinus))
      + Math.exp(logMinus - Math.max(logPlus, logMinus)));
  const piecePlusShare = Math.exp(logPlus - logTotal);
  const truncated = (mu, lo, hi) => {
    const a = normCdf((lo - mu) / sd);
    const b = normCdf((hi - mu) / sd);
    const p = a + (b - a) * random();
    return mu + sd * normInvCdf(Math.min(Math.max(p, 1e-12), 1 - 1e-12));
  };
  return random() < piecePlusShare
    ? truncated(muPlus, 0, Infinity)
    : truncated(muMinus, -Infinity, 0);
}

const likelihood = (y, x, sensorSd) => Math.exp(-((y - Math.abs(x)) ** 2) / (2 * sensorSd ** 2));

// One particle-filter run. Sees observations only; gridPosteriors, when
// supplied, are used solely to score total-variation distance per step.
export function runParticleFilter({
  observations,
  particles = 200,
  proposal = 'bootstrap',
  resampleScheme = 'systematic',
  resampleThreshold = TOY.resampleThreshold,
  seed = TOY.seed,
  processSd = TOY.processSd,
  sensorSd = TOY.sensorSd,
  gridPosteriors = null,
  recordSnapshots = false,
} = {}) {
  if (!Number.isInteger(particles) || particles < 2) {
    throw new Error(`particles ${particles} must be an integer >= 2`);
  }
  checkSd('processSd', processSd);
  checkSd('sensorSd', sensorSd);
  if (!['bootstrap', 'auxiliary', 'optimal'].includes(proposal)) {
    throw new Error(`unknown proposal ${proposal}`);
  }
  const random = createRandom(seed);
  let cloud = Array.from({ length: particles }, () => TOY.priorSd * gaussian(random));
  let ancestors = cloud.map((_, i) => i);
  let weights = new Array(particles).fill(1 / particles);
  const history = [];
  const snapshots = [];

  observations.forEach((y, t) => {
    let increments;
    if (proposal === 'bootstrap') {
      cloud = cloud.map((x) => dynamics(x) + processSd * gaussian(random));
      increments = cloud.map((x) => likelihood(y, x, sensorSd));
    } else if (proposal === 'optimal') {
      increments = cloud.map((x) => predictiveLikelihood(y, x, { processSd, sensorSd }));
      cloud = cloud.map((x) => sampleOptimalProposal(random, y, x, { processSd, sensorSd }));
    } else {
      // Auxiliary: pre-select ancestors by predictive likelihood, propagate
      // the survivors, then correct by likelihood / predictive likelihood.
      const predictive = cloud.map((x) => predictiveLikelihood(y, x, { processSd, sensorSd }));
      const firstStage = weights.map((w, i) => w * predictive[i]);
      const picked = resampleIndices(firstStage, 'multinomial', random);
      ancestors = picked.map((i) => ancestors[i]);
      cloud = picked.map((i) => dynamics(cloud[i]) + processSd * gaussian(random));
      increments = cloud.map(
        (x, k) => likelihood(y, x, sensorSd)
          / (sensorSd * Math.sqrt(2 * Math.PI) * predictive[picked[k]]),
      );
      weights = new Array(particles).fill(1 / particles);
    }
    weights = weights.map((w, i) => w * increments[i]);
    const total = weights.reduce((a, b) => a + b, 0);
    if (!(total > 0)) {
      throw new Error(`observation ${y} is impossible under the sensor model`);
    }
    weights = weights.map((w) => w / total);
    const ess = effectiveSampleSize(weights);
    let mean = 0;
    let rightMass = 0;
    cloud.forEach((x, i) => {
      mean += x * weights[i];
      if (x > 0) rightMass += weights[i];
    });
    let tv = null;
    if (gridPosteriors) {
      const grid = gridPoints();
      const bins = new Array(grid.length).fill(0);
      cloud.forEach((x, i) => {
        const idx = Math.round((x - TOY.gridMin) / TOY.gridStep);
        const clamped = Math.max(0, Math.min(grid.length - 1, idx));
        bins[clamped] += weights[i];
      });
      tv = 0.5 * bins.reduce(
        (acc, v, i) => acc + Math.abs(v - gridPosteriors[t].posterior[i]), 0,
      );
    }
    let uniqueAfterResample = null;
    if (resampleThreshold > 0 && ess < resampleThreshold * particles) {
      const picked = resampleIndices(weights, resampleScheme, random);
      uniqueAfterResample = new Set(picked).size;
      cloud = picked.map((i) => cloud[i]);
      ancestors = picked.map((i) => ancestors[i]);
      weights = new Array(particles).fill(1 / particles);
    }
    history.push({ ess, mean, rightMass, tv, uniqueAfterResample });
    if (recordSnapshots) snapshots.push([...cloud]);
  });

  const rightCount = cloud.filter((x) => x > 0).length;
  return {
    history,
    particles: cloud,
    weights,
    meanEss: history.reduce((a, h) => a + h.ess, 0) / history.length,
    minEss: Math.min(...history.map((h) => h.ess)),
    meanTv: gridPosteriors
      ? history.reduce((a, h) => a + h.tv, 0) / history.length
      : null,
    modeLost: rightCount === 0 || rightCount === particles,
    rightShare: rightCount / particles,
    uniqueAncestors: new Set(ancestors).size,
    snapshots,
  };
}

// Offspring-count variance per particle under each resampling scheme, over
// seeded repeats of one fixed weight vector. Multinomial theory predicts
// Var = N w (1 - w); systematic keeps every count within one of N w.
export function offspringVariance({ weights, scheme, repeats = 2000, seed = 99 }) {
  const random = createRandom(seed);
  const n = 100;
  const counts = weights.map(() => []);
  for (let r = 0; r < repeats; r += 1) {
    // Resample n offspring from the weight vector by scaling: repeat the
    // scheme on weights with an n-sized draw via a padded weight trick --
    // simpler: temporarily treat weights as the population and draw n.
    const scaled = weights.map((w) => w);
    const indices = drawOffspring(scaled, n, scheme, random);
    weights.forEach((_, i) => counts[i].push(indices.filter((j) => j === i).length));
  }
  return counts.map((series, i) => {
    const mean = series.reduce((a, b) => a + b, 0) / series.length;
    return {
      weight: weights[i],
      mean,
      variance: series.reduce((a, b) => a + (b - mean) ** 2, 0) / series.length,
      multinomialTheory: n * weights[i] * (1 - weights[i]),
      min: Math.min(...series),
      max: Math.max(...series),
    };
  });
}

function drawOffspring(weights, n, scheme, random) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new Error('cannot resample: weights sum to zero');
  const indices = [];
  if (scheme === 'systematic') {
    const start = random() / n;
    let cumulative = weights[0] / total;
    let i = 0;
    for (let k = 0; k < n; k += 1) {
      const u = start + k / n;
      while (u > cumulative && i < weights.length - 1) {
        i += 1;
        cumulative += weights[i] / total;
      }
      indices.push(i);
    }
    return indices;
  }
  if (scheme === 'multinomial') {
    const cumulative = [];
    let acc = 0;
    for (const w of weights) { acc += w / total; cumulative.push(acc); }
    for (let k = 0; k < n; k += 1) {
      const u = random();
      let i = cumulative.findIndex((v) => u < v);
      if (i < 0) i = weights.length - 1;
      indices.push(i);
    }
    return indices;
  }
  throw new Error(`unknown resampling scheme ${scheme}`);
}

// Dimension curse, isolated: d independent copies of the same one-step
// weighting. Ancestors sit in the right well of every dimension, the
// observation is the well magnitude in every dimension, and one bootstrap
// weighting step is applied. Log-weight variance adds across dimensions,
// so ESS/N falls exponentially and the particle count needed for a fixed
// ESS grows exponentially. Disclosed stand-in: independent dimensions,
// one step, no dynamics coupling.
export function dimensionSweep({
  dimensions = [1, 2, 4, 8, 16, 32],
  particles = 2000,
  seeds = 8,
  targetEss = 200,
} = {}) {
  return dimensions.map((d) => {
    let essTotal = 0;
    for (let s = 1; s <= seeds; s += 1) {
      const random = createRandom(s * 77);
      const logWeights = [];
      for (let i = 0; i < particles; i += 1) {
        let logWeight = 0;
        for (let j = 0; j < d; j += 1) {
          const x = dynamics(WELL) + TOY.processSd * gaussian(random);
          logWeight += -((WELL - Math.abs(x)) ** 2) / (2 * TOY.sensorSd ** 2);
        }
        logWeights.push(logWeight);
      }
      const max = Math.max(...logWeights);
      const weights = logWeights.map((v) => Math.exp(v - max));
      essTotal += effectiveSampleSize(weights);
    }
    const meanEss = essTotal / seeds;
    return {
      dimensions: d,
      meanEss,
      essFraction: meanEss / particles,
      particlesForTarget: Math.round(targetEss / (meanEss / particles)),
    };
  });
}

export function buildParticleLab() {
  const { states, observations } = simulateTruth();
  const { grid, history: gridHistory } = gridFilter(observations);
  const byCount = TOY.particleCounts.map((particles) => {
    const run = runParticleFilter({
      observations, particles, seed: 7, gridPosteriors: gridHistory,
    });
    return { count: particles, ...run };
  });
  const noResample = runParticleFilter({
    observations, particles: 1000, seed: 7, resampleThreshold: 0,
  });
  const modeLoss = [50, 200].map((particles) => {
    let lost = 0;
    const seeds = 40;
    for (let s = 1; s <= seeds; s += 1) {
      const run = runParticleFilter({ observations, particles, seed: s * 13 });
      if (run.modeLost) lost += 1;
    }
    return { particles, lost, seeds, rate: lost / seeds };
  });
  const proposals = ['bootstrap', 'auxiliary', 'optimal'].map((proposal) => {
    let essTotal = 0;
    let minEss = Infinity;
    const seeds = 10;
    for (let s = 1; s <= seeds; s += 1) {
      const run = runParticleFilter({
        observations, particles: 200, proposal, seed: s * 101,
      });
      essTotal += run.meanEss;
      minEss = Math.min(minEss, run.minEss);
    }
    return { proposal, meanEss: essTotal / seeds, minEss };
  });
  const weights = [0.5, 0.25, 0.125, 0.0625, 0.0625];
  const offspring = {
    weights,
    multinomial: offspringVariance({ weights, scheme: 'multinomial', repeats: 1000 }),
    systematic: offspringVariance({ weights, scheme: 'systematic', repeats: 1000 }),
  };
  // TV floor: exact samples from the grid posterior itself, binned the
  // same way, so the binning cost is not blamed on the filter.
  const tvFloor = TOY.particleCounts.map((particles) => {
    const random = createRandom(4242);
    let tvTotal = 0;
    gridHistory.forEach(({ posterior }) => {
      const cumulative = [];
      let acc = 0;
      for (const p of posterior) { acc += p; cumulative.push(acc); }
      const bins = new Array(grid.length).fill(0);
      for (let k = 0; k < particles; k += 1) {
        const u = random();
        let i = cumulative.findIndex((v) => u < v);
        if (i < 0) i = grid.length - 1;
        bins[i] += 1 / particles;
      }
      tvTotal += 0.5 * bins.reduce((a, v, i) => a + Math.abs(v - posterior[i]), 0);
    });
    return { particles, meanTv: tvTotal / gridHistory.length };
  });
  const gridMeanError = states.reduce(
    (acc, x, t) => acc + Math.abs(x - gridHistory[t].mean), 0,
  ) / states.length;
  return {
    states,
    observations,
    grid,
    gridHistory,
    byCount,
    noResample,
    modeLoss,
    proposals,
    offspring,
    dimension: dimensionSweep(),
    tvFloor,
    gridMeanError,
  };
}
