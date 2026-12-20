// Least-squares model: polynomial design matrices, three solvers (normal
// equations, Householder QR, SVD), hat matrix / leverage, R^2 decomposition,
// ridge path, weighted least squares, seeded train/test experiment.
// Pure functions, no dependencies. The one-sided Jacobi SVD follows the same
// approach as pseudoinverse/pseudoinverseModel.js (duplicated rather than
// imported across animations).

function validateMatrix(A) {
  if (!Array.isArray(A) || A.length === 0 || !Array.isArray(A[0]) || A[0].length === 0) {
    throw new TypeError('matrix must be a non-empty array of rows');
  }
  const cols = A[0].length;
  for (const row of A) {
    if (!Array.isArray(row) || row.length !== cols || row.some((x) => !Number.isFinite(x))) {
      throw new TypeError('matrix must be rectangular with finite entries');
    }
  }
  return { rows: A.length, cols };
}

function validateVector(v, length) {
  if (!Array.isArray(v) || v.length !== length || v.some((x) => !Number.isFinite(x))) {
    throw new TypeError(`vector must have ${length} finite entries`);
  }
}

export const zeros = (rows, cols) => Array.from({ length: rows }, () => new Array(cols).fill(0));
export const transpose = (A) => A[0].map((_, j) => A.map((row) => row[j]));
export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const norm = (v) => Math.sqrt(dot(v, v));
export const subVec = (a, b) => a.map((x, i) => x - b[i]);

export function matMul(A, B) {
  const { rows, cols } = validateMatrix(A);
  const b = validateMatrix(B);
  if (cols !== b.rows) throw new RangeError(`cannot multiply ${rows}x${cols} by ${b.rows}x${b.cols}`);
  const out = zeros(rows, b.cols);
  for (let i = 0; i < rows; i += 1) {
    for (let k = 0; k < cols; k += 1) {
      if (A[i][k] === 0) continue;
      for (let j = 0; j < b.cols; j += 1) out[i][j] += A[i][k] * B[k][j];
    }
  }
  return out;
}

export const matVec = (A, x) => {
  validateMatrix(A);
  validateVector(x, A[0].length);
  return A.map((row) => dot(row, x));
};

/** Deterministic RNG so every lab is reproducible. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Vandermonde design matrix [1, x, x^2, ..., x^degree] (intercept first). */
export function designMatrix(xs, degree) {
  if (!Array.isArray(xs) || xs.length === 0 || xs.some((x) => !Number.isFinite(x))) {
    throw new TypeError('xs must be a non-empty array of finite numbers');
  }
  if (!Number.isInteger(degree) || degree < 0) throw new RangeError('degree must be a non-negative integer');
  return xs.map((x) => Array.from({ length: degree + 1 }, (_, j) => x ** j));
}

export const evaluatePolynomial = (coefficients, x) =>
  coefficients.reduce((sum, c, j) => sum + c * x ** j, 0);

/** Solve a square system by Gaussian elimination with partial pivoting. */
export function solveLinearSystem(M, rhs) {
  const { rows, cols } = validateMatrix(M);
  if (rows !== cols) throw new RangeError('system matrix must be square');
  validateVector(rhs, rows);
  const aug = M.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < cols; col += 1) {
    let pivot = col;
    for (let i = col + 1; i < rows; i += 1) {
      if (Math.abs(aug[i][col]) > Math.abs(aug[pivot][col])) pivot = i;
    }
    if (Math.abs(aug[pivot][col]) < 1e-300) throw new RangeError('singular system');
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    for (let i = col + 1; i < rows; i += 1) {
      const factor = aug[i][col] / aug[col][col];
      for (let j = col; j <= cols; j += 1) aug[i][j] -= factor * aug[col][j];
    }
  }
  const x = new Array(cols).fill(0);
  for (let i = rows - 1; i >= 0; i -= 1) {
    let sum = aug[i][cols];
    for (let j = i + 1; j < cols; j += 1) sum -= aug[i][j] * x[j];
    x[i] = sum / aug[i][i];
  }
  return x;
}

/** Textbook route: form A^T A (squaring kappa) and solve. */
export function normalEquationsSolve(A, b) {
  validateMatrix(A);
  validateVector(b, A.length);
  const At = transpose(A);
  return solveLinearSystem(matMul(At, A), matVec(At, b));
}

/**
 * Thin QR by Householder reflections: A = Q R with Q (m x n) orthonormal
 * columns and R (n x n) upper triangular. Never forms A^T A.
 */
export function qrDecomposition(A) {
  const { rows: m, cols: n } = validateMatrix(A);
  if (m < n) throw new RangeError('thin QR here needs at least as many rows as columns');
  const R = A.map((row) => [...row]);
  const reflectors = [];
  for (let k = 0; k < n; k += 1) {
    const column = R.slice(k).map((row) => row[k]);
    const length = norm(column);
    if (length === 0) {
      reflectors.push(null);
      continue;
    }
    const alpha = column[0] >= 0 ? -length : length;
    const v = column.map((x, i) => (i === 0 ? x - alpha : x));
    const vNorm = norm(v);
    const unit = v.map((x) => x / vNorm);
    reflectors.push(unit);
    for (let j = k; j < n; j += 1) {
      let proj = 0;
      for (let i = k; i < m; i += 1) proj += unit[i - k] * R[i][j];
      for (let i = k; i < m; i += 1) R[i][j] -= 2 * unit[i - k] * proj;
    }
  }
  // Q = H_1 H_2 ... H_n applied to the first n columns of I.
  const Q = zeros(m, n);
  for (let i = 0; i < n; i += 1) Q[i][i] = 1;
  for (let k = n - 1; k >= 0; k -= 1) {
    const unit = reflectors[k];
    if (!unit) continue;
    for (let j = 0; j < n; j += 1) {
      let proj = 0;
      for (let i = k; i < m; i += 1) proj += unit[i - k] * Q[i][j];
      for (let i = k; i < m; i += 1) Q[i][j] -= 2 * unit[i - k] * proj;
    }
  }
  return { Q, R: R.slice(0, n).map((row) => row.slice(0, n)) };
}

function backSubstitute(R, rhs) {
  const n = R.length;
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = rhs[i];
    for (let j = i + 1; j < n; j += 1) sum -= R[i][j] * x[j];
    if (R[i][i] === 0) throw new RangeError('rank-deficient design matrix');
    x[i] = sum / R[i][i];
  }
  return x;
}

/** Least squares via QR: x = R^-1 Q^T b. */
export function qrSolve(A, b) {
  validateMatrix(A);
  validateVector(b, A.length);
  const { Q, R } = qrDecomposition(A);
  return backSubstitute(R, matVec(transpose(Q), b));
}

/**
 * SVD A = U diag(sigma) V^T via one-sided Jacobi rotations on the columns
 * of A (no A^T A). U and V are arrays of column vectors, sigma descending.
 */
export function svd(A) {
  const { rows: m, cols: n } = validateMatrix(A);
  const W = A.map((row) => [...row]);
  const V = zeros(n, n);
  for (let i = 0; i < n; i += 1) V[i][i] = 1;
  const columnDot = (p, q) => {
    let sum = 0;
    for (let i = 0; i < m; i += 1) sum += W[i][p] * W[i][q];
    return sum;
  };
  for (let sweep = 0; sweep < 100; sweep += 1) {
    let rotated = false;
    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const alpha = columnDot(p, p);
        const beta = columnDot(q, q);
        const gamma = columnDot(p, q);
        if (alpha === 0 || beta === 0) continue;
        if (Math.abs(gamma) <= 1e-14 * Math.sqrt(alpha * beta)) continue;
        rotated = true;
        const zeta = (beta - alpha) / (2 * gamma);
        const t = Math.sign(zeta || 1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = c * t;
        for (let i = 0; i < m; i += 1) {
          const wp = W[i][p];
          const wq = W[i][q];
          W[i][p] = c * wp - s * wq;
          W[i][q] = s * wp + c * wq;
        }
        for (let i = 0; i < n; i += 1) {
          const vp = V[i][p];
          const vq = V[i][q];
          V[i][p] = c * vp - s * vq;
          V[i][q] = s * vp + c * vq;
        }
      }
    }
    if (!rotated) break;
  }
  const components = [];
  for (let j = 0; j < n; j += 1) {
    const sigma = Math.sqrt(columnDot(j, j));
    components.push({
      sigma,
      u: sigma > 0 ? W.map((row) => row[j] / sigma) : new Array(m).fill(0),
      v: V.map((row) => row[j]),
    });
  }
  components.sort((a, b) => b.sigma - a.sigma);
  const sigmaMax = components.length ? components[0].sigma : 0;
  const zeroTol = Math.max(m, n) * Number.EPSILON * sigmaMax;
  for (const component of components) {
    if (component.sigma <= zeroTol) {
      component.sigma = 0;
      component.u = new Array(m).fill(0);
    }
  }
  return {
    sigma: components.map((c) => c.sigma),
    U: components.map((c) => c.u),
    V: components.map((c) => c.v),
  };
}

/** Least squares via SVD / pseudoinverse: x = sum (u_i^T b / sigma_i) v_i. */
export function svdSolve(A, b) {
  validateMatrix(A);
  validateVector(b, A.length);
  const { sigma, U, V } = svd(A);
  const x = new Array(A[0].length).fill(0);
  sigma.forEach((s, i) => {
    if (s === 0) return;
    const coefficient = dot(U[i], b) / s;
    V[i].forEach((value, j) => {
      x[j] += coefficient * value;
    });
  });
  return x;
}

export function conditionNumber(A) {
  const { sigma } = svd(A);
  const smallest = sigma[sigma.length - 1];
  return smallest === 0 ? Infinity : sigma[0] / smallest;
}

/** Hat matrix H = A(A^T A)^-1 A^T via QR: H = Q Q^T (same matrix, stable route). */
export function hatMatrix(A) {
  const { Q } = qrDecomposition(A);
  return matMul(Q, transpose(Q));
}

/** Leverage h_ii = squared norm of row i of Q. Sums to p = rank(A). */
export function leverage(A) {
  const { Q } = qrDecomposition(A);
  return Q.map((row) => dot(row, row));
}

/**
 * Fit a polynomial by least squares (QR). Returns coefficients, fitted
 * values, residuals, the TSS = ESS + RSS decomposition (valid because the
 * design includes an intercept), R^2, adjusted R^2 and leverage.
 */
export function fitPolynomial(points, degree) {
  if (!Array.isArray(points) || points.length === 0) throw new TypeError('points must be non-empty');
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  if (ys.some((y) => !Number.isFinite(y))) throw new TypeError('point y values must be finite');
  const A = designMatrix(xs, degree);
  const coefficients = qrSolve(A, ys);
  const fitted = matVec(A, coefficients);
  const residuals = subVec(ys, fitted);
  const rss = dot(residuals, residuals);
  const mean = ys.reduce((sum, y) => sum + y, 0) / ys.length;
  const tss = ys.reduce((sum, y) => sum + (y - mean) ** 2, 0);
  const ess = fitted.reduce((sum, f) => sum + (f - mean) ** 2, 0);
  const n = points.length;
  const p = degree + 1;
  return {
    coefficients,
    fitted,
    residuals,
    rss,
    tss,
    ess,
    r2: tss === 0 ? 1 : 1 - rss / tss,
    adjustedR2: n > p && tss > 0 ? 1 - (rss / (n - p)) / (tss / (n - 1)) : null,
    leverage: leverage(A),
    residualOrthogonality: norm(matVec(transpose(A), residuals)),
    design: A,
  };
}

/** Weighted least squares: minimise sum w_i (a_i^T x - b_i)^2 via sqrt(w) rows. */
export function weightedSolve(A, b, weights) {
  validateMatrix(A);
  validateVector(b, A.length);
  validateVector(weights, A.length);
  if (weights.some((w) => w < 0)) throw new RangeError('weights must be non-negative');
  const scaledA = A.map((row, i) => row.map((value) => Math.sqrt(weights[i]) * value));
  const scaledB = b.map((value, i) => Math.sqrt(weights[i]) * value);
  return qrSolve(scaledA, scaledB);
}

/**
 * Ridge: minimise ||Ax - b||^2 + lambda * sum_{j>=1} x_j^2 (intercept
 * unpenalised), solved as an augmented least-squares system so no A^T A
 * is formed.
 */
export function ridgeSolve(A, b, lambda) {
  const { rows, cols } = validateMatrix(A);
  validateVector(b, rows);
  if (!Number.isFinite(lambda) || lambda < 0) throw new RangeError('lambda must be non-negative');
  if (lambda === 0) return qrSolve(A, b);
  const sqrtLambda = Math.sqrt(lambda);
  const augmented = A.map((row) => [...row]);
  const augmentedB = [...b];
  for (let j = 1; j < cols; j += 1) {
    const row = new Array(cols).fill(0);
    row[j] = sqrtLambda;
    augmented.push(row);
    augmentedB.push(0);
  }
  return qrSolve(augmented, augmentedB);
}

/**
 * Solver comparison on a monomial Vandermonde system with known truth:
 * b = A x_true exactly, so every error shown is pure floating-point damage.
 */
export function solverComparison(degree, n = 25) {
  const xs = Array.from({ length: n }, (_, i) => i / (n - 1));
  const A = designMatrix(xs, degree);
  const truth = Array.from({ length: degree + 1 }, (_, j) => (j % 2 === 0 ? 1 : -1));
  const b = matVec(A, truth);
  const kappa = conditionNumber(A);
  const solvers = [
    ['Normal equations', normalEquationsSolve],
    ['Householder QR', qrSolve],
    ['SVD (pseudoinverse)', svdSolve],
  ].map(([name, solve]) => {
    const x = solve(A, b);
    return {
      name,
      coefficients: x,
      coefficientError: norm(subVec(x, truth)),
      residualNorm: norm(subVec(matVec(A, x), b)),
    };
  });
  return { degree, n, kappa, kappaSquared: kappa * kappa, truth, solvers };
}

/** Seeded train/test data from a smooth truth plus Gaussian noise. */
export function trainTestData(seed = 7) {
  const rng = mulberry32(seed);
  const truth = (x) => Math.sin(2.2 * x) + 0.4 * x;
  const make = (count) =>
    Array.from({ length: count }, () => {
      const x = -1 + 2 * rng();
      return { x, y: truth(x) + 0.25 * gaussian(rng) };
    }).sort((a, b) => a.x - b.x);
  return { truth, train: make(18), test: make(200) };
}

export function degreeSweep(seed = 7, maxDegree = 10) {
  const { train, test } = trainTestData(seed);
  const rows = [];
  for (let degree = 0; degree <= maxDegree; degree += 1) {
    const fit = fitPolynomial(train, degree);
    const testMse =
      test.reduce((sum, p) => sum + (p.y - evaluatePolynomial(fit.coefficients, p.x)) ** 2, 0) /
      test.length;
    rows.push({ degree, trainMse: fit.rss / train.length, testMse, coefficients: fit.coefficients });
  }
  return { train, test, rows };
}

/** Ridge coefficient path for a fixed design as lambda sweeps log-scale. */
export function ridgePath(points, degree, lambdas) {
  const A = designMatrix(points.map((p) => p.x), degree);
  const b = points.map((p) => p.y);
  return lambdas.map((lambda) => {
    const coefficients = ridgeSolve(A, b, lambda);
    const residuals = subVec(b, matVec(A, coefficients));
    return {
      lambda,
      coefficients,
      coefficientNorm: norm(coefficients.slice(1)),
      rss: dot(residuals, residuals),
    };
  });
}

/** Default draggable dataset: gentle curve, one high-leverage point at x=3.4. */
export const DEFAULT_POINTS = [
  { x: -2.6, y: 0.4 },
  { x: -1.9, y: 0.9 },
  { x: -1.2, y: 1.1 },
  { x: -0.5, y: 1.7 },
  { x: 0.2, y: 2.0 },
  { x: 0.9, y: 2.6 },
  { x: 1.6, y: 3.1 },
  { x: 2.3, y: 3.4 },
  { x: 3.7, y: 6.0 },
];
