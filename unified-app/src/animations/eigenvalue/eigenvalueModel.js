/*
 * Eigenvalues, computed exactly where 2x2 allows and by Jacobi rotations
 * for a seeded symmetric matrix. Nothing here is scripted: residuals,
 * convergence rates, transient growth and perturbation shifts are all
 * measured from the matrices themselves.
 */

export const PRESETS = [
  {
    id: 'symmetric',
    label: 'Symmetric [[3,1],[1,2]]',
    A: [[3, 1], [1, 2]],
    note: 'Real eigenvalues, orthogonal eigenvectors. The spectral theorem case.',
  },
  {
    id: 'shear',
    label: 'Triangular [[2,1],[0,1]]',
    A: [[2, 1], [0, 1]],
    note: 'Distinct real eigenvalues, but eigenvectors are not orthogonal.',
  },
  {
    id: 'rotation',
    label: 'Rotation-scaling [[0.8,-0.6],[0.6,0.8]]',
    A: [[0.8, -0.6], [0.6, 0.8]],
    note: 'Complex pair 0.8 ± 0.6i, |λ| = 1: every vector turns, none is invariant.',
  },
  {
    id: 'defective',
    label: 'Defective [[2,1],[0,2]]',
    A: [[2, 1], [0, 2]],
    note: 'λ = 2 twice, but only one eigenvector direction exists.',
  },
  {
    id: 'repeated',
    label: 'Repeated [[2,0],[0,2]]',
    A: [[2, 0], [0, 2]],
    note: 'λ = 2 twice and every direction is an eigenvector. Repeated need not mean defective.',
  },
  {
    id: 'negative',
    label: 'Negative dominant [[-2,0.5],[0,1]]',
    A: [[-2, 0.5], [0, 1]],
    note: 'Dominant λ = -2: power iteration flips sign every step while converging.',
  },
  {
    id: 'nonnormal',
    label: 'Nonnormal [[0.9,10],[0,0.8]]',
    A: [[0.9, 10], [0, 0.8]],
    note: 'Both eigenvalues inside the unit circle, yet ||A^k|| first grows ~25x.',
  },
  {
    id: 'close-gap',
    label: 'Close gap [[1,0.2],[0,0.99]]',
    A: [[1, 0.2], [0, 0.99]],
    note: 'Gap ratio 0.99: power iteration needs hundreds of steps.',
  },
];

export const norm = (v) => Math.hypot(...v);
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const matVec = (A, v) => A.map((row) => dot(row, v));
export const matMul = (A, B) => A.map((row) => B[0].map((_, j) => dot(row, B.map((r) => r[j]))));
export const transpose = (A) => A[0].map((_, j) => A.map((row) => row[j]));
const unit = (v) => {
  const n = norm(v);
  return n === 0 ? v.slice() : v.map((x) => x / n);
};

/** det(A - λI) for 2x2: λ² - tr(A)λ + det(A). */
export function characteristic(A, lambda) {
  const tr = A[0][0] + A[1][1];
  const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
  return lambda * lambda - tr * lambda + det;
}

function eigenvectorFor(A, lambda) {
  // Null vector of A - λI from whichever row is larger (stable choice).
  const rows = [
    [A[0][0] - lambda, A[0][1]],
    [A[1][0], A[1][1] - lambda],
  ];
  const row = norm(rows[0]) >= norm(rows[1]) ? rows[0] : rows[1];
  if (norm(row) < 1e-14) return null; // A = λI: every direction works
  return unit([-row[1], row[0]]);
}

/**
 * Exact 2x2 eigendecomposition via trace/determinant.
 * kind: 'real-distinct' | 'repeated-diagonalizable' | 'defective' | 'complex'
 */
export function eig2(A) {
  const [[a, b], [c, d]] = A;
  const tr = a + d;
  const det = a * d - b * c;
  const disc = tr * tr - 4 * det;
  const scaleRef = Math.max(1, Math.abs(tr * tr), Math.abs(4 * det));
  const isSymmetric = Math.abs(b - c) < 1e-12;
  // Nonnormality: ||A Aᵀ - Aᵀ A||_F, zero iff normal.
  const aat = matMul(A, transpose(A));
  const ata = matMul(transpose(A), A);
  const nonnormality = Math.hypot(...aat.flatMap((row, i) => row.map((x, j) => x - ata[i][j])));

  if (disc < -1e-14 * scaleRef) {
    const re = tr / 2;
    const im = Math.sqrt(-disc) / 2;
    return {
      kind: 'complex',
      eigenvalues: [{ re, im }, { re, im: -im }],
      eigenvectors: [null, null],
      defective: false,
      diagonalizable: false, // over the reals; over C it is
      trace: tr,
      determinant: det,
      discriminant: disc,
      spectralRadius: Math.hypot(re, im),
      rotationAngle: Math.atan2(im, re),
      isSymmetric,
      nonnormality,
      condV: null,
      residuals: [null, null],
    };
  }

  if (Math.abs(disc) <= 1e-14 * scaleRef) {
    const lambda = tr / 2;
    const v = eigenvectorFor(A, lambda);
    const diagonalizable = v === null;
    return {
      kind: diagonalizable ? 'repeated-diagonalizable' : 'defective',
      eigenvalues: [{ re: lambda, im: 0 }, { re: lambda, im: 0 }],
      eigenvectors: diagonalizable ? [[1, 0], [0, 1]] : [v, null],
      defective: !diagonalizable,
      diagonalizable,
      trace: tr,
      determinant: det,
      discriminant: disc,
      spectralRadius: Math.abs(lambda),
      rotationAngle: null,
      isSymmetric,
      nonnormality,
      condV: diagonalizable ? 1 : Infinity,
      residuals: [residual(A, lambda, diagonalizable ? [1, 0] : v), null],
    };
  }

  const root = Math.sqrt(disc);
  const l1 = (tr + root) / 2;
  const l2 = (tr - root) / 2;
  const v1 = eigenvectorFor(A, l1);
  const v2 = eigenvectorFor(A, l2);
  // cond of the eigenvector matrix V = [v1 v2] (unit columns):
  // singular values sqrt(1 ± |v1·v2|).
  const cosBetween = Math.abs(dot(v1, v2));
  const condV = Math.sqrt((1 + cosBetween) / Math.max(1e-300, 1 - cosBetween));
  return {
    kind: 'real-distinct',
    eigenvalues: [{ re: l1, im: 0 }, { re: l2, im: 0 }],
    eigenvectors: [v1, v2],
    defective: false,
    diagonalizable: true,
    trace: tr,
    determinant: det,
    discriminant: disc,
    spectralRadius: Math.max(Math.abs(l1), Math.abs(l2)),
    rotationAngle: null,
    isSymmetric,
    nonnormality,
    condV,
    angleBetween: Math.acos(Math.min(1, cosBetween)),
    residuals: [residual(A, l1, v1), residual(A, l2, v2)],
  };
}

export function residual(A, lambda, v) {
  if (!v) return null;
  const Av = matVec(A, v);
  return norm(Av.map((x, i) => x - lambda * v[i]));
}

/** Rayleigh quotient xᵀAx / xᵀx. Equals λ exactly only on an eigenvector
 *  (for symmetric A it is stationary there, hence the quadratic accuracy). */
export function rayleigh(A, x) {
  return dot(x, matVec(A, x)) / dot(x, x);
}

/**
 * Range of the Rayleigh quotient over all directions. For any A this is
 * the eigenvalue range of the symmetric part (A + Aᵀ)/2 — which for a
 * nonsymmetric A need not contain, or be contained in, A's eigenvalues.
 */
export function rayleighRange(A) {
  const S = [[A[0][0], (A[0][1] + A[1][0]) / 2], [(A[0][1] + A[1][0]) / 2, A[1][1]]];
  const e = eig2(S);
  return { min: e.eigenvalues[1].re, max: e.eigenvalues[0].re };
}

/**
 * Power iteration with honest non-convergence: complex dominant pair or
 * equal-magnitude opposite eigenvalues never settle, and the residual
 * says so instead of a plausible-looking number.
 */
export function powerIteration(A, x0, steps) {
  let x = unit(x0);
  const history = [];
  let signFlips = 0;
  for (let k = 0; k <= steps; k += 1) {
    const lambda = rayleigh(A, x);
    history.push({ k, x: x.slice(), lambda, residual: residual(A, lambda, x) });
    if (k === steps) break;
    const y = matVec(A, x);
    if (norm(y) === 0) break;
    const next = unit(y);
    if (dot(next, x) < 0) signFlips += 1;
    x = next;
  }
  const info = eig2(A);
  const mags = info.eigenvalues.map((e) => Math.hypot(e.re, e.im)).sort((p, q) => q - p);
  const gapRatio = mags[0] === 0 ? 0 : mags[1] / mags[0];
  const last = history[history.length - 1];
  return {
    history,
    gapRatio,
    signFlips,
    converged: last.residual < 1e-10,
    finalResidual: last.residual,
    finalLambda: last.lambda,
    // Steps for the subdominant component to shrink by 1e-6, when the
    // standard theory applies (distinct dominant magnitude).
    stepsFor1e6: gapRatio > 0 && gapRatio < 1
      ? Math.ceil(Math.log(1e-6) / Math.log(gapRatio))
      : (gapRatio === 0 ? 1 : Infinity),
  };
}

/** Operator norm of a 2x2 via the largest singular value. */
export function operatorNorm(A) {
  const ata = matMul(transpose(A), A);
  const e = eig2(ata);
  return Math.sqrt(Math.max(0, e.eigenvalues[0].re));
}

/**
 * Transient growth: ||A^k|| over k. Eigenvalues govern k → ∞; a
 * nonnormal A can amplify enormously first even with ρ(A) < 1.
 */
export function transient(A, maxK = 200) {
  const norms = [];
  let power = [[1, 0], [0, 1]];
  let peak = { k: 0, norm: 1 };
  for (let k = 0; k <= maxK; k += 1) {
    const n = operatorNorm(power);
    norms.push({ k, norm: n });
    if (n > peak.norm) peak = { k, norm: n };
    power = matMul(A, power);
  }
  const info = eig2(A);
  return { norms, peak, spectralRadius: info.spectralRadius, nonnormality: info.nonnormality };
}

/**
 * Perturbation sensitivity. Defective: [[2,1],[ε,2]] has eigenvalues
 * 2 ± √ε — a perturbation ε moves λ by √ε. Symmetric: Weyl bounds the
 * shift by ||E||. Near-defective: cond(V) explodes as eigenvectors align.
 */
export function perturbation(eps) {
  const defective = eig2([[2, 1], [eps, 2]]);
  const symmetric = eig2([[3, 1], [1, 2 + eps]]);
  const symmetricBase = eig2([[3, 1], [1, 2]]);
  const nearDefective = eig2([[2, 1], [0, 2 + eps]]);
  return {
    eps,
    defectiveShift: Math.abs(defective.eigenvalues[0].re - 2),
    sqrtEps: Math.sqrt(Math.abs(eps)),
    symmetricShift: Math.abs(symmetric.eigenvalues[0].re - symmetricBase.eigenvalues[0].re),
    nearDefectiveCondV: nearDefective.condV,
    nearDefectiveAngle: nearDefective.angleBetween,
  };
}

/* Seeded symmetric matrix + Jacobi eigendecomposition (spectral theorem). */

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededSymmetric(n, seed) {
  const rand = mulberry32(seed);
  const M = Array.from({ length: n }, () => Array.from({ length: n }, () => rand() * 2 - 1));
  return M.map((row, i) => row.map((x, j) => (x + M[j][i]) / 2 + (i === j ? n / 2 : 0)));
}

/** Cyclic Jacobi: returns eigenvalues (desc) and orthonormal eigenvector
 *  columns, with reconstruction and orthogonality residuals measured. */
export function jacobiEigen(Ain, sweeps = 60) {
  const n = Ain.length;
  const A = Ain.map((row) => row.slice());
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) off += A[p][q] ** 2;
    if (off < 1e-30) break;
    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(A[p][q]) < 1e-15) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k += 1) {
          const akp = A[k][p];
          const akq = A[k][q];
          A[k][p] = c * akp - s * akq;
          A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const apk = A[p][k];
          const aqk = A[q][k];
          A[p][k] = c * apk - s * aqk;
          A[q][k] = s * apk + c * aqk;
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
  const order = A.map((row, i) => i).sort((i, j) => A[j][j] - A[i][i]);
  const eigenvalues = order.map((i) => A[i][i]);
  const eigenvectors = order.map((i) => V.map((row) => row[i]));
  // Measured residuals: ||A v - λ v||, ||VᵀV - I||, ||Q Λ Qᵀ - A||_F.
  const residuals = eigenvectors.map((v, i) => residual(Ain, eigenvalues[i], v));
  let orthError = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      orthError = Math.max(orthError, Math.abs(dot(eigenvectors[i], eigenvectors[j]) - (i === j ? 1 : 0)));
    }
  }
  let reconError = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      let sum = 0;
      for (let k = 0; k < n; k += 1) sum += eigenvalues[k] * eigenvectors[k][i] * eigenvectors[k][j];
      reconError += (sum - Ain[i][j]) ** 2;
    }
  }
  return {
    eigenvalues,
    eigenvectors,
    residuals,
    orthError,
    reconError: Math.sqrt(reconError),
    trace: Ain.reduce((s, row, i) => s + row[i], 0),
    sumEigenvalues: eigenvalues.reduce((s, x) => s + x, 0),
  };
}

/**
 * Showpiece plan: unit circle, its image under A, eigenvector lines and
 * a test vector carried through `power` applications (renormalised for
 * direction; the true growth ||A^power x|| is reported separately).
 */
export function planEigen(presetId, { angleDeg = 35, power = 6 } = {}) {
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const A = preset.A;
  const info = eig2(A);
  const theta = (angleDeg * Math.PI) / 180;
  const x = [Math.cos(theta), Math.sin(theta)];
  const Ax = matVec(A, x);
  const alignment = Math.abs(dot(unit(Ax), x));
  let y = x.slice();
  const trajectory = [unit(y)];
  for (let k = 0; k < power; k += 1) {
    y = matVec(A, y);
    if (norm(y) > 0) trajectory.push(unit(y));
  }
  const growth = norm(y);
  const lambdaHere = rayleigh(A, x);
  const dominantIndex = info.eigenvalues.reduce(
    (best, e, i) => (Math.hypot(e.re, e.im) > Math.hypot(info.eigenvalues[best].re, info.eigenvalues[best].im) ? i : best), 0);
  const dominant = info.eigenvectors[dominantIndex];
  const angleError = dominant
    ? Math.acos(Math.min(1, Math.abs(dot(unit(y), dominant))))
    : null;
  const peak = transient(A, 60).peak;
  return {
    preset,
    A,
    info,
    x,
    Ax,
    alignment,
    trajectory,
    growth,
    lambdaHere,
    residualHere: residual(A, lambdaHere, x),
    angleError,
    transientPeak: peak,
  };
}
