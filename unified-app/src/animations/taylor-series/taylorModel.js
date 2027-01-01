// Taylor series and local approximation: exact toys with known ground
// truth. Every function here has a closed form, so the polynomial, the
// Lagrange remainder bound and the true error are all computed, never
// estimated. Conventions: natural log; the degree-n Taylor polynomial
// about centre a keeps terms 0..n; the remainder bound is the Lagrange
// form M|x-a|^(n+1)/(n+1)! with M the exact maximum of |f^(n+1)| on the
// closed interval between a and x (derived per function below, not
// sampled). Invalid inputs throw RangeError instead of being silently
// capped or clamped: a degree outside 0..60, a centre or probe outside
// the function's domain, or an interval crossing a singularity (where
// no Lagrange bound exists) are all loud failures.

export const MAX_DEGREE = 60;

function requireFinite(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number, got ${value}`);
  }
  return value;
}

function requireDegree(degree) {
  if (!Number.isInteger(degree) || degree < 0 || degree > MAX_DEGREE) {
    throw new RangeError(`degree must be an integer in 0..${MAX_DEGREE}, got ${degree}`);
  }
  return degree;
}

export function factorial(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) {
    throw new RangeError(`factorial needs an integer in 0..170 (171! overflows a double), got ${n}`);
  }
  let result = 1;
  for (let k = 2; k <= n; k += 1) result *= k;
  return result;
}

// Each entry: value(x), coefficient(n, a) = f^(n)(a)/n!, the exact
// Lagrange M for the (n+1)-th derivative on the interval between a and
// x, the radius of convergence about a, and the domain checks. The
// singularity that sets the radius is the nearest point where the
// function (or its complex extension) blows up: log(1+x) at x=-1,
// 1/(1-x) at x=1; exp and sin are entire, radius infinite.
export const TAYLOR_FUNCTIONS = Object.freeze({
  exp: Object.freeze({
    label: 'exp(x)',
    value: (x) => Math.exp(x),
    coefficient: (n, a) => Math.exp(a) / factorial(n),
    // f^(n+1)(t) = e^t, largest at the right end of the interval.
    derivativeMax: (n, a, x) => Math.exp(Math.max(a, x)),
    radius: () => Infinity,
    checkCentre: () => {},
    checkProbe: () => {},
  }),
  sin: Object.freeze({
    label: 'sin(x)',
    value: (x) => Math.sin(x),
    coefficient: (n, a) => Math.sin(a + (n * Math.PI) / 2) / factorial(n),
    // Every derivative is +-sin or +-cos, so |f^(n+1)| <= 1 everywhere.
    derivativeMax: () => 1,
    radius: () => Infinity,
    checkCentre: () => {},
    checkProbe: () => {},
  }),
  log1p: Object.freeze({
    label: 'log(1+x)',
    value: (x) => Math.log1p(x),
    coefficient: (n, a) => (n === 0
      ? Math.log1p(a)
      : ((-1) ** (n + 1)) / (n * (1 + a) ** n)),
    // f^(n+1)(t) = (-1)^n n! / (1+t)^(n+1), largest in magnitude at the
    // end nearest the singularity x=-1.
    derivativeMax: (n, a, x) => factorial(n) / (1 + Math.min(a, x)) ** (n + 1),
    radius: (a) => 1 + a,
    checkCentre: (a) => {
      if (a <= -1) throw new RangeError(`log(1+x) centre must exceed -1, got ${a}`);
    },
    checkProbe: (x) => {
      if (x <= -1) throw new RangeError(`log(1+x) is undefined at x <= -1, got ${x}`);
    },
  }),
  inv: Object.freeze({
    label: '1/(1-x)',
    value: (x) => 1 / (1 - x),
    coefficient: (n, a) => 1 / (1 - a) ** (n + 1),
    // f^(n+1)(t) = (n+1)! / (1-t)^(n+2), largest at the end nearest
    // the pole x=1. Only meaningful when the interval stays below 1;
    // remainderBound refuses intervals that cross the pole.
    derivativeMax: (n, a, x) => factorial(n + 1) / (1 - Math.max(a, x)) ** (n + 2),
    radius: (a) => 1 - a,
    checkCentre: (a) => {
      if (a >= 1) throw new RangeError(`1/(1-x) centre must be below 1 for this lesson's radius convention, got ${a}`);
    },
    checkProbe: (x) => {
      if (x === 1) throw new RangeError('1/(1-x) has a pole at x=1');
    },
  }),
});

function fn(fnId) {
  const entry = TAYLOR_FUNCTIONS[fnId];
  if (!entry) throw new RangeError(`unknown Taylor function ${fnId}`);
  return entry;
}

export function trueValue(fnId, x) {
  const entry = fn(fnId);
  requireFinite('x', x);
  entry.checkProbe(x);
  return entry.value(x);
}

export function taylorCoefficient(fnId, n, a = 0) {
  const entry = fn(fnId);
  requireDegree(n);
  requireFinite('centre a', a);
  entry.checkCentre(a);
  return entry.coefficient(n, a);
}

export function taylorValue(fnId, x, a, degree) {
  const entry = fn(fnId);
  requireFinite('x', x);
  requireFinite('centre a', a);
  requireDegree(degree);
  entry.checkCentre(a);
  // The polynomial itself is defined everywhere; only the true value
  // and the remainder bound need the probe inside the domain. That is
  // the point: outside the radius the polynomial still returns a
  // number, and the number is wrong.
  let sum = 0;
  let power = 1;
  const h = x - a;
  for (let n = 0; n <= degree; n += 1) {
    sum += entry.coefficient(n, a) * power;
    power *= h;
  }
  return sum;
}

export function taylorError(fnId, x, a, degree) {
  return Math.abs(trueValue(fnId, x) - taylorValue(fnId, x, a, degree));
}

// Lagrange remainder bound. Throws when the interval between centre
// and probe crosses a singularity, because then f is not smooth on
// the interval and no such bound exists -- returning a number there
// would be exactly the silent-fallback defect.
export function remainderBound(fnId, x, a, degree) {
  const entry = fn(fnId);
  requireFinite('x', x);
  requireFinite('centre a', a);
  requireDegree(degree);
  entry.checkCentre(a);
  entry.checkProbe(x);
  if (fnId === 'inv' && x > 1) {
    throw new RangeError('no Lagrange bound: the interval from centre to x crosses the pole at x=1');
  }
  const m = entry.derivativeMax(degree, a, x);
  return (m * Math.abs(x - a) ** (degree + 1)) / factorial(degree + 1);
}

export function radiusOfConvergence(fnId, a = 0) {
  const entry = fn(fnId);
  requireFinite('centre a', a);
  entry.checkCentre(a);
  return entry.radius(a);
}

// Rows for degrees 0..maxDegree. bound is null (disclosed, not hidden)
// exactly when remainderBound throws because the interval crosses a
// singularity; the error is still measured against the true value.
export function convergenceSweep(fnId, x, a, maxDegree) {
  requireDegree(maxDegree);
  const truth = trueValue(fnId, x);
  const rows = [];
  for (let degree = 0; degree <= maxDegree; degree += 1) {
    const value = taylorValue(fnId, x, a, degree);
    let bound = null;
    try {
      bound = remainderBound(fnId, x, a, degree);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
    rows.push({ degree, value, error: Math.abs(truth - value), bound });
  }
  return rows;
}

// Error scaling of the linear (degree 1) and quadratic (degree 2)
// models as the step h halves: theory says the error ratio tends to
// 2^2=4 and 2^3=8. Measured, not asserted.
export function halvingRatios(fnId, a, h) {
  requireFinite('h', h);
  if (h <= 0) throw new RangeError(`h must be positive, got ${h}`);
  const linear = taylorError(fnId, a + h, a, 1) / taylorError(fnId, a + h / 2, a, 1);
  const quadratic = taylorError(fnId, a + h, a, 2) / taylorError(fnId, a + h / 2, a, 2);
  return { linear, quadratic };
}

// --- Multivariate: the quadratic model behind gradient descent,
// Newton and trust regions. Rosenbrock f(x,y) = (1-x)^2 + 100(y-x^2)^2,
// chosen because its valley is curved: the quadratic model is exact
// locally and badly wrong one Newton step away from (0,0).
export function rosenbrock([x, y]) {
  requireFinite('x', x);
  requireFinite('y', y);
  return (1 - x) ** 2 + 100 * (y - x * x) ** 2;
}

export function rosenbrockGradient([x, y]) {
  requireFinite('x', x);
  requireFinite('y', y);
  return [-2 * (1 - x) - 400 * x * (y - x * x), 200 * (y - x * x)];
}

export function rosenbrockHessian([x, y]) {
  requireFinite('x', x);
  requireFinite('y', y);
  return [[2 - 400 * y + 1200 * x * x, -400 * x], [-400 * x, 200]];
}

// m(s) = f + g^T s + (1/2) s^T H s: degree 1 keeps the gradient term
// (gradient descent's model), degree 2 adds curvature (Newton's).
export function quadraticModel(point, step, degree = 2) {
  if (degree !== 1 && degree !== 2) {
    throw new RangeError(`quadraticModel degree must be 1 or 2, got ${degree}`);
  }
  const f = rosenbrock(point);
  const g = rosenbrockGradient(point);
  let value = f + g[0] * step[0] + g[1] * step[1];
  if (degree === 2) {
    const h = rosenbrockHessian(point);
    value += 0.5 * (h[0][0] * step[0] ** 2 + 2 * h[0][1] * step[0] * step[1] + h[1][1] * step[1] ** 2);
  }
  return value;
}

function solve2(matrix, rhs) {
  const det = matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
  if (det === 0) throw new RangeError('singular 2x2 system: the quadratic model has no unique minimiser');
  return [
    (rhs[0] * matrix[1][1] - rhs[1] * matrix[0][1]) / det,
    (matrix[0][0] * rhs[1] - matrix[1][0] * rhs[0]) / det,
  ];
}

// The unconstrained Newton step: minimiser of the quadratic model.
// When H is indefinite this minimises nothing -- it is a saddle of the
// model -- and the caller can see that from hessianEigenvalues.
export function newtonStep(point) {
  const g = rosenbrockGradient(point);
  return solve2(rosenbrockHessian(point), [-g[0], -g[1]]);
}

export function hessianEigenvalues(point) {
  const h = rosenbrockHessian(point);
  const trace = h[0][0] + h[1][1];
  const det = h[0][0] * h[1][1] - h[0][1] ** 2;
  const disc = Math.sqrt(Math.max(0, trace * trace / 4 - det));
  return [trace / 2 - disc, trace / 2 + disc];
}

// Trust-region step: minimise the quadratic model subject to
// ||s|| <= delta, solved exactly for this 2D toy via the secular
// equation (H + lambda I) s = -g with lambda >= 0 chosen so the step
// sits on the boundary when the Newton step is outside or H is
// indefinite. Bisection on lambda; failure to bracket throws rather
// than returning an unconverged step as if it were the answer.
export function trustRegionStep(point, delta) {
  requireFinite('delta', delta);
  if (delta <= 0) throw new RangeError(`trust-region radius delta must be positive, got ${delta}`);
  const g = rosenbrockGradient(point);
  const h = rosenbrockHessian(point);
  const [minEigen] = hessianEigenvalues(point);
  const damped = (lambda) => solve2(
    [[h[0][0] + lambda, h[0][1]], [h[1][0], h[1][1] + lambda]],
    [-g[0], -g[1]],
  );
  const norm = (s) => Math.hypot(s[0], s[1]);
  if (minEigen > 0) {
    const newton = damped(0);
    if (norm(newton) <= delta) return { step: newton, lambda: 0, onBoundary: false };
  }
  // lambda must exceed -minEigen for H + lambda I to be positive
  // definite; start just above that floor.
  let lo = Math.max(0, -minEigen) + 1e-9;
  if (norm(damped(lo)) <= delta) {
    // Hard case (gradient orthogonal to the smallest eigenvector):
    // not present in this toy; refuse rather than approximate silently.
    throw new RangeError('trust-region hard case: damped step already inside the radius at the lambda floor');
  }
  let hi = lo + 1;
  while (norm(damped(hi)) > delta) {
    hi = lo + (hi - lo) * 2;
    if (hi > 1e15) throw new RangeError('trust-region lambda bracketing failed');
  }
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (norm(damped(mid)) > delta) lo = mid;
    else hi = mid;
  }
  const lambda = (lo + hi) / 2;
  return { step: damped(lambda), lambda, onBoundary: true };
}

// Step quality rho = actual reduction / predicted reduction. rho near
// 1: the quadratic model told the truth. rho <= 0: the step made the
// true function worse while the model promised improvement -- the
// signal trust-region methods use to shrink delta.
export function stepQuality(point, step) {
  const actual = rosenbrock(point) - rosenbrock([point[0] + step[0], point[1] + step[1]]);
  const predicted = rosenbrock(point) - quadraticModel(point, step, 2);
  if (predicted === 0) throw new RangeError('predicted reduction is zero: rho is undefined, not 0 or 1');
  return { actual, predicted, rho: actual / predicted };
}

export function trustRegionSweep(point, deltas) {
  return deltas.map((delta) => {
    const { step, lambda, onBoundary } = trustRegionStep(point, delta);
    const quality = stepQuality(point, step);
    return {
      delta,
      step,
      stepNorm: Math.hypot(step[0], step[1]),
      lambda,
      onBoundary,
      trueAfter: rosenbrock([point[0] + step[0], point[1] + step[1]]),
      ...quality,
    };
  });
}

// --- Finite differences: the linear Taylor model read backwards.
// Forward difference error is truncation O(h) plus roundoff O(eps/h);
// central difference truncation O(h^2) plus the same roundoff. The
// U-curve and its minimum are measured in double precision.
export function forwardDifference(fnId, x, h) {
  requireFinite('h', h);
  if (h === 0) throw new RangeError('finite-difference step h must be nonzero');
  return (trueValue(fnId, x + h) - trueValue(fnId, x)) / h;
}

export function centralDifference(fnId, x, h) {
  requireFinite('h', h);
  if (h === 0) throw new RangeError('finite-difference step h must be nonzero');
  return (trueValue(fnId, x + h) - trueValue(fnId, x - h)) / (2 * h);
}

export function finiteDifferenceSweep(fnId, x, exactDerivative, exponents) {
  requireFinite('exactDerivative', exactDerivative);
  return exponents.map((exponent) => {
    const h = 10 ** exponent;
    return {
      h,
      forwardError: Math.abs(forwardDifference(fnId, x, h) - exactDerivative),
      centralError: Math.abs(centralDifference(fnId, x, h) - exactDerivative),
    };
  });
}

export function buildTaylorLab() {
  const expAt1 = convergenceSweep('exp', 1, 0, 10);
  const sinAt15 = convergenceSweep('sin', 1.5, 0, 11);
  const logInside = convergenceSweep('log1p', 0.5, 0, 12);
  const logOutside = convergenceSweep('log1p', 2, 0, 12);
  const invInside = convergenceSweep('inv', 0.5, 0, 10);
  const invOutside = convergenceSweep('inv', 2, 0, 10);
  const origin = [0, 0];
  const newton = newtonStep(origin);
  const saddlePoint = [-0.5, 0.5];
  const saddleNewton = newtonStep(saddlePoint);
  const trust = trustRegionSweep(origin, [0.05, 0.1, 0.25, 0.5, 1, 2]);
  const fdExponents = Array.from({ length: 25 }, (_, i) => -1 - i * 0.5);
  const fd = finiteDifferenceSweep('exp', 1, Math.E, fdExponents);
  const bestForward = fd.reduce((best, row) => (row.forwardError < best.forwardError ? row : best));
  const bestCentral = fd.reduce((best, row) => (row.centralError < best.centralError ? row : best));
  return {
    expAt1,
    sinAt15,
    logInside,
    logOutside,
    invInside,
    invOutside,
    halving: halvingRatios('exp', 0, 0.4),
    origin: {
      f: rosenbrock(origin),
      gradient: rosenbrockGradient(origin),
      hessian: rosenbrockHessian(origin),
      eigenvalues: hessianEigenvalues(origin),
      newtonStep: newton,
      newtonTrueAfter: rosenbrock([origin[0] + newton[0], origin[1] + newton[1]]),
      newtonQuality: stepQuality(origin, newton),
    },
    saddle: {
      point: saddlePoint,
      f: rosenbrock(saddlePoint),
      gradient: rosenbrockGradient(saddlePoint),
      eigenvalues: hessianEigenvalues(saddlePoint),
      newtonStep: saddleNewton,
      newtonTrueAfter: rosenbrock([saddlePoint[0] + saddleNewton[0], saddlePoint[1] + saddleNewton[1]]),
      newtonQuality: stepQuality(saddlePoint, saddleNewton),
    },
    trust,
    fd,
    bestForward,
    bestCentral,
  };
}
