// Quantization-aware training on an exact seeded toy.
//
// Honest scope: a tiny 2-32-2 ReLU MLP trained in this file on seeded XOR
// blobs, plus two planted experiments (an outlier weight channel and a
// heavy-tailed activation stream). Every number the lesson shows is
// computed here from fixed seeds; nothing is a trained production model.
//
// Conventions, stated once and used everywhere:
// - Weights use signed symmetric quantization: codes in [-qmax, qmax] with
//   qmax = 2^(bits-1) - 1, scale = clip / qmax. At 2 bits that is the
//   ternary grid {-scale, 0, +scale}; the spare code -2 is not used.
// - Activations (post-ReLU, so non-negative) use unsigned quantization:
//   codes in [0, 2^bits - 1], scale = clip / (2^bits - 1).
// - Rounding is round-to-nearest, ties toward +infinity (Math.round).
// - Fake quantization in QAT: the forward pass uses dequantized weights
//   and activations; the backward pass uses the straight-through
//   estimator (STE): gradient passes through unchanged where the latent
//   value lies inside the clip range and is zero outside it. The
//   derivative of the scale itself is ignored, the standard STE
//   simplification. Weight scales are recomputed from the latent weights
//   each forward pass (per output channel), so weights are never outside
//   their own clip; the activation clip is fixed by calibration, so
//   saturated activations do get zero STE gradient.
// - Biases stay full precision, as in most deployed quantized networks.
// - A zero clip range has no scale: quantizers return defined: false and
//   scale: null instead of silently substituting a plausible step size.

export const TOY = Object.freeze({
  seed: 42,
  dataSeed: 11,
  testSeed: 99,
  calibrationSeed: 7,
  hidden: 32,
  trainSize: 512,
  testSize: 1024,
  calibrationSize: 256,
  noise: 0.55,
  fpSteps: 450,
  fpRate: 0.01,
  qatSteps: 250,
  qatRate: 0.002,
  activationPercentile: 0.999,
  outlierChannel: 5,
  outlierFactor: 18,
  channels: 8,
  channelWidth: 24,
});

// Deterministic RNG (mulberry32) + Box-Muller gaussian. No Math.random:
// every run of the lesson, the showpiece and the tests sees the same toy.
export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0;
  let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Signed symmetric quantization of one vector against an explicit clip.
// clip defaults to the largest absolute value present.
export function quantizeSymmetric(values, bits, clip = null) {
  const qmax = 2 ** (bits - 1) - 1;
  const range = clip ?? Math.max(0, ...values.map((v) => Math.abs(v)));
  if (!(range > 0) || !Number.isFinite(range)) {
    return {
      defined: false, reason: 'zero-range', scale: null, clip: range,
      codes: null, dequantized: values.map(() => 0),
      saturated: values.filter((v) => v !== 0).length,
    };
  }
  const scale = range / qmax;
  const codes = values.map((v) => clamp(Math.round(v / scale), -qmax, qmax) + 0);
  return {
    defined: true, reason: null, scale, clip: range, codes,
    dequantized: codes.map((c) => c * scale),
    saturated: values.filter((v) => Math.abs(v) > range).length,
  };
}

// Unsigned quantization for non-negative activations against a clip.
export function quantizeUnsigned(values, bits, clip) {
  const levels = 2 ** bits - 1;
  if (!(clip > 0) || !Number.isFinite(clip)) {
    return {
      defined: false, reason: 'zero-range', scale: null, clip,
      codes: null, dequantized: values.map(() => 0),
      saturated: values.filter((v) => v !== 0).length,
    };
  }
  const scale = clip / levels;
  const codes = values.map((v) => clamp(Math.round(v / scale), 0, levels));
  return {
    defined: true, reason: null, scale, clip, codes,
    dequantized: codes.map((c) => c * scale),
    saturated: values.filter((v) => v > clip || v < 0).length,
  };
}

// Straight-through estimator gradient: identity inside the clip range,
// zero outside it. This is the convention the whole lesson uses.
export function steGradient(upstream, value, clip) {
  return Math.abs(value) <= clip ? upstream : 0;
}

export function meanSquaredError(a, b) {
  return a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0) / a.length;
}

// --- Planted outlier-channel experiment ---------------------------------
// Eight weight channels of similar scale, one planted 18x larger. A single
// per-tensor scale must cover the outlier, so the other seven channels are
// quantized with a step ~18x coarser than they need.
export function plantedWeightMatrix(seed = TOY.seed) {
  const random = createRandom(seed);
  return Array.from({ length: TOY.channels }, (_, channel) => {
    const gain = channel === TOY.outlierChannel ? TOY.outlierFactor : 1;
    return Array.from(
      { length: TOY.channelWidth },
      () => gaussian(random) * 0.08 * gain,
    );
  });
}

export function granularityExperiment(bits, matrix = plantedWeightMatrix()) {
  const flat = matrix.flat();
  const perTensor = quantizeSymmetric(flat, bits);
  const perChannelRows = matrix.map((row) => quantizeSymmetric(row, bits));
  const perChannelFlat = perChannelRows.flatMap((row) => row.dequantized);
  const quietRows = matrix.filter((_, c) => c !== TOY.outlierChannel);
  const quietTensor = quantizeSymmetric(quietRows.flat(), bits);
  return {
    bits,
    perTensorScale: perTensor.scale,
    perChannelScales: perChannelRows.map((row) => row.scale),
    perTensorMse: meanSquaredError(flat, perTensor.dequantized),
    perChannelMse: meanSquaredError(flat, perChannelFlat),
    // Error restricted to the seven ordinary channels: where the outlier
    // does its damage under a shared scale.
    quietPerTensorMse: meanSquaredError(
      quietRows.flat(),
      matrix.flatMap((row, c) => (c === TOY.outlierChannel
        ? []
        : perTensor.dequantized.slice(
          c * TOY.channelWidth, (c + 1) * TOY.channelWidth,
        ))),
    ),
    quietPerChannelMse: meanSquaredError(
      quietRows.flat(),
      perChannelRows.flatMap((row, c) => (c === TOY.outlierChannel ? [] : row.dequantized)),
    ),
    quietOwnScale: quietTensor.scale,
    quietZeroFractionPerTensor: matrix.flatMap((row, c) => (c === TOY.outlierChannel
      ? []
      : perTensor.dequantized.slice(c * TOY.channelWidth, (c + 1) * TOY.channelWidth)))
      .filter((v) => v === 0).length / quietRows.flat().length,
  };
}

// --- Activation calibration experiment ----------------------------------
// Seeded post-ReLU-like stream: half-normal bulk with 0.3% of values
// multiplied by 12 (the outlier activations real transformers are known
// for). Calibration picks the clip; a held-out seeded stream is scored.
export function activationStream(seed, size) {
  const random = createRandom(seed);
  return Array.from({ length: size }, () => {
    const bulk = Math.abs(gaussian(random));
    return random() < 0.003 ? bulk * 12 : bulk;
  });
}

export function percentile(sortedValues, p) {
  if (!sortedValues.length) return null;
  const index = clamp(Math.floor(p * sortedValues.length), 0, sortedValues.length - 1);
  return sortedValues[index];
}

export function calibrationExperiment(bits = 4) {
  const calibration = activationStream(TOY.calibrationSeed, 8192);
  const evaluation = activationStream(TOY.testSeed, 8192);
  const sorted = [...calibration].sort((a, b) => a - b);
  const candidates = [
    ['min-max', sorted[sorted.length - 1]],
    ['p99.9', percentile(sorted, 0.999)],
    ['p99', percentile(sorted, 0.99)],
    ['p95', percentile(sorted, 0.95)],
  ];
  return {
    bits,
    rows: candidates.map(([name, clip]) => {
      const quantized = quantizeUnsigned(evaluation, bits, clip);
      const bulk = evaluation
        .map((value, i) => [value, quantized.dequantized[i]])
        .filter(([value]) => value <= percentile(sorted, 0.99));
      return {
        name,
        clip,
        scale: quantized.scale,
        mse: meanSquaredError(evaluation, quantized.dequantized),
        bulkMse: meanSquaredError(bulk.map(([v]) => v), bulk.map(([, q]) => q)),
        saturatedFraction: quantized.saturated / evaluation.length,
      };
    }),
  };
}

// --- The tiny network: PTQ vs QAT ---------------------------------------
function makeData(seed, size) {
  const random = createRandom(seed);
  const X = [];
  const y = [];
  for (let i = 0; i < size; i += 1) {
    const sx = random() < 0.5 ? -1 : 1;
    const sy = random() < 0.5 ? -1 : 1;
    X.push([sx + TOY.noise * gaussian(random), sy + TOY.noise * gaussian(random)]);
    y.push(sx * sy > 0 ? 1 : 0);
  }
  return { X, y };
}

function initNet(seed = TOY.seed) {
  const random = createRandom(seed);
  const H = TOY.hidden;
  return {
    W1: Array.from({ length: H }, () => [gaussian(random), gaussian(random)]),
    b1: new Array(H).fill(0),
    W2: Array.from({ length: 2 }, () => (
      Array.from({ length: H }, () => gaussian(random) * Math.sqrt(2 / H))
    )),
    b2: [0, 0],
  };
}

const cloneNet = (net) => JSON.parse(JSON.stringify(net));

function quantizedWeights(net, bits, granularity = 'per-channel') {
  if (!bits) return { W1: net.W1, W2: net.W2 };
  if (granularity === 'per-tensor') {
    const q = (matrix) => {
      const flat = quantizeSymmetric(matrix.flat(), bits).dequantized;
      return matrix.map((row, r) => flat.slice(r * row.length, (r + 1) * row.length));
    };
    return { W1: q(net.W1), W2: q(net.W2) };
  }
  return {
    W1: net.W1.map((row) => quantizeSymmetric(row, bits).dequantized),
    W2: net.W2.map((row) => quantizeSymmetric(row, bits).dequantized),
  };
}

function hiddenActivations(net, x, weights) {
  return net.W1.map((_, j) => Math.max(
    0, weights.W1[j][0] * x[0] + weights.W1[j][1] * x[1] + net.b1[j],
  ));
}

export function accuracy(net, data, bits = null, activationClip = null, granularity = 'per-channel') {
  const weights = quantizedWeights(net, bits, granularity);
  let correct = 0;
  data.X.forEach((x, i) => {
    let h = hiddenActivations(net, x, weights);
    if (bits) h = quantizeUnsigned(h, bits, activationClip).dequantized;
    const logits = weights.W2.map((row, c) => (
      row.reduce((sum, w, j) => sum + w * h[j], net.b2[c])
    ));
    if ((logits[1] > logits[0] ? 1 : 0) === data.y[i]) correct += 1;
  });
  return correct / data.X.length;
}

export function calibrateActivationClip(net, data, p = TOY.activationPercentile) {
  const weights = quantizedWeights(net, null);
  const acts = data.X.flatMap((x) => hiddenActivations(net, x, weights));
  return percentile([...acts].sort((a, b) => a - b), p);
}

// Full-batch Adam on the latent (full-precision) weights. With bits set,
// the forward pass fake-quantizes weights per channel and activations
// against the fixed calibrated clip, and gradients flow through the STE:
// identity inside the clip range, zero for saturated activations.
export function trainNet(net, data, { steps, rate, bits = null, activationClip = null }) {
  const H = TOY.hidden;
  const flat = [];
  const collect = (arr) => {
    if (Array.isArray(arr[0])) arr.forEach(collect);
    else arr.forEach((_, i) => flat.push([arr, i]));
  };
  [net.W1, net.b1, net.W2, net.b2].forEach(collect);
  const m = new Float64Array(flat.length);
  const v = new Float64Array(flat.length);
  const oB1 = H * 2;
  const oW2 = oB1 + H;
  const oB2 = oW2 + 2 * H;
  const n = data.X.length;

  for (let step = 1; step <= steps; step += 1) {
    const grads = new Float64Array(flat.length);
    const weights = quantizedWeights(net, bits);
    for (let s = 0; s < n; s += 1) {
      const x = data.X[s];
      const label = data.y[s];
      const pre = net.W1.map((_, j) => (
        weights.W1[j][0] * x[0] + weights.W1[j][1] * x[1] + net.b1[j]
      ));
      const relu = pre.map((value) => Math.max(0, value));
      const h = bits
        ? quantizeUnsigned(relu, bits, activationClip).dequantized
        : relu;
      const logits = weights.W2.map((row, c) => (
        row.reduce((sum, w, j) => sum + w * h[j], net.b2[c])
      ));
      const top = Math.max(...logits);
      const exps = logits.map((value) => Math.exp(value - top));
      const total = exps[0] + exps[1];
      const dLogits = exps.map((value) => value / total);
      dLogits[label] -= 1;
      const dh = new Array(H).fill(0);
      for (let c = 0; c < 2; c += 1) {
        grads[oB2 + c] += dLogits[c] / n;
        for (let j = 0; j < H; j += 1) {
          grads[oW2 + c * H + j] += (dLogits[c] * h[j]) / n;
          dh[j] += dLogits[c] * weights.W2[c][j];
        }
      }
      for (let j = 0; j < H; j += 1) {
        let g = dh[j] / n;
        if (bits) g = steGradient(g, relu[j], activationClip);
        if (pre[j] <= 0) g = 0;
        grads[oB1 + j] += g;
        grads[j * 2] += g * x[0];
        grads[j * 2 + 1] += g * x[1];
      }
    }
    flat.forEach(([arr, i], k) => {
      m[k] = 0.9 * m[k] + 0.1 * grads[k];
      v[k] = 0.999 * v[k] + 0.001 * grads[k] ** 2;
      const mHat = m[k] / (1 - 0.9 ** step);
      const vHat = v[k] / (1 - 0.999 ** step);
      arr[i] -= (rate * mHat) / (Math.sqrt(vHat) + 1e-8);
    });
  }
  return net;
}

let labCache = null;

// The whole paired comparison. PTQ and QAT start from the identical
// full-precision net, see the identical seeded data and the identical
// calibrated activation clip; QAT additionally fine-tunes for qatSteps
// (that extra training is the method, and is disclosed, not hidden).
// A full-precision fine-tune control with the same steps/rate shows the
// recovery is not merely "more training".
export function buildQatLab() {
  if (labCache) return labCache;
  const train = makeData(TOY.dataSeed, TOY.trainSize);
  const test = makeData(TOY.testSeed, TOY.testSize);
  const calibration = makeData(TOY.calibrationSeed, TOY.calibrationSize);
  const fp = trainNet(initNet(), train, { steps: TOY.fpSteps, rate: TOY.fpRate });
  const activationClip = calibrateActivationClip(fp, calibration);
  const fpAccuracy = accuracy(fp, test);
  const control = trainNet(cloneNet(fp), train, { steps: TOY.qatSteps, rate: TOY.qatRate });
  const sweep = [8, 4, 3, 2].map((bits) => {
    const qatNet = trainNet(cloneNet(fp), train, {
      steps: TOY.qatSteps, rate: TOY.qatRate, bits, activationClip,
    });
    return {
      bits,
      ptq: accuracy(fp, test, bits, activationClip),
      ptqPerTensor: accuracy(fp, test, bits, activationClip, 'per-tensor'),
      qat: accuracy(qatNet, test, bits, activationClip),
    };
  });
  labCache = {
    fpAccuracy,
    controlAccuracy: accuracy(control, test),
    activationClip,
    sweep,
    granularity: [8, 4, 3, 2].map((bits) => granularityExperiment(bits)),
    calibration: calibrationExperiment(4),
    calibration8: calibrationExperiment(8),
    matrix: plantedWeightMatrix(),
  };
  return labCache;
}
