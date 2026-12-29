// Exact audit plate for the optimization lesson: the geometry of the problem,
// not the update rule. Optimizers (momentum/Adam state) and gradient-descent
// conditioning budgets are owned by their own lessons; this file prices
// convexity, saddles, second-order cost and constraints in closed form.

function requirePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}

// A random critical point whose Hessian eigenvalues are equally likely to
// curve up or down, independently per direction (the standard heuristic for
// why high-dimensional critical points are usually saddles).
export function saddleOdds(dimensions) {
  if (!Number.isInteger(dimensions) || dimensions < 1) {
    throw new RangeError('dimensions must be a positive integer');
  }
  return {
    probabilityAllUp: 2 ** -dimensions,
    expectedDownhillDirections: dimensions / 2,
  };
}

// Escaping a saddle along a negative-curvature direction: the displacement
// multiplies by (1 + rate * |curvature|) per gradient step, so a tiny initial
// offset takes logarithmically many steps to become visible.
export function saddleEscapeSteps({ growthPerStep, from = 1e-6, to = 1 } = {}) {
  requirePositive(growthPerStep, 'growthPerStep');
  requirePositive(from, 'from');
  requirePositive(to, 'to');
  if (to <= from) throw new RangeError('to must exceed from');
  return Math.ceil(Math.log(to / from) / Math.log(1 + growthPerStep));
}

// Full Newton needs the Hessian (d^2 entries) and a linear solve (~d^3/3
// flops). L-BFGS keeps m correction pairs instead: 2*m*d numbers.
export function newtonCost(dimensions, { memoryPairs = 10, bytesPerNumber = 4 } = {}) {
  requirePositive(dimensions, 'dimensions');
  return {
    hessianEntries: dimensions ** 2,
    hessianBytes: dimensions ** 2 * bytesPerNumber,
    solveFlops: dimensions ** 3 / 3,
    lbfgsBytes: 2 * memoryPairs * dimensions * bytesPerNumber,
  };
}

// Newton on f(x) = x^4: x - f'/f'' = x - 4x^3/(12x^2) = (2/3)x. Only linear
// convergence, because the Hessian vanishes at the optimum.
export function newtonQuartic(start, steps) {
  if (!Number.isFinite(start) || start === 0) throw new RangeError('start must be finite and nonzero');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  return start * (2 / 3) ** steps;
}

// Newton on the double well f(x) = (x^2 - 1)^2 seeks any stationary point:
// from x = 0.1 it converges to the local maximum at 0, not to a minimum,
// because it divides by the (negative) curvature without checking its sign.
export function newtonDoubleWell(start, steps = 8) {
  if (!Number.isFinite(start)) throw new TypeError('start must be finite');
  let x = start;
  for (let step = 0; step < steps; step += 1) {
    const gradient = 4 * x ** 3 - 4 * x;
    const hessian = 12 * x * x - 4;
    if (Math.abs(hessian) < 1e-12) return null; // Newton step undefined at the inflection points
    x -= gradient / hessian;
  }
  return x;
}

export function doubleWell() {
  // f(x) = (x^2 - 1)^2: minima at +/-1 with f = 0, local max at 0 with f = 1.
  return { minima: [-1, 1], barrierHeight: 1, valueAtBarrier: 1 };
}

// min 1/2[(x-a)^2 + (y-a)^2] subject to x + y <= c, with a > c/2 so the
// unconstrained optimum (a, a) is infeasible. The optimum sits on the
// boundary with a nonzero gradient balanced by the constraint normal:
// grad f + lambda * grad g = 0, lambda >= 0, lambda * g = 0 (KKT).
export function constrainedOptimum({ a = 2, c = 1 } = {}) {
  if (!Number.isFinite(a) || !Number.isFinite(c)) throw new TypeError('a and c must be finite');
  if (a <= c / 2) throw new RangeError('constraint must be active: a > c/2');
  const t = c / 2;
  const lambda = a - t;
  return {
    point: [t, t],
    lambda,
    gradient: [t - a, t - a],
    loss: (t - a) ** 2,
    unconstrainedLoss: 0,
    constraintSlack: 0,
  };
}

// The same problem with a quadratic penalty (rho/2) * max(0, x + y - c)^2
// instead of a hard constraint. By symmetry x = y = t, and setting the
// derivative 2(t-a) + 2*rho*(2t-c) to zero gives t = (a + rho*c)/(1 + 2*rho).
// The optimum is infeasible for every finite rho; violation shrinks ~1/rho.
export function penaltyOptimum({ a = 2, c = 1, rho } = {}) {
  requirePositive(rho, 'rho');
  if (a <= c / 2) throw new RangeError('constraint must be active: a > c/2');
  const t = (a + rho * c) / (1 + 2 * rho);
  return {
    point: [t, t],
    violation: 2 * t - c,
    loss: (t - a) ** 2,
  };
}

// Convex does not imply a minimizer exists, nor a fast rate: e^x is convex
// with infimum 0 approached only as x -> -infinity, and x^4 is convex with
// zero curvature at its optimum, so fixed-step gradient descent crawls.
export function convexCaveats({ rate = 0.1, steps = 100 } = {}) {
  requirePositive(rate, 'rate');
  let x = 1;
  for (let step = 0; step < steps; step += 1) x -= rate * 4 * x ** 3;
  return {
    exponentialInfimum: 0,
    exponentialMinimizer: null,
    quarticAfterSteps: x,
    quarticLossAfterSteps: x ** 4,
  };
}

// Permuting h hidden units gives h! parameter settings for the same function:
// equally good minima are manufactured by symmetry, before any data is seen.
export function symmetryMinima(hiddenUnits) {
  if (!Number.isInteger(hiddenUnits) || hiddenUnits < 1 || hiddenUnits > 170) {
    throw new RangeError('hiddenUnits must be an integer in [1, 170]');
  }
  let count = 1;
  for (let unit = 2; unit <= hiddenUnits; unit += 1) count *= unit;
  return count;
}

// Second-order test at a stationary point, from Hessian eigenvalue signs.
// A zero eigenvalue makes the test inconclusive: x^4 (minimum), -x^4
// (maximum) and x^3 (inflection) all have gradient and Hessian zero at 0.
export function secondOrderTest(eigenvalueSigns) {
  if (!Array.isArray(eigenvalueSigns) || eigenvalueSigns.length === 0) {
    throw new TypeError('eigenvalueSigns must be a non-empty array');
  }
  if (eigenvalueSigns.some((sign) => ![ -1, 0, 1 ].includes(sign))) {
    throw new RangeError('signs must be -1, 0 or 1');
  }
  if (eigenvalueSigns.includes(0)) return 'inconclusive';
  if (eigenvalueSigns.every((sign) => sign > 0)) return 'strict local minimum';
  if (eigenvalueSigns.every((sign) => sign < 0)) return 'strict local maximum';
  return 'saddle';
}
