import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildSecondOrderLab, dampingSweep, kronecker, kroneckerBench,
  nearestKronecker, preconditionedCondition, quadraticGradient,
  quadraticHessian, quadraticValue, regressionCurvature, regressionData,
  runQuadraticMethod, runSaddleMethod, singularCase, solve,
  symmetricEigen, symmetricPower,
} from './secondOrderModel.js';

const lab = buildSecondOrderLab();
const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('quadratic Hessian has the planted spectrum and optimum', () => {
  const H = quadraticHessian();
  const { values } = symmetricEigen(H);
  assert.ok(close(values[0], TOY.kappa, 1e-8));
  assert.ok(close(values[1], 1, 1e-8));
  assert.ok(close(quadraticValue(TOY.optimum, H), 0));
  assert.ok(quadraticGradient(TOY.optimum, H).every((v) => close(v, 0)));
  assert.ok(close(lab.quadraticStartValue, 327.73, 0.01));
});

test('Newton solves the quadratic in one step; GD and diagonal do not', () => {
  const one = runQuadraticMethod('newton', { steps: 1 });
  assert.ok(one.finalValue < 1e-24);
  assert.ok(close(lab.quadratic.gd.finalValue, 29.73, 0.01));
  assert.ok(close(lab.quadratic.diagonal.finalValue, 13.64, 0.01));
  assert.equal(lab.stepsToTolerance.newton, 1);
  assert.equal(lab.stepsToTolerance.gd, 376);
  assert.equal(lab.stepsToTolerance.diagonal, 284);
});

test('Adam is fast early and slow to tolerance at the shipped rate', () => {
  assert.ok(close(lab.quadratic.adam.finalValue, 0.0613, 0.001));
  assert.equal(lab.stepsToTolerance.adam, 378);
  // Same start and budget for every method: paths share their first point.
  for (const run of Object.values(lab.quadratic)) {
    assert.deepEqual(run.path[0], TOY.start);
    assert.equal(run.path.length, TOY.budget + 1);
  }
});

test('rotation defeats the diagonal: exact at 0 degrees, useless at 45', () => {
  assert.ok(close(preconditionedCondition(100, 0).diagonal, 1, 1e-8));
  assert.ok(close(preconditionedCondition(100, 45).diagonal, 100, 1e-6));
  assert.ok(close(lab.condition.diagonal, 75.49, 0.01));
  const flat = lab.angleSweep[0];
  assert.ok(flat.diagonalFinal < 1e-24);
  const diagonal45 = lab.angleSweep[3];
  assert.ok(close(diagonal45.diagonalFinal, diagonal45.gdFinal, 0.01));
});

test('condition number prices gradient descent, not Newton', () => {
  const [k10, k100, k1000] = lab.kappaSweep;
  assert.equal(k10.gdSteps, 32);
  assert.equal(k100.gdSteps, 376);
  assert.equal(k1000.gdSteps, 4327);
  for (const sweep of lab.kappaSweep) assert.ok(sweep.newtonFinal < 1e-20);
});

test('damping interpolates Newton to a short gradient step monotonically', () => {
  const sweep = dampingSweep();
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].stepNorm < sweep[i - 1].stepNorm);
    assert.ok(sweep[i].valueAfter > sweep[i - 1].valueAfter);
  }
  assert.ok(close(sweep[0].valueAfter, 0, 1e-20));
  assert.ok(sweep[sweep.length - 1].cosineWithGradient > 0.999);
});

test('singular Hessian: no Newton step, damping step explodes as lambda falls', () => {
  const singular = singularCase();
  assert.equal(singular.newtonStep, null);
  assert.deepEqual(singular.pseudoinverseStep, [1, 0]);
  assert.ok(close(singular.eigenvalues[1], 0, 1e-12));
  const norms = singular.damped.map((d) => d.stepNorm);
  assert.ok(norms[2] > 9 * norms[1] && norms[1] > 5 * norms[0]);
  assert.equal(solve([[1, 2], [2, 4]], [1, 2]), null);
});

test('pure Newton converges to the saddle; curvature-aware fixes escape', () => {
  assert.ok(close(lab.saddle.newton.finalValue, 0, 1e-12));
  assert.equal(lab.saddle.newton.escapedAt, null);
  assert.equal(lab.saddle.gd.escapedAt, 22);
  assert.equal(lab.saddle.damped.escapedAt, 6);
  assert.equal(lab.saddle.eigenFlip.escapedAt, 5);
  assert.equal(lab.saddle.negativeCurvature.escapedAt, 8);
  for (const method of ['gd', 'damped', 'eigenFlip', 'negativeCurvature']) {
    assert.ok(close(lab.saddle[method].finalValue, -0.25, 1e-9));
  }
  assert.ok(close(lab.saddleEigen[0], 10));
  assert.ok(close(lab.saddleEigen[1], -1));
});

test('exactly on the stable manifold only negative curvature escapes', () => {
  for (const method of ['newton', 'gd', 'damped', 'eigenFlip']) {
    assert.equal(lab.saddleExactStart[method].escapedAt, null, method);
  }
  assert.ok(lab.saddleExactStart.negativeCurvature.escapedAt !== null);
  assert.ok(close(runSaddleMethod('gd', { start: [0.6, 0] }).finalValue, 0, 1e-12));
});

test('Gauss-Newton is PSD and Fisher is Gauss-Newton over sigma^2', () => {
  const data = regressionData();
  for (const theta of [TOY.trueTheta, TOY.offTheta, [-1, 1]]) {
    const at = regressionCurvature(theta, data);
    assert.ok(at.gnEigen[1] >= 0);
    assert.ok(close(at.fisherEigen[0], at.gnEigen[0] / (TOY.sigma ** 2), 1e-6));
    assert.ok(close(at.fisherEigen[1], at.gnEigen[1] / (TOY.sigma ** 2), 1e-6));
  }
  // The residual term is the whole difference, and it can flip a sign:
  // at the wrong-sign theta the true Hessian is indefinite, GN is not.
  assert.ok(lab.regressionWrongSign.hessianEigen[1] < -1);
  assert.ok(lab.regressionWrongSign.gnEigen[1] > 0);
  assert.ok(close(lab.regressionAtTruth.gnEigen[0], 0.696, 0.001));
  assert.ok(close(lab.regressionAtTruth.hessianEigen[1], 0.0507, 0.001));
});

test('damped Gauss-Newton beats the full GN and Newton steps here', () => {
  const { newton, gaussNewton, levenberg } = lab.regression;
  assert.ok(close(lab.regression.at.loss, 0.2005, 0.001));
  assert.ok(close(gaussNewton.lossAfter, 0.1396, 0.001));
  assert.ok(close(newton.lossAfter, 0.0869, 0.001));
  assert.ok(close(levenberg[1].lossAfter, 0.0130, 0.001));
  assert.ok(levenberg[1].lossAfter < newton.lossAfter);
  assert.ok(levenberg[0].stepNorm > levenberg[1].stepNorm);
  assert.ok(levenberg[1].stepNorm > levenberg[2].stepNorm);
});

test('Kronecker approximation: exact when true, priced when perturbed', () => {
  assert.ok(lab.kroneckerExact.nearestError < 1e-12);
  assert.ok(close(lab.kroneckerExact.diagonalError, 0.410, 0.001));
  assert.ok(close(lab.kronecker.nearestError, 0.0865, 0.001));
  assert.ok(close(lab.kronecker.diagonalError, 0.418, 0.001));
  assert.deepEqual(lab.kronecker.storage, { full: 144, kronecker: 25, diagonal: 12 });
  assert.ok(close(lab.kronecker.steps.kronecker.reductionRatio, 0.831, 0.001));
  assert.ok(close(lab.kronecker.steps.diagonal.reductionRatio, 0.599, 0.001));
  assert.ok(lab.kronecker.steps.kronecker.relativeResidual
    < lab.kronecker.steps.diagonal.relativeResidual);
  // Nearest-Kronecker really is nearest: it beats the planted factors
  // once the matrix is perturbed away from them.
  assert.ok(lab.kronecker.nearestError < lab.kronecker.exactKroneckerError);
  const bench = kroneckerBench(0);
  const nearest = nearestKronecker(bench.F, TOY.layerOut, TOY.layerIn);
  assert.ok(close(nearest.approx[0][0], bench.F[0][0], 1e-9));
  assert.equal(kronecker([[1, 2]], [[3], [4]]).length, 2);
});

test('Shampoo fourth roots rescale the gradient without rotating it much', () => {
  const { shampoo } = lab.kronecker;
  assert.ok(close(shampoo.gradientNorm, 4.374, 0.001));
  assert.ok(close(shampoo.preconditionedNorm, Math.sqrt(3), 1e-9));
  assert.ok(shampoo.cosineWithGradient > 0.9);
  assert.ok(shampoo.cosineWithNewtonStep < 0.6);
  const A = [[2, 0.5], [0.5, 1]];
  const root = symmetricPower(A, 0.5);
  const squared = root.map((row, i) => row.map((_, j) => (
    root[i][0] * root[0][j] + root[i][1] * root[1][j]
  )));
  assert.ok(close(squared[0][0], A[0][0], 1e-9));
  assert.ok(close(squared[0][1], A[0][1], 1e-9));
});

test('cost table: Hessian storage and factorisation are quadratic/cubic', () => {
  const million = lab.costs[2];
  assert.equal(million.hessianEntries, 1e12);
  assert.equal(million.hessianBytesFp32, 4e12);
  assert.ok(close(million.choleskyFlops, 1e18 / 3, 1e3));
  assert.equal(million.diagonalEntries, 1e6);
  assert.equal(million.kroneckerEntries, 2e6);
});
