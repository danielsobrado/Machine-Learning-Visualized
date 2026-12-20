import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DATA_POINTS,
  LS_POINTS,
  applyMatrix,
  dot,
  leastSquaresFit,
  norm,
  obliqueMatrix,
  pcaDirection,
  projectOblique,
  projectVector,
  projectionMatrix,
  rssAtAngle,
  unitFromAngle,
  verifyProjection,
} from './projectionMatricesModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const vecClose = (a, b, eps = 1e-9) => close(a[0], b[0], eps) && close(a[1], b[1], eps);

test('orthogonal projection matrix is idempotent and symmetric', () => {
  for (const deg of [0, 25, 60, 90, 137, 179]) {
    const check = verifyProjection(projectionMatrix(unitFromAngle(deg)));
    assert.ok(check.idempotentError < 1e-12, `P²=P at ${deg}°`);
    assert.ok(check.symmetryError < 1e-12, `Pᵀ=P at ${deg}°`);
  }
});

test('eigenvalues are 1 and 0, trace equals rank 1', () => {
  const check = verifyProjection(projectionMatrix([3, 4]));
  assert.ok(close(check.eigenvalues[0], 1));
  assert.ok(close(check.eigenvalues[1], 0));
  assert.ok(close(check.trace, 1));
});

test('residual is orthogonal to the subspace and Pythagoras holds', () => {
  const u = unitFromAngle(35);
  const b = [2.2, 1.6];
  const { p, e } = projectVector(b, u);
  assert.ok(close(dot(e, u), 0));
  assert.ok(close(norm(b) ** 2, norm(p) ** 2 + norm(e) ** 2));
  // p is the closest point of the subspace: any other point is farther.
  for (const t of [-2, -0.5, 0.5, 3]) {
    const other = [p[0] + t * u[0], p[1] + t * u[1]];
    assert.ok(norm([b[0] - other[0], b[1] - other[1]]) >= norm(e) - 1e-12);
  }
});

test('vector already in the subspace is unchanged; perpendicular vector maps to zero', () => {
  const u = unitFromAngle(50);
  const inside = [2.5 * u[0], 2.5 * u[1]];
  assert.ok(vecClose(projectVector(inside, u).p, inside));
  assert.ok(vecClose(applyMatrix(projectionMatrix(u), inside), inside));
  const perp = [-u[1], u[0]];
  assert.ok(vecClose(projectVector(perp, u).p, [0, 0]));
});

test('scaling u does not change P; complementary projection I−P is also a projection', () => {
  const p1 = projectionMatrix([1, 2]);
  const p2 = projectionMatrix([3, 6]);
  assert.ok(close(p1[0][0], p2[0][0]) && close(p1[0][1], p2[0][1]));
  const complement = [
    [1 - p1[0][0], -p1[0][1]],
    [-p1[1][0], 1 - p1[1][1]],
  ];
  const check = verifyProjection(complement);
  assert.ok(check.idempotentError < 1e-12 && check.symmetryError < 1e-12);
  const b = [1.7, -0.4];
  const sum = applyMatrix(p1, b).map((v, i) => v + applyMatrix(complement, b)[i]);
  assert.ok(vecClose(sum, b));
});

test('oblique projection is idempotent but not symmetric, residual along d', () => {
  const u = unitFromAngle(30);
  const d = unitFromAngle(30 + 90 + 35); // tilted 35° from perpendicular
  const check = verifyProjection(obliqueMatrix(u, d));
  assert.ok(check.idempotentError < 1e-12);
  assert.ok(check.symmetryError > 0.1);
  assert.ok(close(check.trace, 1));
  const b = [2.2, 1.6];
  const { p, e } = projectOblique(b, u, d);
  // Residual parallel to d, not orthogonal to u.
  assert.ok(close(e[0] * d[1] - e[1] * d[0], 0));
  assert.ok(Math.abs(dot(e, u)) > 0.1);
  // Projecting again changes nothing.
  assert.ok(vecClose(projectOblique(p, u, d).p, p));
});

test('oblique projection can lengthen the vector; orthogonal never does', () => {
  const u = unitFromAngle(0);
  const d = unitFromAngle(90 + 70); // residual direction nearly parallel to u
  const b = [0.2, 1];
  assert.ok(norm(projectOblique(b, u, d).p) > norm(b));
  assert.ok(norm(projectVector(b, u).p) <= norm(b) + 1e-12);
});

test('RSS is minimised at the PCA angle', () => {
  const pca = pcaDirection(DATA_POINTS);
  for (let deg = 0; deg < 180; deg += 3) {
    assert.ok(rssAtAngle(DATA_POINTS, deg) >= pca.rss - 1e-9, `RSS at ${deg}° >= PCA RSS`);
  }
  assert.ok(pca.explained > 0.8 && pca.explained < 1);
  // Perpendicular direction maximises RSS, and RSS + explained = total.
  assert.ok(close(rssAtAngle(DATA_POINTS, pca.degrees + 90) + pca.rss, pca.totalVariance, 1e-9));
});

test('least squares residuals are orthogonal to columns of A, trace(H) = 2', () => {
  const fit = leastSquaresFit(LS_POINTS);
  assert.ok(Math.abs(fit.normalResidual[0]) < 1e-9);
  assert.ok(Math.abs(fit.normalResidual[1]) < 1e-9);
  assert.ok(close(fit.hatTrace, 2));
  assert.ok(fit.leverage.every((h) => h > 0 && h < 1));
  // Fitted values are the projection: refitting fitted values changes nothing.
  const refit = leastSquaresFit(LS_POINTS.map(([x], i) => [x, fit.fitted[i]]));
  assert.ok(refit.rss < 1e-18);
  assert.ok(close(refit.slope, fit.slope) && close(refit.intercept, fit.intercept));
});

test('degenerate directions throw', () => {
  assert.throws(() => projectionMatrix([0, 0]), RangeError);
  assert.throws(() => obliqueMatrix([1, 0], [2, 0]), RangeError);
});
