// Pure model for the determinant-volume animation.
// A 2x2 matrix is stored as { a, b, c, d } meaning [[a, b], [c, d]].
// Its columns are the images of the basis vectors: u = (a, c), v = (b, d).

export const PRESETS = {
  identity: { label: 'Identity', matrix: { a: 1, b: 0, c: 0, d: 1 }, note: 'Nothing moves. Area scale 1, orientation kept.' },
  scale: { label: 'Scale', matrix: { a: 2, b: 0, c: 0, d: 0.6 }, note: 'Stretch x by 2, squeeze y by 0.6. Area scale is the product: 1.2.' },
  shear: { label: 'Shear', matrix: { a: 1, b: 1.2, c: 0, d: 1 }, note: 'The square leans into a parallelogram, but base and height are unchanged, so det stays 1.' },
  rotation: { label: 'Rotation 40°', matrix: { a: 0.766, b: -0.643, c: 0.643, d: 0.766 }, note: 'Pure rotation preserves area and orientation: det = cos²θ + sin²θ = 1.' },
  reflection: { label: 'Reflection', matrix: { a: -1, b: 0, c: 0, d: 1 }, note: 'Mirror flip. Area scale 1, but orientation reverses: det = -1.' },
  singular: { label: 'Singular', matrix: { a: 1.8, b: 0.9, c: 0.8, d: 0.4 }, note: 'Column v is half of column u. The square collapses to a line segment: det = 0, no inverse.' },
  nearSingular: { label: 'Near-singular', matrix: { a: 1.8, b: 0.95, c: 0.8, d: 0.4 }, note: 'Almost collapsed. det is small but nonzero, so an inverse exists and its entries are huge.' },
};

export const B_PRESETS = {
  scale: { label: 'B = scale(0.5, 2)', matrix: { a: 0.5, b: 0, c: 0, d: 2 } },
  shear: { label: 'B = shear', matrix: { a: 1, b: 0.8, c: 0, d: 1 } },
  reflect: { label: 'B = reflect x', matrix: { a: -1, b: 0, c: 0, d: 1 } },
  rotate: { label: 'B = rotate 30°', matrix: { a: 0.866, b: -0.5, c: 0.5, d: 0.866 } },
};

export function determinant(m) {
  return m.a * m.d - m.b * m.c;
}

export function applyMatrix(m, [x, y]) {
  return [m.a * x + m.b * y, m.c * x + m.d * y];
}

export function compose(outer, inner) {
  // outer after inner: (outer ∘ inner)(x) = outer(inner(x))
  return {
    a: outer.a * inner.a + outer.b * inner.c,
    b: outer.a * inner.b + outer.b * inner.d,
    c: outer.c * inner.a + outer.d * inner.c,
    d: outer.c * inner.b + outer.d * inner.d,
  };
}

export function inverse(m) {
  const det = determinant(m);
  if (det === 0) return null;
  return { a: m.d / det, b: -m.b / det, c: -m.c / det, d: m.a / det };
}

export function orientation(m) {
  const det = determinant(m);
  if (det > 1e-12) return 'preserved';
  if (det < -1e-12) return 'reversed';
  return 'collapsed';
}

export function logAbsDet(m) {
  const det = Math.abs(determinant(m));
  return det === 0 ? -Infinity : Math.log(det);
}

// Singular values via eigenvalues of A^T A. Condition number is about the
// ratio of stretches, which is a different question from area scale:
// diag(100, 0.01) has det 1 and condition number 10000.
export function singularValues(m) {
  const e = m.a * m.a + m.c * m.c;
  const f = m.a * m.b + m.c * m.d;
  const g = m.b * m.b + m.d * m.d;
  const trace = e + g;
  const disc = Math.sqrt(Math.max(0, (e - g) * (e - g) / 4 + f * f));
  const lMax = trace / 2 + disc;
  const sMax = Math.sqrt(lMax);
  // sMax * sMin = |det A|; using the product avoids cancellation in
  // trace/2 - disc when the small singular value is tiny.
  const sMin = sMax === 0 ? 0 : Math.abs(determinant(m)) / sMax;
  return [sMax, sMin];
}

export function conditionNumber(m) {
  const [sMax, sMin] = singularValues(m);
  return sMin === 0 ? Infinity : sMax / sMin;
}

// Gaussian covariance Sigma = A A^T has det(Sigma) = det(A)^2, so the
// 1-sigma ellipse area is pi * sqrt(det Sigma) = pi * |det A|.
export function covarianceEllipseArea(m) {
  return Math.PI * Math.abs(determinant(m));
}

// Change of variables for a normalizing flow layer x = A z:
// log p(x) = log p(z) - log|det A|. Returns the log-density shift.
export function flowLogDensityShift(m) {
  return -logAbsDet(m);
}

export function parallelogramPoints(m) {
  return [[0, 0], applyMatrix(m, [1, 0]), applyMatrix(m, [1, 1]), applyMatrix(m, [0, 1])];
}

export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}
