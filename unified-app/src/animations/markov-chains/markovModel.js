const TOLERANCE = 1e-10;

function assertVector(vector, size, name) {
  if (!Array.isArray(vector) || vector.length !== size || vector.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new TypeError(`${name} must contain ${size} finite non-negative values`);
  }
  const total = vector.reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 1) > 1e-9) throw new RangeError(`${name} must sum to one`);
}

export function validateTransitionMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0 || matrix.some((row) => !Array.isArray(row) || row.length !== matrix.length)) {
    throw new TypeError('transition matrix must be non-empty and square');
  }
  matrix.forEach((row) => {
    if (row.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
      throw new RangeError('transition probabilities must be in [0, 1]');
    }
    if (Math.abs(row.reduce((sum, value) => sum + value, 0) - 1) > 1e-9) {
      throw new RangeError('each transition row must sum to one');
    }
  });
  return true;
}

export function stepDistribution(distribution, matrix) {
  validateTransitionMatrix(matrix);
  assertVector(distribution, matrix.length, 'distribution');
  return matrix.map((_, target) => matrix.reduce((sum, row, source) => sum + distribution[source] * row[target], 0));
}

export function distributionAfter(distribution, matrix, steps) {
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  let current = [...distribution];
  for (let step = 0; step < steps; step += 1) current = stepDistribution(current, matrix);
  return current;
}

function reachable(matrix, source) {
  const seen = new Set([source]);
  const stack = [source];
  while (stack.length > 0) {
    const current = stack.pop();
    matrix[current].forEach((probability, next) => {
      if (probability > TOLERANCE && !seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    });
  }
  return seen;
}

export function isIrreducible(matrix) {
  validateTransitionMatrix(matrix);
  return matrix.every((_, state) => reachable(matrix, state).size === matrix.length);
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x;
}

function multiplyMatrices(left, right) {
  const size = left.length;
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => (
    left[row].reduce((sum, value, inner) => sum + value * right[inner][column], 0)
  )));
}

export function estimatedPeriod(matrix, maxPower = 24) {
  validateTransitionMatrix(matrix);
  if (!isIrreducible(matrix)) return null;
  let power = matrix.map((row) => [...row]);
  let period = 0;
  for (let n = 1; n <= maxPower; n += 1) {
    if (power[0][0] > TOLERANCE) period = period === 0 ? n : gcd(period, n);
    power = multiplyMatrices(power, matrix);
  }
  return period || null;
}

export function stationaryFromIteration(matrix, iterations = 5000) {
  validateTransitionMatrix(matrix);
  let distribution = Array.from({ length: matrix.length }, () => 1 / matrix.length);
  for (let index = 0; index < iterations; index += 1) distribution = stepDistribution(distribution, matrix);
  return distribution;
}

export function stationaryResidual(distribution, matrix) {
  const next = stepDistribution(distribution, matrix);
  return Math.max(...distribution.map((value, index) => Math.abs(value - next[index])));
}

export function l1Distance(left, right) {
  if (left.length !== right.length) throw new RangeError('vectors must have equal length');
  return left.reduce((sum, value, index) => sum + Math.abs(value - right[index]), 0);
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

export function samplePath({ matrix, startState, steps, seed }) {
  validateTransitionMatrix(matrix);
  if (!Number.isInteger(startState) || startState < 0 || startState >= matrix.length) throw new RangeError('invalid start state');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be non-negative');
  const random = mulberry32(seed);
  const path = [startState];
  let state = startState;
  for (let step = 0; step < steps; step += 1) {
    const draw = random();
    let cumulative = 0;
    let next = matrix.length - 1;
    for (let candidate = 0; candidate < matrix.length; candidate += 1) {
      cumulative += matrix[state][candidate];
      if (draw <= cumulative) {
        next = candidate;
        break;
      }
    }
    state = next;
    path.push(state);
  }
  return path;
}

export function buildMarkovLab({ matrix, steps, seed, laziness = 0, initialState = 0, pathLength = 2000 }) {
  validateTransitionMatrix(matrix);
  const effective = laziness > 0 ? lazyMatrix(matrix, laziness) : matrix;
  const n = matrix.length;
  const pointMass = (s) => Array.from({ length: n }, (_, i) => (i === s ? 1 : 0));
  const uniform = Array.from({ length: n }, () => 1 / n);
  const fromFirst = distributionAfter(pointMass(0), effective, steps);
  const fromLast = distributionAfter(pointMass(n - 1), effective, steps);
  const fromInitial = distributionAfter(pointMass(initialState), effective, steps);
  const fromUniform = distributionAfter(uniform, effective, steps);
  const irreducible = isIrreducible(effective);
  const period = estimatedPeriod(effective);
  const stationaryCandidate = stationaryFromIteration(effective);
  const classification = classifyChain(effective);
  const pi = stationaryExact(effective);
  const spectrum = eigenvalues(effective);
  const curve = pi ? tvCurve(effective, pi, 60) : null;
  const estimate = estimateFromPath(effective, { startState: initialState, steps: pathLength, seed });
  return {
    effectiveMatrix: effective,
    fromFirst,
    fromLast,
    fromInitial,
    fromUniform,
    startSensitivity: l1Distance(fromFirst, fromLast),
    irreducible,
    period,
    aperiodic: period === 1,
    stationaryCandidate,
    stationaryResidual: stationaryResidual(stationaryCandidate, effective),
    classification,
    stationaryExact: pi,
    stationaryExactResidual: pi ? stationaryResidual(pi, effective) : null,
    detailedBalanceViolation: pi ? detailedBalanceViolation(effective, pi) : null,
    returnTimes: pi ? pi.map((p) => (p > 1e-12 ? 1 / p : null)) : null,
    spectrum,
    spectralGap: spectrum.length > 1 ? 1 - spectrum[1].magnitude : 1,
    tvCurve: curve,
    mixingTimeQuarter: curve ? mixingTime(curve, 0.25) : null,
    mixingTimeHundredth: curve ? mixingTime(curve, 0.01) : null,
    tvAtSteps: pi ? tvDistance(fromInitial, pi) : null,
    absorbing: absorbingAnalysis(effective),
    hittingToInitial: hittingTimes(effective, initialState),
    estimate,
    occupationTv: pi ? tvDistance(estimate.occupation, pi) : null,
    estimatedStationaryTv: pi && estimate.estimatedStationary
      ? tvDistance(estimate.estimatedStationary, pi) : null,
    path: samplePath({ matrix: effective, startState: initialState, steps, seed }),
  };
}

// --- Exact analysis: stationary solve, classes, spectrum, mixing, absorption ---

export function lazyMatrix(matrix, laziness) {
  validateTransitionMatrix(matrix);
  if (!Number.isFinite(laziness) || laziness < 0 || laziness >= 1) throw new RangeError('laziness must be in [0, 1)');
  // P_lambda = lambda*I + (1-lambda)*P: with prob. lambda the chain stays put.
  return matrix.map((row, i) => row.map((value, j) => (i === j ? laziness : 0) + (1 - laziness) * value));
}

function gaussSolve(a, b) {
  const n = a.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = m[r][col] / m[col][col];
      for (let c = col; c <= n; c += 1) m[r][c] -= factor * m[col][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

export function stationaryExact(matrix) {
  validateTransitionMatrix(matrix);
  const n = matrix.length;
  // Solve pi (P - I) = 0 with sum pi = 1 replacing the last equation.
  // Singular exactly when the stationary distribution is not unique.
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => matrix[j][i] - (i === j ? 1 : 0)));
  a[n - 1] = Array.from({ length: n }, () => 1);
  const b = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : 0));
  const pi = gaussSolve(a, b);
  if (!pi) return null;
  if (pi.some((v) => v < -1e-9)) return null;
  return pi.map((v) => Math.max(0, v));
}

export function communicatingClasses(matrix) {
  validateTransitionMatrix(matrix);
  const n = matrix.length;
  const reach = matrix.map((_, i) => reachable(matrix, i));
  const assigned = new Array(n).fill(false);
  const classes = [];
  for (let i = 0; i < n; i += 1) {
    if (assigned[i]) continue;
    const members = [];
    for (let j = i; j < n; j += 1) {
      if (!assigned[j] && reach[i].has(j) && reach[j].has(i)) { members.push(j); assigned[j] = true; }
    }
    const closed = members.every((s) => matrix[s].every((p, t) => p <= TOLERANCE || members.includes(t)));
    classes.push({ members, closed });
  }
  return classes;
}

export function classifyChain(matrix) {
  const classes = communicatingClasses(matrix);
  const closedClasses = classes.filter((c) => c.closed);
  const absorbingStates = matrix.map((row, i) => (Math.abs(row[i] - 1) < 1e-12 ? i : -1)).filter((i) => i >= 0);
  const transientStates = classes.filter((c) => !c.closed).flatMap((c) => c.members);
  return {
    classes,
    closedClassCount: closedClasses.length,
    absorbingStates,
    transientStates,
    uniqueStationary: closedClasses.length === 1,
  };
}

export function detailedBalanceViolation(matrix, pi) {
  validateTransitionMatrix(matrix);
  assertVector(pi, matrix.length, 'pi');
  let worst = 0;
  for (let i = 0; i < matrix.length; i += 1) {
    for (let j = 0; j < matrix.length; j += 1) {
      worst = Math.max(worst, Math.abs(pi[i] * matrix[i][j] - pi[j] * matrix[j][i]));
    }
  }
  return worst;
}

// Characteristic polynomial via Faddeeva-LeVerrier, roots via Durand-Kerner.
function charPoly(matrix) {
  const n = matrix.length;
  let mk = matrix.map((row) => row.map(() => 0));
  const coeffs = [1];
  for (let k = 1; k <= n; k += 1) {
    const shifted = mk.map((row, i) => row.map((v, j) => v + (i === j ? coeffs[k - 1] : 0)));
    mk = multiplyMatrices(matrix, shifted);
    const trace = mk.reduce((sum, row, i) => sum + row[i], 0);
    coeffs.push(-trace / k);
  }
  return coeffs; // x^n + c1 x^(n-1) + ... + cn
}

export function eigenvalues(matrix) {
  validateTransitionMatrix(matrix);
  const n = matrix.length;
  const c = charPoly(matrix);
  const evalPoly = (z) => {
    let acc = { re: 1, im: 0 };
    for (let k = 1; k <= n; k += 1) {
      acc = { re: acc.re * z.re - acc.im * z.im + c[k], im: acc.re * z.im + acc.im * z.re };
    }
    return acc;
  };
  let roots = Array.from({ length: n }, (_, i) => {
    const angle = (2 * Math.PI * i) / n + 0.4;
    return { re: 0.9 * Math.cos(angle), im: 0.9 * Math.sin(angle) };
  });
  for (let iter = 0; iter < 500; iter += 1) {
    let maxDelta = 0;
    roots = roots.map((root, i) => {
      const value = evalPoly(root);
      let denom = { re: 1, im: 0 };
      roots.forEach((other, j) => {
        if (i === j) return;
        const d = { re: root.re - other.re, im: root.im - other.im };
        denom = { re: denom.re * d.re - denom.im * d.im, im: denom.re * d.im + denom.im * d.re };
      });
      const norm = denom.re ** 2 + denom.im ** 2;
      if (norm === 0) return root;
      const delta = {
        re: (value.re * denom.re + value.im * denom.im) / norm,
        im: (value.im * denom.re - value.re * denom.im) / norm,
      };
      maxDelta = Math.max(maxDelta, Math.hypot(delta.re, delta.im));
      return { re: root.re - delta.re, im: root.im - delta.im };
    });
    if (maxDelta < 1e-14) break;
  }
  return roots
    .map((r) => ({ re: r.re, im: Math.abs(r.im) < 1e-10 ? 0 : r.im, magnitude: Math.hypot(r.re, r.im) }))
    .sort((a, b) => b.magnitude - a.magnitude);
}

export function tvDistance(left, right) {
  return 0.5 * l1Distance(left, right);
}

export function tvCurve(matrix, pi, maxSteps) {
  validateTransitionMatrix(matrix);
  const n = matrix.length;
  let dists = Array.from({ length: n }, (_, s) => Array.from({ length: n }, (_, i) => (i === s ? 1 : 0)));
  const curve = [];
  for (let t = 0; t <= maxSteps; t += 1) {
    curve.push(Math.max(...dists.map((d) => tvDistance(d, pi))));
    dists = dists.map((d) => stepDistribution(d, matrix));
  }
  return curve;
}

export function mixingTime(curve, epsilon) {
  const t = curve.findIndex((tv) => tv <= epsilon);
  return t === -1 ? null : t;
}

export function hittingTimes(matrix, target) {
  validateTransitionMatrix(matrix);
  const n = matrix.length;
  const a = matrix.map((row, i) => row.map((p, j) => (i === j ? 1 : 0) - (i === target ? 0 : p)));
  a[target] = Array.from({ length: n }, (_, j) => (j === target ? 1 : 0));
  const b = Array.from({ length: n }, (_, i) => (i === target ? 0 : 1));
  return gaussSolve(a, b); // null when target is not reached with probability 1
}

export function absorbingAnalysis(matrix) {
  validateTransitionMatrix(matrix);
  const { absorbingStates, transientStates } = classifyChain(matrix);
  if (absorbingStates.length === 0 || transientStates.length === 0) return null;
  const q = transientStates.map((i) => transientStates.map((j) => matrix[i][j]));
  const r = transientStates.map((i) => absorbingStates.map((j) => matrix[i][j]));
  const size = transientStates.length;
  const fundamental = Array.from({ length: size }, () => new Array(size).fill(0));
  for (let col = 0; col < size; col += 1) {
    const a = q.map((row, i) => row.map((v, j) => (i === j ? 1 : 0) - v));
    const b = Array.from({ length: size }, (_, i) => (i === col ? 1 : 0));
    const solution = gaussSolve(a, b);
    if (!solution) return null;
    solution.forEach((v, i) => { fundamental[i][col] = v; });
  }
  const absorptionProbabilities = fundamental.map((row) => absorbingStates.map((_, k) => (
    row.reduce((sum, v, j) => sum + v * r[j][k], 0)
  )));
  const expectedSteps = fundamental.map((row) => row.reduce((sum, v) => sum + v, 0));
  return { absorbingStates, transientStates, fundamental, absorptionProbabilities, expectedSteps };
}

export function occupationFractions(path, stateCount) {
  const counts = new Array(stateCount).fill(0);
  path.forEach((s) => { counts[s] += 1; });
  return counts.map((c) => c / path.length);
}

export function estimateFromPath(matrix, { startState, steps, seed }) {
  const path = samplePath({ matrix, startState, steps, seed });
  const n = matrix.length;
  const counts = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let t = 0; t < path.length - 1; t += 1) counts[path[t]][path[t + 1]] += 1;
  const rowCounts = counts.map((row) => row.reduce((s, v) => s + v, 0));
  const estimated = counts.map((row, i) => (rowCounts[i] === 0 ? null : row.map((v) => v / rowCounts[i])));
  let maxEntryError = 0;
  estimated.forEach((row, i) => {
    if (!row) return;
    row.forEach((v, j) => { maxEntryError = Math.max(maxEntryError, Math.abs(v - matrix[i][j])); });
  });
  const complete = estimated.every((row) => row !== null);
  return {
    path,
    counts,
    rowCounts,
    estimated,
    maxEntryError,
    estimatedStationary: complete ? stationaryExact(estimated) : null,
    occupation: occupationFractions(path, n),
  };
}
