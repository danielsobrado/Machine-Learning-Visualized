import { MODEL } from './inferenceConfig.js';

// Exact closed forms for the compression audit plate. Every number is a
// ceiling, a storage identity or an error identity under its stated
// convention — none is a measured benchmark.

function requirePositive(name, value) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be positive`);
}

function requireFraction(name, value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${name} must be in [0, 1]`);
}

// Symmetric uniform quantizer, weights uniform on [-a, a], scale set by the
// largest magnitude in the group. RMS rounding error is scale/sqrt(12);
// weight RMS is a/sqrt(3), so the ratio is exactly 1/(2^bits - 1). An
// outlier `outlierFactor` times the typical range multiplies the scale —
// and therefore every typical weight's error — by the same factor.
export function quantizationRmsRelative(bits, outlierFactor = 1) {
  requirePositive('bits', bits);
  requirePositive('outlierFactor', outlierFactor);
  return outlierFactor / (2 ** bits - 1);
}

// Group scales are not free: one fp16 scale per group of `groupSize`
// weights adds 16/groupSize bits to every weight.
export function effectiveBits(bits, groupSize = 128, scaleBits = 16) {
  requirePositive('bits', bits);
  requirePositive('groupSize', groupSize);
  return bits + scaleBits / groupSize;
}

export function weightBytes({ parameters = MODEL.parameters, bits, groupSize = 128 }) {
  const storedBits = bits >= 16 ? bits : effectiveBits(bits, groupSize);
  return parameters * storedBits / 8;
}

export function kvBytesPerToken(kvBits, model = MODEL) {
  requirePositive('kvBits', kvBits);
  return model.layers * model.kvHeads * model.headDim * 2 * kvBits / 8;
}

// Token-slots (batch x context) at which resident KV equals resident weights.
export function kvCrossoverTokenSlots({ weightBits, kvBits, parameters = MODEL.parameters }) {
  return weightBytes({ parameters, bits: weightBits }) / kvBytesPerToken(kvBits);
}

// Bytes that must be read from HBM for one decode step: all weights once,
// plus the whole KV cache of every active sequence (attention reads it).
export function decodeStepBytes({ batch, context, weightBits, kvBits }) {
  requirePositive('batch', batch);
  requirePositive('context', context);
  const weights = weightBytes({ bits: weightBits });
  const kv = kvBytesPerToken(kvBits) * batch * context;
  return { weights, kv, total: weights + kv, kvShare: kv / (weights + kv) };
}

// Roofline ridge for decode: arithmetic intensity is 2*batch/bytesPerParam
// FLOP per byte read (weights only). Decode is bandwidth-bound below the
// batch where intensity reaches peak/bandwidth.
export function ridgeBatch({ peakTflops, bandwidthGBs, weightBits }) {
  requirePositive('peakTflops', peakTflops);
  requirePositive('bandwidthGBs', bandwidthGBs);
  const machineBalance = peakTflops * 1e12 / (bandwidthGBs * 1e9); // FLOP/byte
  const bytesPerParam = (weightBits >= 16 ? weightBits : effectiveBits(weightBits)) / 8;
  return machineBalance * bytesPerParam / 2;
}

// Unstructured sparsity in CSR-like storage: each survivor pays for its
// value plus an index. Ratio to dense storage of the same value size.
export function sparseStorageRatio(sparsity, valueBytes = 1, indexBytes = 2) {
  requireFraction('sparsity', sparsity);
  requirePositive('valueBytes', valueBytes);
  requirePositive('indexBytes', indexBytes);
  return (1 - sparsity) * (valueBytes + indexBytes) / valueBytes;
}

export function sparseBreakEvenSparsity(valueBytes = 1, indexBytes = 2) {
  requirePositive('valueBytes', valueBytes);
  requirePositive('indexBytes', indexBytes);
  return 1 - valueBytes / (valueBytes + indexBytes);
}

// Removing a fraction f of channels shrinks both dimensions of internal
// matrices, so parameters and FLOPs scale by (1-f)^2, not (1-f).
export function structuredChannelRatio(removedFraction) {
  requireFraction('removedFraction', removedFraction);
  return (1 - removedFraction) ** 2;
}

export function amdahlSpeedup(fraction, speedup) {
  requireFraction('fraction', fraction);
  requirePositive('speedup', speedup);
  return 1 / (1 - fraction + fraction / speedup);
}

// Expected tokens accepted per target-model verification pass when each
// drafted token is accepted independently with probability `acceptance`
// and the draft length is `draftLength` (the +1 is the bonus token).
// Acceptance alone does not determine speedup: draft cost is excluded.
export function speculativeExpectedTokens(acceptance, draftLength = 4) {
  requireFraction('acceptance', acceptance);
  requirePositive('draftLength', draftLength);
  if (acceptance === 1) return draftLength + 1;
  return (1 - acceptance ** (draftLength + 1)) / (1 - acceptance);
}

// Distillation pays a one-off training bill to buy a per-token saving.
// Teacher forward is 2 FLOP/param/token, student training 6; serving
// saving is 2 FLOP/param/token on the parameter difference.
export function distillationBreakEven({
  teacherParams,
  studentParams,
  servingTeacherParams = teacherParams,
  trainTokens,
}) {
  requirePositive('teacherParams', teacherParams);
  requirePositive('studentParams', studentParams);
  requirePositive('trainTokens', trainTokens);
  const trainingFlops = (2 * teacherParams + 6 * studentParams) * trainTokens;
  const savingPerToken = 2 * (servingTeacherParams - studentParams);
  if (savingPerToken <= 0) {
    return { trainingFlops, savingPerToken, breakEvenTokens: null };
  }
  return { trainingFlops, savingPerToken, breakEvenTokens: trainingFlops / savingPerToken };
}

// Information in a soft label: entropy in bits. A hard label carries none
// of the teacher's relative ranking of the wrong answers.
export function softLabelEntropyBits(probabilities) {
  const total = probabilities.reduce((sum, p) => sum + p, 0);
  if (Math.abs(total - 1) > 1e-9 || probabilities.some((p) => p < 0)) {
    throw new Error('probabilities must be non-negative and sum to 1');
  }
  return probabilities.reduce((sum, p) => (p === 0 ? sum : sum - p * Math.log2(p)), 0);
}
