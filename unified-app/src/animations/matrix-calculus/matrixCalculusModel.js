// Matrix calculus exact toy. Convention used throughout the lesson:
// numerator layout -- for y = f(x), x in R^n, y in R^m, the Jacobian is
// m x n with J[i][j] = dy_i/dx_j, so JVP is J v and VJP is J^T u.
// Denominator layout is its transpose. Gradients of a scalar loss have
// exactly the shape of the variable differentiated. Invalid shapes or
// parameters throw RangeError; nothing is clamped or silently repaired.

export const SHIPPED = Object.freeze({
  // Non-symmetric quadratic form f(x) = x^T A x.
  A: [[2, 1, 0], [0, 3, 2], [1, 0, 1]],
  x: [1, -1, 2],
  // Square linear layer: the transposed gradient is shape-compatible.
  trapX: [1, 2, 0],
  trapDelta: [2, -1, 1],
  // Batch linear layer Y = X W + b, X: 4x3, W: 3x2.
  batchX: [[1, 0, 2], [0, 1, -1], [2, 1, 0], [-1, 2, 1]],
  batchW: [[1, -1], [0, 2], [3, 1]],
  batchDelta: [[1, 0], [0, 1], [1, 1], [2, -1]],
  // Non-symmetric logdet example.
  logdetA: [[2, 1], [0, 3]],
  // Softmax probabilities for logits [2, 1, 0] are computed, not stored.
  softmaxLogits: [2, 1, 0],
  softmaxCotangent: [1, 0, -1],
  vocab: 50000,
  scalarInputs: 1000,
  vectorOutputs: 1000,
  gradcheckH: 1e-5,
  graph: { inputs: 4, hidden: 6, outputs: 3 },
});

function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }

export function validateVector(v, name = 'vector') {
  if (!Array.isArray(v) || v.length === 0 || !v.every(isFiniteNumber)) {
    throw new RangeError(`${name} must be a non-empty array of finite numbers`);
  }
  return v;
}

export function validateMatrix(M, name = 'matrix') {
  if (!Array.isArray(M) || M.length === 0
    || !M.every((row) => Array.isArray(row) && row.length === M[0].length
      && row.length > 0 && row.every(isFiniteNumber))) {
    throw new RangeError(`${name} must be a non-empty rectangular matrix of finite numbers`);
  }
  return M;
}

export function shapeOf(M) {
  validateMatrix(M);
  return [M.length, M[0].length];
}

export function transpose(M) {
  validateMatrix(M);
  return M[0].map((_, j) => M.map((row) => row[j]));
}

export function dot(a, b) {
  validateVector(a, 'a'); validateVector(b, 'b');
  if (a.length !== b.length) throw new RangeError(`dot shape mismatch: ${a.length} vs ${b.length}`);
  return a.reduce((s, v, i) => s + v * b[i], 0);
}

export function matVec(M, v) {
  validateMatrix(M); validateVector(v);
  if (M[0].length !== v.length) {
    throw new RangeError(`matVec shape mismatch: ${M.length}x${M[0].length} times ${v.length}`);
  }
  return M.map((row) => dot(row, v));
}

export function matMat(A, B) {
  validateMatrix(A, 'A'); validateMatrix(B, 'B');
  if (A[0].length !== B.length) {
    throw new RangeError(`matMat shape mismatch: ${A.length}x${A[0].length} times ${B.length}x${B[0].length}`);
  }
  const Bt = transpose(B);
  return A.map((row) => Bt.map((col) => dot(row, col)));
}

export function outer(a, b) {
  validateVector(a, 'a'); validateVector(b, 'b');
  return a.map((ai) => b.map((bj) => ai * bj + 0)); // + 0 normalises -0 to 0
}

export function frobenius(M) {
  validateMatrix(M);
  return Math.sqrt(M.flat().reduce((s, v) => s + v * v, 0));
}

function subMatrix(A, B) {
  if (A.length !== B.length || A[0].length !== B[0].length) throw new RangeError('matrix shape mismatch');
  return A.map((row, i) => row.map((v, j) => v - B[i][j]));
}

// f(x) = x^T A x. Only the symmetric part of A survives in the value;
// the gradient is (A + A^T) x, which is 2 A x only when A is symmetric.
export function quadraticForm(A, x) {
  validateMatrix(A, 'A'); validateVector(x, 'x');
  if (A.length !== A[0].length || A.length !== x.length) {
    throw new RangeError(`quadratic form needs square A matching x, got ${A.length}x${A[0].length} and ${x.length}`);
  }
  const Ax = matVec(A, x);
  const Atx = matVec(transpose(A), x);
  const grad = Ax.map((v, i) => v + Atx[i]);
  const naive2Ax = Ax.map((v) => 2 * v);
  const error = grad.map((v, i) => v - naive2Ax[i]);
  const hessian = A.map((row, i) => row.map((v, j) => v + A[j][i]));
  const symmetric = A.every((row, i) => row.every((v, j) => v === A[j][i]));
  return {
    value: dot(x, Ax), grad, naive2Ax, hessian, symmetric,
    errorNorm: Math.sqrt(dot(error, error)),
    gradNorm: Math.sqrt(dot(grad, grad)),
  };
}

// y = W x, W: m x n. Numerator-layout Jacobian is W itself (m x n);
// denominator layout is W^T. JVP pushes a tangent forward, VJP pulls a
// cotangent back; they are adjoints: <u, J v> = <J^T u, v>.
export function linearJacobian(W) {
  validateMatrix(W, 'W');
  return { numerator: W.map((r) => [...r]), denominator: transpose(W), shape: shapeOf(W) };
}

export function jvp(W, v) { return matVec(W, v); }
export function vjp(W, u) { return matVec(transpose(W), u); }

// Full Jacobian of f: R^n -> R^m costs n forward (JVP) passes or m
// reverse (VJP) passes. A scalar loss (m = 1) is why backprop wins;
// many outputs from few inputs reverses the verdict.
export function modeCost(inputs, outputs) {
  if (!Number.isInteger(inputs) || inputs < 1 || !Number.isInteger(outputs) || outputs < 1) {
    throw new RangeError('inputs and outputs must be positive integers');
  }
  return {
    inputs, outputs,
    forwardPasses: inputs,
    reversePasses: outputs,
    jacobianEntries: inputs * outputs,
    cheaper: inputs < outputs ? 'forward' : outputs < inputs ? 'reverse' : 'tie',
    ratio: Math.max(inputs, outputs) / Math.min(inputs, outputs),
  };
}

// Batch linear layer Y = X W + b (b broadcast over rows).
// dW = X^T Delta (shape of W), dX = Delta W^T (shape of X),
// db = column sums of Delta: the unbroadcast of the bias.
export function linearLayerBackward(X, W, Delta) {
  validateMatrix(X, 'X'); validateMatrix(W, 'W'); validateMatrix(Delta, 'Delta');
  const [n, dIn] = shapeOf(X);
  if (W.length !== dIn) throw new RangeError(`W must have ${dIn} rows, got ${W.length}`);
  const dOut = W[0].length;
  if (Delta.length !== n || Delta[0].length !== dOut) {
    throw new RangeError(`Delta must be ${n}x${dOut}, got ${Delta.length}x${Delta[0].length}`);
  }
  return {
    Y: matMat(X, W),
    dW: matMat(transpose(X), Delta),
    dX: matMat(Delta, transpose(W)),
    db: Delta[0].map((_, j) => Delta.reduce((s, row) => s + row[j], 0)),
    shapes: { X: [n, dIn], W: [dIn, dOut], Y: [n, dOut], dW: [dIn, dOut], dX: [n, dIn], db: [dOut] },
  };
}

// Single example, square W: dW = delta x^T and its transpose x delta^T
// have the same shape, so the layout mistake is silent. With the
// shipped orthogonal x and delta the wrong gradient is orthogonal to
// the true one: a step along it does not decrease the loss to first order.
export function transposeTrap(x = SHIPPED.trapX, delta = SHIPPED.trapDelta) {
  validateVector(x, 'x'); validateVector(delta, 'delta');
  if (x.length !== delta.length) throw new RangeError('trap needs square layer: x and delta same length');
  const correct = outer(delta, x);
  const transposed = outer(x, delta);
  const inner = correct.flat().reduce((s, v, i) => s + v * transposed.flat()[i], 0);
  return {
    correct, transposed,
    shape: [x.length, x.length],
    dotXD: dot(x, delta),
    innerProduct: inner,
    cosine: inner / (frobenius(correct) * frobenius(transposed)),
    differenceNorm: frobenius(subMatrix(correct, transposed)),
    correctNorm: frobenius(correct),
  };
}

// Trace tricks: d tr(W^T M)/dW = M, and d tr(X^T A X)/dX = (A + A^T) X,
// the batch version of the quadratic-form gradient.
export function traceLinearGradient(M) {
  validateMatrix(M, 'M');
  return M.map((r) => [...r]);
}

export function traceQuadraticGradient(A, X) {
  validateMatrix(A, 'A'); validateMatrix(X, 'X');
  if (A.length !== A[0].length || A.length !== X.length) {
    throw new RangeError('trace quadratic needs square A with rows matching X');
  }
  const sum = A.map((row, i) => row.map((v, j) => v + A[j][i]));
  return matMat(sum, X);
}

export function trace(M) {
  validateMatrix(M);
  if (M.length !== M[0].length) throw new RangeError('trace needs a square matrix');
  return M.reduce((s, row, i) => s + row[i], 0);
}

// Inverse and determinant by Gauss-Jordan with partial pivoting.
// Singular input throws rather than returning a plausible matrix.
export function inverseAndDet(A) {
  validateMatrix(A, 'A');
  const n = A.length;
  if (A[0].length !== n) throw new RangeError('inverse needs a square matrix');
  const aug = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  let det = 1;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    if (aug[pivot][col] === 0) throw new RangeError('matrix is singular');
    if (pivot !== col) { [aug[col], aug[pivot]] = [aug[pivot], aug[col]]; det = -det; }
    const p = aug[col][col];
    det *= p;
    aug[col] = aug[col].map((v) => v / p);
    for (let r = 0; r < n; r += 1) {
      if (r !== col && aug[r][col] !== 0) {
        const factor = aug[r][col];
        aug[r] = aug[r].map((v, j) => v - factor * aug[col][j]);
      }
    }
  }
  return { inverse: aug.map((row) => row.slice(n)), det };
}

// d log|det A| / dA = A^{-T}. For symmetric A the transpose is invisible;
// for the shipped non-symmetric A, A^{-1} is the silent wrong answer.
export function logdetGradient(A) {
  const { inverse, det } = inverseAndDet(A);
  const grad = transpose(inverse);
  return {
    det, logAbsDet: Math.log(Math.abs(det)), grad, naiveInverse: inverse,
    differenceNorm: frobenius(subMatrix(grad, inverse)),
  };
}

// Softmax Jacobian J = diag(p) - p p^T is n x n; its VJP
// p * (u - <p, u>) is O(n) and never forms J. At vocabulary scale
// forming J is the whole cost.
export function softmaxProbabilities(logits) {
  validateVector(logits, 'logits');
  const max = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - max));
  const total = exps.reduce((s, v) => s + v, 0);
  return exps.map((v) => v / total);
}

export function softmaxJacobian(p) {
  validateVector(p, 'p');
  return p.map((pi, i) => p.map((pj, j) => (i === j ? pi : 0) - pi * pj));
}

export function softmaxVjp(p, u) {
  validateVector(p, 'p'); validateVector(u, 'u');
  if (p.length !== u.length) throw new RangeError('softmax VJP shape mismatch');
  const pu = dot(p, u);
  return p.map((pi, i) => pi * (u[i] - pu));
}

export function jacobianStorage(n, bytesPerEntry = 4) {
  if (!Number.isInteger(n) || n < 1 || !isFiniteNumber(bytesPerEntry) || bytesPerEntry <= 0) {
    throw new RangeError('n must be a positive integer and bytesPerEntry positive');
  }
  return { n, entries: n * n, bytes: n * n * bytesPerEntry, vjpEntries: n };
}

// Unbroadcast: gradient of a broadcast variable is the upstream
// gradient summed over every axis it was broadcast along.
// targetShape is [rows, cols] with a 1 wherever broadcasting happened.
export function unbroadcast(delta, targetShape) {
  validateMatrix(delta, 'delta');
  if (!Array.isArray(targetShape) || targetShape.length !== 2
    || !targetShape.every((v) => Number.isInteger(v) && v >= 1)) {
    throw new RangeError('targetShape must be [rows, cols] of positive integers');
  }
  const [rows, cols] = shapeOf(delta);
  const [tRows, tCols] = targetShape;
  if ((tRows !== 1 && tRows !== rows) || (tCols !== 1 && tCols !== cols)) {
    throw new RangeError(`cannot unbroadcast ${rows}x${cols} to ${tRows}x${tCols}`);
  }
  const out = Array.from({ length: tRows }, () => Array(tCols).fill(0));
  delta.forEach((row, i) => row.forEach((v, j) => {
    out[tRows === 1 ? 0 : i][tCols === 1 ? 0 : j] += v;
  }));
  return out;
}

// Shipped scalar function for gradcheck: f(x) = x^T A x + sum sin(x_i),
// analytic gradient (A + A^T) x + cos(x). Central differences have
// O(h^2) truncation and O(eps/h) roundoff, so error is U-shaped in h.
export function gradcheckFunction(x) {
  validateVector(x, 'x');
  if (x.length !== SHIPPED.A.length) throw new RangeError('gradcheck x must match shipped A');
  return quadraticForm(SHIPPED.A, x).value + x.reduce((s, v) => s + Math.sin(v), 0);
}

export function gradcheckAnalytic(x) {
  const { grad } = quadraticForm(SHIPPED.A, x);
  return grad.map((v, i) => v + Math.cos(x[i]));
}

export function finiteDifferenceGradcheck(x, h) {
  validateVector(x, 'x');
  if (!isFiniteNumber(h) || h <= 0) throw new RangeError('h must be a positive finite number');
  const analytic = gradcheckAnalytic(x);
  const approx = x.map((_, i) => {
    const plus = x.map((v, j) => v + (j === i ? h : 0));
    const minus = x.map((v, j) => v - (j === i ? h : 0));
    return (gradcheckFunction(plus) - gradcheckFunction(minus)) / (2 * h);
  });
  const errors = approx.map((v, i) => Math.abs(v - analytic[i]));
  const maxAbsError = Math.max(...errors);
  const scale = Math.max(...analytic.map(Math.abs));
  return { h, approx, analytic, maxAbsError, relativeError: maxAbsError / scale };
}

// Computation graph for the showpiece: x (n) -> h = W1 x (hidden)
// -> a = tanh(h) -> y = W2 a (m) -> scalar loss. Forward shapes and
// backward cotangent shapes mirror each other; dW shapes match W.
export function graphShapes(inputs, hidden, outputs) {
  for (const [name, v] of [['inputs', inputs], ['hidden', hidden], ['outputs', outputs]]) {
    if (!Number.isInteger(v) || v < 1 || v > 64) throw new RangeError(`${name} must be an integer in 1..64`);
  }
  return {
    inputs, hidden, outputs,
    forward: [
      { name: 'x', shape: [inputs] },
      { name: 'h = W1 x', shape: [hidden], weightShape: [hidden, inputs] },
      { name: 'a = tanh(h)', shape: [hidden] },
      { name: 'y = W2 a', shape: [outputs], weightShape: [outputs, hidden] },
      { name: 'loss', shape: [1] },
    ],
    backward: [
      { name: 'dL/dy', shape: [outputs] },
      { name: 'dW2', shape: [outputs, hidden] },
      { name: 'dL/da', shape: [hidden] },
      { name: 'dW1', shape: [hidden, inputs] },
      { name: 'dL/dx', shape: [inputs] },
    ],
    parameters: hidden * inputs + outputs * hidden,
    cost: modeCost(inputs, 1),
  };
}

export function buildMatrixCalculusLab() {
  const quadratic = quadraticForm(SHIPPED.A, SHIPPED.x);
  const symmetricA = SHIPPED.A.map((row, i) => row.map((v, j) => (v + SHIPPED.A[j][i]) / 2));
  const quadraticSymmetric = quadraticForm(symmetricA, SHIPPED.x);
  const trap = transposeTrap();
  const layer = linearLayerBackward(SHIPPED.batchX, SHIPPED.batchW, SHIPPED.batchDelta);
  const logdet = logdetGradient(SHIPPED.logdetA);
  const p = softmaxProbabilities(SHIPPED.softmaxLogits);
  const softmax = {
    p,
    jacobian: softmaxJacobian(p),
    vjp: softmaxVjp(p, SHIPPED.softmaxCotangent),
    storage: jacobianStorage(SHIPPED.vocab),
  };
  const gradchecks = [1e-2, 1e-5, 1e-8, 1e-12].map((h) => finiteDifferenceGradcheck(SHIPPED.x, h));
  const adjointW = SHIPPED.batchW; // 3x2: JVP R^2 -> R^3, VJP back
  const adjointV = [1, -2];
  const adjointU = [1, 0, 2];
  const adjoint = {
    jvp: jvp(adjointW, adjointV),
    vjp: vjp(adjointW, adjointU),
    lhs: dot(adjointU, jvp(adjointW, adjointV)),
    rhs: dot(vjp(adjointW, adjointU), adjointV),
  };
  return {
    quadratic, quadraticSymmetric, trap, layer, logdet, softmax, gradchecks, adjoint,
    scalarCost: modeCost(SHIPPED.scalarInputs, 1),
    vectorCost: modeCost(3, SHIPPED.vectorOutputs),
    graph: graphShapes(SHIPPED.graph.inputs, SHIPPED.graph.hidden, SHIPPED.graph.outputs),
    broadcastBias: unbroadcast(SHIPPED.batchDelta, [1, 2]),
    broadcastColumn: unbroadcast(SHIPPED.batchDelta, [4, 1]),
  };
}
