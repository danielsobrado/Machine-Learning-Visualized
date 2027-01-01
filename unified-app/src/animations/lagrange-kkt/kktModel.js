// Exact constrained-quadratic toy. Objective
//   f(x, y) = 0.5[(x-a)^2 + k(y-b)^2],  k > 0,
// minimised under a line, half-plane, disk or box constraint. Every
// optimum, multiplier, dual value and penalty bias below is closed
// form; nothing is simulated and no ground truth is hidden inside a
// solver -- the planted target (a, b) is the problem statement, and
// finite-difference shadow prices in the tests are labelled
// evaluation of the analytic derivative.
//
// Sign convention, fixed for the whole lesson: for an inequality
// g(z) <= 0 the Lagrangian is L = f + lambda*g with lambda >= 0.
// Then df*/dc = -lambda for a budget written as g(z) <= c, so lambda
// is the shadow price: the rate at which relaxing the budget buys
// objective. Equality multipliers are sign-free.

function finite(name, v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new RangeError(`${name} must be a finite number, got ${v}`);
  }
  return v;
}
function positive(name, v) {
  finite(name, v);
  if (v <= 0) throw new RangeError(`${name} must be > 0, got ${v}`);
  return v;
}

export const SHIPPED = Object.freeze({ a: 2, b: 1, k: 4, c: 1 });

export function objective({ a, b, k }, x, y) {
  finite('x', x); finite('y', y);
  return 0.5 * ((x - a) ** 2 + k * (y - b) ** 2);
}
export function gradient({ a, b, k }, x, y) {
  return [x - a, k * (y - b)];
}

// Minimise f subject to x + y = c (equality) or x + y <= c.
// Stationarity: x = a - lambda, y = b - lambda/k, so with
// m = 1 + 1/k the budget gives lambda = (a + b - c) / m.
export function solveLine({ a, b, k, c, inequality = true }) {
  finite('a', a); finite('b', b); positive('k', k); finite('c', c);
  const m = 1 + 1 / k;
  const slack = c - (a + b);
  const active = !inequality || slack < 0;
  const lambda = active ? -slack / m : 0;
  const x = a - lambda;
  const y = b - lambda / k;
  const f = objective({ a, b, k }, x, y);
  return {
    x, y, f, lambda, active,
    constraintValue: x + y - c,
    complementary: lambda * (x + y - c),
    stationarity: Math.hypot(x - a + lambda, k * (y - b) + lambda),
    // df*/dc: relaxing the budget (larger c) buys objective at rate
    // lambda when active; zero when the constraint is slack.
    shadowPrice: lambda === 0 ? 0 : -lambda,
    dualValue: dualLine({ a, b, k, c }, lambda),
  };
}

// Dual function g(lambda) = inf_z L(z, lambda) for the half-plane
// problem, closed form: the infimum sits at the stationarity point.
export function dualLine({ a, b, k, c }, lambda) {
  finite('lambda', lambda); positive('k', k);
  const x = a - lambda;
  const y = b - lambda / k;
  return objective({ a, b, k }, x, y) + lambda * (x + y - c);
}

// Minimise 0.5||z - a||^2 subject to 0.5(||z||^2 - r^2) <= 0.
// The 0.5 in g makes lambda match the ridge parameter exactly:
// stationarity z = a / (1 + lambda).
export function solveDisk({ ax, ay, r }) {
  finite('ax', ax); finite('ay', ay); positive('r', r);
  const norm = Math.hypot(ax, ay);
  const active = norm > r;
  const lambda = active ? norm / r - 1 : 0;
  const scale = active ? r / norm : 1;
  const x = ax * scale;
  const y = ay * scale;
  return {
    x, y, lambda, active,
    f: 0.5 * ((x - ax) ** 2 + (y - ay) ** 2),
    constraintValue: 0.5 * (x * x + y * y - r * r),
    complementary: lambda * 0.5 * (x * x + y * y - r * r),
    stationarity: Math.hypot(x - ax + lambda * x, y - ay + lambda * y),
    // df*/dr = -lambda * r; df*/d(r^2/2) = -lambda.
    shadowPricePerRadius: -lambda * r,
  };
}

// Box x <= ux, y <= uy for the diagonal quadratic: separable, so each
// coordinate clamps and prices itself. lambda_x = a - ux when active
// (k_x = 1), lambda_y = k(b - uy).
export function solveBox({ a, b, k, ux, uy }) {
  finite('a', a); finite('b', b); positive('k', k);
  finite('ux', ux); finite('uy', uy);
  const x = Math.min(a, ux);
  const y = Math.min(b, uy);
  const lambdaX = Math.max(0, a - ux);
  const lambdaY = k * Math.max(0, b - uy);
  return {
    x, y, lambdaX, lambdaY,
    activeX: a > ux, activeY: b > uy,
    f: objective({ a, b, k }, x, y),
    complementaryX: lambdaX * (x - ux),
    complementaryY: lambdaY * (y - uy),
    stationarity: Math.hypot(x - a + lambdaX, k * (y - b) + lambdaY),
  };
}

// Quadratic penalty: minimise f + (rho/2) max(0, x+y-c)^2.
// The effective multiplier mu = rho * violation satisfies
// mu = (a+b-c) / (m + 1/rho), so violation = mu/rho > 0 at every
// finite rho: penalty buys feasibility only in the limit, and the
// Hessian condition number grows with rho.
export function penaltySolve({ a, b, k, c, rho }) {
  finite('a', a); finite('b', b); positive('k', k); finite('c', c);
  positive('rho', rho);
  const m = 1 + 1 / k;
  const excess = a + b - c;
  if (excess <= 0) {
    return {
      x: a, y: b, mu: 0, violation: 0, f: 0,
      lambdaStar: 0, active: false,
    };
  }
  const mu = excess / (m + 1 / rho);
  const x = a - mu;
  const y = b - mu / k;
  return {
    x, y, mu,
    violation: x + y - c,
    f: objective({ a, b, k }, x, y),
    lambdaStar: excess / m,
    active: true,
  };
}

// Augmented Lagrangian with multiplier estimate lambdaHat:
// minimise f + lambdaHat*(x+y-c) + (rho/2)(x+y-c)^2 over the
// equality form. Effective multiplier
// mu = (lambdaHat + rho*(a+b-c)) / (1 + rho*m); when lambdaHat is
// the true lambda*, mu = lambda* and the solution is exact at any
// finite rho -- the multiplier estimate does the work penalty
// needed infinite rho for.
export function augmentedSolve({ a, b, k, c, rho, lambdaHat }) {
  finite('a', a); finite('b', b); positive('k', k); finite('c', c);
  positive('rho', rho); finite('lambdaHat', lambdaHat);
  const m = 1 + 1 / k;
  const mu = (lambdaHat + rho * (a + b - c)) / (1 + rho * m);
  const x = a - mu;
  const y = b - mu / k;
  return { x, y, mu, violation: x + y - c, f: objective({ a, b, k }, x, y) };
}

// KKT audit of a candidate for the half-plane problem. Returns each
// residual separately so a diagnosis names the failing condition
// instead of collapsing to one score.
export function auditKkt({ a, b, k, c }, { x, y, lambda }) {
  finite('x', x); finite('y', y); finite('lambda', lambda);
  const primalViolation = Math.max(0, x + y - c);
  const dualViolation = Math.max(0, -lambda);
  const complementary = Math.abs(lambda * (x + y - c));
  const stationarity = Math.hypot(x - a + lambda, k * (y - b) + lambda);
  const failures = [];
  if (primalViolation > 1e-9) failures.push('primal feasibility');
  if (dualViolation > 1e-9) failures.push('dual feasibility (lambda >= 0)');
  if (complementary > 1e-9) failures.push('complementary slackness');
  if (stationarity > 1e-9) failures.push('stationarity');
  return {
    primalViolation, dualViolation, complementary, stationarity,
    failures, ok: failures.length === 0,
  };
}

// Nonconvex duality gap, exact: minimise (x^2 - 1)^2 subject to
// x = 0. Primal optimum p* = 1 at the only feasible point.
// L(x, lambda) = (x^2-1)^2 + lambda x; at x = -sign(lambda) the
// value is -|lambda|, so g(lambda) <= -|lambda| for lambda != 0,
// while g(0) = 0 (attained at x = +-1). Hence d* = 0 at lambda = 0
// and the duality gap p* - d* = 1. KKT holds at the primal point
// (f'(0) = 0, lambda = 0) yet strong duality fails: convexity, not
// KKT, was carrying the equality.
export function nonconvexGap() {
  return {
    primal: 1, dual: 0, gap: 1, lambdaStar: 0,
    dualUpperBound: (lambda) => -Math.abs(finite('lambda', lambda)),
    dualAtZero: 0,
  };
}

// KKT is necessary, not sufficient, without convexity: minimise
// (x^2-1)^2 + y^2 subject to y = 0. Stationarity 4x(x^2-1) = 0
// gives x in {-1, 0, 1}; x = 0 is a local maximum along the line.
export function nonconvexStationary() {
  return [-1, 0, 1].map((x) => ({
    x, y: 0, f: (x * x - 1) ** 2, lambda: 0,
    secondDerivative: 12 * x * x - 4,
    kind: x === 0 ? 'local maximum along the constraint' : 'global minimum',
  }));
}

// Hard-margin SVM toy, exact KKT: points (1,1) label +1, (-1,-1)
// label -1, and a far point (3,3) label +1. w = (0.5, 0.5), b = 0
// gives margins 1, 1, 3; alphas (0.25, 0.25, 0) satisfy
// w = sum alpha_i y_i x_i, sum alpha_i y_i = 0, alpha >= 0 and
// complementary slackness alpha_i (margin_i - 1) = 0. Only support
// vectors (active margin, alpha > 0) build w.
export function svmKkt() {
  const points = [
    { x: [1, 1], label: 1, alpha: 0.25 },
    { x: [-1, -1], label: -1, alpha: 0.25 },
    { x: [3, 3], label: 1, alpha: 0 },
  ];
  const w = [0.5, 0.5];
  const b = 0;
  const rows = points.map((p) => {
    const margin = p.label * (w[0] * p.x[0] + w[1] * p.x[1] + b);
    return { ...p, margin, complementary: p.alpha * (margin - 1) };
  });
  const rebuilt = [0, 1].map((j) => points.reduce(
    (s, p) => s + p.alpha * p.label * p.x[j], 0,
  ));
  return {
    w, b, rows, rebuilt,
    alphaLabelSum: points.reduce((s, p) => s + p.alpha * p.label, 0),
    supportVectors: rows.filter((r) => r.alpha > 0).length,
  };
}

// Ridge as a Lagrangian: min 0.5||w-a||^2 + (lambda/2)||w||^2 has
// w = a/(1+lambda), the same point as the disk problem with
// r = ||a||/(1+lambda). Lambda is the shadow price of the norm
// budget; the penalised and constrained forms trace one path.
export function ridgePath({ ax, ay, lambda }) {
  finite('ax', ax); finite('ay', ay);
  finite('lambda', lambda);
  if (lambda < 0) throw new RangeError(`lambda must be >= 0, got ${lambda}`);
  const x = ax / (1 + lambda);
  const y = ay / (1 + lambda);
  return {
    x, y, norm: Math.hypot(x, y),
    fit: 0.5 * ((x - ax) ** 2 + (y - ay) ** 2),
  };
}

// Contour levels for drawing: ellipse semi-axes at objective level
// f are sqrt(2f) in x and sqrt(2f/k) in y. A request past the cap
// throws instead of silently truncating the drawing.
export function contourLevels(count, maxLevel = 4) {
  if (!Number.isInteger(count) || count < 1 || count > 64) {
    throw new RangeError(`contour count must be an integer in [1, 64], got ${count}`);
  }
  positive('maxLevel', maxLevel);
  return Array.from({ length: count }, (_, i) => (maxLevel * (i + 1)) / count);
}

export function buildKktLab() {
  const line = solveLine(SHIPPED);
  const relaxed = solveLine({ ...SHIPPED, c: 2 });
  const inactive = solveLine({ ...SHIPPED, c: 4 });
  const equality = solveLine({ ...SHIPPED, c: 4, inequality: false });
  const disk = solveDisk({ ax: 3, ay: 4, r: 2.5 });
  const boxOne = solveBox({ ...SHIPPED, ux: 1, uy: 2 });
  const boxBoth = solveBox({ ...SHIPPED, ux: 1, uy: 0.5 });
  const penalty = [1, 4, 36, 400].map((rho) => ({ rho, ...penaltySolve({ ...SHIPPED, rho }) }));
  const augmented = augmentedSolve({ ...SHIPPED, rho: 4, lambdaHat: line.lambda });
  const augmentedOff = augmentedSolve({ ...SHIPPED, rho: 4, lambdaHat: 0 });
  return {
    line, relaxed, inactive, equality, disk, boxOne, boxBoth,
    penalty, augmented, augmentedOff,
    gap: nonconvexGap(),
    stationary: nonconvexStationary(),
    svm: svmKkt(),
    ridge: ridgePath({ ax: 3, ay: 4, lambda: 1 }),
  };
}
