const SINGULAR_EPSILON = 1e-12;

function requireVector2(value, name) {
  if (!Array.isArray(value) || value.length !== 2 || value.some((item) => !Number.isFinite(item))) {
    throw new TypeError(`${name} must be a finite 2D vector`);
  }
}

export function determinant(b1, b2) {
  requireVector2(b1, 'b1');
  requireVector2(b2, 'b2');
  return b1[0] * b2[1] - b2[0] * b1[1];
}

export function solveCoordinates({ b1, b2, vector }) {
  requireVector2(vector, 'vector');
  const det = determinant(b1, b2);
  if (Math.abs(det) <= SINGULAR_EPSILON) throw new RangeError('basis is singular');
  return [
    (vector[0] * b2[1] - b2[0] * vector[1]) / det,
    (b1[0] * vector[1] - vector[0] * b1[1]) / det,
  ];
}

export function reconstruct({ b1, b2, coordinates }) {
  requireVector2(coordinates, 'coordinates');
  return [
    coordinates[0] * b1[0] + coordinates[1] * b2[0],
    coordinates[0] * b1[1] + coordinates[1] * b2[1],
  ];
}

export function conditionNumber2({ b1, b2 }) {
  const det = determinant(b1, b2);
  const trace = b1[0] ** 2 + b1[1] ** 2 + b2[0] ** 2 + b2[1] ** 2;
  const discriminant = Math.sqrt(Math.max(0, trace ** 2 - 4 * det ** 2));
  const lambdaMax = (trace + discriminant) / 2;
  const lambdaMin = (trace - discriminant) / 2;
  if (lambdaMin <= SINGULAR_EPSILON) return Number.POSITIVE_INFINITY;
  return Math.sqrt(lambdaMax / lambdaMin);
}

function norm2(vector) {
  return Math.hypot(...vector);
}

export function perturbationAmplification({ b1, b2, vector, perturbation }) {
  requireVector2(perturbation, 'perturbation');
  const original = solveCoordinates({ b1, b2, vector });
  const perturbedVector = vector.map((value, index) => value + perturbation[index]);
  const perturbed = solveCoordinates({ b1, b2, vector: perturbedVector });
  const coordinateDelta = perturbed.map((value, index) => value - original[index]);
  const inputDeltaNorm = norm2(perturbation);
  const coordinateDeltaNorm = norm2(coordinateDelta);
  return {
    original,
    perturbed,
    coordinateDelta,
    inputDeltaNorm,
    coordinateDeltaNorm,
    amplification: inputDeltaNorm === 0 ? 0 : coordinateDeltaNorm / inputDeltaNorm,
  };
}

export function scaleBasis({ b1, b2, factor }) {
  if (!Number.isFinite(factor) || factor === 0) throw new RangeError('factor must be finite and non-zero');
  return {
    b1: b1.map((value) => value * factor),
    b2: b2.map((value) => value * factor),
  };
}

// --- Matrices are [[a, b], [c, d]] (rows). P has the new basis vectors as COLUMNS. ---
// Convention used everywhere on the page: x = P [x]_B, so [x]_B = P^-1 x,
// and an operator A (standard coords) reads A' = P^-1 A P in basis B.

function requireMatrix2(value, name) {
  if (!Array.isArray(value) || value.length !== 2) throw new TypeError(`${name} must be a 2x2 matrix`);
  value.forEach((row, i) => requireVector2(row, `${name}[${i}]`));
}

export function matrixFromBasis({ b1, b2 }) {
  requireVector2(b1, 'b1');
  requireVector2(b2, 'b2');
  return [[b1[0], b2[0]], [b1[1], b2[1]]];
}

export function determinantMatrix(m) {
  requireMatrix2(m, 'm');
  return m[0][0] * m[1][1] - m[0][1] * m[1][0];
}

export function inverse2(m) {
  const det = determinantMatrix(m);
  if (Math.abs(det) <= SINGULAR_EPSILON) throw new RangeError('matrix is singular');
  return [[m[1][1] / det, -m[0][1] / det], [-m[1][0] / det, m[0][0] / det]];
}

export function transpose2(m) {
  requireMatrix2(m, 'm');
  return [[m[0][0], m[1][0]], [m[0][1], m[1][1]]];
}

export function matMul(a, b) {
  requireMatrix2(a, 'a');
  requireMatrix2(b, 'b');
  return [
    [a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1]],
    [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1]],
  ];
}

export function matVec(m, v) {
  requireMatrix2(m, 'm');
  requireVector2(v, 'v');
  return [m[0][0] * v[0] + m[0][1] * v[1], m[1][0] * v[0] + m[1][1] * v[1]];
}

export function trace2(m) {
  requireMatrix2(m, 'm');
  return m[0][0] + m[1][1];
}

// Characteristic polynomial lambda^2 - trace*lambda + det.
export function characteristicCoefficients(m) {
  return { quadratic: 1, linear: -trace2(m), constant: determinantMatrix(m) };
}

// Eigenvalues as {re, im} pairs; im = 0 for real, conjugate pair otherwise.
export function eigenvalues2(m) {
  const trace = trace2(m);
  const det = determinantMatrix(m);
  const discriminant = trace * trace - 4 * det;
  if (discriminant >= 0) {
    const root = Math.sqrt(discriminant);
    return [
      { re: (trace + root) / 2, im: 0 },
      { re: (trace - root) / 2, im: 0 },
    ];
  }
  const root = Math.sqrt(-discriminant) / 2;
  return [
    { re: trace / 2, im: root },
    { re: trace / 2, im: -root },
  ];
}

// A' = P^-1 A P: the same operator, written in basis B.
export function similarityTransform(operator, basis) {
  const p = matrixFromBasis(basis);
  return matMul(matMul(inverse2(p), operator), p);
}

// Rows of P^-1 are the dual (reciprocal) basis: row i dotted with b_j is delta_ij,
// which is exactly how coordinate i is extracted: [x]_B,i = dual_i . x.
export function dualBasis(basis) {
  const inv = inverse2(matrixFromBasis(basis));
  return [inv[0], inv[1]];
}

export function gramMatrix(basis) {
  const p = matrixFromBasis(basis);
  return matMul(transpose2(p), p);
}

export function isOrthogonalBasis(basis, tolerance = 1e-9) {
  const gram = gramMatrix(basis);
  return Math.abs(gram[0][1]) <= tolerance && Math.abs(gram[1][0]) <= tolerance;
}

export function isOrthonormalBasis(basis, tolerance = 1e-9) {
  const gram = gramMatrix(basis);
  return (
    Math.abs(gram[0][0] - 1) <= tolerance &&
    Math.abs(gram[1][1] - 1) <= tolerance &&
    Math.abs(gram[0][1]) <= tolerance
  );
}

// Basis b1 = (1,0), b2 at angle theta: as theta -> 0 the basis collapses,
// kappa ~ 2/theta and coordinates of a fixed vector blow up with cancellation.
export function nearParallelSweep({ vector, anglesDegrees }) {
  requireVector2(vector, 'vector');
  if (!Array.isArray(anglesDegrees) || anglesDegrees.length === 0) {
    throw new TypeError('anglesDegrees must be a non-empty array');
  }
  return anglesDegrees.map((degrees) => {
    if (!Number.isFinite(degrees) || degrees <= 0 || degrees >= 180) {
      throw new RangeError('angle must be in (0, 180) degrees');
    }
    const theta = (degrees * Math.PI) / 180;
    const basis = { b1: [1, 0], b2: [Math.cos(theta), Math.sin(theta)] };
    const coordinates = solveCoordinates({ ...basis, vector });
    return {
      degrees,
      basis,
      coordinates,
      coordinateNorm: norm2(coordinates),
      kappa: conditionNumber2(basis),
      determinant: determinant(basis.b1, basis.b2),
    };
  });
}

export const OPERATORS = [
  {
    id: 'stretch',
    name: 'Stretch [[2,1],[1,2]]',
    matrix: [[2, 1], [1, 2]],
    note: 'Eigenvalues 3 and 1 along (1,1) and (1,−1). In that eigenbasis it is diagonal.',
  },
  {
    id: 'shear',
    name: 'Shear [[1,1],[0,1]]',
    matrix: [[1, 1], [0, 1]],
    note: 'Defective: eigenvalue 1 twice but only one eigenvector direction, so no basis diagonalises it. Best possible is Jordan form.',
  },
  {
    id: 'rotation',
    name: 'Rotation 90° [[0,−1],[1,0]]',
    matrix: [[0, -1], [1, 0]],
    note: 'Eigenvalues ±i: no real eigenbasis at all, yet trace 0 and det 1 in every basis.',
  },
];

export const EIGENBASIS = { b1: [1, 1], b2: [1, -1] };
