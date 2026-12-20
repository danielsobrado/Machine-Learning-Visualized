// Pure maths for the diffusion-sampling animation.
//
// Notation matches diffusion-basics and classifier-free-guidance:
//   x_t = sqrt(alphaBar_t) x_0 + sqrt(1 - alphaBar_t) eps,  eps ~ N(0, I)
// and the denoiser predicts eps (equivalently x_0). A sampler is only the
// update rule that walks x from alphaBar ~ 0 (noise) to alphaBar = 1 (data)
// using that one denoiser; it is not a different model.
//
// Samplers implemented, all on the same alphaBar grid:
//   * DDIM eta family (Song et al. 2020):
//       sigma_t(eta) = eta * sqrt((1-ab_s)/(1-ab_t)) * sqrt(1 - ab_t/ab_s)
//       x_s = sqrt(ab_s) x0hat + sqrt(1 - ab_s - sigma^2) eps_hat + sigma z
//     eta = 0 is deterministic DDIM. eta = 1 gives sigma^2 = betaTilde, the
//     DDPM posterior variance, and the mean also matches the ancestral
//     posterior mean exactly (verified in tests), so eta = 1 IS ancestral
//     DDPM on whatever subsequence the grid uses. The original DDPM paper
//     also offers sigma^2 = beta_t instead of betaTilde; that variant is
//     not the same update.
//   * Euler on the probability-flow ODE in sigma space (EDM form):
//     with y = x / sqrt(ab) and sigma = sqrt((1-ab)/ab), y = x_0 + sigma eps
//     and dy/dsigma = (y - D(y, sigma)) / sigma, D = E[x_0 | y].
//     One Euler step is algebraically identical to DDIM eta = 0 on the same
//     grid (verified in tests) -- the difference in practice is the grid
//     (EDM rho spacing vs uniform t), not the update.
//   * Heun (EDM): Euler predictor + trapezoidal corrector, 2 NFE per step
//     except the final step to sigma = 0, which needs no corrector, so
//     N intervals cost 2N - 1 function evaluations. Second order.
// DPM-Solver / DPM-Solver++ are higher-order exponential-integrator methods
// on the same ODE in lambda = log(alpha/sigma) space; not implemented here,
// only described in the UI.
//
// Toy data, stated honestly in the UI: the same 2D three-mode Gaussian
// mixture as classifier-free-guidance, unconditional. The denoiser is the
// exact analytic posterior mean, so all sampler error shown is pure
// discretisation / stochasticity error, with no network error mixed in.

export const COMPONENTS = [
  { mean: [1.7, 0.9], weight: 1 / 3, label: 'mode A' },
  { mean: [-1.7, 1.0], weight: 1 / 3, label: 'mode B' },
  { mean: [-0.2, -1.8], weight: 1 / 3, label: 'mode C' },
];
export const COMPONENT_STD = 0.45;
export const AB_MIN = 0.01; // sigma_max ~ 9.95; x ~ N(0, I) approximates the marginal here
export const NFE_VALUES = [5, 10, 20, 50];
export const SPACING_MODES = ['uniform', 'quadratic', 'logsnr', 'edm'];

function requireAb(ab, { allowOne = false } = {}) {
  const ok = allowOne ? ab > 0 && ab <= 1 : ab > 0 && ab < 1;
  if (!ok) throw new RangeError(`alphaBar must be in (0, ${allowOne ? '1]' : '1)'}`);
}
function requirePoint(x) {
  if (!Array.isArray(x) || x.length !== 2 || x.some((v) => !Number.isFinite(v))) {
    throw new TypeError('point must be a finite [x, y] pair');
  }
}

// Cosine alpha-bar schedule, same as diffusion-basics / CFG. u = t/T.
export function alphaBarAt(u) {
  if (!(u >= 0 && u <= 1)) throw new RangeError('u must be in [0, 1]');
  const s = 0.008;
  const f = (v) => Math.cos((((v + s) / (1 + s)) * Math.PI) / 2) ** 2;
  return Math.min(1, Math.max(0, f(u) / f(0)));
}

export const sigmaOf = (ab) => Math.sqrt((1 - ab) / ab);
export const abOfSigma = (sigma) => 1 / (1 + sigma * sigma);
export const logSnrOf = (ab) => Math.log(ab / (1 - ab));

// Exact posterior mean E[x_0 | x_t] for the mixture (the toy denoiser).
export function posteriorMeanX0(xt, ab) {
  requirePoint(xt);
  requireAb(ab);
  const signal = Math.sqrt(ab);
  const varT = ab * COMPONENT_STD ** 2 + (1 - ab);
  const shrink = (signal * COMPONENT_STD ** 2) / varT;
  const logWeights = COMPONENTS.map((component) => {
    const dx = xt[0] - signal * component.mean[0];
    const dy = xt[1] - signal * component.mean[1];
    return Math.log(component.weight) - (dx * dx + dy * dy) / (2 * varT);
  });
  const maxLog = Math.max(...logWeights);
  const raw = logWeights.map((v) => Math.exp(v - maxLog));
  const total = raw.reduce((sum, v) => sum + v, 0);
  const responsibilities = raw.map((v) => v / total);
  const mean = [0, 0];
  COMPONENTS.forEach((component, i) => {
    const r = responsibilities[i];
    mean[0] += r * (component.mean[0] + shrink * (xt[0] - signal * component.mean[0]));
    mean[1] += r * (component.mean[1] + shrink * (xt[1] - signal * component.mean[1]));
  });
  return { mean, responsibilities };
}

export function predictEps(xt, ab) {
  const { mean } = posteriorMeanX0(xt, ab);
  const signal = Math.sqrt(ab);
  const noise = Math.sqrt(1 - ab);
  return xt.map((value, i) => (value - signal * mean[i]) / noise);
}

// DDPM ancestral posterior q(x_s | x_t, x_0) for a step ab_t -> ab_s
// (ab_s > ab_t; s is the cleaner level). Generalised to skipped steps:
// with alpha = ab_t / ab_s this is the usual adjacent-step formula.
export function ddpmPosterior(abT, abS) {
  requireAb(abT);
  requireAb(abS, { allowOne: true });
  if (!(abS > abT)) throw new RangeError('abS must exceed abT (step toward data)');
  const alpha = abT / abS;
  const betaTilde = ((1 - abS) / (1 - abT)) * (1 - alpha);
  const coefX0 = (Math.sqrt(abS) * (1 - alpha)) / (1 - abT);
  const coefXt = (Math.sqrt(alpha) * (1 - abS)) / (1 - abT);
  return { betaTilde, coefX0, coefXt };
}

// DDIM sigma_t for a step ab_t -> ab_s at stochasticity eta in [0, 1].
export function ddimSigma(abT, abS, eta) {
  requireAb(abT);
  requireAb(abS, { allowOne: true });
  if (!(abS > abT)) throw new RangeError('abS must exceed abT (step toward data)');
  if (!(eta >= 0 && eta <= 1)) throw new RangeError('eta must be in [0, 1]');
  if (abS === 1) return 0; // final step lands on x0hat, no noise added
  return eta * Math.sqrt((1 - abS) / (1 - abT)) * Math.sqrt(1 - abT / abS);
}

// One DDIM-family step. z is the fresh noise (ignored when sigma = 0).
// eta = 1 reproduces the DDPM ancestral step exactly (same mean, same var).
export function ddimStep(xt, abT, abS, eta, z = [0, 0]) {
  const sigma = ddimSigma(abT, abS, eta);
  const { mean: x0hat } = posteriorMeanX0(xt, abT);
  const signalT = Math.sqrt(abT);
  const noiseT = Math.sqrt(1 - abT);
  const epsHat = xt.map((value, i) => (value - signalT * x0hat[i]) / noiseT);
  const dirCoef = Math.sqrt(Math.max(0, 1 - abS - sigma * sigma));
  const next = x0hat.map(
    (value, i) => Math.sqrt(abS) * value + dirCoef * epsHat[i] + sigma * z[i],
  );
  return { next, x0hat, epsHat, sigma, dirCoef };
}

// Probability-flow ODE derivative in sigma space: dy/dsigma = (y - D)/sigma
// where y = x / sqrt(ab) = x_0 + sigma eps and D(y, sigma) = E[x_0 | y].
export function pfDerivative(y, sigma) {
  requirePoint(y);
  if (!(sigma > 0)) throw new RangeError('sigma must be positive');
  const ab = abOfSigma(sigma);
  const xt = y.map((value) => value * Math.sqrt(ab));
  const { mean: denoised } = posteriorMeanX0(xt, ab);
  return { derivative: y.map((value, i) => (value - denoised[i]) / sigma), denoised };
}

export function eulerStep(y, sigma, sigmaNext) {
  const { derivative, denoised } = pfDerivative(y, sigma);
  return {
    next: y.map((value, i) => value + (sigmaNext - sigma) * derivative[i]),
    denoised,
    derivative,
    nfe: 1,
  };
}

// Heun: Euler predictor, then trapezoidal corrector using the derivative at
// the predicted point. No corrector when sigmaNext = 0 (EDM convention),
// so that final interval costs 1 NFE instead of 2.
export function heunStep(y, sigma, sigmaNext) {
  const first = pfDerivative(y, sigma);
  const predicted = y.map((value, i) => value + (sigmaNext - sigma) * first.derivative[i]);
  if (sigmaNext === 0) return { next: predicted, denoised: first.denoised, nfe: 1 };
  const second = pfDerivative(predicted, sigmaNext);
  return {
    next: y.map(
      (value, i) => value + ((sigmaNext - sigma) / 2) * (first.derivative[i] + second.derivative[i]),
    ),
    denoised: first.denoised,
    nfe: 2,
  };
}

// Generic ODE integrators on dy/dsigma = f(y, sigma), for convergence-order
// tests against a known ODE. stepFn(y, sigma, sigmaNext, f) -> {next, nfe}.
export function integrateOde(f, y0, sigmas, method) {
  let y = [...y0];
  let nfe = 0;
  for (let i = 0; i < sigmas.length - 1; i += 1) {
    const sigma = sigmas[i];
    const sigmaNext = sigmas[i + 1];
    const d1 = f(y, sigma);
    nfe += 1;
    const predicted = y.map((value, axis) => value + (sigmaNext - sigma) * d1[axis]);
    if (method === 'euler' || sigmaNext === 0) {
      y = predicted;
    } else if (method === 'heun') {
      const d2 = f(predicted, sigmaNext);
      nfe += 1;
      y = y.map((value, axis) => value + ((sigmaNext - sigma) / 2) * (d1[axis] + d2[axis]));
    } else {
      throw new RangeError(`unknown method ${method}`);
    }
  }
  return { y, nfe };
}

// AlphaBar grid with `steps` intervals from AB_MIN to 1 (steps + 1 levels),
// under four spacing rules. All grids share endpoints so comparisons are
// about where the intermediate levels sit.
export function alphaBarGrid(steps, spacing = 'uniform') {
  if (!Number.isInteger(steps) || steps <= 0) throw new RangeError('steps must be a positive integer');
  if (!SPACING_MODES.includes(spacing)) throw new RangeError(`unknown spacing ${spacing}`);
  const levels = [];
  if (spacing === 'logsnr') {
    const lambdaMin = logSnrOf(AB_MIN);
    const lambdaMax = logSnrOf(0.9999);
    for (let i = 0; i <= steps; i += 1) {
      const lambda = lambdaMin + ((lambdaMax - lambdaMin) * i) / steps;
      levels.push(1 / (1 + Math.exp(-lambda)));
    }
  } else if (spacing === 'edm') {
    const rho = 7;
    const sigmaMax = sigmaOf(AB_MIN);
    const sigmaMin = sigmaOf(0.9999);
    for (let i = 0; i <= steps; i += 1) {
      const sigma = (sigmaMax ** (1 / rho) + (i / steps) * (sigmaMin ** (1 / rho) - sigmaMax ** (1 / rho))) ** rho;
      levels.push(abOfSigma(sigma));
    }
  } else {
    for (let i = 0; i <= steps; i += 1) {
      const frac = i / steps;
      const u = 0.923 * (spacing === 'quadratic' ? (1 - frac) ** 2 : 1 - frac);
      levels.push(alphaBarAt(u));
    }
  }
  levels[0] = AB_MIN;
  levels[steps] = 1;
  return levels;
}

// Deterministic seeded RNG (same as diffusion-basics / CFG).
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianStream(seed) {
  const random = mulberry32(seed);
  let spare = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    const u1 = Math.max(random(), 1e-12);
    const u2 = random();
    const radius = Math.sqrt(-2 * Math.log(u1));
    spare = radius * Math.sin(2 * Math.PI * u2);
    return radius * Math.cos(2 * Math.PI * u2);
  };
}

export function gaussianPoints(count, seed) {
  const next = gaussianStream(seed);
  return Array.from({ length: count }, () => [next(), next()]);
}

// True samples from the mixture, for distribution-distance reference.
export function trueSamples(count, seed) {
  const random = mulberry32(seed);
  const next = gaussianStream(seed + 7919);
  return Array.from({ length: count }, () => {
    const component = COMPONENTS[Math.min(2, Math.floor(random() * 3))];
    return [
      component.mean[0] + COMPONENT_STD * next(),
      component.mean[1] + COMPONENT_STD * next(),
    ];
  });
}

// Run one sampler. method: 'ddim' (eta in [0,1]; eta=1 is DDPM ancestral,
// eta=0 deterministic), 'euler', or 'heun'. `nfe` is the budget: DDIM/Euler
// use nfe intervals; Heun uses floor((nfe+1)/2) intervals costing
// 2*intervals-1 <= nfe evaluations. Same seed => same initial noise and
// same fresh-noise stream for every sampler.
export function sampleWith({ method, eta = 0, nfe, spacing = 'uniform', count = 240, seed = 11, trajectories = 6 }) {
  if (!['ddim', 'euler', 'heun'].includes(method)) throw new RangeError(`unknown method ${method}`);
  if (!Number.isInteger(nfe) || nfe <= 0) throw new RangeError('nfe must be a positive integer');
  if (!Number.isInteger(count) || count <= 0) throw new RangeError('count must be a positive integer');
  const intervals = method === 'heun' ? Math.floor((nfe + 1) / 2) : nfe;
  const levels = alphaBarGrid(intervals, spacing);
  const fresh = gaussianStream(seed + 104729);
  let points = gaussianPoints(count, seed);
  const paths = points.slice(0, trajectories).map((point) => [[...point]]);
  let usedNfe = 0;
  if (method === 'ddim') {
    for (let i = 0; i < intervals; i += 1) {
      const sigma = ddimSigma(levels[i], levels[i + 1], eta);
      points = points.map((xt) => {
        const z = sigma > 0 ? [fresh(), fresh()] : [0, 0];
        return ddimStep(xt, levels[i], levels[i + 1], eta, z).next;
      });
      usedNfe += 1;
      paths.forEach((path, index) => path.push([...points[index]]));
    }
  } else {
    // ODE samplers work in y = x / sqrt(ab); convert in and out.
    let ys = points.map((xt) => xt.map((value) => value / Math.sqrt(levels[0])));
    for (let i = 0; i < intervals; i += 1) {
      const sigma = sigmaOf(levels[i]);
      const sigmaNext = levels[i + 1] === 1 ? 0 : sigmaOf(levels[i + 1]);
      ys = ys.map((y) => {
        const step = method === 'euler' ? eulerStep(y, sigma, sigmaNext) : heunStep(y, sigma, sigmaNext);
        return step.next;
      });
      usedNfe += method === 'euler' || sigmaNext === 0 ? 1 : 2;
      const scale = Math.sqrt(levels[i + 1]);
      paths.forEach((path, index) => path.push(ys[index].map((value) => value * scale)));
    }
    points = ys; // final level ab = 1, so y = x_0
  }
  return { samples: points, paths, intervals, usedNfe, levels };
}

// Distribution statistics vs the true mixture: nearest-mode weights,
// mean/covariance error against the analytic mixture moments.
export function trueMoments() {
  const mean = [0, 0];
  COMPONENTS.forEach((c) => {
    mean[0] += c.weight * c.mean[0];
    mean[1] += c.weight * c.mean[1];
  });
  const cov = [[0, 0], [0, 0]];
  COMPONENTS.forEach((c) => {
    const dx = c.mean[0] - mean[0];
    const dy = c.mean[1] - mean[1];
    cov[0][0] += c.weight * (COMPONENT_STD ** 2 + dx * dx);
    cov[1][1] += c.weight * (COMPONENT_STD ** 2 + dy * dy);
    cov[0][1] += c.weight * dx * dy;
    cov[1][0] += c.weight * dx * dy;
  });
  return { mean, cov };
}

export function distributionStats(samples) {
  if (!Array.isArray(samples) || samples.length === 0) throw new RangeError('samples must be non-empty');
  const n = samples.length;
  const mean = [0, 0];
  samples.forEach((p) => { mean[0] += p[0]; mean[1] += p[1]; });
  mean[0] /= n;
  mean[1] /= n;
  const cov = [[0, 0], [0, 0]];
  samples.forEach((p) => {
    const dx = p[0] - mean[0];
    const dy = p[1] - mean[1];
    cov[0][0] += (dx * dx) / n;
    cov[1][1] += (dy * dy) / n;
    cov[0][1] += (dx * dy) / n;
    cov[1][0] += (dx * dy) / n;
  });
  const modeCounts = [0, 0, 0];
  samples.forEach((p) => {
    let best = 0;
    let bestDist = Infinity;
    COMPONENTS.forEach((c, i) => {
      const d = (p[0] - c.mean[0]) ** 2 + (p[1] - c.mean[1]) ** 2;
      if (d < bestDist) { bestDist = d; best = i; }
    });
    modeCounts[best] += 1;
  });
  const truth = trueMoments();
  const meanError = Math.hypot(mean[0] - truth.mean[0], mean[1] - truth.mean[1]);
  const covError = Math.sqrt(
    (cov[0][0] - truth.cov[0][0]) ** 2
    + 2 * (cov[0][1] - truth.cov[0][1]) ** 2
    + (cov[1][1] - truth.cov[1][1]) ** 2,
  );
  return {
    mean,
    cov,
    modeWeights: modeCounts.map((c) => c / n),
    meanError,
    covError,
  };
}

// Sliced 1-Wasserstein distance to a large true reference sample: average
// over projection directions of the 1D W1 between projected samples
// (quantile-matched). One number for "how far is this sample cloud from
// the true distribution", including mode weights and spread.
export function slicedDistance(samples, reference, directions = 16) {
  if (!samples.length || !reference.length) throw new RangeError('samples and reference must be non-empty');
  let total = 0;
  for (let d = 0; d < directions; d += 1) {
    const angle = (Math.PI * d) / directions;
    const dir = [Math.cos(angle), Math.sin(angle)];
    const a = samples.map((p) => p[0] * dir[0] + p[1] * dir[1]).sort((x, y) => x - y);
    const b = reference.map((p) => p[0] * dir[0] + p[1] * dir[1]).sort((x, y) => x - y);
    let sum = 0;
    for (let i = 0; i < a.length; i += 1) {
      const quantile = (i + 0.5) / a.length;
      const bValue = b[Math.min(b.length - 1, Math.floor(quantile * b.length))];
      sum += Math.abs(a[i] - bValue);
    }
    total += sum / a.length;
  }
  return total / directions;
}
