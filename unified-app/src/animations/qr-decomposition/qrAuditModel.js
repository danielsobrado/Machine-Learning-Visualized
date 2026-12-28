// Audit fixtures for QR decomposition. Everything here runs the real
// algorithms in double precision; the Läuchli and Kahan matrices are the
// standard counterexamples, and the least-squares fixture has known
// coefficients so both solvers are measured against ground truth.

const dot = (u, v) => u.reduce((sum, value, i) => sum + value * v[i], 0);
const norm = (u) => Math.sqrt(dot(u, u));
const columnsOf = (A) => A[0].map((_, j) => A.map((row) => row[j]));

export function orthogonalityError(Q) {
  let worst = 0;
  for (let i = 0; i < Q.length; i += 1) {
    for (let j = 0; j < Q.length; j += 1) {
      worst = Math.max(worst, Math.abs(dot(Q[i], Q[j]) - (i === j ? 1 : 0)));
    }
  }
  return worst;
}

// Classical Gram-Schmidt: every projection coefficient is computed from the
// original column. With reorthogonalize, a second pass subtracts what the
// first pass left behind ("twice is enough").
export function classicalGramSchmidt(A, reorthogonalize = false) {
  const columns = columnsOf(A);
  const Q = [];
  for (let j = 0; j < columns.length; j += 1) {
    let v = [...columns[j]];
    const passes = reorthogonalize ? 2 : 1;
    for (let pass = 0; pass < passes; pass += 1) {
      const source = pass === 0 ? columns[j] : v;
      for (let i = 0; i < j; i += 1) {
        const r = dot(Q[i], source);
        v = v.map((value, k) => value - r * Q[i][k]);
      }
    }
    const length = norm(v);
    Q.push(v.map((value) => value / length));
  }
  return Q;
}

// Modified Gram-Schmidt: each direction is removed from every later column
// as soon as it is known, so later projections see the cleaned column.
export function modifiedGramSchmidt(A) {
  const columns = columnsOf(A).map((column) => [...column]);
  const Q = [];
  for (let j = 0; j < columns.length; j += 1) {
    const length = norm(columns[j]);
    const q = columns[j].map((value) => value / length);
    Q.push(q);
    for (let k = j + 1; k < columns.length; k += 1) {
      const r = dot(q, columns[k]);
      columns[k] = columns[k].map((value, i) => value - r * q[i]);
    }
  }
  return Q;
}

// Householder QR. Returns thin Q (columns) and R. The reflector sign is
// chosen so v = x - alpha*e1 adds magnitudes instead of cancelling them.
export function householderQr(A) {
  const m = A.length;
  const n = A[0].length;
  const R = A.map((row) => [...row]);
  let Q = Array.from({ length: m }, (_, i) => (
    Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))
  ));
  for (let k = 0; k < n; k += 1) {
    const x = R.slice(k).map((row) => row[k]);
    const alpha = -Math.sign(x[0] || 1) * norm(x);
    const v = [...x];
    v[0] -= alpha;
    const vLength = norm(v);
    if (vLength === 0) continue;
    const u = v.map((value) => value / vLength);
    for (let j = k; j < n; j += 1) {
      const d = 2 * dot(u, R.slice(k).map((row) => row[j]));
      for (let i = k; i < m; i += 1) R[i][j] -= d * u[i - k];
    }
    Q = Q.map((row) => {
      const d = 2 * dot(u, row.slice(k));
      return row.map((value, j) => (j >= k ? value - d * u[j - k] : value));
    });
  }
  return { Q: columnsOf(Q).slice(0, n), R: R.slice(0, n) };
}

// Läuchli matrix: three columns that agree on a large first entry and differ
// only by eps. Its condition number grows like 1/eps, which separates the
// orthogonality loss of the three algorithms by orders of magnitude.
export function lauchliAudit(logEps) {
  const eps = 10 ** -logEps;
  const A = [[1, 1, 1], [eps, 0, 0], [0, eps, 0], [0, 0, eps]];
  return {
    eps,
    classical: orthogonalityError(classicalGramSchmidt(A)),
    reorthogonalized: orthogonalityError(classicalGramSchmidt(A, true)),
    modified: orthogonalityError(modifiedGramSchmidt(A)),
    householder: orthogonalityError(householderQr(A).Q),
  };
}

// The reflector for x = (1, eps): choosing alpha = +||x|| makes the first
// entry of v a difference of nearly equal numbers; at eps = 1e-8 it rounds
// to exactly zero and the reflector direction is garbage. The other sign
// adds the magnitudes.
export function householderSignAudit(logEps) {
  const eps = 10 ** -logEps;
  const x = [1, eps];
  const length = norm(x);
  return {
    eps,
    cancelling: x[0] - length,
    adding: x[0] + length,
  };
}

// Column pivoting on A = [[delta, 1], [0, 1]]: in the given order the R
// diagonal goes delta then 1, so a rank test that stops at the first small
// diagonal reads the wrong story. Pivoting takes the large column first and
// the diagonal decreases, exposing the near-dependence in the last entry.
export function pivotingAudit(logDelta) {
  const delta = 10 ** -logDelta;
  const A = [[delta, 1], [0, 1]];
  const swapped = [[1, delta], [1, 0]];
  const diag = (M) => {
    const { R } = householderQr(M);
    return [Math.abs(R[0][0]), Math.abs(R[1][1])];
  };
  return { delta, plain: diag(A), pivoted: diag(swapped) };
}

// Kahan matrix: upper triangular, every column has norm exactly 1 (so column
// pivoting never swaps), R diagonal ends at s^(n-1) — yet the smallest
// singular value is far smaller. Pivoted QR usually reveals rank; this is
// the standard case where it does not, and only the SVD tells the truth.
export function kahanAudit(n, s = 0.9) {
  const c = Math.sqrt(1 - s * s);
  const A = Array.from({ length: n }, (_, i) => (
    Array.from({ length: n }, (_, j) => {
      if (j < i) return 0;
      if (j === i) return s ** i;
      return -c * (s ** i);
    })
  ));
  // sigma_min by inverse iteration on A^T A, using triangular solves.
  const solveUpper = (b) => {
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i -= 1) {
      x[i] = (b[i] - dot(A[i].slice(i + 1), x.slice(i + 1))) / A[i][i];
    }
    return x;
  };
  const solveLowerTranspose = (b) => {
    const x = new Array(n).fill(0);
    for (let i = 0; i < n; i += 1) {
      let sum = b[i];
      for (let k = 0; k < i; k += 1) sum -= A[k][i] * x[k];
      x[i] = sum / A[i][i];
    }
    return x;
  };
  let v = Array.from({ length: n }, (_, i) => 1 + (i % 3));
  v = v.map((value) => value / norm(v));
  let lambda = 0;
  for (let step = 0; step < 200; step += 1) {
    const w = solveLowerTranspose(solveUpper(v));
    lambda = dot(v, w);
    const length = norm(w);
    v = w.map((value) => value / length);
  }
  return {
    n,
    lastDiagonal: s ** (n - 1),
    sigmaMin: 1 / Math.sqrt(lambda),
    columnNorm: norm(columnsOf(A)[n - 1]),
  };
}

function solveLinear(A, b) {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let k = 0; k < n; k += 1) {
    let pivot = k;
    for (let i = k; i < n; i += 1) {
      if (Math.abs(M[i][k]) > Math.abs(M[pivot][k])) pivot = i;
    }
    [M[k], M[pivot]] = [M[pivot], M[k]];
    for (let i = k + 1; i < n; i += 1) {
      const factor = M[i][k] / M[k][k];
      for (let j = k; j <= n; j += 1) M[i][j] -= factor * M[k][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    x[i] = (M[i][n] - dot(M[i].slice(0, n), x)) / M[i][i];
  }
  return x;
}

// Least squares on a monomial basis: b is built from known coefficients, so
// coefficient error is measurable. The normal equations square the condition
// number; Householder QR does not. Both residuals stay tiny — the residual
// cannot tell you the coefficients are wrong.
export function leastSquaresAudit(degree) {
  const points = 30;
  const A = Array.from({ length: points }, (_, i) => {
    const x = i / (points - 1);
    return Array.from({ length: degree + 1 }, (_, j) => x ** j);
  });
  const truth = new Array(degree + 1).fill(1);
  const b = A.map((row) => dot(row, truth));
  const columns = columnsOf(A);
  const normalMatrix = columns.map((c1) => columns.map((c2) => dot(c1, c2)));
  const normalRhs = columns.map((column) => dot(column, b));
  const normalX = solveLinear(normalMatrix, normalRhs);

  const { Q, R } = householderQr(A);
  const y = Q.map((q) => dot(q, b));
  const qrX = new Array(degree + 1).fill(0);
  for (let i = degree; i >= 0; i -= 1) {
    qrX[i] = (y[i] - dot(R[i], qrX)) / R[i][i];
  }

  const coefficientError = (x) => Math.max(...x.map((value, i) => Math.abs(value - truth[i])));
  const residual = (x) => norm(A.map((row, i) => dot(row, x) - b[i]));
  return {
    degree,
    normalError: coefficientError(normalX),
    normalResidual: residual(normalX),
    qrError: coefficientError(qrX),
    qrResidual: residual(qrX),
  };
}
