import {
  DEFAULT_SCENARIO,
  HARDWARE_PROFILES,
  MODEL,
  WEIGHT_FORMATS,
} from './inferenceConfig.js';

const BYTES_PER_GIB = 1024 ** 3;

// Group-quantized weights pay for their scales: one fp16 scale per 128
// weights adds 0.125 bits per weight, so "int4" is 4.125 effective bits.
export const QUANT_GROUP_SIZE = 128;
export const SPECULATIVE_DRAFT_LENGTH = 4;

function hardwareById(id) {
  const hardware = HARDWARE_PROFILES.find((profile) => profile.id === id);
  if (!hardware) throw new Error(`unknown hardware profile: ${id}`);
  return hardware;
}

function weightFormat(bits) {
  const format = WEIGHT_FORMATS.find((candidate) => candidate.bits === bits);
  if (!format) throw new Error(`unknown weight format: ${bits} bits`);
  return format;
}

function validateScenario(scenario) {
  for (const key of ['context', 'batch']) {
    if (!Number.isInteger(scenario[key]) || scenario[key] <= 0) {
      throw new Error(`${key} must be a positive integer`);
    }
  }
  if (![16, 8, 4].includes(scenario.kvBits)) {
    throw new Error(`unknown KV format: ${scenario.kvBits} bits`);
  }
  if (!Number.isFinite(scenario.speculativeAcceptance)
    || scenario.speculativeAcceptance < 0 || scenario.speculativeAcceptance > 100) {
    throw new Error('speculativeAcceptance must be a percentage in [0, 100]');
  }
}

export function effectiveWeightBits(bits) {
  return bits >= 16 ? bits : bits + 16 / QUANT_GROUP_SIZE;
}

export function weightMemoryGiB(bits, model = MODEL) {
  return (model.parameters * effectiveWeightBits(bits) / 8) / BYTES_PER_GIB;
}

export function kvMemoryGiB({ context, batch, kvBits }, model = MODEL) {
  const bytesPerElement = kvBits / 8;
  const elementsPerToken = model.layers * model.kvHeads * model.headDim * 2;
  return (elementsPerToken * context * batch * bytesPerElement) / BYTES_PER_GIB;
}

// Expected tokens per verification pass at the stated draft length.
// Draft-model cost is excluded, so this is a ceiling, not a speedup.
export function speculativeExpectedTokens(acceptance, draftLength = SPECULATIVE_DRAFT_LENGTH) {
  if (acceptance === 1) return draftLength + 1;
  return (1 - acceptance ** (draftLength + 1)) / (1 - acceptance);
}

export function performanceEstimate(scenario = DEFAULT_SCENARIO) {
  validateScenario(scenario);
  const hardware = hardwareById(scenario.hardwareId);
  const format = weightFormat(scenario.weightBits);
  const weightsGiB = weightMemoryGiB(scenario.weightBits);
  const kvGiB = kvMemoryGiB(scenario);
  const workspaceGiB = MODEL.workspaceGiB + weightsGiB * 0.06;
  const totalGiB = weightsGiB + kvGiB + workspaceGiB;
  const fits = totalGiB <= hardware.vramGiB;

  // One decode step reads every weight once and the whole KV cache of
  // every active sequence. Both bounds below are roofline ceilings:
  // real kernels, schedulers and dequantization only move them down.
  const weightBytes = weightsGiB * BYTES_PER_GIB;
  const bytesPerDecodeStep = weightBytes + kvGiB * BYTES_PER_GIB;
  const bandwidthStepsPerSecond = hardware.bandwidthGBs * 1e9 / bytesPerDecodeStep;
  const bandwidthBoundTokens = bandwidthStepsPerSecond * scenario.batch;

  const operationsPerToken = MODEL.parameters * 2;
  const computeBoundTokens = hardware.peakTflops * 1e12 / operationsPerToken;

  const baseAggregateTokens = Math.min(bandwidthBoundTokens, computeBoundTokens);
  const speculativeMultiplier = speculativeExpectedTokens(scenario.speculativeAcceptance / 100);
  const aggregateTokensPerSecond = fits ? baseAggregateTokens * speculativeMultiplier : 0;
  const perRequestTokensPerSecond = aggregateTokensPerSecond / Math.max(1, scenario.batch);
  const decodeMsPerToken = perRequestTokensPerSecond > 0 ? 1000 / perRequestTokensPerSecond : Infinity;

  // Linear term only: attention's quadratic term and queueing are
  // excluded, so TTFT here is a floor. Prefill utilization is a stated
  // teaching assumption in the hardware profile, not a measurement.
  const prefillOps = MODEL.parameters * 2 * scenario.context;
  const prefillSeconds = prefillOps
    / (hardware.peakTflops * 1e12 * hardware.prefillUtilization);
  const ttftMs = fits ? prefillSeconds * 1000 : Infinity;

  return {
    hardware,
    format,
    weightsGiB,
    kvGiB,
    workspaceGiB,
    totalGiB,
    fitMarginGiB: hardware.vramGiB - totalGiB,
    fits,
    aggregateTokensPerSecond,
    perRequestTokensPerSecond,
    decodeMsPerToken,
    ttftMs,
    bottleneck: bandwidthBoundTokens <= computeBoundTokens ? 'memory bandwidth' : 'compute',
    bandwidthBoundTokens,
    computeBoundTokens,
    speculativeMultiplier,
  };
}

export function compareWeightFormats(scenario = DEFAULT_SCENARIO) {
  return WEIGHT_FORMATS.map((format) => ({
    bits: format.bits,
    label: format.label,
    estimate: performanceEstimate({ ...scenario, weightBits: format.bits }),
  }));
}

function dominates(left, right) {
  return left.estimate.aggregateTokensPerSecond >= right.estimate.aggregateTokensPerSecond
    && left.estimate.perRequestTokensPerSecond >= right.estimate.perRequestTokensPerSecond
    && left.estimate.totalGiB <= right.estimate.totalGiB
    && (
      left.estimate.aggregateTokensPerSecond > right.estimate.aggregateTokensPerSecond
      || left.estimate.perRequestTokensPerSecond > right.estimate.perRequestTokensPerSecond
      || left.estimate.totalGiB < right.estimate.totalGiB
    );
}

export function paretoCandidates(scenario = DEFAULT_SCENARIO) {
  const candidates = [];
  for (const format of WEIGHT_FORMATS) {
    for (const batch of [1, 2, 4, 8, 16]) {
      const candidateScenario = { ...scenario, weightBits: format.bits, batch };
      const estimate = performanceEstimate(candidateScenario);
      if (estimate.fits) {
        candidates.push({
          id: `${format.label}-b${batch}`,
          label: `${format.label} · batch ${batch}`,
          scenario: candidateScenario,
          estimate,
        });
      }
    }
  }

  return candidates.filter((candidate) => (
    !candidates.some((other) => other.id !== candidate.id && dominates(other, candidate))
  ));
}

export function buildInferenceLab(scenario = DEFAULT_SCENARIO) {
  return {
    scenario,
    selected: performanceEstimate(scenario),
    formats: compareWeightFormats(scenario),
    pareto: paretoCandidates(scenario),
  };
}
