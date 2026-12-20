// Pure maths for the classifier-free guidance (CFG) animation.
//
// Convention used on this page (stated in the UI):
//   eps_hat = eps_uncond + w * (eps_cond - eps_uncond)
// so w = 0 is unconditional, w = 1 is plain conditional, w > 1 extrapolates
// past the conditional prediction. Some papers write the same thing as
// eps_uncond + (1 + s) * (eps_cond - eps_uncond); then s = 0 is conditional.
// The two scales differ by exactly 1.
//
// Score form: s(x_t) = grad log p_t(x_t) = -eps_hat / sqrt(1 - alphaBar_t).
// Because the combination is linear, the guided score is the score of the
// tilted density  p_tilted ∝ p_uncond * (p_cond / p_uncond)^w
//                              = p_cond^w * p_uncond^(1 - w),
// at each noise level t (Ho & Salimans 2022). w > 1 sharpens toward regions
// the condition favours relative to the unconditional model.
//
// Toy data distribution, stated honestly in the UI: 2D points from a mixture
// of three isotropic Gaussians. "Unconditional" is the full mixture; the
// condition c selects component 0 only. Both denoisers are exact: for a
// Gaussian mixture the posterior mean E[x_0 | x_t] is analytic, and
// eps_hat = (x_t - sqrt(alphaBar) E[x_0|x_t]) / sqrt(1 - alphaBar).
// A real network learns these predictions; here they are given, so every
// number on the page is exact for this toy.

export const COMPONENTS = [
  { mean: [1.7, 0.9], weight: 1 / 3, label: 'prompt mode' },
  { mean: [-1.7, 1.0], weight: 1 / 3, label: 'other mode A' },
  { mean: [-0.2, -1.8], weight: 1 / 3, label: 'other mode B' },
];
export const COMPONENT_STD = 0.45;
export const CONDITIONAL_INDEX = 0;
export const GUIDANCE_VALUES = [0, 1, 3, 7, 15];

function requireAlphaBar(alphaBar) {
  if (!(alphaBar > 0 && alphaBar < 1)) throw new RangeError('alphaBar must be in (0, 1)');
}

function requirePoint(x) {
  if (!Array.isArray(x) || x.length !== 2 || x.some((v) => !Number.isFinite(v))) {
    throw new TypeError('point must be a finite [x, y] pair');
  }
}

// Cosine alpha-bar schedule, same family as diffusion-basics.
// alphaBarAt(0) = 1 (clean), alphaBarAt(1) ≈ 0 (pure noise); u = t / T.
export function alphaBarAt(u) {
  if (!(u >= 0 && u <= 1)) throw new RangeError('u must be in [0, 1]');
  const s = 0.008;
  const f = (v) => Math.cos((((v + s) / (1 + s)) * Math.PI) / 2) ** 2;
  return Math.min(1, Math.max(0, f(u) / f(0)));
}

export function combineEps(epsUncond, epsCond, w) {
  if (!Number.isFinite(w)) throw new TypeError('w must be finite');
  return epsUncond.map((value, i) => value + w * (epsCond[i] - value));
}

// Score from an epsilon prediction: s = -eps / sqrt(1 - alphaBar).
export function epsToScore(eps, alphaBar) {
  requireAlphaBar(alphaBar);
  const scale = -1 / Math.sqrt(1 - alphaBar);
  return eps.map((value) => value * scale);
}

// Exponent of p_cond in the tilted density p_cond^w * p_uncond^(1-w).
export function tiltedExponents(w) {
  if (!Number.isFinite(w)) throw new TypeError('w must be finite');
  return { cond: w, uncond: 1 - w };
}

// Responsibilities of each mixture component for a noisy point x_t, and the
// exact posterior mean E[x_0 | x_t]. With conditional=true the prior is the
// single selected component; otherwise the full mixture.
export function posteriorMeanX0(xt, alphaBar, { conditional = false } = {}) {
  requirePoint(xt);
  requireAlphaBar(alphaBar);
  const signal = Math.sqrt(alphaBar);
  const varT = alphaBar * COMPONENT_STD ** 2 + (1 - alphaBar);
  const shrink = (signal * COMPONENT_STD ** 2) / varT;
  const active = conditional ? [COMPONENTS[CONDITIONAL_INDEX]] : COMPONENTS;
  const logWeights = active.map((component) => {
    const dx = xt[0] - signal * component.mean[0];
    const dy = xt[1] - signal * component.mean[1];
    return Math.log(component.weight) - (dx * dx + dy * dy) / (2 * varT);
  });
  const maxLog = Math.max(...logWeights);
  const raw = logWeights.map((value) => Math.exp(value - maxLog));
  const total = raw.reduce((sum, value) => sum + value, 0);
  const responsibilities = raw.map((value) => value / total);
  const mean = [0, 0];
  active.forEach((component, i) => {
    const r = responsibilities[i];
    mean[0] += r * (component.mean[0] + shrink * (xt[0] - signal * component.mean[0]));
    mean[1] += r * (component.mean[1] + shrink * (xt[1] - signal * component.mean[1]));
  });
  return { mean, responsibilities };
}

// Exact epsilon prediction of the toy denoiser at noise level alphaBar.
export function predictEps(xt, alphaBar, { conditional = false } = {}) {
  const { mean } = posteriorMeanX0(xt, alphaBar, { conditional });
  const signal = Math.sqrt(alphaBar);
  const noise = Math.sqrt(1 - alphaBar);
  return xt.map((value, i) => (value - signal * mean[i]) / noise);
}

export function guidedEps(xt, alphaBar, w) {
  const epsUncond = predictEps(xt, alphaBar, { conditional: false });
  const epsCond = predictEps(xt, alphaBar, { conditional: true });
  return { epsUncond, epsCond, epsGuided: combineEps(epsUncond, epsCond, w) };
}

// x_0 prediction implied by an epsilon prediction. Linear in eps, so CFG
// extrapolates x_0 predictions by the same formula.
export function predictX0(xt, eps, alphaBar) {
  requireAlphaBar(alphaBar);
  const signal = Math.sqrt(alphaBar);
  const noise = Math.sqrt(1 - alphaBar);
  return xt.map((value, i) => (value - noise * eps[i]) / signal);
}

// Deterministic seeded RNG (same as diffusion-basics).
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

export function gaussianPoints(count, seed) {
  const random = mulberry32(seed);
  const points = [];
  while (points.length < count) {
    const u1 = Math.max(random(), 1e-12);
    const u2 = random();
    const radius = Math.sqrt(-2 * Math.log(u1));
    points.push([radius * Math.cos(2 * Math.PI * u2), radius * Math.sin(2 * Math.PI * u2)]);
  }
  return points;
}

// DDIM (eta = 0) sampling with CFG at guidance w. Every w starts from the
// same seeded noise points, so differences are caused by w alone.
// Returns final samples plus a few full trajectories for plotting.
export function sampleGuided({ w, count = 160, steps = 50, seed = 11, trajectories = 6 } = {}) {
  if (!Number.isFinite(w)) throw new TypeError('w must be finite');
  if (!Number.isInteger(count) || count <= 0) throw new RangeError('count must be a positive integer');
  if (!Number.isInteger(steps) || steps <= 0) throw new RangeError('steps must be a positive integer');
  let points = gaussianPoints(count, seed);
  const paths = points.slice(0, trajectories).map((point) => [[...point]]);
  for (let i = 0; i < steps; i += 1) {
    const uNow = 1 - i / steps;
    const uPrev = 1 - (i + 1) / steps;
    // Keep alphaBar away from the exact endpoints for the eps conversion.
    const abNow = Math.min(0.999, Math.max(0.001, alphaBarAt(uNow)));
    const abPrev = Math.min(0.999, Math.max(0, alphaBarAt(uPrev)));
    points = points.map((xt) => {
      const { epsGuided } = guidedEps(xt, abNow, w);
      const x0Pred = predictX0(xt, epsGuided, abNow);
      const signal = Math.sqrt(abPrev);
      const noise = Math.sqrt(1 - abPrev);
      return x0Pred.map((value, axis) => signal * value + noise * epsGuided[axis]);
    });
    paths.forEach((path, index) => path.push([...points[index]]));
  }
  return { samples: points, paths };
}

// Summary statistics of a sample set relative to the conditional mode.
export function sampleStats(samples) {
  if (!Array.isArray(samples) || samples.length === 0) throw new RangeError('samples must be non-empty');
  const mode = COMPONENTS[CONDITIONAL_INDEX].mean;
  const centroid = [0, 0];
  samples.forEach((point) => { centroid[0] += point[0]; centroid[1] += point[1]; });
  centroid[0] /= samples.length;
  centroid[1] /= samples.length;
  const spread = Math.sqrt(
    samples.reduce((sum, point) => sum + (point[0] - centroid[0]) ** 2 + (point[1] - centroid[1]) ** 2, 0)
      / samples.length,
  );
  const meanDistanceToMode = samples.reduce(
    (sum, point) => sum + Math.hypot(point[0] - mode[0], point[1] - mode[1]),
    0,
  ) / samples.length;
  // Fraction landing within 2 component std of the conditional mode centre:
  // a plain "did it follow the prompt" rate for this toy.
  const nearMode = samples.filter(
    (point) => Math.hypot(point[0] - mode[0], point[1] - mode[1]) <= 2 * COMPONENT_STD,
  ).length / samples.length;
  return { centroid, spread, meanDistanceToMode, nearMode };
}

// Guidance rescale (Lin et al. 2024, simplified): shrink the guided eps
// toward the conditional eps so its std matches the conditional std,
// blended by phi in [0, 1]. phi = 0 is plain CFG.
export function guidanceRescale(epsGuided, epsCond, phi) {
  if (!(phi >= 0 && phi <= 1)) throw new RangeError('phi must be in [0, 1]');
  const std = (values) => {
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
  };
  const stdGuided = std(epsGuided);
  const stdCond = std(epsCond);
  if (stdGuided === 0) return [...epsGuided];
  const factor = phi * (stdCond / stdGuided) + (1 - phi);
  return epsGuided.map((value) => value * factor);
}

// Training with condition dropout: each example keeps its condition with
// probability 1 - pDrop and uses the null token otherwise, so one network
// learns both predictions. Expected counts for a dataset of size n.
export function dropoutCounts(n, pDrop) {
  if (!Number.isInteger(n) || n <= 0) throw new RangeError('n must be a positive integer');
  if (!(pDrop >= 0 && pDrop <= 1)) throw new RangeError('pDrop must be in [0, 1]');
  return { conditional: n * (1 - pDrop), unconditional: n * pDrop };
}

// Sampling cost: CFG needs both predictions every step. They can be batched
// into one forward pass of batch size 2, but the compute is still ~2x.
export function samplingCost({ steps, guidance = true } = {}) {
  if (!Number.isInteger(steps) || steps <= 0) throw new RangeError('steps must be a positive integer');
  return { nfe: steps * (guidance ? 2 : 1), batchedPasses: steps, batchSize: guidance ? 2 : 1 };
}
