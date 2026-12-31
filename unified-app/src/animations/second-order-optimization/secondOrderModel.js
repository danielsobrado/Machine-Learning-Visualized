// Second-order optimisation on exact toys with known ground truth.
//
// Three disclosed toys, each chosen so every number can be checked:
//  1. A rotated ill-conditioned quadratic in the plane,
//     f(x) = 0.5 (x-x*)^T H (x-x*), H = Q diag(kappa, 1) Q^T with a
//     known optimum x*. Newton, gradient descent, exact diagonal
//     (Jacobi) preconditioning and real Adam all start at the same
//     point with the same step budget; only the update differs. The
//     rotation is the point: at 0 degrees the diagonal is the whole
//     Hessian, at 30 degrees it barely helps.
//  2. A saddle f(x,y) = 5x^2 - 0.5y^2 + 0.25y^4 with minima at
//     (0, +/-1), f = -0.25, and a saddle at the origin whose Hessian
//     diag(10, -1) has one negative eigenvalue. Pure Newton seeks any
//     stationary point and converges to the saddle; damping past the
//     negative eigenvalue, flipping its sign, or stepping along the
//     negative-curvature direction escapes.
//  3. A two-parameter nonlinear regression mu = a*tanh(b*x) on seeded
//     data, where the Gauss-Newton matrix J^T J / n, the true Hessian
//     (Gauss-Newton plus a residual-weighted second-derivative term)
//     and the Fisher information J^T J / (n sigma^2) are all computed
//     in closed form, so their difference is measured, not asserted.
//     A 3x4 layer then prices Kronecker (KFAC/Shampoo-style)
//     approximations against the full 12x12 matrix they approximate:
//     exact when the matrix really is a Kronecker product, measurably
//     wrong once it is perturbed, and that perturbation is disclosed.
//
// Everything stochastic is seeded (createRandom, no Math.random).
// Comparisons are paired: identical starts, data and budgets.

export const TOY = {
  seed: 20261231,
  kappa: 100,
  angleDeg: 30,
  optimum: [0.4, -0.2],
  start: [2.2, 1.8],
  budget: 60,
  adamLr: 0.15,
  saddleStart: [0.6, 0.08],
  saddleSteps: 60,
  gdSaddleLr: 0.15,
  trueTheta: [1.5, 1.2],
  offTheta: [1.0, 0.6],
  sigma: 0.1,
  dataSize: 41,
  layerOut: 3,
  layerIn: 4,
  kroneckerPerturbation: 0.1,
};

export function createRandom(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0;
  let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---- small dense linear algebra (exact, no library) ----
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));
export const matVec = (A, x) => A.map((row) => dot(row, x));
export const transpose = (A) => A[0].map((_, j) => A.map((row) => row[j]));
export const matMul = (A, B) => {
  const Bt = transpose(B);
  return A.map((row) => Bt.map((col) => dot(row, col)));
};
export const frobenius = (A) => Math.sqrt(A.flat().reduce((s, v) => s + v * v, 0));
export const identity = (n) => Array.from({ length: n }, (_, i) => (
  Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
));

// Gaussian elimination with partial pivoting. Returns null when a pivot
// is (numerically) zero: a singular system has no Newton step, and the
// lesson shows that null instead of masking it as a large number.
export function solve(A, b) {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = col + 1; r < n; r += 1) {
      const factor = M[r][col] / M[col][col];
      for (let c = col; c <= n; c += 1) M[r][c] -= factor * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r -= 1) {
    let s = M[r][n];
    for (let c = r + 1; c < n; c += 1) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x;
}

export function inverse(A) {
  const n = A.length;
  const cols = [];
  for (let j = 0; j < n; j += 1) {
    const e = new Array(n).fill(0);
    e[j] = 1;
    const col = solve(A, e);
    if (!col) return null;
    cols.push(col);
  }
  return transpose(cols);
}

// Eigen-decomposition of a symmetric matrix by cyclic Jacobi rotations.
// Returns eigenvalues sorted descending with matching eigenvector columns.
export function symmetricEigen(A) {
  const n = A.length;
  const a = A.map((row) => [...row]);
  let v = identity(n);
  for (let sweep = 0; sweep < 100; sweep += 1) {
    let off = 0;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) off += a[i][j] * a[i][j];
    }
    if (off < 1e-24) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const J = identity(n);
        J[p][p] = c; J[q][q] = c; J[p][q] = s; J[q][p] = -s;
        const next = matMul(transpose(J), matMul(a, J));
        for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) a[i][j] = next[i][j];
        v = matMul(v, J);
      }
    }
  }
  const order = a.map((row, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: order.map((i) => v.map((row) => row[i])),
  };
}

export function symmetricPower(A, power) {
  const { values, vectors } = symmetricEigen(A);
  const n = A.length;
  const out = Array.from({ length: n }, () => new Array(n).fill(0));
  values.forEach((value, k) => {
    const scaled = Math.pow(Math.max(value, 0), power);
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) out[i][j] += scaled * vectors[k][i] * vectors[k][j];
    }
  });
  return out;
}

export function kronecker(B, A) {
  const out = [];
  for (let i = 0; i < B.length; i += 1) {
    for (let r = 0; r < A.length; r += 1) {
      const row = [];
      for (let j = 0; j < B[0].length; j += 1) {
        for (let c = 0; c < A[0].length; c += 1) row.push(B[i][j] * A[r][c]);
      }
      out.push(row);
    }
  }
  return out;
}

// ---- toy 1: rotated ill-conditioned quadratic ----
export function quadraticHessian(kappa = TOY.kappa, angleDeg = TOY.angleDeg) {
  const t = (angleDeg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  // Q diag(kappa, 1) Q^T with Q = [[c, -s], [s, c]]
  return [
    [kappa * c * c + s * s, (kappa - 1) * c * s],
    [(kappa - 1) * c * s, kappa * s * s + c * c],
  ];
}

export function quadraticValue(x, H, optimum = TOY.optimum) {
  const d = [x[0] - optimum[0], x[1] - optimum[1]];
  return 0.5 * dot(d, matVec(H, d));
}

export function quadraticGradient(x, H, optimum = TOY.optimum) {
  return matVec(H, [x[0] - optimum[0], x[1] - optimum[1]]);
}

export function runQuadraticMethod(method, {
  kappa = TOY.kappa, angleDeg = TOY.angleDeg, steps = TOY.budget,
  start = TOY.start, adamLr = TOY.adamLr,
} = {}) {
  const H = quadraticHessian(kappa, angleDeg);
  let x = [...start];
  const path = [[...x]];
  const gdLr = 2 / (kappa + 1); // optimal fixed step for eigenvalues kappa and 1
  let m = [0, 0];
  let v = [0, 0];
  for (let step = 1; step <= steps; step += 1) {
    const g = quadraticGradient(x, H);
    if (method === 'gd') {
      x = x.map((xi, i) => xi - gdLr * g[i]);
    } else if (method === 'newton') {
      const d = solve(H, g);
      x = x.map((xi, i) => xi - d[i]);
    } else if (method === 'diagonal') {
      // Exact Jacobi preconditioner diag(1/H_ii), unit step: what a
      // perfect diagonal estimate would buy, before Adam's noise.
      x = x.map((xi, i) => xi - g[i] / H[i][i]);
    } else if (method === 'adam') {
      m = m.map((mi, i) => 0.9 * mi + 0.1 * g[i]);
      v = v.map((vi, i) => 0.999 * vi + 0.001 * g[i] * g[i]);
      const mHat = m.map((mi) => mi / (1 - Math.pow(0.9, step)));
      const vHat = v.map((vi) => vi / (1 - Math.pow(0.999, step)));
      x = x.map((xi, i) => xi - (adamLr * mHat[i]) / (Math.sqrt(vHat[i]) + 1e-8));
    } else {
      throw new Error(`unknown method ${method}`);
    }
    path.push([...x]);
  }
  return {
    method, path, final: x,
    finalValue: quadraticValue(x, H),
    finalError: norm([x[0] - TOY.optimum[0], x[1] - TOY.optimum[1]]),
    gdLr,
  };
}

export function stepsToTolerance(method, tolerance = 1e-4, cap = 5000, options = {}) {
  const H = quadraticHessian(options.kappa ?? TOY.kappa, options.angleDeg ?? TOY.angleDeg);
  if (quadraticValue(TOY.start, H) <= tolerance) return 0;
  for (let steps = 1; steps <= cap; steps += 1) {
    // Re-running from scratch keeps this an honest count of the shipped
    // update rule; the toys are 2D so the cost is irrelevant.
    if (runQuadraticMethod(method, { ...options, steps }).finalValue <= tolerance) return steps;
  }
  return null; // did not reach tolerance within the cap: say so
}

export function preconditionedCondition(kappa = TOY.kappa, angleDeg = TOY.angleDeg) {
  const H = quadraticHessian(kappa, angleDeg);
  const dInvSqrt = [1 / Math.sqrt(H[0][0]), 1 / Math.sqrt(H[1][1])];
  const scaled = H.map((row, i) => row.map((value, j) => value * dInvSqrt[i] * dInvSqrt[j]));
  const { values } = symmetricEigen(scaled);
  return {
    raw: kappa,
    diagonal: values[0] / values[1],
    newton: 1,
    diagonalEntries: [H[0][0], H[1][1]],
    offDiagonal: H[0][1],
  };
}

// Damped Newton (H + lambda I)^-1 g from the shipped start: lambda = 0
// is Newton, lambda -> infinity is a short gradient step. The step
// norm falls monotonically, which is the trust-region reading: lambda
// is the price that keeps the step inside a radius you trust.
export function dampingSweep(lambdas = [0, 0.1, 1, 10, 100, 1000]) {
  const H = quadraticHessian();
  const g = quadraticGradient(TOY.start, H);
  const newtonStep = solve(H, g);
  return lambdas.map((lambda) => {
    const damped = [[H[0][0] + lambda, H[0][1]], [H[1][0], H[1][1] + lambda]];
    const step = solve(damped, g);
    const next = TOY.start.map((xi, i) => xi - step[i]);
    return {
      lambda,
      stepNorm: norm(step),
      valueAfter: quadraticValue(next, H),
      cosineWithGradient: dot(step, g) / (norm(step) * norm(g)),
      cosineWithNewton: dot(step, newtonStep) / (norm(step) * norm(newtonStep)),
    };
  });
}

// Singular Hessian: f(x, y) = (x-1)^2 + 0.5 y is unbounded below along
// the null direction. The Newton system has no solution (solve returns
// null), the pseudoinverse step ignores the null component entirely,
// and damping manufactures a step of size g_null / lambda that explodes
// as lambda -> 0. All three behaviours are shown, none masked.
export function singularCase() {
  const H = [[2, 0], [0, 0]];
  const g = [2, 0.5]; // gradient at (2, 0)
  const damped = [1, 0.1, 0.01].map((lambda) => {
    const step = solve([[H[0][0] + lambda, 0], [0, lambda]], g);
    return { lambda, step, stepNorm: norm(step) };
  });
  return {
    newtonStep: solve(H, g),
    pseudoinverseStep: [g[0] / H[0][0], 0],
    damped,
    eigenvalues: symmetricEigen(H).values,
  };
}

// ---- toy 2: saddle with one negative eigenvalue ----
export const saddleValue = ([x, y]) => 5 * x * x - 0.5 * y * y + 0.25 * y ** 4;
export const saddleGradient = ([x, y]) => [10 * x, -y + y ** 3];
export const saddleHessian = ([, y]) => [[10, 0], [0, -1 + 3 * y * y]];

export function runSaddleMethod(method, { steps = TOY.saddleSteps, start = TOY.saddleStart } = {}) {
  let x = [...start];
  const path = [[...x]];
  let escapedAt = saddleValue(x) < -0.24 ? 0 : null;
  for (let step = 1; step <= steps; step += 1) {
    const g = saddleGradient(x);
    const H = saddleHessian(x);
    if (method === 'newton') {
      const d = solve(H, g);
      x = x.map((xi, i) => xi - d[i]);
    } else if (method === 'gd') {
      x = x.map((xi, i) => xi - TOY.gdSaddleLr * g[i]);
    } else if (method === 'damped') {
      const lambda = 2; // past |lambda_min| = 1 at the saddle, so H + lambda I is positive definite
      const d = solve([[H[0][0] + lambda, 0], [0, H[1][1] + lambda]], g);
      x = x.map((xi, i) => xi - d[i]);
    } else if (method === 'eigenFlip') {
      const { values, vectors } = symmetricEigen(H);
      const d = [0, 0];
      values.forEach((value, k) => {
        const coeff = dot(vectors[k], g) / Math.abs(value);
        d[0] += coeff * vectors[k][0];
        d[1] += coeff * vectors[k][1];
      });
      x = x.map((xi, i) => xi - d[i]);
    } else if (method === 'negativeCurvature') {
      // One explicit step along the negative-eigenvalue direction,
      // signed against the gradient component, then plain GD.
      if (step === 1) {
        const { values, vectors } = symmetricEigen(H);
        const k = values.findIndex((value) => value < 0);
        const direction = vectors[k];
        const sign = dot(direction, g) > 0 ? -1 : 1;
        x = x.map((xi, i) => xi + sign * 0.5 * direction[i]);
      } else {
        x = x.map((xi, i) => xi - TOY.gdSaddleLr * g[i]);
      }
    } else {
      throw new Error(`unknown method ${method}`);
    }
    path.push([...x]);
    if (escapedAt === null && saddleValue(x) < -0.24) escapedAt = step;
  }
  return { method, path, final: x, finalValue: saddleValue(x), escapedAt };
}

// ---- toy 3: Gauss-Newton, true Hessian and Fisher on a small net ----
export function regressionData() {
  const random = createRandom(TOY.seed + 77);
  const [a, b] = TOY.trueTheta;
  return Array.from({ length: TOY.dataSize }, (_, i) => {
    const x = -2 + (4 * i) / (TOY.dataSize - 1);
    return { x, y: a * Math.tanh(b * x) + TOY.sigma * gaussian(random) };
  });
}

export function regressionCurvature(theta, data) {
  const [a, b] = theta;
  const n = data.length;
  let loss = 0;
  const grad = [0, 0];
  const gn = [[0, 0], [0, 0]];
  const residualTerm = [[0, 0], [0, 0]];
  for (const { x, y } of data) {
    const t = Math.tanh(b * x);
    const sech2 = 1 - t * t;
    const r = a * t - y;
    const J = [t, a * x * sech2];
    const second = [[0, x * sech2], [x * sech2, -2 * a * x * x * sech2 * t]];
    loss += 0.5 * r * r;
    for (let i = 0; i < 2; i += 1) {
      grad[i] += (J[i] * r) / n;
      for (let j = 0; j < 2; j += 1) {
        gn[i][j] += (J[i] * J[j]) / n;
        residualTerm[i][j] += (r * second[i][j]) / n;
      }
    }
  }
  const hessian = gn.map((row, i) => row.map((value, j) => value + residualTerm[i][j]));
  const fisher = gn.map((row) => row.map((value) => value / (TOY.sigma * TOY.sigma)));
  return {
    theta: [...theta],
    loss: loss / n,
    grad,
    gaussNewton: gn,
    residualTerm,
    hessian,
    fisher,
    gnEigen: symmetricEigen(gn).values,
    hessianEigen: symmetricEigen(hessian).values,
    fisherEigen: symmetricEigen(fisher).values,
  };
}

export function regressionLoss(theta, data) {
  const [a, b] = theta;
  return data.reduce((s, { x, y }) => s + 0.5 * (a * Math.tanh(b * x) - y) ** 2, 0) / data.length;
}

// Full and damped Gauss-Newton steps vs the true-Hessian Newton step,
// all from the same off-optimum theta on the same data.
export function regressionSteps(data) {
  const at = regressionCurvature(TOY.offTheta, data);
  const attempt = (matrix, lambda = 0) => {
    const damped = matrix.map((row, i) => row.map((value, j) => value + (i === j ? lambda : 0)));
    const step = solve(damped, at.grad);
    if (!step) return { lambda, step: null, lossAfter: null };
    const next = TOY.offTheta.map((v, i) => v - step[i]);
    return { lambda, step, next, lossAfter: regressionLoss(next, data), stepNorm: norm(step) };
  };
  return {
    at,
    newton: attempt(at.hessian),
    gaussNewton: attempt(at.gaussNewton),
    levenberg: [0.01, 0.1, 1].map((lambda) => attempt(at.gaussNewton, lambda)),
    gradientStep: (() => {
      const step = at.grad.map((v) => 0.5 * v);
      const next = TOY.offTheta.map((v, i) => v - step[i]);
      return { step, next, lossAfter: regressionLoss(next, data), stepNorm: norm(step) };
    })(),
  };
}

// ---- Kronecker approximations for one layer (KFAC / Shampoo) ----
// Nearest Kronecker product B (x) A to F (F blocked as out x out blocks
// of in x in) by the rearrangement trick: the best factors come from
// the top singular vectors of the rearranged matrix.
export function nearestKronecker(F, outDim, inDim) {
  const rows = [];
  for (let i = 0; i < outDim; i += 1) {
    for (let j = 0; j < outDim; j += 1) {
      const row = [];
      for (let r = 0; r < inDim; r += 1) {
        for (let c = 0; c < inDim; c += 1) row.push(F[i * inDim + r][j * inDim + c]);
      }
      rows.push(row);
    }
  }
  const gram = matMul(rows, transpose(rows));
  const { values, vectors } = symmetricEigen(gram);
  const sigma = Math.sqrt(Math.max(values[0], 0));
  const u = vectors[0];
  const v = transpose(rows).map((col) => dot(col, u) / sigma);
  const B = Array.from({ length: outDim }, (_, i) => (
    Array.from({ length: outDim }, (_, j) => Math.sqrt(sigma) * u[i * outDim + j])
  ));
  const A = Array.from({ length: inDim }, (_, r) => (
    Array.from({ length: inDim }, (_, c) => Math.sqrt(sigma) * v[r * inDim + c])
  ));
  return { A, B, approx: kronecker(B, A) };
}

export function kroneckerBench(perturbation = TOY.kroneckerPerturbation) {
  const { layerOut: m, layerIn: n } = TOY;
  const random = createRandom(TOY.seed + 131);
  const wishart = (dim, shift) => {
    const X = Array.from({ length: dim }, () => (
      Array.from({ length: dim }, () => gaussian(random))
    ));
    const W = matMul(X, transpose(X)).map((row) => row.map((value) => value / dim));
    for (let i = 0; i < dim; i += 1) W[i][i] += shift;
    return W;
  };
  // KFAC factors: A = input covariance, B = output-gradient covariance.
  const A = wishart(n, 0.5);
  const B = wishart(m, 0.5);
  const exact = kronecker(B, A);
  const d = m * n;
  const noise = Array.from({ length: d }, () => (
    Array.from({ length: d }, () => gaussian(random))
  ));
  const symmetricNoise = noise.map((row, i) => row.map((value, j) => (value + noise[j][i]) / 2));
  const scale = (perturbation * frobenius(exact)) / frobenius(symmetricNoise);
  let F = exact.map((row, i) => row.map((value, j) => value + scale * symmetricNoise[i][j]));
  const minEigen = symmetricEigen(F).values[d - 1];
  if (minEigen < 0.05) {
    F = F.map((row, i) => row.map((value, j) => value + (i === j ? 0.05 - minEigen : 0)));
  }
  const g = Array.from({ length: d }, () => gaussian(random));
  const nearest = nearestKronecker(F, m, n);
  const diagonal = F.map((row, i) => row.map((value, j) => (i === j ? value : 0)));
  const relError = (approx) => (
    frobenius(F.map((row, i) => row.map((value, j) => value - approx[i][j]))) / frobenius(F)
  );
  const exactStep = solve(F, g);
  const optimalReduction = 0.5 * dot(g, exactStep);
  const priceStep = (approx) => {
    const step = solve(approx, g);
    const residual = matVec(F, step).map((value, i) => value - g[i]);
    const reduction = dot(g, step) - 0.5 * dot(step, matVec(F, step));
    return {
      step,
      relativeResidual: norm(residual) / norm(g),
      reductionRatio: reduction / optimalReduction,
    };
  };
  // Shampoo: factors from the gradient matrix itself, fourth roots on
  // both sides, L = G G^T and R = G^T G. Disclosed difference from
  // KFAC: these factors track gradients, not Fisher expectations.
  const G = Array.from({ length: m }, (_, i) => g.slice(i * n, (i + 1) * n));
  const L = matMul(G, transpose(G));
  const R = matMul(transpose(G), G);
  const shampoo = matMul(
    matMul(symmetricPower(L, -0.25), G),
    symmetricPower(R, -0.25),
  );
  const shampooFlat = shampoo.flat();
  return {
    A, B, F, g,
    eigenvalues: symmetricEigen(F).values,
    exactKroneckerError: relError(exact),
    nearestError: relError(nearest.approx),
    diagonalError: relError(diagonal),
    storage: { full: d * d, kronecker: m * m + n * n, diagonal: d },
    steps: {
      exact: priceStep(F),
      kronecker: priceStep(nearest.approx),
      diagonal: priceStep(diagonal),
    },
    shampoo: {
      gradientNorm: norm(g),
      preconditionedNorm: norm(shampooFlat),
      cosineWithGradient: dot(shampooFlat, g) / (norm(shampooFlat) * norm(g)),
      cosineWithNewtonStep: dot(shampooFlat, exactStep) / (norm(shampooFlat) * norm(exactStep)),
    },
  };
}

export function costTable(sizes = [100, 1000, 1000000]) {
  return sizes.map((d) => ({
    params: d,
    hessianEntries: d * d,
    hessianBytesFp32: 4 * d * d,
    choleskyFlops: (d ** 3) / 3,
    diagonalEntries: d,
    // A square layer with d weights is sqrt(d) x sqrt(d); its two
    // Kronecker factors hold 2d entries between them.
    kroneckerEntries: 2 * d,
  }));
}

export function buildSecondOrderLab() {
  const methods = ['gd', 'diagonal', 'adam', 'newton'];
  const quadratic = Object.fromEntries(methods.map((method) => [
    method, runQuadraticMethod(method),
  ]));
  const angleSweep = [0, 15, 30, 45].map((angleDeg) => ({
    angleDeg,
    condition: preconditionedCondition(TOY.kappa, angleDeg),
    diagonalFinal: runQuadraticMethod('diagonal', { angleDeg }).finalValue,
    gdFinal: runQuadraticMethod('gd', { angleDeg }).finalValue,
  }));
  const kappaSweep = [10, 100, 1000].map((kappa) => ({
    kappa,
    gdFinal: runQuadraticMethod('gd', { kappa }).finalValue,
    diagonalFinal: runQuadraticMethod('diagonal', { kappa }).finalValue,
    newtonFinal: runQuadraticMethod('newton', { kappa }).finalValue,
    gdSteps: stepsToTolerance('gd', 1e-4, 5000, { kappa }),
  }));
  const saddleMethods = ['newton', 'gd', 'damped', 'eigenFlip', 'negativeCurvature'];
  const saddle = Object.fromEntries(saddleMethods.map((method) => [
    method, runSaddleMethod(method),
  ]));
  const saddleExactStart = Object.fromEntries(saddleMethods.map((method) => [
    method, runSaddleMethod(method, { start: [0.6, 0] }),
  ]));
  const data = regressionData();
  return {
    quadratic,
    quadraticStartValue: quadraticValue(TOY.start, quadraticHessian()),
    condition: preconditionedCondition(),
    angleSweep,
    kappaSweep,
    stepsToTolerance: Object.fromEntries(methods.map((method) => [
      method, stepsToTolerance(method),
    ])),
    damping: dampingSweep(),
    singular: singularCase(),
    saddle,
    saddleExactStart,
    saddleEigen: symmetricEigen(saddleHessian([0, 0])).values,
    regressionAtTruth: regressionCurvature(TOY.trueTheta, data),
    regressionWrongSign: regressionCurvature([-1, 1], data),
    adamLrSweep: [0.05, 0.1, 0.15, 0.2, 0.3].map((adamLr) => ({
      adamLr,
      finalValue: runQuadraticMethod('adam', { adamLr }).finalValue,
      steps: stepsToTolerance('adam', 1e-4, 5000, { adamLr }),
    })),
    regression: regressionSteps(data),
    kronecker: kroneckerBench(),
    kroneckerExact: kroneckerBench(0),
    costs: costTable(),
  };
}
