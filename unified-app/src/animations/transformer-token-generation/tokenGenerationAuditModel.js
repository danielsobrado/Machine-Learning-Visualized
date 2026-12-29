// Exact accounting for the generation loop. Conventions: attention pairs are
// (query, key) pairs actually scored under a causal mask; the first generated
// token comes out of prefill, so producing G tokens needs G-1 decode steps.

function requireInt(value, name, min) {
  if (!Number.isInteger(value) || value < min) throw new RangeError(`${name} must be an integer >= ${min}`);
}
function requirePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}
function requireProbability(value, name) {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) throw new RangeError(`${name} must be in (0, 1)`);
}

export function loopCost({ promptTokens, generatedTokens }) {
  requireInt(promptTokens, 'promptTokens', 1);
  requireInt(generatedTokens, 'generatedTokens', 1);
  const prefillPairs = (promptTokens * (promptTokens + 1)) / 2;
  let decodePairs = 0;
  let noCachePairs = 0;
  let noCacheRows = 0;
  for (let k = 1; k < generatedTokens; k += 1) decodePairs += promptTokens + k;
  for (let k = 0; k < generatedTokens; k += 1) {
    const length = promptTokens + k;
    noCachePairs += (length * (length + 1)) / 2;
    noCacheRows += length;
  }
  const cachedRows = promptTokens + generatedTokens - 1;
  return {
    prefillPairs,
    decodePairs,
    cachedPairs: prefillPairs + decodePairs,
    noCachePairs,
    pairRatio: noCachePairs / (prefillPairs + decodePairs),
    cachedRows,
    noCacheRows,
    rowRatio: noCacheRows / cachedRows,
    decodeSteps: generatedTokens - 1,
  };
}

export function kvBytesPerToken({ layers, kvDim, bytesPerElement }) {
  requireInt(layers, 'layers', 1);
  requireInt(kvDim, 'kvDim', 1);
  requirePositive(bytesPerElement, 'bytesPerElement');
  return 2 * layers * kvDim * bytesPerElement; // K and V
}

export function decodeStepFloor({ parameters, bytesPerParameter, bandwidthBytesPerSecond, batchSize = 1 }) {
  requirePositive(parameters, 'parameters');
  requirePositive(bytesPerParameter, 'bytesPerParameter');
  requirePositive(bandwidthBytesPerSecond, 'bandwidthBytesPerSecond');
  requireInt(batchSize, 'batchSize', 1);
  const weightBytes = parameters * bytesPerParameter;
  const seconds = weightBytes / bandwidthBytesPerSecond;
  return {
    weightBytes,
    seconds,
    maxTokensPerSecondPerSequence: 1 / seconds,
    // ~2 FLOPs per parameter per token, weights read once per step for the batch.
    arithmeticIntensity: (2 * parameters * batchSize) / weightBytes,
  };
}

export function prefillFloor({ parameters, promptTokens, flopsPerSecond }) {
  requirePositive(parameters, 'parameters');
  requireInt(promptTokens, 'promptTokens', 1);
  requirePositive(flopsPerSecond, 'flopsPerSecond');
  const flops = 2 * parameters * promptTokens; // dense part; attention adds on top
  return { flops, seconds: flops / flopsPerSecond };
}

export function errorCompounding({ stayOnTrack, steps }) {
  requireProbability(stayOnTrack, 'stayOnTrack');
  requireInt(steps, 'steps', 1);
  return {
    cleanRun: stayOnTrack ** steps,
    expectedFirstErrorStep: 1 / (1 - stayOnTrack),
  };
}

export function eosStats({ eosProbability, cap }) {
  requireProbability(eosProbability, 'eosProbability');
  requireInt(cap, 'cap', 1);
  return {
    expectedLength: 1 / eosProbability,
    stopByCap: 1 - (1 - eosProbability) ** cap,
    hitCap: (1 - eosProbability) ** cap,
  };
}

export function evictionStats({ window, totalTokens }) {
  requireInt(window, 'window', 1);
  requireInt(totalTokens, 'totalTokens', 1);
  const evicted = Math.max(0, totalTokens - window);
  return { evicted, retained: totalTokens - evicted, evictedFraction: evicted / totalTokens };
}

export function paddingWaste(lengths) {
  if (!Array.isArray(lengths) || lengths.length === 0 || lengths.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new TypeError('lengths must be a non-empty array of positive integers');
  }
  const real = lengths.reduce((sum, n) => sum + n, 0);
  const padded = Math.max(...lengths) * lengths.length;
  return { real, padded, wasteFraction: 1 - real / padded };
}

export function staticBatchUtilisation(generationLengths) {
  if (!Array.isArray(generationLengths) || generationLengths.length === 0
    || generationLengths.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new TypeError('generationLengths must be a non-empty array of positive integers');
  }
  const useful = generationLengths.reduce((sum, n) => sum + n, 0);
  const slotSteps = Math.max(...generationLengths) * generationLengths.length;
  return { useful, slotSteps, utilisation: useful / slotSteps };
}

export function logitsHead({ vocabulary, hiddenDim, bytesPerElement }) {
  requireInt(vocabulary, 'vocabulary', 1);
  requireInt(hiddenDim, 'hiddenDim', 1);
  requirePositive(bytesPerElement, 'bytesPerElement');
  return {
    parameters: vocabulary * hiddenDim,
    bytesPerToken: vocabulary * bytesPerElement,
  };
}
