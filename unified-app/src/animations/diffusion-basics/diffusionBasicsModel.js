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

function requireTimestep(t, T) {
  if (!Number.isInteger(t) || t < 0 || t > T) {
    throw new RangeError(`t must be an integer in [0, ${T}]`);
  }
}

// beta_t for t = 1..T (index 0 unused conceptually; array index = t).
export function betaSchedule(schedule, T = DIFFUSION_T) {
  requireSchedule(schedule);
  const betas = new Array(T + 1).fill(0);
  if (schedule === 'linear') {
    const betaStart = 0.0001;
    const betaEnd = 0.02;
    for (let t = 1; t <= T; t += 1) {
      betas[t] = betaStart + ((betaEnd - betaStart) * (t - 1)) / Math.max(T - 1, 1);
    }
  } else {
    // Cosine schedule (Nichol & Dhariwal): derive beta from alphaBar, clipped.
    const bars = alphaBars('cosine', T);
    for (let t = 1; t <= T; t += 1) {
      betas[t] = Math.min(0.999, Math.max(0.0001, 1 - bars[t] / bars[t - 1]));
    }
  }
  return betas;
}

// alphaBar_t = product_{s<=t} (1 - beta_s); alphaBar_0 = 1.
export function alphaBars(schedule, T = DIFFUSION_T) {
  requireSchedule(schedule);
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
  };
}

export function forwardSample(x0, eps, alphaBar) {
  const { signal, noise } = coefficients(alphaBar);
  return x0.map((value, i) => signal * value + noise * eps[i]);
}

export function predictX0(xt, epsPred, alphaBar) {
  const { signal, noise } = coefficients(alphaBar);
  if (signal === 0) throw new RangeError('cannot recover x0 when alphaBar is 0');
  return xt.map((value, i) => (value - noise * epsPred[i]) / signal);
}

export function predictEps(xt, x0Pred, alphaBar) {
  const { signal, noise } = coefficients(alphaBar);
  if (noise === 0) throw new RangeError('cannot recover eps when alphaBar is 1');
  return xt.map((value, i) => (value - signal * x0Pred[i]) / noise);
}

// Deterministic DDIM-style step (eta = 0) from t to an earlier step prevT,
// given the model's noise prediction at t.
export function reverseStep(xt, epsPred, alphaBarT, alphaBarPrev) {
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
  const { signal } = coefficients(alphaBar);
  const denom = alphaBar * priorVar + (1 - alphaBar);
  return xt.map((value, i) => mu[i] + ((signal * priorVar) / denom) * (value - signal * mu[i]));
}

export function mse(a, b) {
  if (a.length !== b.length || a.length === 0) throw new RangeError('mse needs equal non-empty vectors');
  return a.reduce((sum, value, i) => sum + (value - b[i]) ** 2, 0) / a.length;
}

// Deterministic seeded RNG so every learner sees the same numbers.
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

export function gaussianNoise(length, seed) {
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

// Full reverse chain from pure noise, DDIM steps over the schedule.
// Returns frames [{ t, x, x0Pred }] from t = T down to 0.
export function reverseChain({ schedule = 'cosine', steps = 20, seed = 7, T = DIFFUSION_T } = {}) {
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

// One training example: sample t and eps, noise the pattern, predict eps
// with the toy posterior model, return the epsilon-prediction loss.
export function trainingExample({ schedule = 'cosine', seed = 1, T = DIFFUSION_T } = {}) {
  const random = mulberry32(seed * 7919 + 13);
  const t = 1 + Math.floor(random() * T);
  const bars = alphaBars(schedule, T);
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, seed * 104729 + 5);
  const xt = forwardSample(x0, eps, bars[t]);
  const x0Pred = posteriorMeanX0(xt, x0, bars[t]);
  const epsPred = predictEps(xt, x0Pred, bars[t]);
  return { t, alphaBar: bars[t], x0, eps, xt, x0Pred, epsPred, loss: mse(eps, epsPred) };
}
