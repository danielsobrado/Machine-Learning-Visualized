// Low-rank approximation model: real SVD (one-sided Jacobi), truncated
// reconstruction, Eckart–Young error formulas, storage accounting and
// deterministic preset matrices. Pure functions, no dependencies.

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

export function gaussianSampler(seed) {
  const rand = mulberry32(seed);
  let spare = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = rand() * 2 - 1;
      v = rand() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const factor = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * factor;
    return u * factor;
  };
}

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

export const zeros = (rows, cols) => Array.from({ length: rows }, () => new Array(cols).fill(0));

export function frobeniusNorm(A) {
  validateMatrix(A);
  return Math.sqrt(A.flat().reduce((sum, x) => sum + x * x, 0));
}

export function subtract(A, B) {
  const { rows, cols } = validateMatrix(A);
  validateMatrix(B);
  return A.map((row, i) => row.map((x, j) => x - B[i][j])).slice(0, rows).map((row) => row.slice(0, cols));
}

/**
 * Full SVD A = U diag(sigma) V^T via one-sided Jacobi rotations, which
 * orthogonalise the columns of A directly (no A^T A, so small singular
 * values keep relative accuracy). Returns sigma sorted descending,
 * U as an array of column vectors, V as an array of column vectors.
 */
export function svd(A) {
  const { rows: m, cols: n } = validateMatrix(A);
  const W = A.map((row) => [...row]); // becomes U * diag(sigma)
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
    // Deterministic sign: largest-magnitude entry of v is positive.
    const pivot = v.reduce((best, x, i) => (Math.abs(x) > Math.abs(v[best]) ? i : best), 0);
    const sign = v[pivot] < 0 ? -1 : 1;
    components.push({
      sigma,
      u: sigma > 0 ? W.map((row) => (sign * row[j]) / sigma) : new Array(m).fill(0),
      v: v.map((x) => sign * x),
    });
  }
  components.sort((a, b) => b.sigma - a.sigma);
  // Zero singular values have no direction from A: complete U with an
  // orthonormal complement so U stays a genuine orthogonal basis.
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
          const d = vec.reduce((sum, x, i) => sum + x * q[i], 0);
          vec = vec.map((x, i) => x - d * q[i]);
        }
        const norm = Math.sqrt(vec.reduce((sum, x) => sum + x * x, 0));
        if (!best || norm > best.norm) best = { vec, norm };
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

/** Rank-1 layer sigma_i * u_i * v_i^T (0-indexed i). */
export function rankOneLayer(decomp, i) {
  const { sigma, U, V, rows, cols } = decomp;
  if (!Number.isInteger(i) || i < 0 || i >= sigma.length) throw new RangeError(`layer index ${i} out of range`);
  const out = zeros(rows, cols);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) out[r][c] = sigma[i] * U[i][r] * V[i][c];
  }
  return out;
}

/** Truncated SVD A_k = sum_{i<k} sigma_i u_i v_i^T. k may be 0..min(m,n). */
export function truncate(decomp, k) {
  const { sigma, rows, cols } = decomp;
  if (!Number.isInteger(k) || k < 0 || k > sigma.length) throw new RangeError(`rank ${k} out of range`);
  const out = zeros(rows, cols);
  for (let i = 0; i < k; i += 1) {
    const layer = rankOneLayer(decomp, i);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) out[r][c] += layer[r][c];
    }
  }
  return out;
}

// Eckart–Young: these errors are attained by A_k and no rank-k matrix does better.
export function frobeniusError(sigma, k) {
  return Math.sqrt(sigma.slice(k).reduce((sum, s) => sum + s * s, 0));
}

export function spectralError(sigma, k) {
  return k < sigma.length ? sigma[k] : 0;
}

export function energyCaptured(sigma, k) {
  const total = sigma.reduce((sum, s) => sum + s * s, 0);
  if (total === 0) return 1;
  return sigma.slice(0, k).reduce((sum, s) => sum + s * s, 0) / total;
}

export function cumulativeEnergy(sigma) {
  return sigma.map((_, i) => energyCaptured(sigma, i + 1));
}

/** Numbers stored for A_k as k singular triples: k*(m + n + 1) vs m*n. */
export function storageNumbers(rows, cols, k) {
  return k * (rows + cols + 1);
}

export function matrixRank(A, relTol = 1e-9) {
  const { sigma } = svd(A);
  if (sigma.length === 0 || sigma[0] === 0) return 0;
  return sigma.filter((s) => s > relTol * sigma[0]).length;
}

/** Error of projecting onto a random k-dim column space: a rank-k competitor
 *  that Eckart–Young says can never beat A_k. */
export function randomProjectionError(A, k, seed = 7) {
  const { rows: m, cols: n } = validateMatrix(A);
  if (k === 0) return frobeniusNorm(A);
  const gauss = gaussianSampler(seed);
  const basis = [];
  for (let j = 0; j < k; j += 1) {
    let vec = Array.from({ length: m }, () => gauss());
    for (const q of basis) {
      const d = vec.reduce((sum, x, i) => sum + x * q[i], 0);
      vec = vec.map((x, i) => x - d * q[i]);
    }
    const norm = Math.sqrt(vec.reduce((sum, x) => sum + x * x, 0));
    basis.push(vec.map((x) => x / norm));
  }
  const approx = zeros(m, n);
  for (const q of basis) {
    for (let c = 0; c < n; c += 1) {
      let coeff = 0;
      for (let r = 0; r < m; r += 1) coeff += q[r] * A[r][c];
      for (let r = 0; r < m; r += 1) approx[r][c] += coeff * q[r];
    }
  }
  return frobeniusNorm(subtract(A, approx));
}

export function loraParams(dOut, dIn, r) {
  return r * (dOut + dIn);
}

export function loraExample(dOut = 4096, dIn = 4096, r = 8) {
  const full = dOut * dIn;
  const adapter = loraParams(dOut, dIn, r);
  return { full, adapter, fraction: adapter / full };
}

// ---- Deterministic preset matrices (24x24) ----

const SIZE = 24;

function orthonormalColumns(count, dim, seed) {
  const gauss = gaussianSampler(seed);
  const basis = [];
  for (let j = 0; j < count; j += 1) {
    let vec = Array.from({ length: dim }, () => gauss());
    for (const q of basis) {
      const d = vec.reduce((sum, x, i) => sum + x * q[i], 0);
      vec = vec.map((x, i) => x - d * q[i]);
    }
    const norm = Math.sqrt(vec.reduce((sum, x) => sum + x * x, 0));
    basis.push(vec.map((x) => x / norm));
  }
  return basis;
}

function fromSpectrum(sigmas, seed) {
  const U = orthonormalColumns(sigmas.length, SIZE, seed);
  const V = orthonormalColumns(sigmas.length, SIZE, seed + 1000);
  const A = zeros(SIZE, SIZE);
  sigmas.forEach((sigma, i) => {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) A[r][c] += sigma * U[i][r] * V[i][c];
    }
  });
  return A;
}

function imagePattern() {
  const A = zeros(SIZE, SIZE);
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      let value = 0.15 + 0.35 * (c / (SIZE - 1)); // horizontal gradient
      const dr = r - 8;
      const dc = c - 8;
      if (dr * dr + dc * dc <= 30) value += 0.85; // disc
      if (Math.abs(r - c - 6) <= 1) value += 0.7; // diagonal stripe
      if (r >= 17 && r <= 21 && c >= 3 && c <= 20) value += (c % 4 < 2 ? 0.75 : 0.1); // bars
      A[r][c] = value;
    }
  }
  return A;
}

function noisySignal() {
  const signal = fromSpectrum([12, 8, 5], 42);
  const gauss = gaussianSampler(1234);
  return signal.map((row) => row.map((x) => x + 0.28 * gauss()));
}

export const PRESETS = [
  {
    id: 'image',
    label: 'Image-like pattern',
    note: 'A gradient, a disc, a stripe and bars. Smooth structure compresses well; sharp edges need the tail of the spectrum.',
    build: imagePattern,
  },
  {
    id: 'fast-decay',
    label: 'Fast spectrum decay',
    note: 'Singular values shrink by ~45% each step. A few components capture almost all the energy — the case low-rank methods hope for.',
    build: () => fromSpectrum(Array.from({ length: SIZE }, (_, i) => 10 * 0.55 ** i), 11),
  },
  {
    id: 'slow-decay',
    label: 'Slow spectrum decay',
    note: 'Singular values fall like 1/sqrt(i+1). No small k is faithful; compression here costs real error at every rank.',
    build: () => fromSpectrum(Array.from({ length: SIZE }, (_, i) => 10 / Math.sqrt(i + 1)), 23),
  },
  {
    id: 'noisy',
    label: 'Signal + noise (true rank 3)',
    note: 'A rank-3 signal plus Gaussian noise. The spectrum has a cliff after σ₃, then a flat noise floor: k = 3 recovers the signal, larger k starts fitting noise.',
    build: noisySignal,
    buildSignal: () => fromSpectrum([12, 8, 5], 42),
    trueRank: 3,
  },
];
