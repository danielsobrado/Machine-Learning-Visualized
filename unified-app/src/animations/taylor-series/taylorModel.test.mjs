import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTaylorLab, convergenceSweep, factorial,
  forwardDifference, halvingRatios, hessianEigenvalues, newtonStep,
  quadraticModel, radiusOfConvergence, remainderBound, rosenbrock,
  rosenbrockGradient, rosenbrockHessian, stepQuality, taylorCoefficient,
  taylorError, taylorValue, trueValue, trustRegionStep,
} from './taylorModel.js';

const close = (actual, expected, tol = 1e-12) => {
  assert.ok(Math.abs(actual - expected) < tol, `${actual} vs ${expected}`);
};

test('coefficients match the textbook series about 0', () => {
  close(taylorCoefficient('exp', 4), 1 / 24);
  close(taylorCoefficient('sin', 3), -1 / 6);
  close(taylorCoefficient('sin', 4), 0);
  close(taylorCoefficient('log1p', 3), 1 / 3);
  close(taylorCoefficient('log1p', 2), -1 / 2);
  close(taylorCoefficient('inv', 5), 1);
  close(factorial(10), 3628800);
});

test('polynomials reproduce known values and converge inside the radius', () => {
  close(taylorValue('exp', 1, 0, 4), 2.7083333333333335);
  close(taylorError('exp', 1, 0, 10), 2.73e-8, 1e-9);
  close(taylorError('sin', 1.5, 0, 5), 0.003286263395945732, 1e-15);
  close(taylorValue('log1p', 0.5, 0, 3), 0.4166666666666667);
  // Geometric remainder for 1/(1-x) at x=0.5 is exact: error 2^-degree.
  close(taylorError('inv', 0.5, 0, 10), 2 ** -10, 1e-15);
  // Recentring works: exp about a=1 evaluated at x=1 is exact at degree 0.
  close(taylorValue('exp', 1, 1, 0), Math.E);
  close(taylorError('sin', 0.3, 0.3, 0), 0);
});

test('Lagrange bound always covers the true error where it exists', () => {
  for (const [fnId, x, a] of [
    ['exp', 1, 0], ['exp', -2, 0], ['sin', 1.5, 0], ['sin', 3, 0.5],
    ['log1p', 0.5, 0], ['log1p', 2, 0], ['log1p', -0.5, 0], ['inv', 0.5, 0], ['inv', -0.9, 0],
  ]) {
    for (let degree = 0; degree <= 12; degree += 1) {
      const bound = remainderBound(fnId, x, a, degree);
      const error = taylorError(fnId, x, a, degree);
      assert.ok(bound >= error, `${fnId} x=${x} degree=${degree}: bound ${bound} < error ${error}`);
    }
  }
  // The bound is honest but can be loose: for 1/(1-x) at x=0.5 it
  // stays at 2 for every degree while the error falls geometrically.
  close(remainderBound('inv', 0.5, 0, 10), 2);
  close(remainderBound('sin', 1.5, 0, 5), 0.0158203125);
});

test('radius of convergence is the distance to the singularity', () => {
  assert.equal(radiusOfConvergence('exp', 0), Infinity);
  assert.equal(radiusOfConvergence('sin', 2), Infinity);
  close(radiusOfConvergence('log1p', 0), 1);
  close(radiusOfConvergence('log1p', 3), 4);
  close(radiusOfConvergence('inv', 0), 1);
  close(radiusOfConvergence('inv', -1), 2);
});

test('outside the radius more terms make it worse, measured', () => {
  const log = convergenceSweep('log1p', 2, 0, 12);
  assert.ok(log[12].error > 200, `log error at degree 12: ${log[12].error}`);
  assert.ok(log[12].error > log[3].error && log[3].error > log[1].error);
  const inv = convergenceSweep('inv', 2, 0, 10);
  close(inv[10].error, 2048, 1e-9);
  // No Lagrange bound across the pole: disclosed as null in the sweep.
  assert.equal(inv[10].bound, null);
  assert.throws(() => remainderBound('inv', 2, 0, 3), RangeError);
});

test('error halving ratios approach 4 (linear) and 8 (quadratic)', () => {
  const { linear, quadratic } = halvingRatios('exp', 0, 0.4);
  close(linear, 4.29, 0.01);
  close(quadratic, 8.43, 0.01);
  const small = halvingRatios('exp', 0, 0.01);
  assert.ok(Math.abs(small.linear - 4) < 0.02);
  assert.ok(Math.abs(small.quadratic - 8) < 0.05);
});

test('invalid inputs throw instead of being silently capped', () => {
  assert.throws(() => taylorValue('exp', 1, 0, 61), RangeError);
  assert.throws(() => taylorValue('exp', 1, 0, -1), RangeError);
  assert.throws(() => taylorValue('exp', 1, 0, 2.5), RangeError);
  assert.throws(() => trueValue('log1p', -1), RangeError);
  assert.throws(() => trueValue('inv', 1), RangeError);
  assert.throws(() => taylorValue('log1p', 0.5, -2, 3), RangeError);
  assert.throws(() => factorial(171), RangeError);
  assert.throws(() => forwardDifference('exp', 1, 0), RangeError);
  assert.throws(() => trustRegionStep([0, 0], 0), RangeError);
  assert.throws(() => quadraticModel([0, 0], [1, 0], 3), RangeError);
});

test('Rosenbrock gradient and Hessian match finite differences', () => {
  const point = [0.3, -0.2];
  const g = rosenbrockGradient(point);
  close(g[0], (rosenbrock([0.3 + 1e-6, -0.2]) - rosenbrock([0.3 - 1e-6, -0.2])) / 2e-6, 1e-5);
  close(g[1], (rosenbrock([0.3, -0.2 + 1e-6]) - rosenbrock([0.3, -0.2 - 1e-6])) / 2e-6, 1e-5);
  const h = rosenbrockHessian(point);
  close(h[0][1], h[1][0]);
  close(rosenbrock([1, 1]), 0);
  close(rosenbrock([0, 0]), 1);
});

test('quadratic model is exact for a quadratic and local for Rosenbrock', () => {
  // At the origin the model predicts the Newton step lands at f=0;
  // the true function there is 100. rho = -99 exactly.
  const newton = newtonStep([0, 0]);
  close(newton[0], 1);
  close(newton[1], 0);
  close(quadraticModel([0, 0], newton, 2), 0);
  close(rosenbrock([1, 0]), 100);
  const quality = stepQuality([0, 0], newton);
  close(quality.rho, -99);
  close(quality.predicted, 1);
  close(quality.actual, -99);
  assert.throws(() => stepQuality([0, 0], [0, 0]), RangeError);
});

test('trust-region rho degrades exactly as the radius outgrows the model', () => {
  const lab = buildTaylorLab();
  const rhos = lab.trust.map((row) => row.rho);
  close(rhos[0], 0.994, 0.001);
  close(rhos[1], 0.947, 0.001);
  close(rhos[2], 0.107, 0.001);
  close(rhos[3], -7.333, 0.001);
  close(rhos[4], -99);
  // Boundary steps really sit on the boundary; the delta=2 row takes
  // the unconstrained Newton step (norm 1) and does not use the radius.
  for (const row of lab.trust.slice(0, 4)) close(row.stepNorm, row.delta, 1e-9);
  assert.equal(lab.trust[5].onBoundary, false);
  close(lab.trust[5].stepNorm, 1);
  // Damping lambda falls as delta grows: lambda is the price of the radius.
  assert.ok(lab.trust[0].lambda > lab.trust[1].lambda);
  assert.ok(lab.trust[1].lambda > lab.trust[2].lambda);
});

test('indefinite Hessian: Newton step is a model saddle, here still downhill', () => {
  const lab = buildTaylorLab();
  assert.ok(lab.saddle.eigenvalues[0] < 0 && lab.saddle.eigenvalues[1] > 0);
  close(lab.saddle.eigenvalues[0], -54.92, 0.01);
  // Honest nuance: the step still reduces f (rho 0.992) because it is
  // short; indefiniteness removes the guarantee, not always the gain.
  close(lab.saddle.newtonQuality.rho, 0.992, 0.001);
  assert.ok(lab.saddle.newtonTrueAfter < lab.saddle.f);
  const [lo, hi] = hessianEigenvalues([0, 0]);
  close(lo, 2);
  close(hi, 200);
});

test('finite-difference U-curve: truncation falls, roundoff rises', () => {
  const lab = buildTaylorLab();
  close(lab.bestForward.h, 1e-8, 1e-20);
  assert.ok(lab.bestForward.forwardError < 1e-8);
  close(lab.bestCentral.h, 10 ** -5.5, 1e-15);
  assert.ok(lab.bestCentral.centralError < 1e-10);
  assert.ok(lab.bestCentral.centralError < lab.bestForward.forwardError / 100);
  // Both ends of the sweep are far worse than the minimum.
  assert.ok(lab.fd[0].forwardError > 0.1);
  assert.ok(lab.fd[lab.fd.length - 1].forwardError > 1e-4);
  // Theory: optimal h near sqrt(eps) forward, eps^(1/3) central.
  assert.ok(Math.abs(Math.log10(lab.bestForward.h / Math.sqrt(Number.EPSILON))) < 0.5);
  assert.ok(Math.abs(Math.log10(lab.bestCentral.h / Number.EPSILON ** (1 / 3))) < 0.5);
});
