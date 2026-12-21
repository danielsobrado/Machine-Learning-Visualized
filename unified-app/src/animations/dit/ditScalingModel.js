// DiT scaling numbers, computed rather than copied.
//
// Convention (same as the UNet vs DiT page): 1 MAC is one
// multiply-accumulate and strict FLOPs = 2 x MACs. The DiT paper reports
// numbers close to our MAC counts and calls them "Gflops", i.e. it uses the
// 1 MAC = 1 FLOP convention. To avoid mixing the two, this page labels the
// computed value G MACs and shows strict GFLOPs (= 2 x MACs) alongside.
//
// Setup for every row: 256x256 image -> 32x32 latent (VAE factor 8),
// patch size 2 -> 16x16 = 256 tokens, latent channels 4.
// Per block: tokenwise MACs 12*N*d^2 (QKV + output projection + 4x MLP),
// pairwise attention MACs 2*N^2*d (QK^T and attention-times-V).
// Params per block 18*d^2 (4d^2 attention + 8d^2 MLP + 6d^2 adaLN-Zero
// modulation). Biases, norms, softmax and the final layer are ignored;
// patch embedding is included in both params and MACs.

export const DIT_TOKENS = 256; // (32 / 2)^2
export const DIT_LATENT_SIZE = 32;
export const DIT_PATCH_SIZE = 2;
export const DIT_LATENT_CHANNELS = 4;

export const DIT_SCALING_MODELS = [
  { id: 'S/2', depth: 12, width: 384, heads: 6, paperParamsM: 33, fid: 68.4 },
  { id: 'B/2', depth: 12, width: 768, heads: 12, paperParamsM: 130, fid: 43.5 },
  { id: 'L/2', depth: 24, width: 1024, heads: 16, paperParamsM: 458, fid: 23.3 },
  { id: 'XL/2', depth: 28, width: 1152, heads: 16, paperParamsM: 675, fid: 9.62 },
];

function positive(name, value) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
  return value;
}

export function ditForwardCost({ depth, width, tokens = DIT_TOKENS, patchSize = DIT_PATCH_SIZE, latentChannels = DIT_LATENT_CHANNELS }) {
  positive('depth', depth);
  positive('width', width);
  positive('tokens', tokens);
  const d2 = width * width;
  const tokenwiseMacs = depth * 12 * tokens * d2;
  const pairwiseMacs = depth * 2 * tokens * tokens * width;
  const patchEmbedParams = patchSize * patchSize * latentChannels * width;
  const patchEmbedMacs = tokens * patchEmbedParams;
  const macs = tokenwiseMacs + pairwiseMacs + patchEmbedMacs;
  const params = depth * 18 * d2 + patchEmbedParams + tokens * width;
  return {
    tokens,
    tokenwiseMacs,
    pairwiseMacs,
    patchEmbedMacs,
    macs,
    gMacs: macs / 1e9,
    gFlops: (2 * macs) / 1e9,
    params,
    paramsM: params / 1e6,
    pairwiseShare: pairwiseMacs / macs,
  };
}

export function scalingRows(models = DIT_SCALING_MODELS) {
  return models.map((model) => ({ ...model, ...ditForwardCost(model) }));
}

// Step-to-step ratios between consecutive models: how much more compute
// each step costs and by what factor FID falls. The table itself refutes
// "doubling compute halves FID": the compute steps are x3.8, x3.5, x1.5
// while FID falls by x1.6, x1.9, x2.4.
export function scalingSteps(rows = scalingRows()) {
  const steps = [];
  for (let i = 1; i < rows.length; i += 1) {
    steps.push({
      from: rows[i - 1].id,
      to: rows[i].id,
      computeRatio: rows[i].macs / rows[i - 1].macs,
      fidRatio: rows[i - 1].fid / rows[i].fid,
    });
  }
  return steps;
}

// Log-scale chart position in [0, 1] for a value between min and max.
export function logPosition(value, min, max) {
  positive('value', value);
  positive('min', min);
  positive('max', max);
  if (max <= min) throw new RangeError('max must exceed min');
  const position = (Math.log(value) - Math.log(min)) / (Math.log(max) - Math.log(min));
  return Math.min(1, Math.max(0, position));
}

// Chart domain: pad the data range on the log axis so points are not
// glued to the edges. Ticks are the round powers/multiples inside it.
export function logDomain(values, padFactor = 1.6) {
  if (!values.length) throw new RangeError('values must not be empty');
  const min = Math.min(...values) / padFactor;
  const max = Math.max(...values) * padFactor;
  const ticks = [];
  for (let power = Math.floor(Math.log10(min)); 10 ** power <= max; power += 1) {
    for (const multiple of [1, 2, 5]) {
      const tick = multiple * 10 ** power;
      if (tick >= min && tick <= max) ticks.push(tick);
    }
  }
  return { min, max, ticks };
}

export function formatGMACs(gMacs) {
  return gMacs >= 100 ? gMacs.toFixed(0) : gMacs.toFixed(1);
}
