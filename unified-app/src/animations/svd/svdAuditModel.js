// Exact and seeded fixtures for the SVD audit plate.
// Everything here computes: Eckart-Young errors are closed form in the
// spectrum, the centering fixture is constructed so its singular values are
// known exactly, and the randomized / noise fixtures run the real algorithm
// on seeded matrices with planted ground truth.

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianMatrix(rows, cols, seed) {
  const random = mulberry32(seed);
  const matrix = [];
  for (let i = 0; i < rows; i += 1) {
    const row = [];
    for (let j = 0; j < cols; j += 1) {
      const u = Math.max(random(), 1e-12);
      const v = random();
      row.push(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
    }
    matrix.push(row);
  }
  return matrix;
}

export function transpose(matrix) {
  return matrix[0].map((_, col) => matrix.map((row) => row[col]));
}

export function multiply(left, right) {
  return left.map((row) => right[0].map((_, col) => (
    row.reduce((sum, value, index) => sum + value * right[index][col], 0)
  )));
}

export function frobeniusNorm(matrix) {
  return Math.sqrt(matrix.flat().reduce((sum, value) => sum + value * value, 0));
}

// Orthonormal basis for the columns, modified Gram-Schmidt.
export function orthonormalize(matrix) {
  const columns = transpose(matrix).map((column) => [...column]);
  const basis = [];
  for (const column of columns) {
    const residual = [...column];
    for (const q of basis) {
      const dot = residual.reduce((sum, value, i) => sum + value * q[i], 0);
      for (let i = 0; i < residual.length; i += 1) residual[i] -= dot * q[i];
    }
    const norm = Math.hypot(...residual);
    if (norm > 1e-12) basis.push(residual.map((value) => value / norm));
  }
  return transpose(basis);
}

// Eigendecomposition of a symmetric matrix by cyclic Jacobi rotations.
// Returns eigenvalues largest first with matching eigenvector columns.
export function symmetricEigen(input) {
  const n = input.length;
  const a = input.map((row) => [...row]);
  const vectors = a.map((row, i) => row.map((_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) off += a[p][q] * a[p][q];
    }
    if (off < 1e-24) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        for (let i = 0; i < n; i += 1) {
          const aip = a[i][p];
          const aiq = a[i][q];
          a[i][p] = c * aip - s * aiq;
          a[i][q] = s * aip + c * aiq;
        }
        for (let i = 0; i < n; i += 1) {
          const api = a[p][i];
          const aqi = a[q][i];
          a[p][i] = c * api - s * aqi;
          a[q][i] = s * api + c * aqi;
        }
        for (let i = 0; i < n; i += 1) {
          const vip = vectors[i][p];
          const viq = vectors[i][q];
          vectors[i][p] = c * vip - s * viq;
          vectors[i][q] = s * vip + c * viq;
        }
      }
    }
  }
  const order = a.map((row, i) => i).sort((x, y) => a[y][y] - a[x][x]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: vectors.map((row) => order.map((i) => row[i])),
  };
}

export function symmetricEigenvalues(input) {
  return symmetricEigen(input).values;
}

export function singularValues(matrix) {
  const gram = multiply(transpose(matrix), matrix);
  return symmetricEigenvalues(gram).map((value) => Math.sqrt(Math.max(0, value)));
}

// --- Eckart-Young: one truncation, three different error numbers. ---

export const AUDIT_SPECTRUM = Object.freeze([12, 7, 4, 2, 1]);

export function eckartYoung(spectrum, rank) {
  const dropped = spectrum.slice(rank);
  const totalEnergy = spectrum.reduce((sum, value) => sum + value * value, 0);
  const keptEnergy = spectrum.slice(0, rank).reduce((sum, value) => sum + value * value, 0);
  return {
    frobenius: Math.sqrt(dropped.reduce((sum, value) => sum + value * value, 0)),
    spectral: dropped.length ? dropped[0] : 0,
    nuclear: dropped.reduce((sum, value) => sum + value, 0),
    energyShare: keptEnergy / totalEnergy,
  };
}

export function storageCount(rows, cols, rank) {
  return { full: rows * cols, truncated: rank * (rows + cols + 1) };
}

// --- Degeneracy: equal singular values make the vectors arbitrary. ---

// A = 2I has sigma1 = sigma2 = 2, so U = V = any rotation reconstructs it
// exactly. Returns the reconstruction error and where u1 points.
export function degenerateRotation(theta) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const q = [[c, -s], [s, c]];
  const sigma = [[2, 0], [0, 2]];
  const rebuilt = multiply(multiply(q, sigma), transpose(q));
  const error = Math.max(
    Math.abs(rebuilt[0][0] - 2), Math.abs(rebuilt[0][1]),
    Math.abs(rebuilt[1][0]), Math.abs(rebuilt[1][1] - 2),
  );
  return { error, u1AngleDegrees: (theta * 180) / Math.PI };
}

// Sign flips come in pairs: flipping u1 alone breaks A, flipping u1 and v1
// together changes nothing. Measured on the lesson's own example spectrum.
export function signFlipErrors() {
  const u = [[0.6, -0.8], [0.8, 0.6]];
  const v = [[1, 0], [0, 1]];
  const sigma = [[5, 0], [0, 1]];
  const target = multiply(multiply(u, sigma), transpose(v));
  const flipColumn = (matrix, col) => matrix.map((row) => row.map(
    (value, j) => (j === col ? -value : value),
  ));
  const distance = (a, b) => frobeniusNorm(a.map((row, i) => row.map((value, j) => value - b[i][j])));
  return {
    flipUOnly: distance(multiply(multiply(flipColumn(u, 0), sigma), transpose(v)), target),
    flipBoth: distance(
      multiply(multiply(flipColumn(u, 0), sigma), transpose(flipColumn(v, 0))),
      target,
    ),
  };
}

// --- Centering: an uncentered SVD spends its first component on the mean. ---

// Four rows. Centered part has singular values exactly 3 and 1; adding a
// mean of (mean, 0) to every row makes the uncentered singular values
// exactly sqrt(4*mean^2 + 9) and 1, with v1 = (1, 0): the mean direction.
export function centeringAudit(mean) {
  const sigma1 = Math.sqrt(4 * mean * mean + 9);
  return {
    uncentered: [sigma1, 1],
    centered: [3, 1],
    meanEnergyShare: (4 * mean * mean) / (4 * mean * mean + 10),
    firstComponentEnergyShare: (sigma1 * sigma1) / (sigma1 * sigma1 + 1),
  };
}

// --- Randomized SVD against the Eckart-Young optimum, same matrix. ---

const RANDOMIZED = { rows: 24, cols: 18, rank: 3, maxOversample: 10 };
let randomizedFixture = null;

function buildRandomizedFixture() {
  if (randomizedFixture) return randomizedFixture;
  const { rows, cols, rank, maxOversample } = RANDOMIZED;
  const spectrum = Array.from({ length: cols }, (_, i) => 20 * 0.72 ** i);
  const u = orthonormalize(gaussianMatrix(rows, cols, 20261227));
  const v = orthonormalize(gaussianMatrix(cols, cols, 20261228));
  const scaled = u.map((row) => row.map((value, j) => value * spectrum[j]));
  const matrix = multiply(scaled, transpose(v));
  const sketch = gaussianMatrix(cols, rank + maxOversample, 20261229);
  randomizedFixture = { matrix, spectrum, sketch };
  return randomizedFixture;
}

export function randomizedSvdAudit(oversample, powerIterations) {
  const { matrix, spectrum, sketch } = buildRandomizedFixture();
  const { rank } = RANDOMIZED;
  const width = rank + oversample;
  const omega = sketch.map((row) => row.slice(0, width));
  let y = multiply(matrix, omega);
  for (let step = 0; step < powerIterations; step += 1) {
    const q = orthonormalize(y);
    const z = orthonormalize(multiply(transpose(matrix), q));
    y = multiply(matrix, z);
  }
  const q = orthonormalize(y);
  // Truncate the small projected matrix to the target rank: keeping all
  // width components would be a rank-(k+p) approximation, not rank-k.
  const projected = multiply(transpose(q), matrix);
  const gram = multiply(projected, transpose(projected));
  const { values, vectors } = symmetricEigen(gram);
  const topVectors = vectors.map((row) => row.slice(0, rank));
  const topValues = values.slice(0, rank).map((value) => Math.sqrt(Math.max(0, value)));
  const right = multiply(
    transpose(topVectors),
    projected,
  ).map((row, i) => row.map((value) => value / topValues[i]));
  const scaledLeft = multiply(q, topVectors)
    .map((row) => row.map((value, j) => value * topValues[j]));
  const approximation = multiply(scaledLeft, right);
  const residual = matrix.map((row, i) => row.map((value, j) => value - approximation[i][j]));
  const error = frobeniusNorm(residual);
  const optimal = eckartYoung(spectrum, rank).frobenius;
  return { error, optimal, ratio: error / optimal, width };
}

// --- Noise floor: pure noise has large singular values, signal must clear
// the bulk before its direction is recoverable at all. ---

const NOISE = { rows: 40, cols: 30 };
let noiseFixture = null;

function buildNoiseFixture() {
  if (noiseFixture) return noiseFixture;
  const noise = gaussianMatrix(NOISE.rows, NOISE.cols, 20261230);
  const uRaw = gaussianMatrix(NOISE.rows, 1, 20261231).flat();
  const vRaw = gaussianMatrix(NOISE.cols, 1, 20261232).flat();
  const uNorm = Math.hypot(...uRaw);
  const vNorm = Math.hypot(...vRaw);
  noiseFixture = {
    noise,
    u: uRaw.map((value) => value / uNorm),
    v: vRaw.map((value) => value / vNorm),
    noiseSpectrum: singularValues(noise),
  };
  return noiseFixture;
}

function topSingularPair(matrix) {
  let vector = gaussianMatrix(matrix[0].length, 1, 20261233).flat();
  for (let step = 0; step < 200; step += 1) {
    const left = matrix.map((row) => row.reduce((sum, value, j) => sum + value * vector[j], 0));
    const next = transpose(matrix).map((row) => row.reduce(
      (sum, value, i) => sum + value * left[i],
      0,
    ));
    const norm = Math.hypot(...next);
    vector = next.map((value) => value / norm);
  }
  const left = matrix.map((row) => row.reduce((sum, value, j) => sum + value * vector[j], 0));
  const sigma = Math.hypot(...left);
  return { sigma, left: left.map((value) => value / sigma), right: vector };
}

export function noiseFloorAudit(signal) {
  const { noise, u, v, noiseSpectrum } = buildNoiseFixture();
  const matrix = noise.map((row, i) => row.map((value, j) => value + signal * u[i] * v[j]));
  const top = topSingularPair(matrix);
  return {
    sigma1: top.sigma,
    alignment: Math.abs(top.left.reduce((sum, value, i) => sum + value * u[i], 0)),
    noiseTop: noiseSpectrum[0],
    noiseBottom: noiseSpectrum[noiseSpectrum.length - 1],
    marchenkoPasturEdge: Math.sqrt(NOISE.rows) + Math.sqrt(NOISE.cols),
    marchenkoPasturFloor: Math.sqrt(NOISE.rows) - Math.sqrt(NOISE.cols),
    bbpThreshold: (NOISE.rows * NOISE.cols) ** 0.25,
  };
}
