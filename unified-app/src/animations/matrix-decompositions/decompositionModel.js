/*
 * Choosing a decomposition, computed exactly on small matrices.
 *
 * Every factorisation here is implemented, not illustrated: LU with and
 * without partial pivoting (with the growth factor measured), Householder
 * QR against classical and modified Gram–Schmidt (orthogonality loss
 * measured), Cholesky with its failure point reported instead of masked,
 * 2×2 eigenanalysis with eigenvector conditioning, and an SVD from the
 * Jacobi eigen-decomposition of AᵀA. Residuals and backward errors are
 * computed from the factors, so a claim on the page can be checked
 * against the numbers beside it.
 */

export const clone = (A) => A.map((row) => row.slice());
export const transpose = (A) => A[0].map((_, j) => A.map((row) => row[j]));
export const identity = (n) => Array.from({ length: n }, (_, i) => (
  Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
));
export const matMul = (A, B) => A.map((row) => (
  B[0].map((_, j) => row.reduce((sum, a, t) => sum + a * B[t][j], 0))
));
export const matVec = (A, x) => A.map((row) => row.reduce((sum, a, t) => sum + a * x[t], 0));
export const frobenius = (A) => Math.sqrt(A.flat().reduce((s, v) => s + v * v, 0));
export const maxAbs = (A) => Math.max(...A.flat().map(Math.abs));
const norm2 = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));

export function residualNorm(A, factorsProduct) {
  return frobenius(A.map((row, i) => row.map((v, j) => v - factorsProduct[i][j])));
}

/** Componentwise backward error of a computed solve: ||b-Ax||/(||A|| ||x||+||b||). */
export function backwardError(A, x, b) {
  const r = matVec(A, x).map((v, i) => b[i] - v);
  return norm2(r) / (frobenius(A) * norm2(x) + norm2(b));
}

/* ---------------- LU ---------------- */

/**
 * LU with optional partial pivoting. Returns P, L, U, the growth factor
 * max|U|/max|A|, and ok=false with the failing pivot when elimination
 * hits an exact zero pivot (shown, never patched with a tiny number).
 */
export function lu(A, { pivot = true } = {}) {
  const n = A.length;
  const U = clone(A);
  const L = identity(n);
  const P = identity(n);
  let maxSeen = maxAbs(A);
  for (let k = 0; k < n; k += 1) {
    if (pivot) {
      let p = k;
      for (let i = k + 1; i < n; i += 1) if (Math.abs(U[i][k]) > Math.abs(U[p][k])) p = i;
      if (p !== k) {
        [U[k], U[p]] = [U[p], U[k]];
        [P[k], P[p]] = [P[p], P[k]];
        for (let j = 0; j < k; j += 1) [L[k][j], L[p][j]] = [L[p][j], L[k][j]];
      }
    }
    if (U[k][k] === 0) {
      return { ok: false, failedAt: k, P, L, U, growth: maxSeen / maxAbs(A) };
    }
    for (let i = k + 1; i < n; i += 1) {
      const f = U[i][k] / U[k][k];
      L[i][k] = f;
      for (let j = k; j < n; j += 1) U[i][j] -= f * U[k][j];
      U[i][k] = 0;
    }
    maxSeen = Math.max(maxSeen, maxAbs(U));
  }
  return { ok: true, P, L, U, growth: maxSeen / maxAbs(A) };
}

export function solveLU({ P, L, U }, b) {
  const n = U.length;
  const y = matVec(P, b);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < i; j += 1) y[i] -= L[i][j] * y[j];
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = y[i];
    for (let j = i + 1; j < n; j += 1) s -= U[i][j] * x[j];
    x[i] = s / U[i][i];
  }
  return x;
}

/** Wilkinson's growth example: partial pivoting still grows by 2^(n-1). */
export function wilkinson(n) {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
    if (i === j || j === n - 1) return 1;
    return i > j ? -1 : 0;
  }));
}

/* ---------------- QR ---------------- */

function householderQR(A) {
  const m = A.length;
  const n = A[0].length;
  const R = clone(A);
  const Q = identity(m);
  for (let k = 0; k < Math.min(n, m - 1); k += 1) {
    const x = R.slice(k).map((row) => row[k]);
    const alpha = -Math.sign(x[0] || 1) * norm2(x);
    const v = x.slice();
    v[0] -= alpha;
    const vv = v.reduce((s, t) => s + t * t, 0);
    if (vv === 0) continue;
    for (let j = k; j < n; j += 1) {
      const dot = v.reduce((s, t, i) => s + t * R[k + i][j], 0);
      for (let i = 0; i < v.length; i += 1) R[k + i][j] -= (2 * dot / vv) * v[i];
    }
    for (let i = 0; i < m; i += 1) {
      const dot = v.reduce((s, t, r) => s + t * Q[i][k + r], 0);
      for (let r = 0; r < v.length; r += 1) Q[i][k + r] -= (2 * dot / vv) * v[r];
    }
  }
  return { Q, R };
}

function gramSchmidt(A, modified) {
  const m = A.length;
  const n = A[0].length;
  const Qcols = [];
  const R = Array.from({ length: n }, () => new Array(n).fill(0));
  const work = transpose(A).map((col) => col.slice());
  for (let j = 0; j < n; j += 1) {
    let v = work[j].slice();
    if (modified) {
      for (let i = 0; i < j; i += 1) {
        R[i][j] = Qcols[i].reduce((s, q, t) => s + q * v[t], 0);
        v = v.map((t, r) => t - R[i][j] * Qcols[i][r]);
      }
    } else {
      for (let i = 0; i < j; i += 1) {
        R[i][j] = Qcols[i].reduce((s, q, t) => s + q * work[j][t], 0);
      }
      for (let i = 0; i < j; i += 1) v = v.map((t, r) => t - R[i][j] * Qcols[i][r]);
    }
    R[j][j] = norm2(v);
    Qcols.push(R[j][j] === 0 ? v : v.map((t) => t / R[j][j]));
  }
  const Q = Array.from({ length: m }, (_, i) => Qcols.map((col) => col[i]));
  return { Q, R };
}

export function qr(A, method = 'householder') {
  const { Q, R } = method === 'householder'
    ? householderQR(A)
    : gramSchmidt(A, method === 'modified');
  const QtQ = matMul(transpose(Q), Q);
  const orthLoss = frobenius(QtQ.map((row, i) => row.map((v, j) => v - (i === j ? 1 : 0))));
  return { Q, R, orthLoss, residual: residualNorm(A, matMul(Q, R)) };
}

/** Läuchli matrix: columns nearly parallel, the classic GS stress test. */
export function lauchli(eps) {
  return [
    [1, 1, 1],
    [eps, 0, 0],
    [0, eps, 0],
    [0, 0, eps],
  ];
}

/* ---------------- Cholesky ---------------- */

/** Returns ok=false with the step and the non-positive pivot when A is not SPD. */
export function cholesky(A) {
  const n = A.length;
  const L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j = 0; j < n; j += 1) {
    let d = A[j][j];
    for (let k = 0; k < j; k += 1) d -= L[j][k] ** 2;
    if (!(d > 0)) return { ok: false, failedAt: j, pivot: d, L };
    L[j][j] = Math.sqrt(d);
    for (let i = j + 1; i < n; i += 1) {
      let s = A[i][j];
      for (let k = 0; k < j; k += 1) s -= L[i][k] * L[j][k];
      L[i][j] = s / L[j][j];
    }
  }
  return { ok: true, L, residual: residualNorm(A, matMul(L, transpose(L))) };
}

export const isSymmetric = (A) => A.every((row, i) => row.every((v, j) => Math.abs(v - A[j][i]) < 1e-12));

/* ---------------- Eigen (2×2, analytic) ---------------- */

/**
 * Exact 2×2 eigenanalysis. Defective (repeated eigenvalue, one direction)
 * and near-defective cases report cond(V) so the instability is a number,
 * not a warning label. Complex pairs are reported as such.
 */
export function eigen2(A) {
  const [[a, b], [c, d]] = A;
  const trace = a + d;
  const det = a * d - b * c;
  const disc = trace * trace / 4 - det;
  if (disc < 0) {
    return {
      complex: true, real: trace / 2, imag: Math.sqrt(-disc),
      defective: false, condV: Infinity,
    };
  }
  const root = Math.sqrt(disc);
  const values = [trace / 2 + root, trace / 2 - root];
  const vectorFor = (lambda) => {
    const candidates = [[b, lambda - a], [lambda - d, c]];
    const v = norm2(candidates[0]) >= norm2(candidates[1]) ? candidates[0] : candidates[1];
    const n = norm2(v);
    return n === 0 ? null : v.map((t) => t / n);
  };
  const vectors = values.map(vectorFor);
  const defective = disc === 0 || vectors.some((v) => v === null)
    || Math.abs(vectors[0][0] * vectors[1][1] - vectors[0][1] * vectors[1][0]) < 1e-14;
  let condV = Infinity;
  if (!defective) {
    const V = [[vectors[0][0], vectors[1][0]], [vectors[0][1], vectors[1][1]]];
    const s = singularValues(V);
    condV = s[0] / s[1];
  }
  // Non-normality: ||AᵀA − AAᵀ||_F, zero exactly for normal matrices.
  const AtA = matMul(transpose(A), A);
  const AAt = matMul(A, transpose(A));
  const nonNormality = frobenius(AtA.map((row, i) => row.map((v, j) => v - AAt[i][j])));
  return { complex: false, values, vectors, defective, condV, nonNormality };
}

/* ---------------- SVD via Jacobi on AᵀA ---------------- */

function jacobiEigen(S) {
  const n = S.length;
  const a = clone(S);
  const V = identity(n);
  for (let sweep = 0; sweep < 100; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) off += a[p][q] ** 2;
    if (off < 1e-30) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-18) continue;
        const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        for (let k = 0; k < n; k += 1) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const apk = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k += 1) {
          const vkp = V[k][p];
          const vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = a.map((row, i) => [row[i], i]).sort((x, y) => y[0] - x[0]);
  return {
    values: order.map(([v]) => v),
    vectors: order.map(([, i]) => V.map((row) => row[i])),
  };
}

export function svd(A) {
  const m = A.length;
  const n = A[0].length;
  const { values, vectors } = jacobiEigen(matMul(transpose(A), A));
  const sigma = values.map((v) => Math.sqrt(Math.max(v, 0)));
  const V = Array.from({ length: n }, (_, i) => vectors.map((col) => col[i]));
  const U = Array.from({ length: m }, () => new Array(n).fill(0));
  vectors.forEach((v, j) => {
    if (sigma[j] > 1e-14) {
      const Av = matVec(A, v);
      for (let i = 0; i < m; i += 1) U[i][j] = Av[i] / sigma[j];
    }
  });
  const Sigma = Array.from({ length: n }, (_, i) => (
    Array.from({ length: n }, (_, j) => (i === j ? sigma[i] : 0))
  ));
  return {
    U, sigma, V,
    residual: residualNorm(A, matMul(matMul(U, Sigma), transpose(V))),
    kappa: sigma[sigma.length - 1] > 0 ? sigma[0] / sigma[sigma.length - 1] : Infinity,
    rank: sigma.filter((s) => s > 1e-12 * (sigma[0] || 1)).length,
  };
}

export const singularValues = (A) => svd(A).sigma;
export const conditionNumber = (A) => svd(A).kappa;

/* ---------------- Least squares: normal equations vs QR ---------------- */

export function vandermonde(n, degree) {
  return Array.from({ length: n }, (_, i) => {
    const x = i / (n - 1);
    return Array.from({ length: degree + 1 }, (_, j) => x ** j);
  });
}

/**
 * Solve min||Ax-b|| with known true coefficients, both ways, on identical
 * inputs. Normal equations square κ; the measured coefficient error shows it.
 */
export function leastSquaresCompare(A, trueX) {
  const b = matVec(A, trueX);
  const AtA = matMul(transpose(A), A);
  const Atb = matVec(transpose(A), b);
  const neFactor = lu(AtA);
  const neX = neFactor.ok ? solveLU(neFactor, Atb) : null;
  const { Q, R } = qr(A, 'householder');
  const n = A[0].length;
  const qty = matVec(transpose(Q), b);
  const qrX = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = qty[i];
    for (let j = i + 1; j < n; j += 1) s -= R[i][j] * qrX[j];
    qrX[i] = s / R[i][i];
  }
  const err = (x) => (x ? norm2(x.map((v, i) => v - trueX[i])) / norm2(trueX) : Infinity);
  return {
    kappa: conditionNumber(A),
    kappaSquared: conditionNumber(AtA),
    normalError: err(neX),
    qrError: err(qrX),
  };
}

/* ---------------- Costs and reuse ---------------- */

/**
 * Leading flop counts for dense square n×n (convention: multiply-add = 2).
 * SVD/eig are iterative; their constants are typical, stated as such.
 */
export function factorCosts(n) {
  return [
    { id: 'cholesky', name: 'Cholesky', factor: n ** 3 / 3, solve: 2 * n * n, storage: n * (n + 1) / 2, needs: 'SPD' },
    { id: 'lu', name: 'LU (pivoted)', factor: 2 * n ** 3 / 3, solve: 2 * n * n, storage: n * n, needs: 'square' },
    { id: 'qr', name: 'QR (Householder)', factor: 4 * n ** 3 / 3, solve: 3 * n * n, storage: n * n, needs: 'any shape' },
    { id: 'eigen', name: 'Eigen (nonsymmetric)', factor: 25 * n ** 3, solve: null, storage: n * n, needs: 'square, diagonalizable' },
    { id: 'svd', name: 'SVD', factor: 9 * n ** 3, solve: 3 * n * n, storage: 2 * n * n, needs: 'any shape' },
  ];
}

/** Factor once + k triangular solves vs refactoring (or inverting) per RHS. */
export function reuseCost(n, rhs, method = 'lu') {
  const row = factorCosts(n).find((r) => r.id === method);
  return {
    factorOnce: row.factor + rhs * row.solve,
    refactorEach: rhs * (row.factor + row.solve),
    explicitInverse: 2 * n ** 3 + rhs * 2 * n * n,
  };
}

/* ---------------- Presets ---------------- */

export const PRESETS = [
  {
    id: 'well',
    label: 'Well-behaved',
    A: [[4, 1, 0.5], [1, 5, 1], [0.5, 1, 6]],
    note: 'Symmetric positive definite: every method works, Cholesky is cheapest.',
  },
  {
    id: 'tiny-pivot',
    label: 'Tiny pivot',
    A: [[1e-12, 1], [1, 1]],
    note: 'Perfectly invertible, but elimination without pivoting divides by 1e-12.',
  },
  {
    id: 'wilkinson',
    label: 'Wilkinson growth',
    A: wilkinson(6),
    note: 'Partial pivoting is not a guarantee: growth is exactly 2^(n−1) here.',
  },
  {
    id: 'indefinite',
    label: 'Indefinite symmetric',
    A: [[1, 2], [2, 1]],
    note: 'Symmetric but eigenvalues 3 and −1: Cholesky must fail, and say where.',
  },
  {
    id: 'defective',
    label: 'Defective',
    A: [[2, 1], [0, 2]],
    note: 'One eigenvalue, one eigenvector direction. No eigenbasis exists.',
  },
  {
    id: 'nonnormal',
    label: 'Non-normal',
    A: [[1, 10], [0, 1.1]],
    note: 'Eigenvalues look tame; eigenvector conditioning does not.',
  },
  {
    id: 'rectangular',
    label: 'Rectangular',
    A: [[1, 2], [3, 1], [0, 4], [2, 2]],
    note: '4×2: LU, Cholesky and eigen do not apply. QR and SVD do.',
  },
  {
    id: 'rank-deficient',
    label: 'Rank-deficient',
    A: [[1, 2, 3], [2, 4, 6], [1, 1, 1]],
    note: 'Row 2 is twice row 1. Only the SVD reports the rank honestly.',
  },
];
