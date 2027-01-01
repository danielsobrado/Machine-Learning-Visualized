// Pure diffusion maths for the diffusion-basics animation.
// Forward process (DDPM): q(x_t | x_0) = N(sqrt(alphaBar_t) x_0, (1 - alphaBar_t) I)
// Closed form: x_t = sqrt(alphaBar_t) x_0 + sqrt(1 - alphaBar_t) eps, eps ~ N(0, I).

export const DIFFUSION_T = 1000;
export const GRID_SIZE = 12;

function requireSchedule(schedule) {
  if (schedule !== 'linear' && schedule !== 'cosine') {
    throw new RangeError("schedule must be 'linear' or 'cosine'");
  }
}

function requireT(T) {
  if (!Number.isInteger(T) || T < 1) throw new RangeError('T must be a positive integer');
}
function requireVector(v, name) {
  if (!Array.isArray(v) || v.length === 0 || v.some((x) => !Number.isFinite(x))) {
    throw new RangeError(`${name} must be a non-empty finite vector`);
  }
}
function requirePair(a, b, an, bn) {
  requireVector(a, an); requireVector(b, bn);
  if (a.length !== b.length) throw new RangeError(`${an} and ${bn} must have equal length`);
}
function requireSeed(seed) {
  if (!Number.isInteger(seed)) throw new RangeError('seed must be an integer');
}

// beta_t for t = 1..T (index 0 unused conceptually; array index = t).
export function betaSchedule(schedule, T = DIFFUSION_T) {
  requireSchedule(schedule); requireT(T);
  const betas = new Array(T + 1).fill(0);
  if (schedule === 'linear') {
    const betaStart = 0.0001;
    const betaEnd = 0.02;
    for (let t = 1; t <= T; t += 1) {
      betas[t] = betaStart + ((betaEnd - betaStart) * (t - 1)) / Math.max(T - 1, 1);
    }
  } else {
    // Cosine schedule (Nichol & Dhariwal): alphaBar is defined directly by
    // the cosine curve; beta_t = 1 - alphaBar_t/alphaBar_{t-1}, capped at
    // 0.999 as in the paper. The cap binds only at t = T (uncapped beta_T
    // is 1, a singular step), so Pi(1-beta_s) reproduces alphaBar exactly
    // for t < T and the capped product differs at t = T by construction.
    const bars = alphaBars('cosine', T);
    for (let t = 1; t <= T; t += 1) {
      betas[t] = Math.min(0.999, 1 - bars[t] / bars[t - 1]);
    }
  }
  return betas;
}

// alphaBar_t = product_{s<=t} (1 - beta_s); alphaBar_0 = 1.
export function alphaBars(schedule, T = DIFFUSION_T) {
  requireSchedule(schedule); requireT(T);
  const bars = new Array(T + 1).fill(1);
  if (schedule === 'cosine') {
    const s = 0.008;
    const f = (t) => Math.cos((((t / T) + s) / (1 + s)) * (Math.PI / 2)) ** 2;
    const f0 = f(0);
    for (let t = 1; t <= T; t += 1) {
      bars[t] = f(t) / f0;
    }
    return bars;
  }
  const betas = betaSchedule('linear', T);
  for (let t = 1; t <= T; t += 1) {
    bars[t] = bars[t - 1] * (1 - betas[t]);
  }
  return bars;
}

export function coefficients(alphaBar) {
  if (!(alphaBar >= 0 && alphaBar <= 1)) throw new RangeError('alphaBar must be in [0, 1]');
  return {
    signal: Math.sqrt(alphaBar),
    noise: Math.sqrt(1 - alphaBar),
    snr: alphaBar >= 1 ? Infinity : alphaBar / (1 - alphaBar),
    logSnr: alphaBar >= 1 ? Infinity : alphaBar <= 0 ? -Infinity : Math.log(alphaBar / (1 - alphaBar)),
  };
}

export function forwardSample(x0, eps, alphaBar) {
  requirePair(x0, eps, 'x0', 'eps');
  const { signal, noise } = coefficients(alphaBar);
  return x0.map((value, i) => signal * value + noise * eps[i]);
}

export function predictX0(xt, epsPred, alphaBar) {
  requirePair(xt, epsPred, 'xt', 'epsPred');
  const { signal, noise } = coefficients(alphaBar);
  if (signal === 0) throw new RangeError('cannot recover x0 when alphaBar is 0');
  return xt.map((value, i) => (value - noise * epsPred[i]) / signal);
}

export function predictEps(xt, x0Pred, alphaBar) {
  requirePair(xt, x0Pred, 'xt', 'x0Pred');
  const { signal, noise } = coefficients(alphaBar);
  if (noise === 0) throw new RangeError('cannot recover eps when alphaBar is 1');
  return xt.map((value, i) => (value - signal * x0Pred[i]) / noise);
}

// Deterministic DDIM-style step (eta = 0) from t to an earlier step prevT,
// given the model's noise prediction at t.
export function reverseStep(xt, epsPred, alphaBarT, alphaBarPrev) {
  coefficients(alphaBarPrev);
  if (!(alphaBarPrev >= alphaBarT)) throw new RangeError('alphaBarPrev must be >= alphaBarT (step toward data)');
  const x0Pred = predictX0(xt, epsPred, alphaBarT);
  const { signal, noise } = coefficients(alphaBarPrev);
  return {
    x0Pred,
    xPrev: x0Pred.map((value, i) => signal * value + noise * epsPred[i]),
  };
}

// Toy denoiser, stated honestly in the UI: it is the exact posterior mean
// for a Gaussian prior x0 ~ N(mu, priorVar * I) per pixel, where mu is the
// pattern the "model" has learned. A real network learns this from data;
// here the prior is given, so the numbers are exact for that toy prior.
export function posteriorMeanX0(xt, mu, alphaBar, priorVar = 0.25) {
  requirePair(xt, mu, 'xt', 'mu');
  if (!(priorVar > 0) || !Number.isFinite(priorVar)) throw new RangeError('priorVar must be positive and finite');
  const { signal } = coefficients(alphaBar);
  const denom = alphaBar * priorVar + (1 - alphaBar);
  return xt.map((value, i) => mu[i] + ((signal * priorVar) / denom) * (value - signal * mu[i]));
}

export function mse(a, b) {
  requirePair(a, b, 'a', 'b');
  return a.reduce((sum, value, i) => sum + (value - b[i]) ** 2, 0) / a.length;
}

// Deterministic seeded RNG so every learner sees the same numbers.
export function mulberry32(seed) {
  requireSeed(seed);
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussianNoise(length, seed) {
  if (!Number.isInteger(length) || length < 0) throw new RangeError('length must be a non-negative integer');
  const random = mulberry32(seed);
  const out = [];
  while (out.length < length) {
    const u1 = Math.max(random(), 1e-12);
    const u2 = random();
    const radius = Math.sqrt(-2 * Math.log(u1));
    out.push(radius * Math.cos(2 * Math.PI * u2));
    if (out.length < length) out.push(radius * Math.sin(2 * Math.PI * u2));
  }
  return out;
}

// 12x12 "image": a ring with a dot, values in [-1, 1].
export function patternGrid(size = GRID_SIZE) {
  if (!Number.isInteger(size) || size < 2) throw new RangeError('size must be an integer >= 2');
  const values = [];
  const centre = (size - 1) / 2;
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const dist = Math.hypot(row - centre, col - centre);
      const ring = Math.exp(-((dist - size * 0.32) ** 2) / 1.6);
      const dot = Math.exp(-(dist ** 2) / 1.2);
      values.push(Math.max(-1, Math.min(1, -0.85 + 1.7 * Math.max(ring, dot))));
    }
  }
  return values;
}


// v-parameterisation (Salimans & Ho): v = sqrt(alphaBar) eps - sqrt(1-alphaBar) x0.
// (x0, eps) -> (xt, v) is a rotation, so conversions are exact at every
// alphaBar in [0, 1], endpoints included -- unlike eps<->x0, which divides.
export function velocityTarget(x0, eps, alphaBar) {
  requirePair(x0, eps, 'x0', 'eps');
  const { signal, noise } = coefficients(alphaBar);
  return x0.map((value, i) => signal * eps[i] - noise * value);
}
export function x0FromV(xt, v, alphaBar) {
  requirePair(xt, v, 'xt', 'v');
  const { signal, noise } = coefficients(alphaBar);
  return xt.map((value, i) => signal * value - noise * v[i]);
}
export function epsFromV(xt, v, alphaBar) {
  requirePair(xt, v, 'xt', 'v');
  const { signal, noise } = coefficients(alphaBar);
  return xt.map((value, i) => noise * value + signal * v[i]);
}

// Parameterisations convert exactly, but their losses do NOT weight errors
// equally. For predictions derived from one another at the same xt:
//   ||eps-epsHat||^2 = SNR * ||x0-x0Hat||^2
//   ||v-vHat||^2     = ||x0-x0Hat||^2 / (1-alphaBar) = ||eps-epsHat||^2 / alphaBar
// So uniform-t epsilon training implicitly weights x0 error by SNR(t):
// huge at small t, negligible at large t. Uniform t is not uniform SNR.
export function lossWeights(alphaBar) {
  if (!(alphaBar > 0 && alphaBar < 1)) throw new RangeError('lossWeights needs alphaBar in (0, 1)');
  return {
    epsPerX0: alphaBar / (1 - alphaBar),
    vPerX0: 1 / (1 - alphaBar),
    epsPerV: alphaBar,
  };
}

// Forward posterior q(x_s | x_t, x_0) for a step from alphaBarT up to the
// cleaner alphaBarPrev (adjacent s = t-1, or a skipped step). With
// alpha = alphaBarT/alphaBarPrev and beta = 1-alpha (beta_t when adjacent):
// mean = coefX0 x_0 + coefXt x_t, variance = betaTilde. Ancestral DDPM
// SAMPLES mean + sqrt(betaTilde) z (some implementations use beta_t
// instead -- a different, larger variance); DDIM eta=0 takes a
// deterministic step and adds no fresh noise. The mean is not a sample.
export function posteriorStep(alphaBarT, alphaBarPrev) {
  if (!(alphaBarT > 0 && alphaBarT < 1)) throw new RangeError('alphaBarT must be in (0, 1)');
  if (!(alphaBarPrev > alphaBarT && alphaBarPrev <= 1)) {
    throw new RangeError('alphaBarPrev must be in (alphaBarT, 1]');
  }
  const alpha = alphaBarT / alphaBarPrev;
  const beta = 1 - alpha;
  return {
    alpha,
    beta,
    betaTilde: ((1 - alphaBarPrev) / (1 - alphaBarT)) * beta,
    coefX0: (Math.sqrt(alphaBarPrev) * beta) / (1 - alphaBarT),
    coefXt: (Math.sqrt(alpha) * (1 - alphaBarPrev)) / (1 - alphaBarT),
  };
}

// Bayes floor for epsilon prediction under the toy prior x0 ~ N(mu,
// priorVar I): E||eps - E[eps|x_t]||^2 per pixel = Var(eps | x_t).
// Even the exact posterior-mean denoiser cannot reach zero loss, because
// eps is not identifiable from x_t alone. Near t=0 the floor is near 1
// (the noise is a tiny component of x_t); near t=T it is near 0.
export function bayesEpsLoss(alphaBar, priorVar = 0.25) {
  coefficients(alphaBar);
  if (!(priorVar > 0) || !Number.isFinite(priorVar)) throw new RangeError('priorVar must be positive and finite');
  return (alphaBar * priorVar) / (alphaBar * priorVar + (1 - alphaBar));
}

// Full reverse chain from pure noise, DDIM steps over the schedule.
// Returns frames [{ t, x, x0Pred }] from t = T down to 0.
export function reverseChain({ schedule = 'cosine', steps = 20, seed = 7, T = DIFFUSION_T } = {}) {
  requireT(T); requireSeed(seed);
  if (!Number.isInteger(steps) || steps < 1 || steps > T) {
    throw new RangeError(`steps must be an integer in [1, ${T}]`);
  }
  const bars = alphaBars(schedule, T);
  const mu = patternGrid();
  let x = gaussianNoise(mu.length, seed);
  const frames = [{ t: T, x: [...x], x0Pred: posteriorMeanX0(x, mu, bars[T]) }];
  for (let i = 1; i <= steps; i += 1) {
    const tPrev = Math.round(T * (1 - i / steps));
    const tNow = frames[frames.length - 1].t;
    const x0Pred = posteriorMeanX0(x, mu, bars[tNow]);
    const epsPred = predictEps(x, x0Pred, bars[tNow]);
    x = reverseStep(x, epsPred, bars[tNow], bars[tPrev]).xPrev;
    frames.push({ t: tPrev, x: [...x], x0Pred: posteriorMeanX0(x, mu, bars[tPrev]) });
  }
  return frames;
}

// One training example: t uniform on 1..T (uniform t, not uniform SNR),
// eps sampled, pattern noised in closed form. The toy prior mean IS the
// pattern being noised, so this loss is illustrative only -- a real model
// does not get the clean image as its prior centre.
export function trainingExample({ schedule = 'cosine', seed = 1, T = DIFFUSION_T } = {}) {
  requireT(T); requireSeed(seed);
  const random = mulberry32(seed * 7919 + 13);
  const t = 1 + Math.floor(random() * T);
  const bars = alphaBars(schedule, T);
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, seed * 104729 + 5);
  const xt = forwardSample(x0, eps, bars[t]);
  const x0Pred = posteriorMeanX0(xt, x0, bars[t]);
  const epsPred = predictEps(xt, x0Pred, bars[t]);
  const { snr, logSnr } = coefficients(bars[t]);
  return {
    t, alphaBar: bars[t], x0, eps, xt, x0Pred, epsPred,
    loss: mse(eps, epsPred), x0Loss: mse(x0, x0Pred),
    snr, logSnr, bayesFloor: bayesEpsLoss(bars[t]),
  };
}
