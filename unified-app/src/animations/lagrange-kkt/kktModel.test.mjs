import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHIPPED, auditKkt, augmentedSolve, buildKktLab, contourLevels,
  dualLine, nonconvexGap, nonconvexStationary, penaltySolve,
  ridgePath, solveBox, solveDisk, solveLine, svmKkt,
} from './kktModel.js';

const near = (a, b, tol = 1e-12) => Math.abs(a - b) < tol;

test('shipped line problem: tangency, lambda and shadow price exact', () => {
  const s = solveLine(SHIPPED); // a=2,b=1,k=4,c=1
  assert.ok(near(s.x, 0.4) && near(s.y, 0.6));
  assert.ok(near(s.lambda, 1.6) && near(s.f, 1.6));
  assert.ok(near(s.shadowPrice, -1.6));
  assert.ok(s.stationarity < 1e-12 && near(s.complementary, 0));
  assert.ok(s.active);
  // Gradient is parallel to the constraint normal (1,1) at tangency:
  // grad f = (-1.6, -1.6) = -lambda * (1,1).
  assert.ok(near(s.x - 2, -1.6) && near(4 * (s.y - 1), -1.6));
});

test('shadow price is the derivative of the value function (labelled evaluation)', () => {
  for (const c of [0, 1, 2, 2.9]) {
    const h = 1e-6;
    const fd = (solveLine({ ...SHIPPED, c: c + h }).f
      - solveLine({ ...SHIPPED, c: c - h }).f) / (2 * h);
    assert.ok(near(fd, solveLine({ ...SHIPPED, c }).shadowPrice, 1e-6), `c=${c}`);
  }
  // Relaxing c from 1 to 2: f falls 1.6 -> 0.4, average price 1.2
  // between the endpoint lambdas 1.6 and 0.8.
  assert.ok(near(solveLine({ ...SHIPPED, c: 2 }).f, 0.4));
  assert.ok(near(solveLine({ ...SHIPPED, c: 2 }).lambda, 0.8));
});

test('inactive constraint: lambda 0, complementary slackness by slack', () => {
  const s = solveLine({ ...SHIPPED, c: 4 });
  assert.equal(s.active, false);
  assert.equal(s.lambda, 0);
  assert.ok(near(s.x, 2) && near(s.y, 1) && near(s.f, 0));
  assert.ok(near(s.constraintValue, -1) && near(s.complementary, 0));
  assert.equal(s.shadowPrice, 0);
});

test('equality multiplier is sign-free and prices forcing, not relaxing', () => {
  const s = solveLine({ ...SHIPPED, c: 4, inequality: false });
  assert.ok(near(s.lambda, -0.8));
  assert.ok(near(s.x, 2.8) && near(s.y, 1.2) && near(s.f, 0.4));
  assert.ok(near(s.shadowPrice, 0.8)); // df*/dc > 0: larger c costs
});

test('strong duality on the convex problem: dual peaks at primal', () => {
  const s = solveLine(SHIPPED);
  assert.ok(near(s.dualValue, s.f));
  for (const lambda of [0, 0.5, 1, 2, 3, 10]) {
    assert.ok(dualLine(SHIPPED, lambda) <= s.f + 1e-12, `lambda=${lambda}`);
  }
  assert.ok(near(dualLine(SHIPPED, 0), 0)); // g(0) = unconstrained min
});

test('disk: radial projection, lambda matches ridge, shadow per radius', () => {
  const d = solveDisk({ ax: 3, ay: 4, r: 2.5 });
  assert.ok(near(d.x, 1.5) && near(d.y, 2) && near(d.lambda, 1));
  assert.ok(near(d.f, 3.125) && near(d.shadowPricePerRadius, -2.5));
  assert.ok(d.stationarity < 1e-12 && near(d.complementary, 0));
  const h = 1e-6;
  const fd = (solveDisk({ ax: 3, ay: 4, r: 2.5 + h }).f
    - solveDisk({ ax: 3, ay: 4, r: 2.5 - h }).f) / (2 * h);
  assert.ok(near(fd, -2.5, 1e-6));
  const inside = solveDisk({ ax: 3, ay: 4, r: 6 });
  assert.equal(inside.active, false);
  assert.equal(inside.lambda, 0);
  // Ridge with lambda=1 lands on the same point: penalised form of
  // the norm budget r = 2.5.
  const ridge = ridgePath({ ax: 3, ay: 4, lambda: 1 });
  assert.ok(near(ridge.x, d.x) && near(ridge.y, d.y) && near(ridge.norm, 2.5));
});

test('box active set: each bound prices only when it binds', () => {
  const one = solveBox({ ...SHIPPED, ux: 1, uy: 2 });
  assert.ok(near(one.x, 1) && near(one.y, 1));
  assert.ok(near(one.lambdaX, 1) && near(one.lambdaY, 0));
  assert.ok(one.activeX && !one.activeY);
  const both = solveBox({ ...SHIPPED, ux: 1, uy: 0.5 });
  assert.ok(near(both.lambdaX, 1) && near(both.lambdaY, 2)); // k(b-uy)=4*0.5
  assert.ok(near(both.complementaryX, 0) && near(both.complementaryY, 0));
  assert.ok(both.stationarity < 1e-12);
});

test('penalty bias: violation mu/rho at every finite rho, mu -> lambda', () => {
  const lab = buildKktLab();
  const byRho = Object.fromEntries(lab.penalty.map((p) => [p.rho, p]));
  assert.ok(near(byRho[4].mu, 4 / 3) && near(byRho[4].violation, 1 / 3));
  assert.ok(byRho[1].violation > byRho[4].violation);
  assert.ok(byRho[36].violation > 0 && byRho[400].violation > 0);
  assert.ok(Math.abs(byRho[400].mu - 1.6) < 0.01);
  // Penalty objective at the penalised point beats the constrained
  // optimum only by cheating the budget.
  assert.ok(byRho[4].f < 1.6 && byRho[4].violation > 0);
  const slack = penaltySolve({ ...SHIPPED, c: 4, rho: 4 });
  assert.equal(slack.violation, 0);
  assert.equal(slack.mu, 0);
});

test('augmented Lagrangian: exact at finite rho when lambdaHat = lambda*', () => {
  const exact = augmentedSolve({ ...SHIPPED, rho: 4, lambdaHat: 1.6 });
  assert.ok(near(exact.x, 0.4) && near(exact.y, 0.6));
  assert.ok(near(exact.violation, 0) && near(exact.mu, 1.6));
  const off = augmentedSolve({ ...SHIPPED, rho: 4, lambdaHat: 0 });
  assert.ok(Math.abs(off.violation) > 0.1);
  // Multiplier update lambdaHat += rho * violation converges to 1.6.
  let lambdaHat = 0;
  for (let i = 0; i < 30; i += 1) {
    const s = augmentedSolve({ ...SHIPPED, rho: 4, lambdaHat });
    lambdaHat += 4 * s.violation;
  }
  assert.ok(Math.abs(lambdaHat - 1.6) < 1e-9);
});

test('KKT audit names each failing condition separately', () => {
  const good = auditKkt(SHIPPED, { x: 0.4, y: 0.6, lambda: 1.6 });
  assert.ok(good.ok && good.failures.length === 0);
  // Unconstrained minimiser: primal infeasible only.
  const infeasible = auditKkt(SHIPPED, { x: 2, y: 1, lambda: 0 });
  assert.deepEqual(infeasible.failures, ['primal feasibility']);
  // Feasible, stationary, but lambda < 0: the equality solution
  // pushed past the budget side.
  const wrongSign = auditKkt({ ...SHIPPED, c: 4 }, { x: 2.8, y: 1.2, lambda: -0.8 });
  assert.ok(wrongSign.failures.includes('dual feasibility (lambda >= 0)'));
  // Feasible and lambda > 0 but slack: complementary slackness fails.
  const slackPriced = auditKkt({ ...SHIPPED, c: 4 }, { x: 2, y: 1, lambda: 0.5 });
  assert.ok(slackPriced.failures.includes('complementary slackness'));
});

test('nonconvex duality gap is exactly 1 and KKT does not close it', () => {
  const gap = nonconvexGap();
  assert.equal(gap.primal, 1);
  assert.equal(gap.dual, 0);
  assert.equal(gap.gap, 1);
  assert.equal(gap.dualAtZero, 0);
  for (const lambda of [-2, -0.5, 0.5, 3]) {
    assert.ok(gap.dualUpperBound(lambda) < 0);
    // Witness x = -sign(lambda): L = -|lambda| exactly.
    const x = -Math.sign(lambda);
    assert.ok(near((x * x - 1) ** 2 + lambda * x, -Math.abs(lambda)));
  }
  const stationary = nonconvexStationary();
  assert.deepEqual(stationary.map((s) => s.x), [-1, 0, 1]);
  assert.ok(near(stationary[1].f, 1) && stationary[1].secondDerivative < 0);
  assert.ok(near(stationary[0].f, 0) && near(stationary[2].f, 0));
});

test('SVM KKT: only support vectors carry alpha, w rebuilt exactly', () => {
  const svm = svmKkt();
  assert.deepEqual(svm.rows.map((r) => r.margin), [1, 1, 3]);
  assert.ok(svm.rows.every((r) => near(r.complementary, 0)));
  assert.ok(near(svm.rebuilt[0], 0.5) && near(svm.rebuilt[1], 0.5));
  assert.ok(near(svm.alphaLabelSum, 0));
  assert.equal(svm.supportVectors, 2);
});

test('invalid inputs and caps throw instead of returning plausible numbers', () => {
  assert.throws(() => solveLine({ ...SHIPPED, k: 0 }), RangeError);
  assert.throws(() => solveLine({ ...SHIPPED, c: Number.NaN }), RangeError);
  assert.throws(() => solveDisk({ ax: 3, ay: 4, r: 0 }), RangeError);
  assert.throws(() => penaltySolve({ ...SHIPPED, rho: -1 }), RangeError);
  assert.throws(() => ridgePath({ ax: 3, ay: 4, lambda: -0.5 }), RangeError);
  assert.throws(() => contourLevels(65), RangeError);
  assert.throws(() => contourLevels(0), RangeError);
  assert.equal(contourLevels(4).length, 4);
});
