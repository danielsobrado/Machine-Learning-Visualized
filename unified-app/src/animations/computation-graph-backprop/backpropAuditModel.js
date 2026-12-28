import { numericalDerivative } from './backpropModel.js';

function requirePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer`);
}
function requireFinite(value, name) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}
function requireVector(values, name) {
  if (!Array.isArray(values) || values.length === 0) throw new RangeError(`${name} must be a non-empty array`);
  values.forEach((value) => requireFinite(value, name));
}

// Passes to materialise the full Jacobian of f: R^n -> R^m. Forward mode
// seeds one input direction per pass (n passes); reverse mode seeds one
// output cotangent per pass (m passes). A scalar loss is m = 1, which is
// the whole reason training uses reverse mode; many outputs and few inputs
// flips the winner.
export function modePasses(inputs, outputs) {
  requirePositiveInteger(inputs, 'inputs');
  requirePositiveInteger(outputs, 'outputs');
  return {
    forwardPasses: inputs,
    reversePasses: outputs,
    jacobianEntries: inputs * outputs,
    cheaper: inputs < outputs ? 'forward' : outputs < inputs ? 'reverse' : 'tie',
  };
}

// For a linear map y = A x the Jacobian is A itself. Forward mode computes
// the Jacobian-vector product A v (how outputs move when inputs move along
// v); reverse mode computes the vector-Jacobian product A^T u (how a scalar
// that weights outputs by u depends on inputs). Neither materialises A as a
// Jacobian to be multiplied later, and the adjoint identity
// u . (A v) = v . (A^T u) ties them together exactly.
export function jacobianProducts(matrix, inputDirection, outputWeights) {
  if (!Array.isArray(matrix) || matrix.length === 0) throw new RangeError('matrix must be a non-empty array');
  matrix.forEach((row) => requireVector(row, 'matrix row'));
  const columns = matrix[0].length;
  if (matrix.some((row) => row.length !== columns)) throw new RangeError('matrix rows must share a length');
  requireVector(inputDirection, 'inputDirection');
  requireVector(outputWeights, 'outputWeights');
  if (inputDirection.length !== columns) throw new RangeError('inputDirection length must match matrix columns');
  if (outputWeights.length !== matrix.length) throw new RangeError('outputWeights length must match matrix rows');

  const jvp = matrix.map((row) => row.reduce((sum, entry, j) => sum + entry * inputDirection[j], 0));
  const vjp = Array.from({ length: columns }, (_, j) => (
    matrix.reduce((sum, row, i) => sum + outputWeights[i] * row[j], 0)
  ));
  const dot = (a, b) => a.reduce((sum, entry, i) => sum + entry * b[i], 0);
  return { jvp, vjp, outputDot: dot(outputWeights, jvp), inputDot: dot(inputDirection, vjp) };
}

// A bias vector b (length d) broadcast over N rows: Y[i][j] = X[i][j] + b[j].
// Every row is a separate use of b[j], so fan-out accumulation sums the
// upstream gradient over the broadcast axis. Taking the mean, or keeping one
// row, is the classic unbroadcast bug. (If the loss itself is a mean over
// rows, that 1/N is already inside the upstream gradient.)
export function broadcastBiasGradient(upstream) {
  if (!Array.isArray(upstream) || upstream.length === 0) throw new RangeError('upstream must be a non-empty array');
  upstream.forEach((row) => requireVector(row, 'upstream row'));
  const columns = upstream[0].length;
  if (upstream.some((row) => row.length !== columns)) throw new RangeError('upstream rows must share a length');
  return Array.from({ length: columns }, (_, j) => upstream.reduce((sum, row) => sum + row[j], 0));
}

// One weight tied across T uses (shared embedding, recurrent step, weight
// tying): each use contributes its own gradient and reverse mode sums them.
// Overwriting with the last use — what an in-place `grad = ...` bug does —
// silently drops the rest. Verified against finite differences of the loss.
export function tiedWeightGradient({ weight, inputs, targets }) {
  requireFinite(weight, 'weight');
  requireVector(inputs, 'inputs');
  requireVector(targets, 'targets');
  if (inputs.length !== targets.length) throw new RangeError('inputs and targets must share a length');
  const loss = (w) => inputs.reduce((sum, input, i) => sum + 0.5 * (w * input - targets[i]) ** 2, 0);
  const contributions = inputs.map((input, i) => (weight * input - targets[i]) * input);
  return {
    contributions,
    total: contributions.reduce((sum, value) => sum + value, 0),
    lastUseOnly: contributions[contributions.length - 1],
    finiteDifference: numericalDerivative(loss, weight, 1e-6),
  };
}

// Activation checkpointing: store every k-th layer boundary, recompute each
// segment's interiors during backward. Peak stored activations are about
// L/k boundaries plus one segment of k, minimised near k = sqrt(L) at about
// 2 sqrt(L). The price is one extra forward pass over every segment: with
// forward costing 1 unit and backward about 2, total compute rises from 3
// to 4 units, roughly +33% (a convention, stated, not a measurement).
export function checkpointPlan(layers, segment) {
  requirePositiveInteger(layers, 'layers');
  requirePositiveInteger(segment, 'segment');
  if (segment > layers) throw new RangeError('segment must not exceed layers');
  let optimal = { segment: 1, stored: layers + 1 };
  for (let candidate = 1; candidate <= layers; candidate += 1) {
    const stored = Math.ceil(layers / candidate) + candidate;
    if (stored < optimal.stored) optimal = { segment: candidate, stored };
  }
  return {
    storedAll: layers,
    storedCheckpointed: Math.ceil(layers / segment) + segment,
    optimalSegment: optimal.segment,
    optimalStored: optimal.stored,
    extraForwardPasses: 1,
    computeUnitsBefore: 3,
    computeUnitsAfter: 4,
  };
}

// Centered finite differences of exp at x = 1, exact derivative e. Truncation
// error falls like h^2, then floating-point cancellation (subtracting two
// nearly equal numbers, dividing by a tiny h) takes over and error rises.
// There is a best h near 1e-5 in double precision; smaller is worse, and a
// gradient check at h = 1e-12 can fail a correct backward pass.
export function finiteDifferenceErrors() {
  const exact = Math.E;
  return [1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-10, 1e-12].map((h) => ({
    h,
    centeredError: Math.abs(numericalDerivative(Math.exp, 1, h) - exact),
    forwardError: Math.abs((Math.exp(1 + h) - Math.exp(1)) / h - exact),
  }));
}

// y = x * stop_gradient(x): the value is x^2, but reverse mode treats the
// stopped factor as a constant, so the gradient is x, not 2x. Finite
// differences of the value function still read 2x — a gradient check
// "fails" by design wherever stop-gradient (or a straight-through
// estimator) is deliberate.
export function stopGradientExample(x) {
  requireFinite(x, 'x');
  return {
    value: x * x,
    gradient: x,
    unstoppedGradient: 2 * x,
    finiteDifferenceOfValue: numericalDerivative((value) => value * value, x, 1e-6),
  };
}

// ReLU at exactly 0 has no derivative: left slope 0, right slope 1, centered
// finite difference 0.5. Frameworks pick a subgradient by convention
// (PyTorch uses 0 at the kink). A check that perturbs across the kink
// measures the average of the two sides, not a backward bug.
export function kinkExample() {
  const relu = (value) => Math.max(0, value);
  const h = 1e-6;
  return {
    leftSlope: (relu(0) - relu(-h)) / h,
    rightSlope: (relu(h) - relu(0)) / h,
    centeredDifference: numericalDerivative(relu, 0, h),
    conventionAtKink: 0,
  };
}

// Gradients accumulate into .grad by design (that is what makes fan-out and
// microbatch accumulation work). Forgetting to zero them between optimizer
// steps means the next step descends on stale + fresh gradient. Zeroing is
// the training loop's job, not backprop's.
export function accumulationExample(batchGradients) {
  requireVector(batchGradients, 'batchGradients');
  const accumulated = batchGradients.reduce((sum, value) => sum + value, 0);
  return {
    accumulated,
    afterZeroing: batchGradients[batchGradients.length - 1],
    stalePlusFresh: accumulated + batchGradients[batchGradients.length - 1],
  };
}

// Reverse mode needs the forward graph and saved activations; by default a
// backward pass frees them, so a second backward through the same graph
// errors. Retaining the graph (or building it for double backward) keeps
// every saved activation alive — the memory bill reverse mode charges for
// its one-pass gradient. Semantics modelled on PyTorch.
export function graphRetention(layers) {
  requirePositiveInteger(layers, 'layers');
  return {
    savedActivations: layers,
    secondBackwardAfterFree: false,
    secondBackwardRetained: true,
    activationsKeptIfRetained: layers,
    activationsKeptAfterFree: 0,
  };
}
