/*
 * The four fundamental subspaces, computed from a real SVD.
 *
 * A full SVD A = U Σ Vᵀ hands over orthonormal bases for all four spaces at
 * once: the first r columns of V span Row(A), the rest span Null(A); the
 * first r columns of U span Col(A), the rest span Null(Aᵀ). Everything on
 * the page — dimensions, orthogonality residuals, Fredholm tests yᵀb,
 * the affine solution set, rank-at-a-tolerance — is read off those bases,
 * so the claims can be checked against the numbers beside them.
 *
 * Rank here is always rank at a stated relative tolerance
 * (σᵢ > tol · σ₁). With noisy data there is no other kind.
 */

export const clone = (A) => A.map((row) => row.slice());
export const transpose = (A) => A[0].map((_, j) => A.map((row) => row[j]));
export const matVec = (A, x) => A.map((row) => row.reduce((s, a, t) => s + a * x[t], 0));
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = (v) => Math.sqrt(dot(v, v));
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const scale = (a, c) => a.map((v) => v * c);
const columns = (M) => transpose(M);
const fromColumns = (cols, rows) => Array.from({ length: rows }, (_, i) => cols.map((c) => c[i]));

/* Jacobi eigen-decomposition of a symmetric matrix: values descending,
   vectors as columns. Small matrices only — that is all this lesson needs. */
function jacobiEigen(S) {
  const n = S.length;
  const a = clone(S);
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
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
          const akp = a[k][p]; const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const apk = a[p][k]; const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k += 1) {
          const vkp = V[k][p]; const vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = a.map((row, i) => i).sort((x, y) => a[y][y] - a[x][x]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: order.map((i) => V.map((row) => row[i])),
  };
}

/* Complete a set of orthonormal vectors to a full orthonormal basis of R^m
   by Gram–Schmidt against the standard basis. The added vectors span the
   orthogonal complement — for U that complement is Null(Aᵀ). */
function completeBasis(vectors, m) {
  const basis = vectors.slice();
  for (let e = 0; e < m && basis.length < m; e += 1) {
    let v = Array.from({ length: m }, (_, i) => (i === e ? 1 : 0));
    for (const q of basis) v = add(v, scale(q, -dot(q, v)));
    const nv = norm(v);
    if (nv > 1e-10) basis.push(scale(v, 1 / nv));
  }
  return basis;
}

/**
 * Full SVD with complete U (m×m) and V (n×n), plus the four subspace bases
 * at a relative rank tolerance. sigma has min(m,n) meaningful entries;
 * it is padded to length n with zeros so V columns pair up.
 */
export function analyze(A, tolRel = 1e-10) {
  const m = A.length;
  const n = A[0].length;
  const AtA = transpose(A).map((row) => transpose(A).map((col) => dot(row, col)));
  const { values, vectors: vCols } = jacobiEigen(AtA);
  const rawSigma = values.map((v) => Math.sqrt(Math.max(v, 0)));
  const sigmaMax = rawSigma[0] || 0;
  // Singular values at rounding level are zero, not tiny-but-real: without
  // this, a wide matrix reports rank > m from sqrt of Jacobi residue.
  const floor = Math.max(m, n) * Number.EPSILON * sigmaMax;
  const sigma = rawSigma.map((s) => (s <= floor ? 0 : s));
  const rank = sigmaMax === 0 ? 0
    : Math.min(m, n, sigma.filter((s) => s > tolRel * sigmaMax).length);

  const uCols = [];
  for (let j = 0; j < Math.min(m, n); j += 1) {
    if (sigma[j] > floor) {
      uCols.push(scale(matVec(A, vCols[j]), 1 / sigma[j]));
    }
  }
  const U = completeBasis(uCols, m);
  const V = vCols;

  const rowBasis = V.slice(0, rank);
  const nullBasis = V.slice(rank);
  const colBasis = U.slice(0, rank);
  const leftNullBasis = U.slice(rank);

  const maxCross = (X, Y) => X.reduce((mx, x) => Y.reduce(
    (m2, y) => Math.max(m2, Math.abs(dot(x, y))), mx), 0);
  const orthError = (basis) => basis.reduce((mx, x, i) => basis.reduce(
    (m2, y, j) => Math.max(m2, Math.abs(dot(x, y) - (i === j ? 1 : 0))), mx), 0);

  return {
    m, n, sigma, sigmaMax, rank, tolRel,
    U, V, rowBasis, nullBasis, colBasis, leftNullBasis,
    dims: { row: rank, null: n - rank, col: rank, leftNull: m - rank },
    kappa: rank > 0 && sigma[rank - 1] > 0 ? sigmaMax / sigma[rank - 1] : Infinity,
    checks: {
      rowNullCross: maxCross(rowBasis, nullBasis),
      colLeftNullCross: maxCross(colBasis, leftNullBasis),
      basisOrthError: Math.max(orthError(V), orthError(U)),
      aTimesNull: nullBasis.reduce((mx, z) => Math.max(mx, norm(matVec(A, z))), 0),
      atTimesLeftNull: leftNullBasis.reduce(
        (mx, y) => Math.max(mx, norm(matVec(transpose(A), y))), 0),
    },
  };
}

/** Split x into the part A can see (Row) and the part it erases (Null). */
export function decomposeX(A, x, tolRel = 1e-10) {
  const info = analyze(A, tolRel);
  const project = (basis) => basis.reduce(
    (acc, q) => add(acc, scale(q, dot(q, x))), new Array(x.length).fill(0));
  const xRow = project(info.rowBasis);
  const xNull = project(info.nullBasis);
  return {
    info, xRow, xNull,
    Ax: matVec(A, x),
    AxRow: matVec(A, xRow),
    invisibleShare: norm(x) > 0 ? norm(xNull) / norm(x) : 0,
    reconstructionError: norm(add(xRow, xNull).map((v, i) => v - x[i])),
  };
}

/**
 * Solve Ax = b through the SVD bases. xParticular is the minimum-norm
 * solution (it lies in Row(A)); the full solution set is
 * xParticular + Null(A), an affine space of dimension n − r — empty when
 * b has a left-null component. Fredholm: consistent iff yᵀb = 0 for every
 * y in Null(Aᵀ); those tests are returned, not summarised away.
 */
export function solve(A, b, tolRel = 1e-10) {
  const info = analyze(A, tolRel);
  const coeffs = info.colBasis.map((u, i) => dot(u, b) / info.sigma[i]);
  const xParticular = info.rowBasis.reduce(
    (acc, v, i) => add(acc, scale(v, coeffs[i])), new Array(info.n).fill(0));
  const bCol = info.colBasis.reduce(
    (acc, u) => add(acc, scale(u, dot(u, b))), new Array(info.m).fill(0));
  const bLeftNull = b.map((v, i) => v - bCol[i]);
  const fredholm = info.leftNullBasis.map((y) => dot(y, b));
  const residual = norm(matVec(A, xParticular).map((v, i) => v - b[i]));
  return {
    info, xParticular, bCol, bLeftNull, fredholm, residual,
    leftNullNorm: norm(bLeftNull),
    consistent: norm(bLeftNull) <= 1e-9 * Math.max(1, norm(b)),
    affineDim: info.n - info.rank,
  };
}

/** Rank as a function of the tolerance you are willing to call zero. */
export function rankAtTolerance(A, tolRel) {
  return analyze(A, tolRel).rank;
}

/**
 * Two nearly parallel columns: σ₂ ≈ ε/√2, so the matrix is rank 2 in exact
 * arithmetic and rank 1 at any tolerance above ε — and a b with a component
 * along u₂ needs a solution of size ~1/ε. Rank is a decision, priced here.
 */
export function nearDeficient(eps) {
  return [[1, 1], [0, eps], [1, 1]];
}

export function amplification(A) {
  const info = analyze(A, 0);
  const smallest = info.sigma[Math.min(info.m, info.n) - 1];
  return {
    sigma: info.sigma,
    kappa: smallest > 0 ? info.sigmaMax / smallest : Infinity,
    // ||x|| needed to produce a unit b along the weakest column direction.
    weakestGain: smallest > 0 ? 1 / smallest : Infinity,
  };
}

/* ---------------- Identifiability: duplicate feature ---------------- */

/** Data whose third feature is exactly feature1 + feature2: Null(X) ≠ {0}. */
export const DATA_X = [
  [1, 0, 1], [0, 1, 1], [1, 1, 2], [2, 1, 3], [1, 2, 3], [3, 1, 4],
];
export const TRUE_W = [2, -1, 0.5];

/**
 * w and w + t·z (z in Null(X)) give identical predictions on every row:
 * the weights are not identifiable, only their row-space part is. Ridge
 * resolves the ambiguity by shrinking — its solution has exactly zero
 * null component at every λ, at the price of biasing the visible part.
 */
export function identifiability(t, lambda) {
  const y = matVec(DATA_X, TRUE_W);
  const info = analyze(DATA_X, 1e-10);
  const z = info.nullBasis[0];
  const wShifted = add(TRUE_W, scale(z, t));
  const predShifted = matVec(DATA_X, wShifted);
  // Ridge via SVD filter factors σ/(σ²+λ).
  const ridge = info.rowBasis.reduce((acc, v, i) => {
    const s = info.sigma[i];
    return add(acc, scale(v, (s / (s * s + lambda)) * dot(info.colBasis[i], y)));
  }, [0, 0, 0]);
  const nullComponent = (w) => Math.abs(dot(z, w));
  return {
    info, y, z, wShifted,
    predictionGap: norm(predShifted.map((v, i) => v - y[i])),
    shiftedNorm: norm(wShifted),
    ridge,
    ridgeNullComponent: nullComponent(ridge),
    ridgePredictionError: norm(matVec(DATA_X, ridge).map((v, i) => v - y[i])),
    trueNullComponent: nullComponent(TRUE_W),
  };
}

/* ---------------- Presets ---------------- */

export const PRESETS = [
  {
    id: 'rank-deficient',
    label: 'Rank-deficient 3×3',
    A: [[1, 2, 3], [2, 4, 6], [1, 1, 1]],
    note: 'Row 2 is twice row 1: rank 2, so one invisible input direction and one unreachable output direction.',
  },
  {
    id: 'tall',
    label: 'Tall 4×2, full column rank',
    A: [[1, 0], [0, 1], [1, 1], [2, -1]],
    note: 'No null space — every input is visible — but two left-null directions: most b are unreachable.',
  },
  {
    id: 'wide',
    label: 'Wide 2×4, full row rank',
    A: [[1, 0, 1, 2], [0, 1, 1, -1]],
    note: 'Every b is reachable, but two input directions are erased: solutions form a 2-D affine plane.',
  },
  {
    id: 'full',
    label: 'Full rank 3×3',
    A: [[2, 1, 0], [1, 3, 1], [0, 1, 2]],
    note: 'Rank 3: null and left-null spaces are {0}, exactly one solution for every b.',
  },
  {
    id: 'zero',
    label: 'Zero matrix 3×3',
    A: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
    note: 'Rank 0: everything is invisible, nothing is reachable. The edge case, shown not hidden.',
  },
];

export { columns, fromColumns };

/**
 * Showpiece plan: x = visible part + c·(null vector), b = Ax + t·(left-null
 * vector). Moving c slides x along Null(A) and Ax does not move; moving t
 * lifts b out of Col(A) and the residual is exactly |t|. Both are computed
 * from the bases above, so the plate cannot drift from the lesson.
 */
export function planSubspaces(matrixId, { nullAmount = 1, leftAmount = 0.6, eps = 1e-3 } = {}) {
  const A = matrixId === 'near'
    ? nearDeficient(eps)
    : PRESETS.find((p) => p.id === matrixId).A;
  const info = analyze(A, 1e-10);
  const x0 = info.n === 2 ? [1, -1] : [1, -1, 2];
  const { xRow } = decomposeX(A, x0, 1e-10);
  const z = info.nullBasis[0] || null;
  const y = info.leftNullBasis[0] || null;
  const x = z ? add(xRow, scale(z, nullAmount)) : xRow;
  const Ax = matVec(A, x);
  const b = y ? add(Ax, scale(y, leftAmount)) : Ax;
  const solved = solve(A, b, 1e-10);
  return {
    A, info, xVisible: xRow, x, Ax, b, z, y,
    residual: solved.residual,
    consistent: solved.consistent,
    fredholm: solved.fredholm,
    invisibleNorm: z ? Math.abs(nullAmount) : 0,
  };
}
