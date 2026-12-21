export const MODEL_PRESETS = [
  { id: 'gqa-8b', label: '8B-style GQA', paramsB: 8, layers: 32, kvHeads: 8, headDim: 128, bytesPerElement: 2 },
  { id: 'mha-8b', label: '8B-style MHA', paramsB: 8, layers: 32, kvHeads: 32, headDim: 128, bytesPerElement: 2 },
  { id: 'gqa-70b', label: '70B-style GQA', paramsB: 70, layers: 80, kvHeads: 8, headDim: 128, bytesPerElement: 2 },
];

// Weight precision presets. KV elements stay at the model preset's
// bytesPerElement (FP16) unless the KV precision control changes them:
// weight-only quantization is the common deployment, so the two are separate.
export const QUANT_PRESETS = [
  { id: 'fp16', label: 'FP16 weights', weightBytes: 2 },
  { id: 'int8', label: 'INT8 weights', weightBytes: 1 },
  { id: 'int4', label: 'INT4 weights', weightBytes: 0.5 },
];

export const SERVING_REQUESTS = [
  { id: 'R1', arrival: 0, promptTokens: 1200, outputTokens: 6, sharedPrefixTokens: 800 },
  { id: 'R2', arrival: 0, promptTokens: 1400, outputTokens: 2, sharedPrefixTokens: 800 },
  { id: 'R3', arrival: 0, promptTokens: 900, outputTokens: 9, sharedPrefixTokens: 800 },
  { id: 'R4', arrival: 2, promptTokens: 1800, outputTokens: 4, sharedPrefixTokens: 800 },
  { id: 'R5', arrival: 3, promptTokens: 1100, outputTokens: 7, sharedPrefixTokens: 800 },
  { id: 'R6', arrival: 5, promptTokens: 1000, outputTokens: 3, sharedPrefixTokens: 800 },
];

export const SERVING_DEFAULTS = {
  modelId: 'gqa-8b',
  quantId: 'fp16',
  kvBytesPerElement: 2,
  blockSize: 16,
  maxSequenceTokens: 4096,
  maxBatchSize: 3,
  speculativeDraftLength: 6,
  speculativeAcceptance: 0.75,
  draftCostRatio: 0.1,
  // Editable hardware assumptions, not a claim about a specific GPU.
  // Peak FLOPS is the effective peak at the chosen precision.
  peakTflops: 900,
  bandwidthGBs: 3000,
  hbmGB: 80,
  batch: 32,
  contextTokens: 4096,
  promptTokens: 4096,
  arrivalRate: 2,
  queueBatch: 32,
  chunkTokens: 512,
  ttftSloSeconds: 1,
  tpotSloMs: 50,
};
