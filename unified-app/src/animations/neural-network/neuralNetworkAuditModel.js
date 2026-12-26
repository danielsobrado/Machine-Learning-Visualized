// Audit additions: symmetry breaking, width vs depth, interpolation, extrapolation.
// Everything is exact or seeded; no Math.random anywhere.

export function createRng(seed = 7) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const XOR = [
  [[0, 0], 0],
  [[0, 1], 1],
  [[1, 0], 1],
  [[1, 1], 0],
];

// Full-batch gradient descent on mean squared error, 2-H-1 tanh network.
export function trainXor({ hidden = 4, identical = false, seed = 7, steps = 8000, rate = 0.1 } = {}) {
  const rng = createRng(seed);
  let W = Array.from({ length: hidden }, () => [rng() * 2 - 1, rng() * 2 - 1]);
  let b = Array.from({ length: hidden }, () => rng() - 0.5);
  let v = Array.from({ length: hidden }, () => rng() * 2 - 1);
  let c = 0;
  if (identical) {
    W = W.map(() => [0.5, -0.5]);
    b = b.map(() => 0);
    v = v.map(() => 0.5);
  }

  let loss = null;
  for (let step = 0; step < steps; step += 1) {
    const gW = W.map((row) => row.map(() => 0));
    const gb = b.map(() => 0);
    const gv = v.map(() => 0);
    let gc = 0;
    loss = 0;
    for (const [x, y] of XOR) {
      const h = W.map((row, i) => Math.tanh(row[0] * x[0] + row[1] * x[1] + b[i]));
      const out = h.reduce((sum, hi, i) => sum + v[i] * hi, c);
      const error = out - y;
      loss += (error * error) / XOR.length;
      const d = (2 * error) / XOR.length;
      gc += d;
      h.forEach((hi, i) => {
        gv[i] += d * hi;
        const dh = d * v[i] * (1 - hi * hi);
        gb[i] += dh;
        gW[i][0] += dh * x[0];
        gW[i][1] += dh * x[1];
      });
    }
    W = W.map((row, i) => row.map((w, j) => w - rate * gW[i][j]));
    b = b.map((bi, i) => bi - rate * gb[i]);
    v = v.map((vi, i) => vi - rate * gv[i]);
    c -= rate * gc;
  }

  const outputs = XOR.map(([x]) => {
    const h = W.map((row, i) => Math.tanh(row[0] * x[0] + row[1] * x[1] + b[i]));
    return h.reduce((sum, hi, i) => sum + v[i] * hi, c);
  });
  let maxUnitDifference = 0;
  for (let i = 0; i < hidden; i += 1) {
    for (let j = i + 1; j < hidden; j += 1) {
      maxUnitDifference = Math.max(
        maxUnitDifference,
        Math.abs(W[i][0] - W[j][0]),
        Math.abs(W[i][1] - W[j][1]),
        Math.abs(b[i] - b[j]),
        Math.abs(v[i] - v[j]),
      );
    }
  }
  return { loss, outputs, maxUnitDifference };
}

// Iterating the tent map L times gives 2^L linear pieces on [0, 1].
// One hidden ReLU layer with w units has at most w + 1 pieces in 1-D,
// so matching it shallowly needs w >= 2^L - 1 units.
export function depthVsWidth(layers) {
  if (!Number.isInteger(layers) || layers < 1) throw new TypeError('layers must be a positive integer');
  const pieces = 2 ** layers;
  const shallowUnits = pieces - 1;
  return {
    layers,
    pieces,
    shallowUnits,
    // 1 -> w -> 1 with biases: (w weights + w biases) + (w weights + 1 bias).
    shallowParameters: 3 * shallowUnits + 1,
    // Each tent composition is one width-2 ReLU layer: 2*(1+1) + ... counted
    // generously as 9 parameters per layer including the output read-off.
    deepParameters: 9 * layers,
  };
}

function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i += 1) {
    let pivot = i;
    for (let k = i; k < n; k += 1) {
      if (Math.abs(M[k][i]) > Math.abs(M[pivot][i])) pivot = k;
    }
    [M[i], M[pivot]] = [M[pivot], M[i]];
    const divisor = M[i][i];
    for (let j = i; j <= n; j += 1) M[i][j] /= divisor;
    for (let k = 0; k < n; k += 1) {
      if (k === i) continue;
      const factor = M[k][i];
      for (let j = i; j <= n; j += 1) M[k][j] -= factor * M[i][j];
    }
  }
  return M.map((row) => row[n]);
}

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Minimum-norm interpolation with p Gaussian features, n = 40 examples,
// signal in the first 5 coordinates, noise sd 0.5. Test MSE is the exact
// expectation over a fresh input: ||w - beta||^2 + noise variance.
// Averaged over four fixed seeds; features are nested as p grows.
export function interpolationCurve(widths = [5, 10, 20, 30, 36, 40, 44, 60, 100, 200, 400]) {
  const n = 40;
  const maxP = Math.max(...widths);
  const totals = widths.map(() => ({ train: 0, test: 0 }));
  for (const seed of [3, 5, 11, 17]) {
    const rng = createRng(seed);
    const beta = Array.from({ length: maxP }, (_, i) => (i < 5 ? 1 / Math.sqrt(5) : 0));
    const X = Array.from({ length: n }, () => Array.from({ length: maxP }, () => gaussian(rng)));
    const y = X.map((row) => row.slice(0, 5).reduce((sum, value, i) => sum + value * beta[i], 0) + gaussian(rng) * 0.5);
    widths.forEach((p, index) => {
      const Phi = X.map((row) => row.slice(0, p));
      const K = Phi.map((a, i) => Phi.map((bRow, j) => (
        a.reduce((sum, value, k) => sum + value * bRow[k], 0) + (i === j ? 1e-8 : 0)
      )));
      const alpha = solveLinear(K, y);
      const w = Array.from({ length: p }, (_, i) => Phi.reduce((sum, row, k) => sum + alpha[k] * row[i], 0));
      const train = y.reduce((sum, yi, i) => (
        sum + (Phi[i].reduce((acc, value, k) => acc + value * w[k], 0) - yi) ** 2
      ), 0) / n;
      let test = 0.25;
      for (let i = 0; i < maxP; i += 1) test += ((w[i] || 0) - beta[i]) ** 2;
      totals[index].train += train / 4;
      totals[index].test += test / 4;
    });
  }
  return widths.map((p, index) => ({ parameters: p, trainMse: totals[index].train, testMse: totals[index].test }));
}

// A ReLU network is piecewise linear; past the last breakpoint it is one
// affine function. Interpolating sin on knots in [-3, 3] therefore
// extrapolates along the final segment's slope, without bound.
export function extrapolationError(x, knotStep = 0.5, edge = 3) {
  const slope = (Math.sin(edge) - Math.sin(edge - knotStep)) / knotStep;
  const predicted = x <= edge ? null : Math.sin(edge) + slope * (x - edge);
  return { slope, predicted, actual: Math.sin(x) };
}
