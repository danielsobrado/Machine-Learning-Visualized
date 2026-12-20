// Projection matrices: orthogonal P = A(AᵀA)⁻¹Aᵀ onto col(A); for a single
// direction u this is uuᵀ/|u|². Orthogonal projections are idempotent
// (P² = P) AND symmetric (Pᵀ = P); oblique projections keep idempotence
// but lose symmetry, and the residual is no longer perpendicular.

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const norm = (a) => Math.hypot(a[0], a[1]);
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const scale = (a, k) => [a[0] * k, a[1] * k];

export function unitFromAngle(degrees) {
  const rad = (degrees * Math.PI) / 180;
  return [Math.cos(rad), Math.sin(rad)];
}

export function angleOf([x, y]) {
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// P = uuᵀ / |u|² — orthogonal projection onto span{u}.
export function projectionMatrix(u) {
  const denom = dot(u, u);
  if (denom === 0) throw new RangeError('projection direction must be nonzero');
  return [
    [(u[0] * u[0]) / denom, (u[0] * u[1]) / denom],
    [(u[1] * u[0]) / denom, (u[1] * u[1]) / denom],
  ];
}

export const applyMatrix = (m, v) => [m[0][0] * v[0] + m[0][1] * v[1], m[1][0] * v[0] + m[1][1] * v[1]];

export function matMul(a, b) {
  return [
    [a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1]],
    [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1]],
  ];
}

export const transpose = (m) => [
  [m[0][0], m[1][0]],
  [m[0][1], m[1][1]],
];

export const trace = (m) => m[0][0] + m[1][1];
export const determinant2 = (m) => m[0][0] * m[1][1] - m[0][1] * m[1][0];

// Real eigenvalues of a 2×2 (projection matrices have real spectrum 0/1).
export function eigenvalues2(m) {
  const tr = trace(m);
  const disc = Math.max(0, (tr / 2) ** 2 - determinant2(m));
  const root = Math.sqrt(disc);
  return [tr / 2 + root, tr / 2 - root];
}

function maxAbsDiff(a, b) {
  return Math.max(
    Math.abs(a[0][0] - b[0][0]),
    Math.abs(a[0][1] - b[0][1]),
    Math.abs(a[1][0] - b[1][0]),
    Math.abs(a[1][1] - b[1][1]),
  );
}

export function verifyProjection(p) {
  return {
    idempotentError: maxAbsDiff(matMul(p, p), p),
    symmetryError: maxAbsDiff(transpose(p), p),
    trace: trace(p),
    eigenvalues: eigenvalues2(p),
  };
}

// Orthogonal projection of b onto span{u}: p = ((u·b)/(u·u)) u, e = b − p.
export function projectVector(b, u) {
  const denom = dot(u, u);
  if (denom === 0) throw new RangeError('projection direction must be nonzero');
  const coeff = dot(u, b) / denom;
  const p = scale(u, coeff);
  const e = sub(b, p);
  return { p, e, coeff };
}

// Oblique projection onto span{u} along residual direction d:
// decompose b = αu + βd, keep αu. Matrix form P = [u 0]·[u d]⁻¹.
// Idempotent for any d not parallel to u; symmetric only when d ⊥ u.
export function obliqueMatrix(u, d) {
  const det = u[0] * d[1] - u[1] * d[0];
  if (Math.abs(det) < 1e-12) throw new RangeError('residual direction must not be parallel to u');
  // [u d]⁻¹ = 1/det [[d1, -d0], [-u1, u0]]; P = [[u0,0],[u1,0]] · that.
  return [
    [(u[0] * d[1]) / det, (-u[0] * d[0]) / det],
    [(u[1] * d[1]) / det, (-u[1] * d[0]) / det],
  ];
}

export function projectOblique(b, u, d) {
  const p = applyMatrix(obliqueMatrix(u, d), b);
  return { p, e: sub(b, p) };
}

// --- PCA: line through the centroid minimising residual sum of squares ---
export const DATA_POINTS = [
  [-2.4, -1.5],
  [-1.8, -0.7],
  [-1.1, -0.9],
  [-0.4, -0.1],
  [0.2, 0.5],
  [0.9, 0.4],
  [1.5, 1.2],
  [2.2, 1.4],
  [2.7, 2.1],
  [-0.9, 0.6],
  [1.1, -0.5],
];

export function centroid(points) {
  const n = points.length;
  return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}

// RSS of projecting centred points onto a line at `degrees` (residual =
// perpendicular distance). Minimised by the first principal component.
export function rssAtAngle(points, degrees) {
  const c = centroid(points);
  const u = unitFromAngle(degrees);
  return points.reduce((sum, point) => {
    const { e } = projectVector(sub(point, c), u);
    return sum + dot(e, e);
  }, 0);
}

export function pcaDirection(points) {
  const c = centroid(points);
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const point of points) {
    const [dx, dy] = sub(point, c);
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  // Principal axis angle; atan2 form picks the major axis, not the minor.
  const angle = ((0.5 * Math.atan2(2 * sxy, sxx - syy)) * 180) / Math.PI;
  const degrees = ((angle % 180) + 180) % 180;
  const total = sxx + syy;
  const rss = rssAtAngle(points, degrees);
  return { degrees, rss, totalVariance: total, explained: total === 0 ? 0 : 1 - rss / total, centroid: c };
}

// --- Least squares: ŷ = Hy with hat matrix H = A(AᵀA)⁻¹Aᵀ, A = [1 x] ---
export const LS_POINTS = [
  [0, 1.1],
  [1, 2.3],
  [2, 2.9],
  [3, 4.2],
  [4, 4.8],
  [5, 6.1],
];

export function leastSquaresFit(points) {
  const n = points.length;
  const sx = points.reduce((s, p) => s + p[0], 0);
  const sy = points.reduce((s, p) => s + p[1], 0);
  const sxx = points.reduce((s, p) => s + p[0] * p[0], 0);
  const sxy = points.reduce((s, p) => s + p[0] * p[1], 0);
  const det = n * sxx - sx * sx;
  if (det === 0) throw new RangeError('design matrix is singular');
  const intercept = (sxx * sy - sx * sxy) / det;
  const slope = (n * sxy - sx * sy) / det;
  const fitted = points.map(([x]) => intercept + slope * x);
  const residuals = points.map(([, y], i) => y - fitted[i]);
  // Leverage h_ii = [1 x_i](AᵀA)⁻¹[1 x_i]ᵀ; trace(H) = rank(A) = 2.
  const leverage = points.map(([x]) => (sxx - 2 * sx * x + n * x * x) / det);
  return {
    intercept,
    slope,
    fitted,
    residuals,
    leverage,
    hatTrace: leverage.reduce((s, h) => s + h, 0),
    // Aᵀe: residuals orthogonal to both columns of A (ones and x).
    normalResidual: [
      residuals.reduce((s, e) => s + e, 0),
      residuals.reduce((s, e, i) => s + e * points[i][0], 0),
    ],
    rss: residuals.reduce((s, e) => s + e * e, 0),
  };
}
