// SD3 system accounting from published dimensions (Esser et al. 2024,
// arXiv:2403.03206; SD3 Medium diffusers config), plus an exact
// rectified-flow toy whose marginal velocity field is closed form.

export const SD3_MEDIUM = {
  layers: 24,
  heads: 24,
  headDim: 64,
  width: 1536, // heads * headDim
  patch: 2, // latent patch side
  latentChannels: 16,
  vaeDownsample: 8,
  jointDim: 4096, // text sequence feature width before projection
  pooledDim: 2048, // 768 (CLIP-L) + 1280 (OpenCLIP bigG)
  clipTokens: 77,
  t5Tokens: 256,
  reportedParams: 2.0e9, // MMDiT only, as reported
  t5Params: 4.7e9, // T5-v1.1-XXL encoder, paper Table 7
  shift: 3.0, // FlowMatchEulerDiscreteScheduler shift for the 2B model
};

export function latentShape(side, channels = SD3_MEDIUM.latentChannels) {
  const latentSide = side / SD3_MEDIUM.vaeDownsample;
  return {
    latentSide,
    channels,
    numbers: latentSide * latentSide * channels,
    pixelValues: side * side * 3,
    imageTokens: (latentSide / SD3_MEDIUM.patch) ** 2,
  };
}

export function textTokens({ useT5 = true, t5Tokens = SD3_MEDIUM.t5Tokens } = {}) {
  return SD3_MEDIUM.clipTokens + (useT5 ? t5Tokens : 0);
}

// Parameter estimate from the block structure: two streams, each with
// QKV+output projections (4d^2), a 4x MLP (8d^2) and an AdaLN modulation
// linear (d -> 6d). Embeddings and projections in/out are added once.
export function mmditParams(config = SD3_MEDIUM) {
  const d = config.width;
  const perStream = 4 * d * d + 8 * d * d + 6 * d * d;
  const blocks = config.layers * 2 * perStream;
  const patchEmbed = config.patch ** 2 * config.latentChannels * d;
  const captionProj = config.jointDim * d;
  const pooledProj = config.pooledDim * d;
  const outProj = d * config.patch ** 2 * config.latentChannels;
  return { blocks, patchEmbed, captionProj, pooledProj, outProj, total: blocks + patchEmbed + captionProj + pooledProj + outProj };
}

// MACs for one MMDiT forward. Linears act per token within its own stream
// (12d^2 per token: QKV+out and MLP; modulation is per-sample, negligible).
// The attention core mixes the whole joint sequence: 2 N^2 d.
export function forwardMacs({ side = 1024, useT5 = true, config = SD3_MEDIUM } = {}) {
  const { imageTokens } = latentShape(side, config.latentChannels);
  const text = textTokens({ useT5 });
  const tokens = imageTokens + text;
  const d = config.width;
  const linearPerBlock = tokens * 12 * d * d;
  const corePerBlock = 2 * tokens * tokens * d;
  const perBlock = linearPerBlock + corePerBlock;
  return {
    imageTokens,
    textTokens: text,
    tokens,
    linearPerBlock,
    corePerBlock,
    coreShare: corePerBlock / perBlock,
    total: perBlock * config.layers,
  };
}

export function samplingMacs({ side = 1024, steps = 28, guidance = true, useT5 = true } = {}) {
  const forward = forwardMacs({ side, useT5 });
  const forwards = steps * (guidance ? 2 : 1); // CFG evaluates cond + uncond
  return { ...forward, forwards, total: forward.total * forwards };
}

// --- Rectified flow toy -------------------------------------------------
// Data x1 is a 1-D Gaussian mixture; noise x0 ~ N(0,1), independent coupling.
// Path z_t = (1-t) x1 + t x0, so t=0 is data, t=1 is noise (paper convention).
// Conditional velocity target is x0 - x1. The marginal velocity
// v(z,t) = E[x0 - x1 | z_t = z] is closed form: given component k,
// (x1, z_t) is jointly Gaussian, so posterior means are linear in z.

export const MIXTURE = [
  { weight: 0.45, mean: -1.6, sd: 0.35 },
  { weight: 0.35, mean: 0.4, sd: 0.25 },
  { weight: 0.2, mean: 1.9, sd: 0.5 },
];

const gaussPdf = (x, mean, sd) => Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));

export function mixturePdf(x, mixture = MIXTURE) {
  return mixture.reduce((sum, c) => sum + c.weight * gaussPdf(x, c.mean, c.sd), 0);
}

// Posterior over components and E[x1|z,t], E[x0|z,t] under the straight path.
export function posteriorMeans(z, t, mixture = MIXTURE) {
  const parts = mixture.map((c) => {
    const varZ = (1 - t) ** 2 * c.sd ** 2 + t ** 2;
    const meanZ = (1 - t) * c.mean;
    const density = c.weight * gaussPdf(z, meanZ, Math.sqrt(varZ));
    // Cov(x1, z) = (1-t) sd^2 ; Cov(x0, z) = t
    const eX1 = c.mean + (((1 - t) * c.sd ** 2) / varZ) * (z - meanZ);
    const eX0 = (t / varZ) * (z - meanZ);
    return { density, eX1, eX0 };
  });
  const total = parts.reduce((s, p) => s + p.density, 0);
  return {
    eX1: parts.reduce((s, p) => s + (p.density / total) * p.eX1, 0),
    eX0: parts.reduce((s, p) => s + (p.density / total) * p.eX0, 0),
    density: total,
  };
}

export function marginalVelocity(z, t, mixture = MIXTURE) {
  const { eX1, eX0 } = posteriorMeans(z, t, mixture);
  return eX0 - eX1;
}

// Integrate dz/dt = v(z,t) from t=1 (noise) to t=0 (data) with Euler steps.
export function integrateFlow(zStart, steps, mixture = MIXTURE) {
  let z = zStart;
  const path = [z];
  for (let i = 0; i < steps; i += 1) {
    const t = 1 - i / steps;
    z -= marginalVelocity(z, t, mixture) / steps;
    path.push(z);
  }
  return { end: z, path };
}

// Deterministic noise quantiles (no RNG): midpoint quantiles of N(0,1)
// via a rational inverse-CDF approximation (Acklam).
export function normalQuantile(p) {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285984469534e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pLow) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export function noiseQuantiles(n) {
  return Array.from({ length: n }, (_, i) => normalQuantile((i + 0.5) / n));
}

// Endpoint quality: 1-D Wasserstein-1 between transported samples and a
// large reference sample of the true mixture (quantile-matched, same n).
export function transportError(steps, n = 400, mixture = MIXTURE) {
  const ends = noiseQuantiles(n).map((z) => integrateFlow(z, steps, mixture).end).sort((a, b) => a - b);
  // Reference quantiles of the mixture by bisection on its CDF (numeric).
  const cdf = (x) => {
    let sum = 0;
    const lo = -8;
    const slices = 1600;
    const h = (x - lo) / slices;
    for (let i = 0; i < slices; i += 1) sum += mixturePdf(lo + (i + 0.5) * h, mixture) * h;
    return sum;
  };
  let w1 = 0;
  for (let i = 0; i < n; i += 1) {
    const p = (i + 0.5) / n;
    let lo = -6;
    let hi = 6;
    for (let it = 0; it < 40; it += 1) {
      const mid = (lo + hi) / 2;
      if (cdf(mid) < p) lo = mid; else hi = mid;
    }
    w1 += Math.abs(ends[i] - (lo + hi) / 2) / n;
  }
  return w1;
}

// Curvature of a marginal trajectory: max deviation from its chord,
// relative to chord length. Straight conditional paths still bend after
// marginalising over the coupling — this measures how much.
export function trajectoryBend(zStart, steps = 200, mixture = MIXTURE) {
  const { path } = integrateFlow(zStart, steps, mixture);
  // Embed in (t, z): chord from (1, zStart) to (0, end).
  const end = path[path.length - 1];
  let maxDev = 0;
  path.forEach((z, i) => {
    const t = 1 - i / steps;
    const chord = end + (zStart - end) * t;
    maxDev = Math.max(maxDev, Math.abs(z - chord));
  });
  return { bend: maxDev, end, chordLength: Math.abs(zStart - end) };
}

// --- Timestep sampling ---------------------------------------------------
// Logit-normal density on t in (0,1): pi(t) = N(logit t; m, s) / (s t (1-t)).
export function logitNormalPdf(t, m = 0, s = 1) {
  if (t <= 0 || t >= 1) return 0;
  const logit = Math.log(t / (1 - t));
  return Math.exp(-0.5 * ((logit - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI) * t * (1 - t));
}

export function logitNormalMass(lo, hi, m = 0, s = 1) {
  // P(lo < t < hi) = Phi((logit hi - m)/s) - Phi((logit lo - m)/s)
  const phi = (x) => 0.5 * (1 + erf(x / Math.sqrt(2)));
  return phi((Math.log(hi / (1 - hi)) - m) / s) - phi((Math.log(lo / (1 - lo)) - m) / s);
}

function erf(x) {
  const sign = Math.sign(x);
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

// Resolution shift (paper Sec. 5 / scheduler): t' = alpha t / (1 + (alpha-1) t)
// pushes a uniform grid toward t=1 (noise) for alpha > 1.
export function shiftedTimestep(t, alpha = SD3_MEDIUM.shift) {
  return (alpha * t) / (1 + (alpha - 1) * t);
}

// Showpiece plan: constants the plate is allowed to claim, from shipped YAML.
export function planSd3(config) {
  const side = config.side ?? 1024;
  const steps = config.sampleSteps ?? 28;
  const latent = latentShape(side);
  const sampling = samplingMacs({ side, steps });
  return {
    side,
    steps,
    imageTokens: latent.imageTokens,
    textTokens: sampling.textTokens,
    latentNumbers: latent.numbers,
    pixelValues: latent.pixelValues,
    compression: latent.pixelValues / latent.numbers,
    forwards: sampling.forwards,
    totalMacs: sampling.total,
    coreShare: sampling.coreShare,
  };
}
