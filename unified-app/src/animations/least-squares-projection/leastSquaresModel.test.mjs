import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_POINTS,
  degreeSweep,
  designMatrix,
  evaluatePolynomial,
  fitPolynomial,
  hatMatrix,
  leverage,
  matMul,
  matVec,
  norm,
  normalEquationsSolve,
  qrDecomposition,
  qrSolve,
  ridgePath,
  ridgeSolve,
  solverComparison,
  subVec,
  svdSolve,
  transpose,
  weightedSolve,
} from './leastSquaresModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const vecClose = (a, b, tol = 1e-9) => a.length === b.length && a.every((x, i) => close(x, b[i], tol));

test('residual is orthogonal to col(A): A^T r = 0 and normal equations hold', () => {
  for (const degree of [1, 2, 3]) {
    const fit = fitPolynomial(DEFAULT_POINTS, degree);
    assert.ok(fit.residualOrthogonality < 1e-12, `degree ${degree}`);
    const A = fit.design;
    const lhs = matVec(matMul(transpose(A), A), fit.coefficients);
    const rhs = matVec(transpose(A), DEFAULT_POINTS.map((p) => p.y));
    assert.ok(vecClose(lhs, rhs, 1e-10), 'A^T A x = A^T b');
  }
});

test('all three solvers agree on a well-conditioned problem', () => {
  const A = designMatrix([-2, -1, 0, 1, 2, 3], 2);
  const b = [1.1, 0.4, 0.2, 0.9, 2.3, 4.2];
  const ne = normalEquationsSolve(A, b);
  assert.ok(vecClose(ne, qrSolve(A, b), 1e-10));
  assert.ok(vecClose(ne, svdSolve(A, b), 1e-10));
});

test('Householder QR reconstructs A with orthonormal Q and triangular R', () => {
  const A = designMatrix([-1.5, -0.5, 0.25, 1, 2, 2.75], 3);
  const { Q, R } = qrDecomposition(A);
  const rebuilt = matMul(Q, R);
  rebuilt.forEach((row, i) => assert.ok(vecClose(row, A[i], 1e-12), `row ${i}`));
  const qtq = matMul(transpose(Q), Q);
  qtq.forEach((row, i) =>
    row.forEach((value, j) => assert.ok(close(value, i === j ? 1 : 0, 1e-12), 'Q^T Q = I')),
  );
  R.forEach((row, i) => row.forEach((value, j) => {
    if (j < i) assert.ok(close(value, 0, 1e-12), 'R upper triangular');
  }));
});

test('R^2 decomposition TSS = ESS + RSS with an intercept', () => {
  for (const degree of [0, 1, 2, 3]) {
    const fit = fitPolynomial(DEFAULT_POINTS, degree);
    assert.ok(close(fit.tss, fit.ess + fit.rss, 1e-10), `degree ${degree}`);
    assert.ok(fit.r2 >= 0 && fit.r2 <= 1);
    assert.ok(close(fit.r2, fit.ess / fit.tss, 1e-12));
  }
  // Degree 0 is the mean: RSS = TSS, R^2 = 0.
  const meanFit = fitPolynomial(DEFAULT_POINTS, 0);
  assert.ok(close(meanFit.r2, 0, 1e-12));
});

test('leverage sums to p, lies in [0, 1], and the far-x point has the most', () => {
  for (const degree of [1, 2, 3]) {
    const A = designMatrix(DEFAULT_POINTS.map((p) => p.x), degree);
    const h = leverage(A);
    assert.ok(close(h.reduce((s, v) => s + v, 0), degree + 1, 1e-10), 'sum h_ii = p');
    h.forEach((value) => assert.ok(value >= 0 && value <= 1));
  }
  const line = fitPolynomial(DEFAULT_POINTS, 1);
  const maxIndex = line.leverage.indexOf(Math.max(...line.leverage));
  assert.equal(maxIndex, DEFAULT_POINTS.length - 1, 'highest x has highest leverage');
  assert.ok(line.leverage[maxIndex] > (2 * 2) / DEFAULT_POINTS.length, 'above 2p/n rule of thumb');
});

test('hat matrix is symmetric idempotent and maps y to fitted values', () => {
  const A = designMatrix(DEFAULT_POINTS.map((p) => p.x), 2);
  const H = hatMatrix(A);
  const ys = DEFAULT_POINTS.map((p) => p.y);
  assert.ok(vecClose(matVec(H, ys), fitPolynomial(DEFAULT_POINTS, 2).fitted, 1e-10));
  const h2 = matMul(H, H);
  H.forEach((row, i) => assert.ok(vecClose(row, h2[i], 1e-10), 'H^2 = H'));
  H.forEach((row, i) => row.forEach((value, j) => assert.ok(close(value, H[j][i], 1e-12), 'H^T = H')));
  const trace = H.reduce((sum, row, i) => sum + row[i], 0);
  assert.ok(close(trace, 3, 1e-10), 'trace(H) = p');
});

test('degree n-1 interpolates n points exactly', () => {
  const points = [
    { x: -2, y: 3 },
    { x: -0.5, y: -1 },
    { x: 0.75, y: 2 },
    { x: 2, y: 0.5 },
  ];
  const fit = fitPolynomial(points, 3);
  assert.ok(fit.rss < 1e-20, `rss ${fit.rss}`);
  points.forEach((p) => assert.ok(close(evaluatePolynomial(fit.coefficients, p.x), p.y, 1e-9)));
});

test('normal equations lose far more accuracy than QR/SVD on Vandermonde', () => {
  const { kappa, solvers } = solverComparison(10);
  const [ne, qr, svd] = solvers;
  assert.ok(kappa > 1e7, `kappa ${kappa}`);
  assert.ok(ne.coefficientError > 100 * qr.coefficientError, 'NE >> QR error');
  assert.ok(ne.coefficientError > 100 * svd.coefficientError, 'NE >> SVD error');
  assert.ok(qr.coefficientError < 1e-8 && svd.coefficientError < 1e-6);
  // Residuals stay deceptively small for every solver.
  solvers.forEach((s) => assert.ok(s.residualNorm < 1e-6, s.name));
  const worse = solverComparison(12);
  assert.ok(worse.solvers[0].coefficientError > ne.coefficientError, 'error grows with degree');
});

test('train error falls monotonically while test error is U-shaped', () => {
  const { rows } = degreeSweep();
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].trainMse <= rows[i - 1].trainMse + 1e-12, 'train MSE non-increasing');
  }
  const best = rows.reduce((a, b) => (b.testMse < a.testMse ? b : a));
  assert.ok(best.degree >= 2 && best.degree <= 5, `best degree ${best.degree}`);
  assert.ok(rows[10].testMse > best.testMse, 'degree 10 overfits');
  assert.ok(rows[0].testMse > best.testMse, 'degree 0 underfits');
  assert.deepEqual(degreeSweep().rows.map((r) => r.testMse), rows.map((r) => r.testMse), 'seeded');
});

test('ridge shrinks coefficients monotonically and trades RSS for norm', () => {
  const lambdas = [0, 0.01, 0.1, 1, 10, 100, 10000];
  const path = ridgePath(DEFAULT_POINTS, 3, lambdas);
  for (let i = 1; i < path.length; i += 1) {
    assert.ok(path[i].coefficientNorm <= path[i - 1].coefficientNorm + 1e-12, 'norm shrinks');
    assert.ok(path[i].rss >= path[i - 1].rss - 1e-12, 'RSS rises');
  }
  assert.ok(path[path.length - 1].coefficientNorm < 0.03, 'large lambda kills slopes');
  // lambda = 0 is plain least squares; intercept survives large lambda as the mean.
  const A = designMatrix(DEFAULT_POINTS.map((p) => p.x), 3);
  const b = DEFAULT_POINTS.map((p) => p.y);
  assert.ok(vecClose(ridgeSolve(A, b, 0), qrSolve(A, b), 1e-12));
  const mean = b.reduce((s, y) => s + y, 0) / b.length;
  assert.ok(close(ridgeSolve(A, b, 1e8)[0], mean, 1e-3), 'intercept -> mean');
});

test('weighted least squares downweights the outlier and satisfies W-normal equations', () => {
  const xs = DEFAULT_POINTS.map((p) => p.x);
  const ys = DEFAULT_POINTS.map((p) => p.y);
  const A = designMatrix(xs, 1);
  const weights = DEFAULT_POINTS.map((_, i) => (i === DEFAULT_POINTS.length - 1 ? 0.02 : 1));
  const weighted = weightedSolve(A, ys, weights);
  const plain = qrSolve(A, ys);
  assert.ok(weighted[1] < plain[1], 'slope pulled less by high outlier');
  const residual = subVec(ys, matVec(A, weighted));
  const weightedResidual = residual.map((r, i) => weights[i] * r);
  assert.ok(norm(matVec(transpose(A), weightedResidual)) < 1e-10, 'A^T W r = 0');
  // Uniform weights reproduce ordinary least squares.
  assert.ok(vecClose(weightedSolve(A, ys, ys.map(() => 3)), plain, 1e-10));
});

test('invalid inputs throw', () => {
  assert.throws(() => designMatrix([], 1), TypeError);
  assert.throws(() => designMatrix([1, 2], -1), RangeError);
  assert.throws(() => fitPolynomial([], 1), TypeError);
  assert.throws(() => qrDecomposition([[1, 2, 3]]), RangeError);
  assert.throws(() => ridgeSolve([[1], [1]], [1, 2], -1), RangeError);
  assert.throws(() => weightedSolve([[1], [1]], [1, 2], [1, -1]), RangeError);
});
