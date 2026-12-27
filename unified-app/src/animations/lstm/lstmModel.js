function requireFinite(value, name) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

export function sigmoid(value) {
  requireFinite(value, 'value');
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

export function lstmScalarStep({
  previousCell,
  forgetLogit,
  inputLogit,
  candidateLogit,
  outputLogit,
}) {
  [previousCell, forgetLogit, inputLogit, candidateLogit, outputLogit].forEach((value, index) => {
    requireFinite(value, ['previousCell', 'forgetLogit', 'inputLogit', 'candidateLogit', 'outputLogit'][index]);
  });

  const forgetGate = sigmoid(forgetLogit);
  const inputGate = sigmoid(inputLogit);
  const candidate = Math.tanh(candidateLogit);
  const outputGate = sigmoid(outputLogit);
  const retainedMemory = forgetGate * previousCell;
  const writtenMemory = inputGate * candidate;
  const cell = retainedMemory + writtenMemory;
  const hidden = outputGate * Math.tanh(cell);

  return {
    forgetGate,
    inputGate,
    candidate,
    outputGate,
    retainedMemory,
    writtenMemory,
    cell,
    hidden,
    directCellGradient: forgetGate,
  };
}

export function memoryRetention(forgetGate, steps) {
  requireFinite(forgetGate, 'forgetGate');
  if (forgetGate < 0 || forgetGate > 1) throw new RangeError('forgetGate must be in [0, 1]');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  return forgetGate ** steps;
}

export function retentionSeries(forgetGate, steps) {
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError('steps must be a positive integer');
  return Array.from({ length: steps + 1 }, (_, step) => ({
    step,
    retention: memoryRetention(forgetGate, step),
  }));
}

export function stepsUntilRetentionBelow(forgetGate, threshold) {
  requireFinite(forgetGate, 'forgetGate');
  requireFinite(threshold, 'threshold');
  if (forgetGate < 0 || forgetGate > 1) throw new RangeError('forgetGate must be in [0, 1]');
  if (threshold <= 0 || threshold >= 1) throw new RangeError('threshold must be in (0, 1)');
  if (forgetGate === 1) return Number.POSITIVE_INFINITY;
  if (forgetGate === 0) return 1;
  return Math.ceil(Math.log(threshold) / Math.log(forgetGate));
}

// --- Audit additions: why recurrence is hard even with gates ---

// Vanilla RNN h_t = tanh(a*h_{t-1} + x): per-step Jacobian a*(1-h^2).
// Over `steps` at a fixed saturation level h the gradient factor is exact.
export function rnnGradientFactor(weight, steps, hidden = 0) {
  requireFinite(weight, 'weight');
  requireFinite(hidden, 'hidden');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  if (Math.abs(hidden) >= 1) throw new RangeError('hidden must be in (-1, 1)');
  return (weight * (1 - hidden * hidden)) ** steps;
}

export function forgetHalfLife(forgetGate) {
  requireFinite(forgetGate, 'forgetGate');
  if (forgetGate < 0 || forgetGate > 1) throw new RangeError('forgetGate must be in [0, 1]');
  if (forgetGate === 1) return Number.POSITIVE_INFINITY;
  if (forgetGate === 0) return 0;
  return Math.log(0.5) / Math.log(forgetGate);
}

// Forget-gate bias (with zero other input) that produces this gate value.
export function forgetBiasFor(forgetGate) {
  requireFinite(forgetGate, 'forgetGate');
  if (forgetGate <= 0 || forgetGate >= 1) throw new RangeError('forgetGate must be in (0, 1)');
  return Math.log(forgetGate / (1 - forgetGate));
}

// Truncated BPTT: a dependency at this lag gets exactly zero gradient
// when the truncation window is shorter than the lag — not a small one.
export function truncatedGradient(forgetGate, lag, window) {
  if (!Number.isInteger(lag) || lag < 0) throw new RangeError('lag must be a non-negative integer');
  if (!Number.isInteger(window) || window < 0) throw new RangeError('window must be a non-negative integer');
  return lag <= window ? memoryRetention(forgetGate, lag) : 0;
}

// Share of ordered (later, earlier) position pairs whose lag fits the window.
export function truncatedPairShare(length, window) {
  if (!Number.isInteger(length) || length < 2) throw new RangeError('length must be an integer >= 2');
  if (!Number.isInteger(window) || window < 0) throw new RangeError('window must be a non-negative integer');
  let within = 0;
  for (let lag = 1; lag < length; lag += 1) {
    if (lag <= window) within += length - lag;
  }
  return within / ((length * (length - 1)) / 2);
}

// Exposure bias toy: free-running generation stays exactly on the training
// trajectory only if every step matches; per-step accuracy compounds.
export function freeRunningExact(perStepAccuracy, steps) {
  requireFinite(perStepAccuracy, 'perStepAccuracy');
  if (perStepAccuracy < 0 || perStepAccuracy > 1) throw new RangeError('perStepAccuracy must be in [0, 1]');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  return perStepAccuracy ** steps;
}

// State bottleneck toy: L bipolar patterns of dimension d superposed in one
// state vector. Decoding one pattern gives signal 1 with crosstalk sd
// sqrt((L-1)/d), so the signal-to-noise ratio is sqrt(d/(L-1)).
export function superpositionSnr(dimension, items) {
  if (!Number.isInteger(dimension) || dimension < 1) throw new RangeError('dimension must be a positive integer');
  if (!Number.isInteger(items) || items < 1) throw new RangeError('items must be a positive integer');
  if (items === 1) return Number.POSITIVE_INFINITY;
  return Math.sqrt(dimension / (items - 1));
}
