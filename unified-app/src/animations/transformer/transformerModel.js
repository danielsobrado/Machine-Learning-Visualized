// Exact toy transformer stack + original-model accounting.
// The stack is untrained and seeded: it measures signal/gradient propagation
// through residual wiring, not language quality.

export function createRandom(seed = 1234567) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const zeros = (rows, cols) => Array.from({ length: rows }, () => new Array(cols).fill(0));
const clone = (x) => x.map((row) => [...row]);
const add = (a, b, scale = 1) => a.map((row, i) => row.map((v, j) => v + scale * b[i][j]));
const scaleMatrix = (a, s) => a.map((row) => row.map((v) => v * s));

export function rms(x) {
  let sum = 0; let n = 0;
  for (const row of x) for (const v of row) { sum += v * v; n += 1; }
  return Math.sqrt(sum / n);
}

export function residualStats(sheets) {
  const values = sheets.map((sheet) => rms(sheet));
  return { rms: values, growth: values.at(-1) / values[0] };
}

function cosine(a, b) {
  let dot = 0; let na = 0; let nb = 0;
  a.forEach((row, i) => row.forEach((v, j) => {
    dot += v * b[i][j]; na += v * v; nb += b[i][j] ** 2;
  }));
  return dot / Math.sqrt(na * nb);
}

function randomMatrix(random, rows, cols, sd) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => gaussian(random) * sd));
}

// Y = X W^T, W is [out][in]. Returns cache for backward.
function linear(x, w) {
  const out = w.length; const inn = w[0].length;
  const y = zeros(x.length, out);
  x.forEach((row, i) => {
    for (let o = 0; o < out; o += 1) {
      let s = 0;
      for (let k = 0; k < inn; k += 1) s += row[k] * w[o][k];
      y[i][o] = s;
    }
  });
  return y;
}
function linearBackward(x, w, dy) {
  const dx = zeros(x.length, w[0].length);
  const dw = zeros(w.length, w[0].length);
  x.forEach((row, i) => {
    for (let o = 0; o < w.length; o += 1) {
      for (let k = 0; k < w[0].length; k += 1) {
        dx[i][k] += dy[i][o] * w[o][k];
        dw[o][k] += dy[i][o] * row[k];
      }
    }
  });
  return { dx, dw };
}

const LN_EPS = 1e-5;
function layerNorm(x) {
  const stats = x.map((row) => {
    const mean = row.reduce((a, b) => a + b, 0) / row.length;
    const variance = row.reduce((a, b) => a + (b - mean) ** 2, 0) / row.length;
    const inv = 1 / Math.sqrt(variance + LN_EPS);
    return { mean, inv };
  });
  const y = x.map((row, i) => row.map((v) => (v - stats[i].mean) * stats[i].inv));
  return { y, stats };
}
function layerNormBackward(x, stats, dy) {
  const d = x[0].length;
  return x.map((row, i) => {
    const { mean, inv } = stats[i];
    const xhat = row.map((v) => (v - mean) * inv);
    const sumDy = dy[i].reduce((a, b) => a + b, 0);
    const sumDyXhat = dy[i].reduce((a, b, j) => a + b * xhat[j], 0);
    return row.map((_, j) => (inv / d) * (d * dy[i][j] - sumDy - xhat[j] * sumDyXhat));
  });
}

function softmaxRow(values) {
  const top = Math.max(...values);
  const raised = values.map((v) => Math.exp(v - top));
  const total = raised.reduce((a, b) => a + b, 0);
  return raised.map((v) => v / total);
}

// Multi-head attention, Q from queryStates, K/V from sourceStates.
// causal masks query i from source j>i (only meaningful for self-attention).
function attentionForward(queryStates, sourceStates, weights, heads, causal) {
  const d = queryStates[0].length;
  const headDim = d / heads;
  const q = linear(queryStates, weights.wq);
  const k = linear(sourceStates, weights.wk);
  const v = linear(sourceStates, weights.wv);
  const joined = zeros(queryStates.length, d);
  const alphas = [];
  for (let head = 0; head < heads; head += 1) {
    const offset = head * headDim;
    const headAlpha = [];
    queryStates.forEach((_, i) => {
      const scores = sourceStates.map((__, j) => {
        if (causal && j > i) return -Infinity;
        let s = 0;
        for (let t = 0; t < headDim; t += 1) s += q[i][offset + t] * k[j][offset + t];
        return s / Math.sqrt(headDim);
      });
      const alpha = softmaxRow(scores);
      headAlpha.push(alpha);
      alpha.forEach((weight, j) => {
        for (let t = 0; t < headDim; t += 1) joined[i][offset + t] += weight * v[j][offset + t];
      });
    });
    alphas.push(headAlpha);
  }
  const out = linear(joined, weights.wo);
  return { out, cache: { queryStates, sourceStates, q, k, v, joined, alphas, heads, causal } };
}

function attentionBackward(cache, weights, dout) {
  const { queryStates, sourceStates, q, k, v, joined, alphas, heads, causal } = cache;
  const d = queryStates[0].length;
  const headDim = d / heads;
  const { dx: dJoined, dw: dwo } = linearBackward(joined, weights.wo, dout);
  const dq = zeros(q.length, d); const dk = zeros(k.length, d); const dv = zeros(v.length, d);
  for (let head = 0; head < heads; head += 1) {
    const offset = head * headDim;
    queryStates.forEach((_, i) => {
      const alpha = alphas[head][i];
      const dalpha = sourceStates.map((__, j) => {
        let s = 0;
        for (let t = 0; t < headDim; t += 1) {
          s += dJoined[i][offset + t] * v[j][offset + t];
          dv[j][offset + t] += alpha[j] * dJoined[i][offset + t];
        }
        return s;
      });
      const dot = alpha.reduce((a, w, j) => a + w * dalpha[j], 0);
      sourceStates.forEach((__, j) => {
        if (causal && j > i) return;
        const dscore = (alpha[j] * (dalpha[j] - dot)) / Math.sqrt(headDim);
        for (let t = 0; t < headDim; t += 1) {
          dq[i][offset + t] += dscore * k[j][offset + t];
          dk[j][offset + t] += dscore * q[i][offset + t];
        }
      });
    });
  }
  const bq = linearBackward(queryStates, weights.wq, dq);
  const bk = linearBackward(sourceStates, weights.wk, dk);
  const bv = linearBackward(sourceStates, weights.wv, dv);
  return {
    dQuery: bq.dx,
    dSource: add(bk.dx, bv.dx),
    grads: { wq: bq.dw, wk: bk.dw, wv: bv.dw, wo: dwo },
  };
}

function mlpForward(x, weights) {
  const hiddenPre = linear(x, weights.w1);
  const hidden = hiddenPre.map((row) => row.map((v) => Math.max(0, v)));
  const out = linear(hidden, weights.w2);
  return { out, cache: { x, hiddenPre, hidden } };
}
function mlpBackward(cache, weights, dout) {
  const b2 = linearBackward(cache.hidden, weights.w2, dout);
  const dHiddenPre = b2.dx.map((row, i) => row.map((v, j) => (cache.hiddenPre[i][j] > 0 ? v : 0)));
  const b1 = linearBackward(cache.x, weights.w1, dHiddenPre);
  return { dx: b1.dx, grads: { w1: b1.dw, w2: b2.dw } };
}

export function createToyStack({ depth = 12, width = 32, heads = 4, seq = 8, seed = 20261225 } = {}) {
  const random = createRandom(seed);
  const dff = width * 4;
  const xavier = (inn, out) => Math.sqrt(2 / (inn + out));
  const layers = Array.from({ length: depth }, () => ({
    wq: randomMatrix(random, width, width, xavier(width, width)),
    wk: randomMatrix(random, width, width, xavier(width, width)),
    wv: randomMatrix(random, width, width, xavier(width, width)),
    wo: randomMatrix(random, width, width, xavier(width, width)),
    w1: randomMatrix(random, dff, width, xavier(width, dff)),
    w2: randomMatrix(random, width, dff, xavier(dff, width)),
  }));
  const input = randomMatrix(random, seq, width, 1);
  const target = randomMatrix(random, seq, width, 1);
  return { layers, input, target, width, heads, seq, depth };
}

// norm: 'pre' | 'post' | 'none' (no residual, norm still applied to branch input)
export function stackForward(stack, { norm = 'pre', branchScale = 1, input = stack.input } = {}) {
  let x = clone(input);
  const caches = [];
  const streamRms = [rms(x)];
  const updateRatios = [];
  for (const weights of stack.layers) {
    const layerCache = {};
    // attention sublayer
    if (norm === 'pre') {
      const preNorm = clone(x);
      const ln = layerNorm(x);
      const att = attentionForward(ln.y, ln.y, weights, stack.heads, true);
      const update = scaleMatrix(att.out, branchScale);
      updateRatios.push(rms(update) / rms(x));
      x = add(x, update);
      layerCache.att = { ln, att, preNorm };
    } else if (norm === 'post') {
      const att = attentionForward(x, x, weights, stack.heads, true);
      const summed = add(x, att.out, branchScale);
      const ln = layerNorm(summed);
      updateRatios.push(rms(scaleMatrix(att.out, branchScale)) / rms(x));
      layerCache.att = { ln, att, summed };
      x = ln.y;
    } else {
      const preNorm = clone(x);
      const ln = layerNorm(x);
      const att = attentionForward(ln.y, ln.y, weights, stack.heads, true);
      updateRatios.push(1);
      x = scaleMatrix(att.out, branchScale);
      layerCache.att = { ln, att, preNorm };
    }
    // mlp sublayer
    if (norm === 'pre') {
      const preNorm = clone(x);
      const ln = layerNorm(x);
      const mlp = mlpForward(ln.y, weights);
      const update = scaleMatrix(mlp.out, branchScale);
      updateRatios.push(rms(update) / rms(x));
      x = add(x, update);
      layerCache.mlp = { ln, mlp, preNorm };
    } else if (norm === 'post') {
      const mlp = mlpForward(x, weights);
      const summed = add(x, mlp.out, branchScale);
      const ln = layerNorm(summed);
      updateRatios.push(rms(scaleMatrix(mlp.out, branchScale)) / rms(x));
      layerCache.mlp = { ln, mlp, summed };
      x = ln.y;
    } else {
      const preNorm = clone(x);
      const ln = layerNorm(x);
      const mlp = mlpForward(ln.y, weights);
      updateRatios.push(1);
      x = scaleMatrix(mlp.out, branchScale);
      layerCache.mlp = { ln, mlp, preNorm };
    }
    caches.push(layerCache);
    streamRms.push(rms(x));
  }
  return { output: x, caches, streamRms, updateRatios };
}

function gradNormOf(grads) {
  let sum = 0;
  for (const matrix of Object.values(grads)) {
    for (const row of matrix) for (const v of row) sum += v * v;
  }
  return Math.sqrt(sum);
}

export function stackLossAndGradient(stack, options = {}) {
  const { norm = 'pre', branchScale = 1 } = options;
  const { output, caches, streamRms, updateRatios } = stackForward(stack, options);
  const n = output.length * output[0].length;
  let loss = 0;
  let dx = output.map((row, i) => row.map((v, j) => {
    loss += (v * stack.target[i][j]) / n;
    return stack.target[i][j] / n;
  }));
  const layerGradNorms = new Array(stack.layers.length).fill(0);
  for (let layer = stack.layers.length - 1; layer >= 0; layer -= 1) {
    const weights = stack.layers[layer];
    const cache = caches[layer];
    // mlp backward
    let dMlpOut;
    let dResidualMlp = null;
    if (norm === 'pre') {
      dResidualMlp = dx;
      dMlpOut = scaleMatrix(dx, branchScale);
    } else if (norm === 'post') {
      const dSummed = layerNormBackward(cache.mlp.summed, cache.mlp.ln.stats, dx);
      dResidualMlp = dSummed;
      dMlpOut = scaleMatrix(dSummed, branchScale);
    } else {
      dMlpOut = scaleMatrix(dx, branchScale);
    }
    const mlpBack = mlpBackward(cache.mlp.mlp.cache, weights, dMlpOut);
    let dMid;
    if (norm === 'post') dMid = add(dResidualMlp, mlpBack.dx);
    else {
      const dLnIn = layerNormBackward(cache.mlp.preNorm, cache.mlp.ln.stats, mlpBack.dx);
      dMid = norm === 'pre' ? add(dResidualMlp, dLnIn) : dLnIn;
    }
    // attention backward
    let dAttOut;
    let dResidualAtt = null;
    if (norm === 'pre') {
      dResidualAtt = dMid;
      dAttOut = scaleMatrix(dMid, branchScale);
    } else if (norm === 'post') {
      const dSummed = layerNormBackward(cache.att.summed, cache.att.ln.stats, dMid);
      dResidualAtt = dSummed;
      dAttOut = scaleMatrix(dSummed, branchScale);
    } else {
      dAttOut = scaleMatrix(dMid, branchScale);
    }
    const attBack = attentionBackward(cache.att.att.cache, weights, dAttOut);
    if (norm === 'post') {
      dx = add(dResidualAtt, add(attBack.dQuery, attBack.dSource));
    } else {
      const dLnIn = layerNormBackward(cache.att.preNorm, cache.att.ln.stats, add(attBack.dQuery, attBack.dSource));
      dx = norm === 'pre' ? add(dResidualAtt, dLnIn) : dLnIn;
    }
    layerGradNorms[layer] = gradNormOf({ ...attBack.grads, ...mlpBack.grads });
  }
  return {
    loss, output, streamRms, updateRatios,
    inputGradient: dx,
    inputGradRms: rms(dx),
    layerGradNorms,
  };
}


// --- Exact accounting for the original encoder-decoder model ---
export function originalTransformer({ dModel, dFF, heads, layers = 6, vocab = 37000, reportedMillions }) {
  const d = dModel;
  const attentionMatrix = 4 * d * d;
  const attentionBias = 4 * d;
  const mlpMatrix = 2 * d * dFF;
  const mlpBias = dFF + d;
  const encoderLayer = attentionMatrix + attentionBias + mlpMatrix + mlpBias + 4 * d; // 2 LN
  const decoderLayer = 2 * (attentionMatrix + attentionBias) + mlpMatrix + mlpBias + 6 * d; // 3 LN
  const embedding = vocab * d; // shared source/target/output
  const total = embedding + layers * encoderLayer + layers * decoderLayer;
  return {
    dModel, dFF, heads, headDim: d / heads, layers, vocab,
    attentionMatrix, mlpMatrix,
    mlpShareEncoder: mlpMatrix / (attentionMatrix + mlpMatrix),
    mlpShareDecoder: mlpMatrix / (2 * attentionMatrix + mlpMatrix),
    encoderLayer, decoderLayer, embedding,
    encoderTotal: layers * encoderLayer,
    decoderTotal: layers * decoderLayer,
    total,
    reported: reportedMillions * 1e6,
    gapShare: total / (reportedMillions * 1e6) - 1,
  };
}

export const ORIGINAL_BASE = { dModel: 512, dFF: 2048, heads: 8, reportedMillions: 65 };
export const ORIGINAL_BIG = { dModel: 1024, dFF: 4096, heads: 16, reportedMillions: 213 };

// MACs for one encoder layer / decoder layer, dFF = 4d.
export function layerMacs({ dModel = 512, sourceLen = 128, targetLen = 128 } = {}) {
  const d = dModel; const s = sourceLen; const t = targetLen;
  const encoderLinear = 12 * s * d * d;
  const encoderCore = 2 * s * s * d;
  const decoderLinear = (14 * t + 2 * s) * d * d; // self 4t, cross Q/out 2t, cross K/V 2s, mlp 8t
  const decoderCore = 2 * t * t * d + 2 * t * s * d;
  return {
    encoderLinear, encoderCore,
    encoderCoreShare: encoderCore / (encoderLinear + encoderCore),
    decoderLinear, decoderCore,
    decoderCoreShare: decoderCore / (decoderLinear + decoderCore),
    crossoverLen: 6 * d, // encoder core = linear when T = 6d
    crossPairs: t * s,
    causalPairs: (t * (t + 1)) / 2,
  };
}

// Cross-attention toy: Q from target, K/V from source, no position signal.
export function crossAttentionToy({ seed = 777, width = 16, heads = 4, sourceLen = 6, targetLen = 4 } = {}) {
  const random = createRandom(seed);
  const xavier = Math.sqrt(2 / (2 * width));
  const weights = {
    wq: randomMatrix(random, width, width, xavier),
    wk: randomMatrix(random, width, width, xavier),
    wv: randomMatrix(random, width, width, xavier),
    wo: randomMatrix(random, width, width, xavier),
  };
  const source = randomMatrix(random, sourceLen, width, 1);
  const target = randomMatrix(random, targetLen, width, 1);
  const base = attentionForward(target, source, weights, heads, false).out;
  const permutedSource = [...source].reverse();
  const permuted = attentionForward(target, permutedSource, weights, heads, false).out;
  const changedSource = source.map((row, i) => (i === 0 ? row.map((v) => v + 1) : row));
  const changed = attentionForward(target, changedSource, weights, heads, false).out;
  const maxDiff = (a, b) => Math.max(...a.flatMap((row, i) => row.map((v, j) => Math.abs(v - b[i][j]))));
  // Future-target invariance needs causal self-attention; check with self-attention.
  const selfBase = attentionForward(target, target, weights, heads, true).out;
  const futureChanged = target.map((row, i) => (i === targetLen - 1 ? row.map((v) => v + 5) : row));
  const selfChanged = attentionForward(futureChanged, futureChanged, weights, heads, true).out;
  const earlyDiff = Math.max(...selfBase.slice(0, -1).flatMap((row, i) => row.map((v, j) => Math.abs(v - selfChanged[i][j]))));
  return {
    pairs: targetLen * sourceLen,
    permutationDiff: maxDiff(base, permuted),
    sourceChangeDiff: maxDiff(base, changed),
    futureTargetEarlyDiff: earlyDiff,
  };
}

export function planTransformer({
  depth = 24, norm = 'pre', branchScale = 1, seqLen = 128, seed = 20261225,
} = {}) {
  const stack = createToyStack({ depth, seed, width: 24, heads: 4, seq: 6 });
  const run = (n, scale) => {
    const result = stackLossAndGradient(stack, { norm: n, branchScale: scale });
    return {
      norm: n,
      branchScale: scale,
      streamRms: result.streamRms,
      finalRms: result.streamRms.at(-1),
      growth: result.streamRms.at(-1) / result.streamRms[0],
      cosineToInput: cosine(stack.input, result.output),
      meanUpdateRatio: result.updateRatios.reduce((a, b) => a + b, 0) / result.updateRatios.length,
      lastUpdateRatio: result.updateRatios.at(-1),
      inputGradRms: result.inputGradRms,
      firstLayerGrad: result.layerGradNorms[0],
      lastLayerGrad: result.layerGradNorms.at(-1),
      gradRatio: result.layerGradNorms[0] / result.layerGradNorms.at(-1),
    };
  };
  const variants = ['pre', 'post', 'none'].map((n) => run(n, branchScale));
  const scaled = run('pre', 1 / Math.sqrt(2 * depth));
  const depthSweep = [1, 2, 4, 8, 16, 24, 48].map((d) => {
    const s = createToyStack({ depth: d, seed, width: 24, heads: 4, seq: 6 });
    const r = stackLossAndGradient(s, { norm, branchScale });
    return {
      depth: d,
      finalRms: r.streamRms.at(-1),
      growth: r.streamRms.at(-1) / r.streamRms[0],
      gradRatio: r.layerGradNorms[0] / r.layerGradNorms.at(-1),
      cosineToInput: cosine(s.input, r.output),
    };
  });
  return {
    depth, norm, branchScale,
    selected: variants.find((v) => v.norm === norm),
    variants,
    scaled,
    depthSweep,
    base: originalTransformer(ORIGINAL_BASE),
    big: originalTransformer(ORIGINAL_BIG),
    macs: layerMacs({ dModel: 512, sourceLen: seqLen, targetLen: seqLen }),
    macsLong: layerMacs({ dModel: 512, sourceLen: 4096, targetLen: 4096 }),
    cross: crossAttentionToy({}),
  };
}

