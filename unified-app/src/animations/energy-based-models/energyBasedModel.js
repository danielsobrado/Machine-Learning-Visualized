// Energy-based models on an exact seeded 2D mixture.
//
// Planted world, disclosed. Data are a three-component Gaussian mixture
// in the plane: centres (-1.6,-1.0), (1.6,-0.8), (0,1.6), weights
// 0.45/0.35/0.20, shared sigma 0.45. The model energy is
//   E_a(x) = -log sum_k exp(a_k) * N(x; c_k, sigma^2 I)
// with the centres and sigma known and only the logits a learned, so
// p_a(x) = exp(-E_a(x)) / Z with Z = sum_k exp(a_k) in closed form.
// That closed form is the disclosed simplification: a general (neural)
// energy has no analytic partition function, and integrating exp(-E)
// over a high-dimensional space is exactly the intractable step this
// lesson is about. Here a 2D grid integral can check Z, the mode
// masses and the mean against ground truth, which is what makes the
// sampling and training biases below measurable instead of asserted.
//
// Everything stochastic is seeded (createRandom, no Math.random):
// data, Langevin chains, contrastive-divergence restarts and the
// denoising-score-matching noise all replay exactly. Comparisons are
// paired: every training method sees the identical 512 data points
// from the identical zero-logit init at the identical learning rate;
// only how the negative phase is estimated differs.

export const TOY = {
  seed: 20261231,
  centers: [[-1.6, -1.0], [1.6, -0.8], [0, 1.6]],
  trueWeights: [0.45, 0.35, 0.2],
  sigma: 0.45,
  dataSize: 512,
  trainIters: 1000,
  trainLr: 0.1,
  chainCount: 128,
  langevinEps: 0.05,
  gridRange: 4,
  gridPoints: 201,
};

export function createRandom(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0;
  let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Unnormalised log density of each component: a_k + log N(x; c_k, sigma^2 I).
const LOG_NORM = Math.log(2 * Math.PI * TOY.sigma * TOY.sigma);
const INV_2_VAR = 1 / (2 * TOY.sigma * TOY.sigma);

function componentLogDensity(x, logits) {
  const out = new Array(logits.length);
  for (let k = 0; k < logits.length; k += 1) {
    const dx = x[0] - TOY.centers[k][0];
    const dy = x[1] - TOY.centers[k][1];
    out[k] = logits[k] - (dx * dx + dy * dy) * INV_2_VAR - LOG_NORM;
  }
  return out;
}

function logSumExp(values) {
  let m = -Infinity;
  for (const v of values) if (v > m) m = v;
  let total = 0;
  for (const v of values) total += Math.exp(v - m);
  return m + Math.log(total);
}

// E_a(x) = -log sum_k exp(a_k) N(x; c_k, sigma^2 I). Adding a constant
// to E (the shift) changes Z by exp(-shift) and p not at all: energy
// is defined only up to an additive constant.
export function energy(x, logits, shift = 0) {
  return -logSumExp(componentLogDensity(x, logits)) + shift;
}

// Posterior component responsibilities under the model at x. These are
// also d(-E)/da_k, which is why they appear in the training gradient.
export function responsibilities(x, logits) {
  const logs = componentLogDensity(x, logits);
  const lse = logSumExp(logs);
  return logs.map((v) => Math.exp(v - lse));
}

// grad_x E(x): responsibility-weighted pull away from the centres.
export function gradEnergy(x, logits) {
  const r = responsibilities(x, logits);
  const g = [0, 0];
  for (let k = 0; k < TOY.centers.length; k += 1) {
    g[0] += (r[k] * (x[0] - TOY.centers[k][0])) / (TOY.sigma * TOY.sigma);
    g[1] += (r[k] * (x[1] - TOY.centers[k][1])) / (TOY.sigma * TOY.sigma);
  }
  return g;
}

// The score: grad_x log p(x) = -grad_x E(x). Z drops out, which is the
// whole point of score-based training and sampling.
export function score(x, logits) {
  const g = gradEnergy(x, logits);
  return [-g[0], -g[1]];
}

// Score of the noise-smoothed distribution p * N(0, sigmaNoise^2 I):
// same mixture, component variance sigma^2 + sigmaNoise^2. This is the
// object denoising score matching (and diffusion models) learn.
export function smoothedScore(x, logits, sigmaNoise) {
  const variance = TOY.sigma * TOY.sigma + sigmaNoise * sigmaNoise;
  const logs = logits.map((a, k) => {
    const dx = x[0] - TOY.centers[k][0];
    const dy = x[1] - TOY.centers[k][1];
    return a - (dx * dx + dy * dy) / (2 * variance);
  });
  const lse = logSumExp(logs);
  const s = [0, 0];
  logs.forEach((v, k) => {
    const r = Math.exp(v - lse);
    s[0] -= (r * (x[0] - TOY.centers[k][0])) / variance;
    s[1] -= (r * (x[1] - TOY.centers[k][1])) / variance;
  });
  return s;
}

export function weightsFromLogits(logits) {
  const m = Math.max(...logits);
  const e = logits.map((a) => Math.exp(a - m));
  const total = e.reduce((s, v) => s + v, 0);
  return e.map((v) => v / total);
}

export const TRUE_LOGITS = TOY.trueWeights.map((w) => Math.log(w));

// Analytic partition function of this toy: Z = sum_k exp(a_k), scaled
// by exp(-shift) when a constant is added to the energy. In general
// this integral has no closed form; the grid below is the 2D stand-in
// for the intractable high-dimensional integral.
export function analyticPartition(logits, shift = 0) {
  return logits.reduce((s, a) => s + Math.exp(a), 0) * Math.exp(-shift);
}

// Grid integral of exp(-E) over [-range, range]^2, plus the normalised
// mode masses (nearest-centre regions) and mean under p. This is the
// ground truth every sampler and training method is scored against.
export function gridTruth(logits, shift = 0) {
  const n = TOY.gridPoints;
  const range = TOY.gridRange;
  const h = (2 * range) / (n - 1);
  let z = 0;
  const mass = [0, 0, 0];
  const mean = [0, 0];
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const x = [-range + i * h, -range + j * h];
      const density = Math.exp(-energy(x, logits, shift));
      z += density * h * h;
      mass[nearestMode(x)] += density * h * h;
      mean[0] += x[0] * density * h * h;
      mean[1] += x[1] * density * h * h;
    }
  }
  return {
    partition: z,
    modeMass: mass.map((v) => v / z),
    mean: mean.map((v) => v / z),
  };
}

export function nearestMode(x) {
  let best = 0;
  let bestDist = Infinity;
  TOY.centers.forEach((c, k) => {
    const d = (x[0] - c[0]) ** 2 + (x[1] - c[1]) ** 2;
    if (d < bestDist) { bestDist = d; best = k; }
  });
  return best;
}

export function sampleData(random, count) {
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const u = random();
    const k = u < TOY.trueWeights[0] ? 0
      : u < TOY.trueWeights[0] + TOY.trueWeights[1] ? 1 : 2;
    points.push([
      TOY.centers[k][0] + TOY.sigma * gaussian(random),
      TOY.centers[k][1] + TOY.sigma * gaussian(random),
    ]);
  }
  return points;
}

// One unadjusted Langevin step targeting exp(-E/T):
//   x' = x - (eps / 2T) grad E(x) + sqrt(eps) z,  z ~ N(0, I).
// The drift/noise ratio sets the temperature; eps itself is the
// discretisation step, and too large an eps biases the stationary
// distribution even though the formula still "looks like" sampling.
export function langevinStep(x, logits, eps, random, temperature = 1) {
  const g = gradEnergy(x, logits);
  return [
    x[0] - (eps / (2 * temperature)) * g[0] + Math.sqrt(eps) * gaussian(random),
    x[1] - (eps / (2 * temperature)) * g[1] + Math.sqrt(eps) * gaussian(random),
  ];
}

export function runLangevin(starts, logits, eps, steps, random, temperature = 1) {
  let points = starts.map((p) => [...p]);
  for (let s = 0; s < steps; s += 1) {
    points = points.map((p) => langevinStep(p, logits, eps, random, temperature));
  }
  return points;
}

export function modeFractions(points) {
  const counts = [0, 0, 0];
  points.forEach((p) => { counts[nearestMode(p)] += 1; });
  return counts.map((c) => c / points.length);
}

export function meanResponsibilities(points, logits) {
  const mean = [0, 0, 0];
  points.forEach((p) => {
    responsibilities(p, logits).forEach((v, k) => { mean[k] += v / points.length; });
  });
  return mean;
}

function klDivergence(p, q) {
  return p.reduce((s, v, k) => s + v * Math.log(v / q[k]), 0);
}

// Train the logits by gradient ascent on log-likelihood:
//   d/da_k mean_data log p(x) = E_data[r_k(x)] - E_model[r_k(x)]
// (positive phase minus negative phase). The methods differ only in
// how the model expectation is estimated:
//   exact     - closed form, softmax(a); the ground-truth gradient
//   cd1/cd20  - contrastive divergence: restart chains at data points,
//               run k Langevin steps, average responsibilities there
//   pcd5      - persistent chains carried across updates, broad init
//   pcdTrapped5 - persistent chains all initialised inside mode 0
export function trainWeights(method, data) {
  const random = createRandom(TOY.seed + 101);
  let logits = [0, 0, 0];
  let chains = null;
  if (method === 'pcd5') {
    chains = Array.from({ length: TOY.chainCount }, () => [
      1.5 * gaussian(random), 1.5 * gaussian(random),
    ]);
  } else if (method === 'pcdTrapped5') {
    chains = Array.from({ length: TOY.chainCount }, () => [
      TOY.centers[0][0] + TOY.sigma * gaussian(random),
      TOY.centers[0][1] + TOY.sigma * gaussian(random),
    ]);
  }
  const cdSteps = method === 'cd1' ? 1 : method === 'cd20' ? 20 : 5;
  for (let iter = 0; iter < TOY.trainIters; iter += 1) {
    const positive = meanResponsibilities(data, logits);
    let negative;
    if (method === 'exact') {
      negative = weightsFromLogits(logits);
    } else if (method === 'cd1' || method === 'cd20') {
      const starts = Array.from({ length: TOY.chainCount }, () => (
        data[Math.floor(random() * data.length)]
      ));
      const negatives = runLangevin(starts, logits, TOY.langevinEps, cdSteps, random);
      negative = meanResponsibilities(negatives, logits);
    } else {
      chains = runLangevin(chains, logits, TOY.langevinEps, cdSteps, random);
      negative = meanResponsibilities(chains, logits);
    }
    logits = logits.map((a, k) => a + TOY.trainLr * (positive[k] - negative[k]));
  }
  const weights = weightsFromLogits(logits);
  return { logits, weights, klToTrue: klDivergence(TOY.trueWeights, weights) };
}

// Negative-phase bias at the true parameters, where the exact model
// expectation is known (the true weights). Any deviation is pure
// estimator bias: CD restarts have not forgotten the data, trapped
// persistent chains have not visited the other modes.
export function negativePhaseBias(data) {
  const positive = meanResponsibilities(data, TRUE_LOGITS);
  const result = { positive, exact: [...TOY.trueWeights] };
  for (const k of [1, 5, 20, 100]) {
    const random = createRandom(TOY.seed + 202);
    const starts = data.slice(0, TOY.chainCount * 4);
    const negatives = runLangevin(starts, TRUE_LOGITS, TOY.langevinEps, k, random);
    result[`cd${k}`] = meanResponsibilities(negatives, TRUE_LOGITS);
  }
  for (const k of [5, 100, 500]) {
    const random = createRandom(TOY.seed + 303);
    const starts = Array.from({ length: TOY.chainCount * 4 }, () => [
      TOY.centers[0][0] + TOY.sigma * gaussian(random),
      TOY.centers[0][1] + TOY.sigma * gaussian(random),
    ]);
    const negatives = runLangevin(starts, TRUE_LOGITS, TOY.langevinEps, k, random);
    result[`trapped${k}`] = meanResponsibilities(negatives, TRUE_LOGITS);
  }
  return result;
}

// Denoising score matching at several noise levels: E||s(y) + z/sigma||^2
// for y = x + sigma z. The true smoothed score minimises it; the loss
// floor is not zero (the target -z/sigma is itself random), and the
// excess over the true score is the learnable signal. Diffusion models
// are this objective at many sigmas with a network for s.
export function denoisingScoreMatching(data) {
  return [0.1, 0.5, 1.0].map((sigmaNoise) => {
    const random = createRandom(TOY.seed + 404);
    const equalLogits = [0, 0, 0];
    let trueLoss = 0;
    let equalLoss = 0;
    const count = 2000;
    for (let i = 0; i < count; i += 1) {
      const x = data[i % data.length];
      const z = [gaussian(random), gaussian(random)];
      const y = [x[0] + sigmaNoise * z[0], x[1] + sigmaNoise * z[1]];
      const sTrue = smoothedScore(y, TRUE_LOGITS, sigmaNoise);
      const sEqual = smoothedScore(y, equalLogits, sigmaNoise);
      trueLoss += (sTrue[0] + z[0] / sigmaNoise) ** 2 + (sTrue[1] + z[1] / sigmaNoise) ** 2;
      equalLoss += (sEqual[0] + z[0] / sigmaNoise) ** 2 + (sEqual[1] + z[1] / sigmaNoise) ** 2;
    }
    return {
      sigmaNoise,
      trueLoss: trueLoss / count,
      equalLoss: equalLoss / count,
      excess: (equalLoss - trueLoss) / count,
    };
  });
}

let labCache = null;

export function buildEbmLab() {
  if (labCache) return labCache;
  const dataRandom = createRandom(TOY.seed);
  const data = sampleData(dataRandom, TOY.dataSize);
  const bigData = sampleData(createRandom(TOY.seed + 505), 2000);

  const truth = gridTruth(TRUE_LOGITS);
  const shifted = gridTruth(TRUE_LOGITS, 2);
  const midpoint = [(TOY.centers[0][0] + TOY.centers[1][0]) / 2,
    (TOY.centers[0][1] + TOY.centers[1][1]) / 2];
  const barrier = {
    centerEnergies: TOY.centers.map((c) => energy(c, TRUE_LOGITS)),
    saddleEnergy: energy(midpoint, TRUE_LOGITS),
    saddlePoint: midpoint,
  };
  barrier.height = barrier.saddleEnergy - barrier.centerEnergies[0];
  barrier.densityRatio = Math.exp(barrier.height);

  // Langevin mixing from inside mode 0: step size and temperature.
  const mixingStarts = (random, count) => Array.from({ length: count }, () => [
    TOY.centers[0][0] + TOY.sigma * gaussian(random),
    TOY.centers[0][1] + TOY.sigma * gaussian(random),
  ]);
  const stepSweep = [0.01, 0.05, 0.1, 0.2, 0.4].map((eps) => {
    const random = createRandom(TOY.seed + 606);
    const points = runLangevin(mixingStarts(random, 300), TRUE_LOGITS, eps, 200, random);
    return { eps, fractions: modeFractions(points) };
  });
  const temperatureSweep = [0.5, 1, 2, 4].map((temperature) => {
    const random = createRandom(TOY.seed + 707);
    const points = runLangevin(
      mixingStarts(random, 400), TRUE_LOGITS, TOY.langevinEps, 200, random, temperature,
    );
    return { temperature, fractions: modeFractions(points) };
  });
  // Stationary bias from discretisation: start at data (already from
  // the true distribution), run long, measure spread around centres.
  const stationary = [0.02, 0.1, 0.3, 0.6].map((eps) => {
    const random = createRandom(TOY.seed + 808);
    const starts = sampleData(random, 400);
    const points = runLangevin(starts, TRUE_LOGITS, eps, 1000, random);
    const meanDist2 = points.reduce((s, p) => {
      const c = TOY.centers[nearestMode(p)];
      return s + (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
    }, 0) / points.length;
    return { eps, fractions: modeFractions(points), meanDist2 };
  });

  const training = {};
  for (const method of ['exact', 'cd1', 'cd20', 'pcd5', 'pcdTrapped5']) {
    training[method] = trainWeights(method, data);
  }

  labCache = {
    data,
    truth,
    shifted,
    analyticZ: analyticPartition(TRUE_LOGITS),
    analyticShiftedZ: analyticPartition(TRUE_LOGITS, 2),
    barrier,
    stepSweep,
    temperatureSweep,
    stationary,
    trueMeanDist2: 2 * TOY.sigma * TOY.sigma,
    negativePhase: negativePhaseBias(bigData),
    training,
    dsm: denoisingScoreMatching(bigData),
  };
  return labCache;
}

// Energy on a regular grid, for the lesson plate and the showpiece.
// Returns row-major values with y ascending; callers flip for display.
export function energyGrid(logits, points = 65, range = 3.2) {
  const values = new Float64Array(points * points);
  for (let j = 0; j < points; j += 1) {
    for (let i = 0; i < points; i += 1) {
      const x = -range + (2 * range * i) / (points - 1);
      const y = -range + (2 * range * j) / (points - 1);
      values[j * points + i] = energy([x, y], logits);
    }
  }
  return { values, points, range };
}
