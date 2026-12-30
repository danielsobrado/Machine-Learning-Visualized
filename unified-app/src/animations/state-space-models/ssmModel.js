// Exact diagonal state-space model (the S4/Mamba family, one channel).
//
// Continuous:  h'(t) = A h(t) + B x(t),  y(t) = C h(t),  A diagonal, B = 1.
// Zero-order hold with step Delta gives, per mode a < 0:
//   abar = exp(Delta * a),  bbar = (abar - 1) / a
// (exact ZOH; the Mamba kernel uses the simplification bbar ~ Delta * B).
// With fixed Delta, B, C the system is linear time-invariant, so the
// recurrence and a causal convolution with kernel K_j = C abar^j bbar are
// the same computation. Making Delta depend on the input (selectivity, S6)
// breaks that equivalence: no fixed kernel can reproduce it.
//
// Rates are log-spaced, a_n = -(0.1 * 1.6^n): a spectrum of timescales.
// HiPPO theory motivates such spectra (state as polynomial-projection
// coefficients of the history); the real HiPPO matrix is not diagonal and
// S4D/Mamba use complex or real diagonal approximations of it. This toy is
// a real diagonal stand-in, disclosed as such on the page.

export function createRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function ratesFor(stateSize) {
  if (!Number.isInteger(stateSize) || stateSize < 1 || stateSize > 64) {
    throw new Error(`state size must be an integer in [1, 64], got ${stateSize}`);
  }
  return Array.from({ length: stateSize }, (_, n) => -(0.1 * 1.6 ** n));
}

export function discretizeMode(a, delta) {
  if (!(a < 0)) throw new Error(`mode rate must be negative, got ${a}`);
  if (!(delta > 0)) throw new Error(`delta must be positive, got ${delta}`);
  const abar = Math.exp(delta * a);
  return { abar, bbar: (abar - 1) / a };
}

// deltas: one step size per input position (constant array = LTI system).
export function scanSequence(inputs, deltas, stateSize) {
  if (inputs.length !== deltas.length) throw new Error('inputs and deltas must align');
  const rates = ratesFor(stateSize);
  let h = Array(stateSize).fill(0);
  const states = [];
  const outputs = [];
  inputs.forEach((x, t) => {
    h = h.map((hv, n) => {
      const { abar, bbar } = discretizeMode(rates[n], deltas[t]);
      return abar * hv + bbar * x;
    });
    states.push([...h]);
    outputs.push(h.reduce((s, v) => s + v, 0) / stateSize);
  });
  return { states, outputs };
}

export function kernelFor(length, delta, stateSize) {
  const rates = ratesFor(stateSize);
  return Array.from({ length }, (_, j) => rates.reduce((s, a) => {
    const { abar, bbar } = discretizeMode(a, delta);
    return s + bbar * abar ** j;
  }, 0) / stateSize);
}

export function convOutput(inputs, kernel) {
  return inputs.map((_, t) => {
    let y = 0;
    for (let j = 0; j <= t; j += 1) y += kernel[j] * inputs[t - j];
    return y;
  });
}

function solveLinear(matrix, rhs) {
  const n = rhs.length;
  const rows = matrix.map((row, i) => [...row, rhs[i]]);
  for (let c = 0; c < n; c += 1) {
    let pivot = c;
    for (let i = c; i < n; i += 1) {
      if (Math.abs(rows[i][c]) > Math.abs(rows[pivot][c])) pivot = i;
    }
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    for (let i = 0; i < n; i += 1) {
      if (i === c) continue;
      const f = rows[i][c] / rows[c][c];
      for (let j = c; j <= n; j += 1) rows[i][j] -= f * rows[c][j];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

// Planted selective-copy task: one marked target value early in a stream of
// uniform distractors. The marker is an input channel, so a selective Delta
// may legitimately react to it; an LTI system cannot.
export const SEQUENCE_LENGTH = 64;
export const TARGET_POS = 8;
export const TARGET_VALUE = 1.7;

export function plantedSequence(seed = 11) {
  const rand = createRandom(seed);
  const inputs = Array.from({ length: SEQUENCE_LENGTH }, () => rand() * 2 - 1);
  inputs[TARGET_POS] = TARGET_VALUE;
  return inputs;
}

export function deltasFor(mode, delta, length = SEQUENCE_LENGTH, targetPos = TARGET_POS) {
  if (mode === 'lti') return Array(length).fill(delta);
  if (mode === 'selective') {
    // Write on the marked token (full Delta), then nearly freeze: small
    // Delta means abar ~ 1 (retain) and bbar ~ Delta (ignore new input).
    return Array.from({ length }, (_, t) => (t === targetPos ? delta : delta * 0.01));
  }
  throw new Error(`unknown mode ${mode}`);
}

// Best possible linear readout of the target from the final state, exactly:
// final state = s * target + noise, noise covariance from the distractors
// (uniform on [-1, 1], variance 1/3), target prior variance 1. Posterior
// RMSE = sqrt(1 / (1 + s^T R^-1 s)). This is generous to the LTI system:
// no learned C can beat it.
export function recallRmse(mode, delta, stateSize) {
  const rates = ratesFor(stateSize);
  const deltas = deltasFor(mode, delta);
  const phis = deltas.map((d, t) => rates.map((a) => {
    let w = discretizeMode(a, d).bbar;
    for (let u = t + 1; u < SEQUENCE_LENGTH; u += 1) w *= Math.exp(deltas[u] * a);
    return w;
  }));
  const signal = phis[TARGET_POS];
  const cov = rates.map((_, i) => rates.map((_, j) => phis.reduce(
    (sum, phi, t) => (t === TARGET_POS ? sum : sum + (phi[i] * phi[j]) / 3),
    i === j ? 1e-12 : 0,
  )));
  const weights = solveLinear(cov, signal);
  const info = signal.reduce((sum, v, i) => sum + v * weights[i], 0);
  return Math.sqrt(1 / (1 + info));
}

// Copy capacity: K stored values written into an N-dimensional state by a
// generic (seeded random) projection, read back by least squares. Exact
// when K <= N; a rank argument says exact recovery is impossible for K > N.
export function copyRecallRmse(stateSize, stored, seed = 5) {
  const rand = createRandom(seed);
  const phi = Array.from({ length: stateSize }, () => Array.from({ length: stored }, () => rand() * 2 - 1));
  const values = Array.from({ length: stored }, () => rand() * 2 - 1);
  const state = phi.map((row) => row.reduce((s, x, i) => s + x * values[i], 0));
  const gram = phi.map((row) => phi.map((other) => row.reduce((s, x, i) => s + x * other[i], 0)));
  const weights = solveLinear(gram, state);
  const estimate = Array.from({ length: stored }, (_, i) => phi.reduce((s, row, n) => s + row[i] * weights[n], 0));
  return Math.sqrt(estimate.reduce((s, e, i) => s + (e - values[i]) ** 2, 0) / stored);
}

// Decode-state accounting for a stated configuration. Attention caches K
// and V per token; an SSM keeps one fixed state per channel per layer.
export function costAccounting({ layers = 32, width = 4096, stateSize = 16, context = 8192 } = {}) {
  const bytesPerValue = 2; // bf16
  const ssmStateBytes = layers * width * stateSize * bytesPerValue;
  const kvBytesPerToken = 2 * layers * width * bytesPerValue;
  return {
    ssmStateBytes,
    kvBytesPerToken,
    kvBytesAtContext: kvBytesPerToken * context,
    crossoverTokens: ssmStateBytes / kvBytesPerToken,
    attentionPairs: (context * (context + 1)) / 2,
    ssmScanSteps: context * stateSize,
  };
}

export function halfLifeSteps(a, delta) {
  return Math.LN2 / (-a * delta);
}

export function buildSsmLab({ delta = 0.2, stateSize = 16, mode = 'selective' } = {}) {
  const inputs = plantedSequence();
  const run = (m) => {
    const { states, outputs } = scanSequence(inputs, deltasFor(m, delta), stateSize);
    return { states, outputs, recallRmse: recallRmse(m, delta, stateSize) };
  };
  const lti = run('lti');
  const selective = run('selective');
  const kernel = kernelFor(SEQUENCE_LENGTH, delta, stateSize);
  const conv = convOutput(inputs, kernel);
  const convMaxDiff = Math.max(...conv.map((y, t) => Math.abs(y - lti.outputs[t])));
  // Same input values, marker moved: selective output changes, so no fixed
  // kernel (which sees only values) can reproduce both runs.
  const moved = scanSequence(inputs, deltasFor('selective', delta, SEQUENCE_LENGTH, 40), stateSize);
  const markerMovedDiff = Math.abs(moved.outputs[SEQUENCE_LENGTH - 1] - selective.outputs[SEQUENCE_LENGTH - 1]);
  const rates = ratesFor(stateSize);
  return {
    inputs,
    kernel,
    main: mode === 'lti' ? lti : selective,
    lti,
    selective,
    convMaxDiff,
    markerMovedDiff,
    slowestHalfLife: halfLifeSteps(rates[0], delta),
    fastestHalfLife: halfLifeSteps(rates[stateSize - 1], delta),
    copy: [4, 8, 16, 32].map((stored) => ({ stored, rmse: copyRecallRmse(stateSize, stored) })),
    cost: costAccounting({ stateSize }),
  };
}
