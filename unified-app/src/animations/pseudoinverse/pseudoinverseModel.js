// Pseudoinverse model: Moore–Penrose A+ via SVD, Penrose conditions,
// projections AA+ / A+A, truncated-SVD and ridge filter factors.
// Pure functions, no dependencies. The one-sided Jacobi SVD follows the
// same approach as low-rank-approximation/lowRankModel.js (duplicated
// here rather than imported across animations).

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
export const addVec = (a, b) => a.map((x, i) => x + b[i]);
export const scaleVec = (a, s) => a.map((x) => x * s);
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

export function frobeniusNorm(A) {
  validateMatrix(A);
  return Math.sqrt(A.flat().reduce((sum, x) => sum + x * x, 0));
}

const maxAbsDiff = (A, B) => Math.max(...A.flatMap((row, i) => row.map((x, j) => Math.abs(x - B[i][j]))));

/**
 * SVD A = U diag(sigma) V^T via one-sided Jacobi rotations on the columns
 * of A (no A^T A, so small singular values keep relative accuracy).
 * sigma sorted descending; U and V are arrays of column vectors. For wide
 * matrices the extra U columns are zero (no direction exists in R^m);
 * zero singular values in tall matrices get an orthonormal U completion.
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
    const v = V.map((row) => row[j]);
    const pivot = v.reduce((best, x, i) => (Math.abs(x) > Math.abs(v[best]) ? i : best), 0);
    const sign = v[pivot] < 0 ? -1 : 1;
    components.push({
      sigma,
      u: sigma > 0 ? W.map((row) => (sign * row[j]) / sigma) : new Array(m).fill(0),
      v: v.map((x) => sign * x),
    });
  }
  components.sort((a, b) => b.sigma - a.sigma);
  const sigmaMax = components.length ? components[0].sigma : 0;
  const zeroTol = Math.max(m, n) * Number.EPSILON * sigmaMax;
  const placed = [];
  for (const component of components) {
    if (component.sigma <= zeroTol) {
      component.sigma = 0;
      component.u = new Array(m).fill(0);
      let best = null;
      for (let basisIndex = 0; basisIndex < m; basisIndex += 1) {
        let vec = Array.from({ length: m }, (_, i) => (i === basisIndex ? 1 : 0));
        for (const q of placed) {
          const d = dot(vec, q);
          vec = vec.map((x, i) => x - d * q[i]);
        }
        const len = norm(vec);
        if (!best || len > best.norm) best = { vec, norm: len };
      }
      if (best && best.norm > 1e-9) component.u = best.vec.map((x) => x / best.norm);
    }
    if (component.u.some((x) => x !== 0)) placed.push(component.u);
  }
  return {
    sigma: components.map((c) => c.sigma),
    U: components.map((c) => c.u),
    V: components.map((c) => c.v),
    rows: m,
    cols: n,
  };
}

/** Numerical rank: singular values above rcond * sigma_max. */
export function numericalRank(sigma, rcond = 1e-12) {
  if (!sigma.length || sigma[0] === 0) return 0;
  return sigma.filter((s) => s > rcond * sigma[0]).length;
}

/**
 * Moore–Penrose pseudoinverse A+ = sum over kept directions of
 * (1/sigma_i) v_i u_i^T. Directions with sigma <= rcond*sigma_max are
 * dropped (truncated SVD); the default rcond keeps every numerically
 * nonzero direction, giving the true Moore–Penrose inverse.
 */
export function pinv(A, rcond = 1e-12) {
  const { sigma, U, V, rows, cols } = svd(A);
  const out = zeros(cols, rows);
  const cutoff = rcond * (sigma[0] ?? 0);
  sigma.forEach((s, i) => {
    if (s <= cutoff || s === 0) return;
    for (let r = 0; r < cols; r += 1) {
      for (let c = 0; c < rows; c += 1) out[r][c] += (V[i][r] * U[i][c]) / s;
    }
  });
  return out;
}

/** x+ = A+ b: minimum-norm least-squares solution. */
export function pinvSolve(A, b, rcond = 1e-12) {
  validateVector(b, A.length);
  return matVec(pinv(A, rcond), b);
}

/** The four Penrose conditions, as max-abs errors (all ~0 for true A+). */
export function penroseErrors(A, Aplus) {
  const AAplus = matMul(A, Aplus);
  const AplusA = matMul(Aplus, A);
  return [
    maxAbsDiff(matMul(AAplus, A), A), // A A+ A = A
    maxAbsDiff(matMul(AplusA, Aplus), Aplus), // A+ A A+ = A+
    maxAbsDiff(transpose(AAplus), AAplus), // (A A+)^T = A A+
    maxAbsDiff(transpose(AplusA), AplusA), // (A+ A)^T = A+ A
  ];
}

/** AA+ projects onto col(A); A+A projects onto the row space. */
export function projections(A, rcond = 1e-12) {
  const Aplus = pinv(A, rcond);
  return { ontoColumnSpace: matMul(A, Aplus), ontoRowSpace: matMul(Aplus, A) };
}

/** Orthonormal basis for null(A): right singular vectors with sigma ~ 0. */
export function nullspaceBasis(A, rcond = 1e-12) {
  const { sigma, V } = svd(A);
  const cutoff = rcond * (sigma[0] ?? 0);
  return V.filter((_, i) => sigma[i] <= cutoff);
}

/**
 * Filter factors: how each singular direction's coefficient u_i^T b is
 * scaled into x. Pseudoinverse 1/sigma, truncated 1/sigma or 0,
 * ridge sigma/(sigma^2+lambda) — which tends to 1/sigma as lambda -> 0
 * for sigma > 0 and to 0 at sigma = 0, smoothing the discontinuity.
 */
export function filterFactor(sigma, mode, { rcond = 0.01, sigmaMax = 1, lambda = 0.01 } = {}) {
  if (!(sigma >= 0)) throw new RangeError('sigma must be non-negative');
  if (mode === 'pinv') return sigma === 0 ? 0 : 1 / sigma;
  if (mode === 'truncated') return sigma > rcond * sigmaMax ? 1 / sigma : 0;
  if (mode === 'ridge') {
    if (!(lambda > 0)) throw new RangeError('lambda must be positive');
    return sigma / (sigma * sigma + lambda);
  }
  throw new RangeError(`unknown filter mode ${mode}`);
}

/** Ridge solution x_lambda = (A^T A + lambda I)^-1 A^T b via SVD filters. */
export function ridgeSolve(A, b, lambda) {
  validateVector(b, A.length);
  if (!(lambda > 0)) throw new RangeError('lambda must be positive');
  const { sigma, U, V, cols } = svd(A);
  const x = new Array(cols).fill(0);
  sigma.forEach((s, i) => {
    const coeff = filterFactor(s, 'ridge', { lambda }) * dot(U[i], b);
    for (let r = 0; r < cols; r += 1) x[r] += coeff * V[i][r];
  });
  return x;
}

/** Per-direction breakdown of x+ = sum (u_i^T b / sigma_i) v_i. */
export function directionBreakdown(A, b) {
  validateVector(b, A.length);
  const { sigma, U } = svd(A);
  return sigma.map((s, i) => ({
    sigma: s,
    coefficient: dot(U[i], b),
    contribution: s === 0 ? 0 : dot(U[i], b) / s,
  }));
}

export const CASES = [
  {
    id: 'tall',
    name: 'Tall: overdetermined',
    shape: '4×2, full column rank',
    formula: 'A⁺ = (AᵀA)⁻¹Aᵀ — left inverse, A⁺A = I',
    outcome: 'No exact solution: A⁺b is the unique least-squares fit. AA⁺b is b projected onto col(A); the residual is orthogonal to every column.',
    A: [[1, 0], [1, 1], [1, 2], [1, 3]],
    b: [1.1, 1.9, 3.2, 3.8],
  },
  {
    id: 'wide',
    name: 'Wide: underdetermined',
    shape: '1×2, full row rank',
    formula: 'A⁺ = Aᵀ(AAᵀ)⁻¹ — right inverse, AA⁺ = I',
    outcome: 'Infinitely many exact solutions on the line 2x₁ + x₂ = 5. A⁺b = (2, 1) is the one closest to the origin: minimum norm, no null-space component.',
    A: [[2, 1]],
    b: [5],
  },
  {
    id: 'deficient',
    name: 'Rank-deficient',
    shape: '2×2, rank 1, singular',
    formula: 'A⁺ = VΣ⁺Uᵀ — invert only σ₁ = 2, drop σ₂ = 0',
    outcome: 'Both extremes at once: b is off col(A) (least squares) and solutions are non-unique (minimum norm). A⁺b = (1.25, 1.25) does both.',
    A: [[1, 1], [1, 1]],
    b: [2, 3],
  },
];

/** Deterministic pseudo-random matrix for tests / Penrose checks. */
export function seededMatrix(rows, cols, seed = 7) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => rand() * 4 - 2));
}
