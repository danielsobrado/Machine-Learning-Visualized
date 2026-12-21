// UNet vs DiT cost model. Conventions, stated on the page:
// - 1 MAC = one multiply-accumulate; FLOPs = 2 x MACs. Many papers report
//   MACs and call them FLOPs, so comparisons must check the convention.
// - Biases, norms and softmax elementwise work are ignored (small next to
//   the matmuls at these sizes).
// - DiT block: attention QKV+out = 4d^2 params, MLP (4x) = 8d^2,
//   adaLN-Zero modulation MLP (condition -> 6d) = 6d^2. Total 18d^2.
//   MACs per block: tokenwise 12*N*d^2 (QKV, out, MLP), pairwise attention
//   2*N^2*d (QK^T and attention-times-V). adaLN runs once per sample on the
//   condition vector, so its MACs are negligible per token.
// - UNet ladder is a toy config, not a specific checkpoint: channels double
//   per level (capped), 3x3 convs, decoder first conv at each level takes
//   the concatenated skip (2C input channels).

export const DIT_CONFIGS = [
  { id: 'S', label: 'DiT-S', depth: 12, width: 384, heads: 6, paperParamsM: 33 },
  { id: 'B', label: 'DiT-B', depth: 12, width: 768, heads: 12, paperParamsM: 130 },
  { id: 'L', label: 'DiT-L', depth: 24, width: 1024, heads: 16, paperParamsM: 458 },
  { id: 'XL', label: 'DiT-XL', depth: 28, width: 1152, heads: 16, paperParamsM: 675 },
];

function positive(name, value) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
  return value;
}

export function ditTokens(latentSize, patchSize) {
  positive('latentSize', latentSize);
  positive('patchSize', patchSize);
  if (latentSize % patchSize !== 0) {
    throw new RangeError('patchSize must divide latentSize');
  }
  const grid = latentSize / patchSize;
  return { grid, tokens: grid * grid };
}

export function ditBlockCost({ tokens, width, mlpRatio = 4 }) {
  positive('tokens', tokens);
  positive('width', width);
  const d2 = width * width;
  const params = {
    attention: 4 * d2,
    mlp: 2 * mlpRatio * d2,
    adaLN: 6 * d2,
  };
  params.total = params.attention + params.mlp + params.adaLN;
  const macs = {
    tokenwise: (4 + 2 * mlpRatio) * tokens * d2,
    pairwise: 2 * tokens * tokens * width,
  };
  macs.total = macs.tokenwise + macs.pairwise;
  return { params, macs, flops: 2 * macs.total };
}

export function ditModelCost({ latentSize, patchSize, depth, width, heads, latentChannels = 4 }) {
  positive('depth', depth);
  positive('heads', heads);
  const { grid, tokens } = ditTokens(latentSize, patchSize);
  const block = ditBlockCost({ tokens, width });
  const patchEmbedParams = patchSize * patchSize * latentChannels * width;
  const positionParams = tokens * width;
  const params = depth * block.params.total + patchEmbedParams + positionParams;
  const macs = depth * block.macs.total + tokens * patchEmbedParams;
  return {
    grid,
    tokens,
    attentionPairsPerHead: tokens * tokens,
    // Materialised attention scores, fp16, all heads, one block. Flash
    // attention avoids storing this; it is the naive-implementation cost.
    attentionMatrixBytes: heads * tokens * tokens * 2,
    block,
    params,
    macs,
    flops: 2 * macs,
    pairwiseShare: block.macs.pairwise / block.macs.total,
  };
}

export function patchSweep({ latentSize, depth, width, heads, patches = [8, 4, 2, 1] }) {
  return patches
    .filter((patchSize) => latentSize % patchSize === 0)
    .map((patchSize) => ({
      patchSize,
      ...ditModelCost({ latentSize, patchSize, depth, width, heads }),
    }));
}

// Toy UNet ladder. Encoder: `blocksPerLevel` ResBlocks (two 3x3 convs each)
// per level, then downsample. Decoder mirrors it; the first conv of the
// first decoder block at each level sees skip+upsampled = 2C channels.
export function unetLadder({ latentSize, baseChannels = 128, levels = 4, blocksPerLevel = 2, channelCap = 8 }) {
  positive('latentSize', latentSize);
  positive('baseChannels', baseChannels);
  if (!Number.isInteger(levels) || levels < 1) throw new RangeError('levels must be a positive integer');
  const rows = [];
  for (let level = 0; level < levels; level += 1) {
    const size = latentSize / 2 ** level;
    if (!Number.isInteger(size) || size < 1) throw new RangeError('latentSize too small for levels');
    const channels = baseChannels * Math.min(2 ** level, channelCap);
    const positions = size * size;
    const convMac = (cin, cout) => 9 * positions * cin * cout;
    const encoderMacs = blocksPerLevel * 2 * convMac(channels, channels);
    // Decoder: first conv 2C->C, remaining convs C->C.
    const decoderMacs = convMac(2 * channels, channels)
      + (blocksPerLevel * 2 - 1) * convMac(channels, channels);
    rows.push({
      level,
      size,
      channels,
      activationElements: positions * channels,
      skipBytesFp16: positions * channels * 2,
      encoderMacs,
      decoderMacs,
      macs: encoderMacs + decoderMacs,
    });
  }
  const totals = rows.reduce(
    (acc, row) => ({
      macs: acc.macs + row.macs,
      skipBytesFp16: acc.skipBytesFp16 + row.skipBytesFp16,
      activationElements: acc.activationElements + row.activationElements,
    }),
    { macs: 0, skipBytesFp16: 0, activationElements: 0 },
  );
  return { rows, totals };
}

// Receptive field of a conv stack: r grows by (k-1)*jump per layer, jump
// multiplies by each stride. layers: [{kernel, stride}].
export function receptiveField(layers) {
  let field = 1;
  let jump = 1;
  for (const { kernel, stride = 1 } of layers) {
    positive('kernel', kernel);
    positive('stride', stride);
    field += (kernel - 1) * jump;
    jump *= stride;
  }
  return { field, jump };
}

// UNet encoder receptive field at the bottleneck: per level, two 3x3 convs
// per block, then a stride-2 downsample (except after the last level).
export function unetBottleneckField({ levels = 4, blocksPerLevel = 2 }) {
  const layers = [];
  for (let level = 0; level < levels; level += 1) {
    for (let i = 0; i < blocksPerLevel * 2; i += 1) layers.push({ kernel: 3, stride: 1 });
    if (level < levels - 1) layers.push({ kernel: 3, stride: 2 });
  }
  return receptiveField(layers);
}

// adaLN-Zero: x + alpha * sublayer(modulate(norm(x))). alpha starts at 0,
// so every block is the identity at init regardless of the sublayer output.
export function adaLNZeroResidual(x, sublayerOut, alpha) {
  return x.map((value, i) => value + alpha * sublayerOut[i]);
}

export function formatCount(value) {
  if (!Number.isFinite(value)) return '∞';
  if (value >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}G`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return `${Math.round(value)}`;
}
