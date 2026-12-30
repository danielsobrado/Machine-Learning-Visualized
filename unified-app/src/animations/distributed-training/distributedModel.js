// Exact accounting model for distributed training parallelism.
// No cluster is simulated: every number is closed-form arithmetic under
// stated assumptions, plus one seeded straggler Monte Carlo.
//
// Stated assumptions (disclosed on the page):
// - Mixed-precision Adam state is 16 bytes per parameter: bf16 weights 2,
//   bf16 gradients 2, fp32 master weights 4, Adam m and v 4 + 4.
//   Activations, fragmentation and transient all-gather buffers are
//   excluded, so every memory number is a floor, not a fit guarantee.
// - Ring all-reduce moves 2(N-1)/N x message bytes per GPU in 2(N-1)
//   latency steps. Communication is not overlapped with compute, so
//   step times are an upper bound and efficiencies a lower bound.
// - Compute is 6 * params * tokens FLOPs (forward + backward), the
//   scaling-laws convention. Peak is a stated per-GPU bf16 rate.
// - Tensor/pipeline sharding is idealised: every parameter shards
//   evenly, though embeddings and norms shard worse in practice.

export const BYTES_PER_PARAM = Object.freeze({
  weights: 2, // bf16
  gradients: 2, // bf16
  master: 4, // fp32 master weights
  adam: 8, // fp32 m + v
});
export const TOTAL_BYTES_PER_PARAM = 16;
export const GB = 1e9;

function checkPositive(name, value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}
function checkCount(name, value) {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a positive integer, got ${value}`);
  }
}

// Bytes of model state held per GPU under each strategy. `degree` is
// the size of the group the strategy shards (or replicates) across.
export function bytesPerParamPerGpu(strategy, degree) {
  checkCount('degree', degree);
  const { weights, gradients, master, adam } = BYTES_PER_PARAM;
  switch (strategy) {
    case 'data': // DDP: everything replicated
      return TOTAL_BYTES_PER_PARAM;
    case 'zero1': // shard optimizer state (master + Adam)
      return weights + gradients + (master + adam) / degree;
    case 'zero2': // shard optimizer state and gradients
      return weights + (gradients + master + adam) / degree;
    case 'zero3': // FSDP: shard everything
    case 'tensor': // idealised: weights, grads and optimizer all shard
    case 'pipeline': // idealised: layers split evenly across stages
      return TOTAL_BYTES_PER_PARAM / degree;
    default:
      throw new RangeError(`unknown strategy ${strategy}`);
  }
}

export function memoryPerGpuGB({ paramsB, strategy, degree }) {
  checkPositive('paramsB', paramsB);
  return (paramsB * 1e9 * bytesPerParamPerGpu(strategy, degree)) / GB;
}

// Smallest shard degree at which the model state alone fits the GPU.
export function minDegreeToFit({ paramsB, strategy, gpuGB = 80 }) {
  checkPositive('paramsB', paramsB);
  checkPositive('gpuGB', gpuGB);
  if (strategy === 'data') {
    return memoryPerGpuGB({ paramsB, strategy, degree: 1 }) <= gpuGB ? 1 : Infinity;
  }
  for (let degree = 1; degree <= 100000; degree += 1) {
    if (memoryPerGpuGB({ paramsB, strategy, degree }) <= gpuGB) return degree;
  }
  return Infinity;
}

// Ring all-reduce: bytes moved per GPU and latency steps.
export function allReduceBytes(messageBytes, gpus) {
  checkPositive('messageBytes', messageBytes);
  checkCount('gpus', gpus);
  if (gpus === 1) return 0;
  return (2 * (gpus - 1) / gpus) * messageBytes;
}

export function allReduceSeconds({ messageBytes, gpus, bandwidthGBs, latencyUs = 5 }) {
  checkPositive('bandwidthGBs', bandwidthGBs);
  if (gpus === 1) return 0;
  const transfer = allReduceBytes(messageBytes, gpus) / (bandwidthGBs * GB);
  const latency = 2 * (gpus - 1) * latencyUs * 1e-6;
  return transfer + latency;
}

// GPipe-style pipeline bubble fraction: idle slots over total slots.
export function pipelineBubble(stages, microbatches) {
  checkCount('stages', stages);
  checkCount('microbatches', microbatches);
  if (stages === 1) return 0;
  return (stages - 1) / (microbatches + stages - 1);
}

// Schedule grid for the showpiece: stage s works slots s..s+m-1 of
// m+p-1 (forward pass; the backward pass mirrors it).
export function pipelineSchedule(stages, microbatches) {
  checkCount('stages', stages);
  checkCount('microbatches', microbatches);
  const slots = microbatches + stages - 1;
  return Array.from({ length: stages }, (_, s) => ({
    stage: s,
    cells: Array.from({ length: slots }, (_, t) => {
      const micro = t - s;
      return micro >= 0 && micro < microbatches ? micro : -1;
    }),
  }));
}

// One synchronous data-parallel step: compute shrinks as 1/N at fixed
// global batch, gradient all-reduce bytes saturate at 2x message.
export function stepModel({
  paramsB, gpus, tokensPerStep, bandwidthGBs,
  peakTflops = 989, latencyUs = 5,
}) {
  checkPositive('paramsB', paramsB);
  checkCount('gpus', gpus);
  checkPositive('tokensPerStep', tokensPerStep);
  checkPositive('peakTflops', peakTflops);
  const flops = 6 * paramsB * 1e9 * tokensPerStep;
  const computeSeconds = flops / (gpus * peakTflops * 1e12);
  const gradientBytes = paramsB * 1e9 * BYTES_PER_PARAM.gradients;
  const commSeconds = allReduceSeconds({
    messageBytes: gradientBytes, gpus, bandwidthGBs, latencyUs,
  });
  const stepSeconds = computeSeconds + commSeconds;
  return {
    flops,
    computeSeconds,
    commSeconds,
    stepSeconds,
    efficiency: computeSeconds / stepSeconds,
    // MFU against stated peak; with no overlap assumed this equals
    // efficiency, which is exactly the disclosed simplification.
    mfu: flops / (stepSeconds * gpus * peakTflops * 1e12),
    tokensPerSecond: tokensPerStep / stepSeconds,
    allReduceGB: allReduceBytes(gradientBytes, gpus) / GB,
  };
}

// Tensor parallelism pays communication every layer, not once a step:
// 4 all-reduces per layer per microbatch (2 forward, 2 backward in
// Megatron-style f/g operators), each over tokens x hidden activations.
export function tensorParallelComm({
  layers, tokens, hidden, degree, bandwidthGBs, latencyUs = 5,
}) {
  checkCount('layers', layers);
  checkPositive('tokens', tokens);
  checkPositive('hidden', hidden);
  checkCount('degree', degree);
  const messageBytes = tokens * hidden * 2; // bf16 activations
  const allReduces = 4 * layers;
  const bytesPerGpu = allReduces * allReduceBytes(messageBytes, degree);
  const seconds = allReduces * allReduceSeconds({
    messageBytes, gpus: degree, bandwidthGBs, latencyUs,
  });
  return { allReduces, messageMB: messageBytes / 1e6, bytesPerGpuGB: bytesPerGpu / GB, seconds };
}

// Pipeline point-to-point: one activation tensor per boundary per
// microbatch, forward and backward. Small bytes, but the bubble idles.
export function pipelineCommGB({ stages, microbatches, tokensPerMicrobatch, hidden }) {
  checkCount('stages', stages);
  checkCount('microbatches', microbatches);
  checkPositive('tokensPerMicrobatch', tokensPerMicrobatch);
  checkPositive('hidden', hidden);
  if (stages === 1) return 0;
  const perBoundary = microbatches * tokensPerMicrobatch * hidden * 2 * 2; // fwd+bwd
  return perBoundary / GB;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Synchronous step time is the max over GPUs. Per-GPU times are
// lognormal with the stated sigma (mean normalised to 1), seeded.
export function straggler({ gpus, sigma = 0.1, seed = 7, reps = 400 }) {
  checkCount('gpus', gpus);
  checkPositive('sigma', sigma);
  checkCount('reps', reps);
  const random = mulberry32(seed);
  const normal = () => {
    const u = Math.max(random(), 1e-12);
    const v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  let maxSum = 0;
  for (let r = 0; r < reps; r += 1) {
    let max = 0;
    for (let g = 0; g < gpus; g += 1) {
      const t = Math.exp(sigma * normal() - (sigma * sigma) / 2);
      if (t > max) max = t;
    }
    maxSum += max;
  }
  const meanMax = maxSum / reps;
  return { meanMax, efficiency: 1 / meanMax };
}

// The design rule the practice build implements: replicate if it
// fits, shard optimizer state if that fits, else shard everything;
// if even that cannot fit, no data-parallel variant helps and the
// model itself must split (tensor/pipeline).
export function chooseParallelism({ paramsB, gpus, gpuGB = 80 }) {
  checkPositive('paramsB', paramsB);
  checkCount('gpus', gpus);
  checkPositive('gpuGB', gpuGB);
  if (memoryPerGpuGB({ paramsB, strategy: 'data', degree: gpus }) <= gpuGB) return 'data';
  if (memoryPerGpuGB({ paramsB, strategy: 'zero1', degree: gpus }) <= gpuGB) return 'zero1';
  if (memoryPerGpuGB({ paramsB, strategy: 'zero3', degree: gpus }) <= gpuGB) return 'zero3';
  return 'tensor-pipeline';
}

export const DEFAULTS = Object.freeze({
  paramsB: 70,
  gpus: 64,
  tokensPerStep: 1_000_000,
  bandwidthGBs: 50,
  peakTflops: 989,
  stages: 8,
  microbatches: 8,
  layers: 80,
  hidden: 8192,
  tokensPerMicrobatch: 4096,
});

export function evaluate(overrides = {}) {
  const cfg = { ...DEFAULTS, ...overrides };
  const strategies = ['data', 'zero1', 'zero2', 'zero3', 'tensor', 'pipeline'];
  const memory = Object.fromEntries(strategies.map((s) => [s, {
    gb: memoryPerGpuGB({ paramsB: cfg.paramsB, strategy: s, degree: cfg.gpus }),
    bytesPerParam: bytesPerParamPerGpu(s, cfg.gpus),
    minDegree: minDegreeToFit({ paramsB: cfg.paramsB, strategy: s }),
  }]));
  const step = stepModel(cfg);
  const stepNvlink = stepModel({ ...cfg, bandwidthGBs: 450 });
  // Strong scaling: same global batch, 8x the GPUs.
  const strong8 = stepModel({ ...cfg, gpus: cfg.gpus * 8 });
  // Weak scaling: batch grows with GPUs, compute per GPU constant.
  const weak8 = stepModel({
    ...cfg, gpus: cfg.gpus * 8, tokensPerStep: cfg.tokensPerStep * 8,
  });
  const bubble = pipelineBubble(cfg.stages, cfg.microbatches);
  const bubbleMany = pipelineBubble(cfg.stages, cfg.microbatches * 8);
  const tp = tensorParallelComm({
    layers: cfg.layers,
    tokens: cfg.tokensPerMicrobatch,
    hidden: cfg.hidden,
    degree: 8,
    bandwidthGBs: 450,
  });
  const tpSlow = tensorParallelComm({
    layers: cfg.layers,
    tokens: cfg.tokensPerMicrobatch,
    hidden: cfg.hidden,
    degree: 8,
    bandwidthGBs: cfg.bandwidthGBs,
  });
  const stragglerSmall = straggler({ gpus: 8 });
  const stragglerLarge = straggler({ gpus: 1024 });
  return {
    cfg, memory, step, stepNvlink, strong8, weak8,
    bubble, bubbleMany, tp, tpSlow, stragglerSmall, stragglerLarge,
    choice: chooseParallelism({ paramsB: cfg.paramsB, gpus: cfg.gpus }),
  };
}
