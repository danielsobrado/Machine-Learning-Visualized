// Normalizing flows on an exact two-mode target.
//
// Toy, honestly disclosed: the target is a planted equal mixture of two
// Gaussians at (+/-1.6, 0) with sd 0.45, so its density, entropy, bridge
// mass and every KL on the page are known exactly by quadrature -- no
// ground truth is estimated. The model is a real affine coupling flow
// (RealNVP-style): each layer transforms one coordinate given the other
// through a small tanh MLP conditioner, alternating which coordinate moves.
// It is trained by exact gradient descent (hand-derived backprop, checked
// against finite differences in the tests) on the forward KL, computed by
// quadrature over the known target density. That quadrature training is a
// toy luxury: a real flow trains on samples, which estimates the same
// objective. Everything else -- exact log-density via the triangular
// Jacobian, invertibility, the low-density bridge a continuous invertible
// map is forced to leave between modes, and the coupling/autoregressive
// cost accounting -- is the real mechanism at toy scale.

export const TOY = Object.freeze({
  modeX: 1.6,
  modeSd: 0.45,
  bridgeHalfWidth: 0.5,
  scaleBound: 2,
  epochs: 1000,
  learningRate: 0.01,
  seed: 7,
  sampleCount: 20000,
  sampleSeed: 99,
});

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0; let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function targetLogPdf(x, y) {
  const { modeX, modeSd } = TOY;
  const norm = 0.5 / (2 * Math.PI * modeSd * modeSd);
  const dLeft = ((x + modeX) ** 2 + y * y) / (2 * modeSd * modeSd);
  const dRight = ((x - modeX) ** 2 + y * y) / (2 * modeSd * modeSd);
  return Math.log(norm * (Math.exp(-dLeft) + Math.exp(-dRight)));
}

export const targetPdf = (x, y) => Math.exp(targetLogPdf(x, y));

// One coupling layer: coordinate a is scaled/shifted by s,t of coordinate b.
// Conditioner: 1 -> width tanh -> (rawS, t), s bounded by scaleBound*tanh.
// Output weights start at zero, so an untrained flow is exactly the identity
// (base Gaussian in, base Gaussian out) -- training is what warps it.
export function initFlow({ layers = 4, width = 8, seed = TOY.seed, fixedMask = false } = {}) {
  const random = createRandom(seed);
  const flowLayers = [];
  for (let l = 0; l < layers; l += 1) {
    const a = fixedMask ? 0 : l % 2;
    flowLayers.push({
      a,
      b: 1 - a,
      width,
      w1: Float64Array.from({ length: width }, () => gaussian(random)),
      b1: Float64Array.from({ length: width }, () => gaussian(random) * 0.5),
      ws: new Float64Array(width),
      wt: new Float64Array(width),
      bs: 0,
      bt: 0,
    });
  }
  return { layers, width, fixedMask, flowLayers };
}

function conditioner(layer, xb, h) {
  const { width, w1, b1, ws, wt } = layer;
  let rawS = layer.bs;
  let t = layer.bt;
  for (let i = 0; i < width; i += 1) {
    const hi = Math.tanh(w1[i] * xb + b1[i]);
    h[i] = hi;
    rawS += ws[i] * hi;
    t += wt[i] * hi;
  }
  const s = TOY.scaleBound * Math.tanh(rawS / TOY.scaleBound);
  return { s, t };
}

// Generative direction z -> x. logDet is log|det J| of this map: each layer
// contributes exactly s, because its Jacobian is triangular with exp(s) and
// 1 on the diagonal (the conditioning coordinate passes through untouched).
export function flowForward(flow, z) {
  const cur = [z[0], z[1]];
  const h = new Float64Array(flow.width);
  let logDet = 0;
  for (const layer of flow.flowLayers) {
    const { s, t } = conditioner(layer, cur[layer.b], h);
    cur[layer.a] = cur[layer.a] * Math.exp(s) + t;
    logDet += s;
  }
  return { x: cur, logDet };
}

// Intermediate states z = state 0, then after each coupling layer. The
// showpiece reveals these in order; interpolation between them is playback.
export function flowForwardStates(flow, z) {
  const cur = [z[0], z[1]];
  const h = new Float64Array(flow.width);
  const states = [[cur[0], cur[1]]];
  for (const layer of flow.flowLayers) {
    const { s, t } = conditioner(layer, cur[layer.b], h);
    cur[layer.a] = cur[layer.a] * Math.exp(s) + t;
    states.push([cur[0], cur[1]]);
  }
  return states;
}

// Density direction x -> z, layers in reverse. logDet is log|det J| of the
// inverse map, the sum of -s over layers.
export function flowInverse(flow, x) {
  const cur = [x[0], x[1]];
  const h = new Float64Array(flow.width);
  let logDet = 0;
  for (let l = flow.layers - 1; l >= 0; l -= 1) {
    const layer = flow.flowLayers[l];
    const { s, t } = conditioner(layer, cur[layer.b], h);
    cur[layer.a] = (cur[layer.a] - t) * Math.exp(-s);
    logDet -= s;
  }
  return { z: cur, logDet };
}

// Exact log-density by change of variables. No partition function, no
// bound, no sampling: this number is the model's density, full stop.
export function flowLogPdf(flow, x) {
  const { z, logDet } = flowInverse(flow, x);
  return -Math.log(2 * Math.PI) - 0.5 * (z[0] * z[0] + z[1] * z[1]) + logDet;
}

// Quadrature points for the training objective: grid cells weighted by the
// exact target density, pruned where the weight is negligible and
// renormalised. Mass kept is reported so the truncation is visible.
let quadratureCache = null;
export function quadraturePoints() {
  if (quadratureCache) return quadratureCache;
  const step = 0.2;
  const points = [];
  let massKept = 0;
  for (let x = -3.9; x <= 3.901; x += step) {
    for (let y = -2.08; y <= 2.081; y += step) {
      const w = targetPdf(x, y) * step * step;
      if (w > 2e-5) {
        points.push([x, y, w]);
        massKept += w;
      }
    }
  }
  for (const p of points) p[2] /= massKept;
  quadratureCache = { points, massKept, step };
  return quadratureCache;
}

// Cross-entropy E_target[-log p_flow] (forward KL plus target entropy) and
// its exact gradient by hand-derived backprop through the inverse map.
// Points are [x, y, weight] with weights summing to one.
export function lossAndGradients(flow, points) {
  const grads = flow.flowLayers.map((layer) => ({
    w1: new Float64Array(layer.width),
    b1: new Float64Array(layer.width),
    ws: new Float64Array(layer.width),
    wt: new Float64Array(layer.width),
    bs: 0,
    bt: 0,
  }));
  const h = new Float64Array(flow.width);
  // Per-layer caches, reused across points: input coords, hidden units, s, t.
  const cache = flow.flowLayers.map((layer) => ({
    input: [0, 0],
    h: new Float64Array(layer.width),
    s: 0,
    t: 0,
  }));
  let loss = 0;
  for (const [px, py, weight] of points) {
    const cur = [px, py];
    let logDet = 0;
    for (let l = flow.layers - 1; l >= 0; l -= 1) {
      const layer = flow.flowLayers[l];
      const c = cache[l];
      c.input[0] = cur[0]; c.input[1] = cur[1];
      const { s, t } = conditioner(layer, cur[layer.b], c.h);
      c.s = s; c.t = t;
      cur[layer.a] = (cur[layer.a] - t) * Math.exp(-s);
      logDet -= s;
    }
    loss += weight * (Math.log(2 * Math.PI) + 0.5 * (cur[0] ** 2 + cur[1] ** 2) - logDet);
    // d loss / d z = weight * z; loss carries -logDet, logDet carries -s,
    // so each layer's s also receives +weight directly.
    let d0 = weight * cur[0];
    let d1 = weight * cur[1];
    for (let l = 0; l < flow.layers; l += 1) {
      const layer = flow.flowLayers[l];
      const c = cache[l];
      const g = grads[l];
      const { a, b, width } = layer;
      const doutA = a === 0 ? d0 : d1;
      const doutB = a === 0 ? d1 : d0;
      const expNegS = Math.exp(-c.s);
      const dInA = doutA * expNegS;
      const ds = doutA * (-(c.input[a] - c.t) * expNegS) + weight;
      const dt = doutA * -expNegS;
      const dRawS = ds * (1 - (c.s / TOY.scaleBound) ** 2);
      g.bs += dRawS;
      g.bt += dt;
      let dXb = doutB;
      for (let i = 0; i < width; i += 1) {
        g.ws[i] += dRawS * c.h[i];
        g.wt[i] += dt * c.h[i];
        const dh = (dRawS * layer.ws[i] + dt * layer.wt[i]) * (1 - c.h[i] * c.h[i]);
        g.w1[i] += dh * c.input[b];
        g.b1[i] += dh;
        dXb += dh * layer.w1[i];
      }
      if (a === 0) { d0 = dInA; d1 = dXb; } else { d1 = dInA; d0 = dXb; }
    }
  }
  void h;
  return { loss, grads };
}

const trainCache = new Map();
export function trainFlow({ layers = 4, width = 8, seed = TOY.seed, fixedMask = false, epochs = TOY.epochs } = {}) {
  const key = `${layers}/${width}/${seed}/${fixedMask}/${epochs}`;
  if (trainCache.has(key)) return trainCache.get(key);
  const flow = initFlow({ layers, width, seed, fixedMask });
  const { points } = quadraturePoints();
  const adam = flow.flowLayers.map((layer) => ({
    m: { w1: new Float64Array(layer.width), b1: new Float64Array(layer.width), ws: new Float64Array(layer.width), wt: new Float64Array(layer.width), bs: 0, bt: 0 },
    v: { w1: new Float64Array(layer.width), b1: new Float64Array(layer.width), ws: new Float64Array(layer.width), wt: new Float64Array(layer.width), bs: 0, bt: 0 },
  }));
  const beta1 = 0.9;
  const beta2 = 0.999;
  for (let epoch = 1; epoch <= epochs; epoch += 1) {
    const { grads } = lossAndGradients(flow, points);
    const lr = TOY.learningRate * (0.3 + 0.7 * (1 - epoch / epochs));
    const bc1 = 1 - beta1 ** epoch;
    const bc2 = 1 - beta2 ** epoch;
    flow.flowLayers.forEach((layer, li) => {
      const state = adam[li];
      for (const name of ['w1', 'b1', 'ws', 'wt']) {
        for (let i = 0; i < layer.width; i += 1) {
          const g = grads[li][name][i];
          state.m[name][i] = beta1 * state.m[name][i] + (1 - beta1) * g;
          state.v[name][i] = beta2 * state.v[name][i] + (1 - beta2) * g * g;
          layer[name][i] -= lr * (state.m[name][i] / bc1) / (Math.sqrt(state.v[name][i] / bc2) + 1e-8);
        }
      }
      for (const name of ['bs', 'bt']) {
        const g = grads[li][name];
        state.m[name] = beta1 * state.m[name] + (1 - beta1) * g;
        state.v[name] = beta2 * state.v[name] + (1 - beta2) * g * g;
        layer[name] -= lr * (state.m[name] / bc1) / (Math.sqrt(state.v[name] / bc2) + 1e-8);
      }
    });
  }
  trainCache.set(key, flow);
  return flow;
}

// Exact scoring of any log-density against the planted target by quadrature
// on a finer grid than training used: forward KL, bridge-strip mass,
// density at the bridge centre relative to target, and total integral
// (a flow's must be 1 up to quadrature error -- that is the exactness claim).
export function scoreLogPdf(logPdf) {
  const step = 0.09;
  let kl = 0;
  let entropy = 0;
  let bridge = 0;
  let bridgeTarget = 0;
  let integral = 0;
  for (let x = -4.5; x <= 4.501; x += step) {
    for (let y = -4.5; y <= 4.501; y += step) {
      const logTarget = targetLogPdf(x, y);
      const pTarget = Math.exp(logTarget);
      const logModel = logPdf(x, y);
      const cell = step * step;
      kl += pTarget * (logTarget - logModel) * cell;
      entropy -= pTarget * logTarget * cell;
      integral += Math.exp(logModel) * cell;
      if (Math.abs(x) < TOY.bridgeHalfWidth) {
        bridge += Math.exp(logModel) * cell;
        bridgeTarget += pTarget * cell;
      }
    }
  }
  return {
    kl,
    entropy,
    expectedLogLik: -entropy - kl,
    bridge,
    bridgeTarget,
    integral,
    centreRatio: Math.exp(logPdf(0, 0) - targetLogPdf(0, 0)),
  };
}

export function flowMetrics(flow) {
  const scored = scoreLogPdf((x, y) => flowLogPdf(flow, [x, y]));
  // Seeded sample quality, kept separate from likelihood on purpose: the
  // lesson's point is that the two can disagree.
  const random = createRandom(TOY.sampleSeed);
  let bridgeSamples = 0;
  let lowDensitySamples = 0;
  let leftSamples = 0;
  const lowDensityLog = Math.log(0.02);
  for (let i = 0; i < TOY.sampleCount; i += 1) {
    const { x } = flowForward(flow, [gaussian(random), gaussian(random)]);
    if (Math.abs(x[0]) < TOY.bridgeHalfWidth) bridgeSamples += 1;
    if (targetLogPdf(x[0], x[1]) < lowDensityLog) lowDensitySamples += 1;
    if (x[0] < 0) leftSamples += 1;
  }
  return {
    layers: flow.layers,
    width: flow.width,
    fixedMask: flow.fixedMask,
    ...scored,
    bridgeSampleShare: bridgeSamples / TOY.sampleCount,
    lowDensityShare: lowDensitySamples / TOY.sampleCount,
    leftShare: leftSamples / TOY.sampleCount,
  };
}

// Moment-matched single Gaussian: the best one-component answer, priced on
// the same quadrature so the flow's gain and its remaining bridge are both
// measured against something honest.
export function gaussianBaseline() {
  const varX = TOY.modeX ** 2 + TOY.modeSd ** 2;
  const varY = TOY.modeSd ** 2;
  const logPdf = (x, y) => -Math.log(2 * Math.PI) - 0.5 * Math.log(varX * varY)
    - 0.5 * (x * x / varX + y * y / varY);
  return { varX, varY, ...scoreLogPdf(logPdf) };
}

// Verification the page claims: round-trip invertibility and the analytic
// log-det against a finite-difference Jacobian determinant, at grid points.
export function verifyFlow(flow) {
  let maxRoundTrip = 0;
  let maxLogDetError = 0;
  const h = 1e-6;
  for (const x of [-2.4, -1.6, -0.5, 0, 0.5, 1.6, 2.4]) {
    for (const y of [-1.2, -0.4, 0, 0.4, 1.2]) {
      const { z, logDet } = flowInverse(flow, [x, y]);
      const back = flowForward(flow, z).x;
      maxRoundTrip = Math.max(maxRoundTrip, Math.abs(back[0] - x), Math.abs(back[1] - y));
      const f = (px, py) => flowInverse(flow, [px, py]).z;
      const j00 = (f(x + h, y)[0] - f(x - h, y)[0]) / (2 * h);
      const j01 = (f(x, y + h)[0] - f(x, y - h)[0]) / (2 * h);
      const j10 = (f(x + h, y)[1] - f(x - h, y)[1]) / (2 * h);
      const j11 = (f(x, y + h)[1] - f(x, y - h)[1]) / (2 * h);
      const fdLogDet = Math.log(Math.abs(j00 * j11 - j01 * j10));
      maxLogDetError = Math.max(maxLogDetError, Math.abs(fdLogDet - logDet));
    }
  }
  return { maxRoundTrip, maxLogDetError };
}

// Coupling vs autoregressive cost accounting at a stated size. Convention:
// one conditioner MLP per layer; coupling conditioner reads D/2 dims and
// emits s,t for the other D/2 (D outputs); autoregressive conditioner reads
// all D dims (masked) and emits s,t for every dim (2D outputs). A "pass" is
// one conditioner evaluation; sequential passes are what latency pays, since
// passes within a direction cannot overlap when each needs the previous
// coordinate. FLOPs per pass are counted as 2 per weight (multiply-add),
// biases ignored -- stated so the numbers can be checked, not worshipped.
export function costModel({ dims = 64, width = 128, layers = 8 } = {}) {
  if (dims % 2 !== 0) throw new Error('coupling cost model needs even dims');
  const couplingParamsPerLayer = (dims / 2) * width + width + width * dims + dims;
  const arParamsPerLayer = dims * width + width + width * 2 * dims + 2 * dims;
  const row = (name, paramsPerLayer, densityPasses, samplePasses, note) => ({
    name,
    params: paramsPerLayer * layers,
    densityPasses,
    samplePasses,
    densityFlops: 2 * paramsPerLayer * densityPasses,
    sampleFlops: 2 * paramsPerLayer * samplePasses,
    note,
  });
  return {
    dims,
    width,
    layers,
    rows: [
      row('Coupling (RealNVP)', couplingParamsPerLayer, layers, layers,
        'Both directions parallel per layer; half the dims untouched per layer, so masks must alternate or permute.'),
      row('Autoregressive, density-first (MAF)', arParamsPerLayer, layers, layers * dims,
        'Density in one masked pass per layer; sampling fills coordinates one at a time.'),
      row('Autoregressive, sample-first (IAF)', arParamsPerLayer, layers * dims, layers,
        'Sampling in one masked pass per layer; density needs coordinates one at a time.'),
    ],
  };
}

let labCache = null;
export function buildFlowLab() {
  if (labCache) return labCache;
  const byDepth = [2, 4, 8].map((layers) => flowMetrics(trainFlow({ layers, width: 8 })));
  const narrow = flowMetrics(trainFlow({ layers: 4, width: 4 }));
  const fixedMask = flowMetrics(trainFlow({ layers: 4, width: 8, fixedMask: true, epochs: 500 }));
  const untrained = flowMetrics(initFlow({ layers: 4, width: 8 }));
  const shipped = trainFlow({ layers: 8, width: 8 });
  labCache = {
    byDepth,
    narrow,
    fixedMask,
    untrained,
    baseline: gaussianBaseline(),
    verification: verifyFlow(shipped),
    cost: costModel({ dims: 64, width: 128, layers: 8 }),
    costToy: costModel({ dims: 2, width: 8, layers: 8 }),
    quadrature: (() => { const q = quadraturePoints(); return { points: q.points.length, massKept: q.massKept }; })(),
  };
  return labCache;
}
