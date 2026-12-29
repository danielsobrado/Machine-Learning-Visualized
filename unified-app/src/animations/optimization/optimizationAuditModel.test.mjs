import assert from 'node:assert/strict';
import test from 'node:test';
import {
  constrainedOptimum,
  convexCaveats,
  doubleWell,
  newtonCost,
  newtonDoubleWell,
  newtonQuartic,
  penaltyOptimum,
  saddleEscapeSteps,
  saddleOdds,
  secondOrderTest,
  symmetryMinima,
} from './optimizationAuditModel.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
};

test('saddle odds collapse with dimension', () => {
  close(saddleOdds(2).probabilityAllUp, 0.25);
  close(saddleOdds(10).probabilityAllUp, 0.0009765625);
  assert.ok(saddleOdds(100).probabilityAllUp < 1e-30);
  assert.equal(saddleOdds(100).expectedDownhillDirections, 50);
  assert.throws(() => saddleOdds(0), RangeError);
});

test('saddle escape is logarithmically slow from a tiny offset', () => {
  assert.equal(saddleEscapeSteps({ growthPerStep: 0.1 }), 145);
  assert.equal(saddleEscapeSteps({ growthPerStep: 0.01 }), 1389);
  assert.throws(() => saddleEscapeSteps({ growthPerStep: 0 }), RangeError);
});

test('newton cost is quadratic in memory and cubic in solve', () => {
  const cost = newtonCost(1e6);
  assert.equal(cost.hessianEntries, 1e12);
  assert.equal(cost.hessianBytes, 4e12);
  close(cost.solveFlops, 1e18 / 3, 1e3);
  assert.equal(cost.lbfgsBytes, 80e6);
});

test('newton on x^4 converges only linearly, by 2/3 each step', () => {
  close(newtonQuartic(3, 1), 2);
  close(newtonQuartic(2, 5), 2 * (2 / 3) ** 5);
  assert.throws(() => newtonQuartic(0, 1), RangeError);
});

test('newton on a double well converges to the maximum, not a minimum', () => {
  close(newtonDoubleWell(0.1), 0, 1e-12);
  close(newtonDoubleWell(2), 1, 1e-9);
  assert.equal(newtonDoubleWell(1 / Math.sqrt(3), 1), null);
  assert.deepEqual(doubleWell().minima, [-1, 1]);
  assert.equal(doubleWell().barrierHeight, 1);
});

test('constrained optimum has nonzero gradient balanced by the multiplier', () => {
  const optimum = constrainedOptimum({ a: 2, c: 1 });
  assert.deepEqual(optimum.point, [0.5, 0.5]);
  close(optimum.lambda, 1.5);
  assert.deepEqual(optimum.gradient, [-1.5, -1.5]);
  // KKT stationarity: grad f + lambda * grad g = 0 with grad g = (1, 1).
  close(optimum.gradient[0] + optimum.lambda, 0);
  close(optimum.loss, 2.25);
  assert.throws(() => constrainedOptimum({ a: 0.4, c: 1 }), RangeError);
});

test('penalty optimum is infeasible for every finite rho, violation ~1/rho', () => {
  const soft = penaltyOptimum({ rho: 10 });
  const stiff = penaltyOptimum({ rho: 100 });
  assert.ok(soft.violation > 0);
  assert.ok(stiff.violation > 0);
  close(stiff.violation, 2 * (102 / 201) - 1);
  assert.ok(stiff.violation < soft.violation / 5);
  assert.ok(stiff.loss > soft.loss);
  assert.ok(stiff.loss < constrainedOptimum().loss);
});

test('convex need not have a minimizer, and x^4 crawls', () => {
  const caveats = convexCaveats();
  assert.equal(caveats.exponentialMinimizer, null);
  assert.equal(caveats.exponentialInfimum, 0);
  close(caveats.quarticAfterSteps, 0.1090387674880599, 1e-12);
});

test('symmetry manufactures factorially many equivalent minima', () => {
  assert.equal(symmetryMinima(1), 1);
  assert.equal(symmetryMinima(10), 3628800);
  assert.throws(() => symmetryMinima(0), RangeError);
});

test('second-order test is inconclusive when an eigenvalue is zero', () => {
  assert.equal(secondOrderTest([1, 1]), 'strict local minimum');
  assert.equal(secondOrderTest([-1, -1]), 'strict local maximum');
  assert.equal(secondOrderTest([1, -1]), 'saddle');
  assert.equal(secondOrderTest([1, 0]), 'inconclusive');
  assert.equal(secondOrderTest([0]), 'inconclusive');
  assert.throws(() => secondOrderTest([2]), RangeError);
});
