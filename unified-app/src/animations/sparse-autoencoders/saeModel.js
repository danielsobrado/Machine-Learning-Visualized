// Sparse autoencoders on a planted superposition toy.
//
// Toy, honestly disclosed: activations are built from 18 planted unit
// feature directions in only 6 dimensions, so features live in
// superposition (3x more features than dimensions, max pairwise
// |cos| capped at 0.6 by seeded rejection sampling). Each sample
// activates each feature independently with probability 0.1 at a
// magnitude uniform in [0.5, 1.5], so the true code is sparse
// (mean L0 about 1.8) and known exactly. That ground truth is used
// ONLY for evaluation (recovery cosines, matched activation
// correlation, oracle-code baselines, all labelled as such); the
// SAE trains on activations x alone and never sees the planted
// directions or codes.
//
// The model is a real small SAE: f = ReLU(W_enc (x - b_dec) + b_enc),
// optionally TopK-masked, x_hat = W_dec f + b_dec with unit-norm
// decoder columns (renormalised after every step, as in practice).
// Loss per sample is ||x - x_hat||^2 + lambda * sum(f) for the L1
// variant (note the convention: squared error summed over dims, so
// lambda is the shrinkage scale directly), or plain squared error
// under a TopK mask. Trained by Adam on minibatches with
// hand-derived backprop; the sparse-active structure (only latents
// that fire carry gradient) is exploited for speed, not approximated.
// Every comparison shares the training set, the batch order seed,
// the initialisation seed (width variants share their first latents'
// initial directions) and the step budget.

export const TOY = Object.freeze({
  dims: 6,
  features: 18,
  activeProb: 0.1,
  magLo: 0.5,
  magHi: 1.5,
  maxCoherence: 0.6,
  width: 36,
  steps: 800,
  batch: 128,
  learningRate: 0.005,
  encoderInitScale: 0.5,
  featureSeed: 7,
  trainSeed: 11,
  evalSeed: 99,
  initSeed: 5,
  batchSeed: 23,
  trainCount: 8192,
  evalCount: 4096,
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

const norm = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));

// Planted feature directions: seeded random unit vectors in R^dims,
// rejection-sampled so no pair is closer than maxCoherence in |cos|.
// Without the cap, near-duplicate planted features would make
// "recovery" ambiguous no matter what the SAE does.
export function plantedFeatures(seed = TOY.featureSeed) {
  const { dims, features, maxCoherence } = TOY;
  const random = createRandom(seed);
  const dirs = [];
  let guard = 0;
  while (dirs.length < features) {
    guard += 1;
    if (guard > 100000) throw new Error('plantedFeatures: rejection sampling did not converge');
    const v = Array.from({ length: dims }, () => gaussian(random));
    const n = norm(v);
    if (!(n > 0)) throw new Error('plantedFeatures: zero direction drawn');
    const unit = v.map((x) => x / n);
    const ok = dirs.every((f) => Math.abs(f.reduce((s, x, i) => s + x * unit[i], 0)) < maxCoherence);
    if (ok) dirs.push(unit);
  }
  return dirs;
}

export function coherenceStats(dirs) {
  let max = 0; let sum = 0; let count = 0;
  for (let i = 0; i < dirs.length; i += 1) {
    for (let j = i + 1; j < dirs.length; j += 1) {
      const c = Math.abs(dirs[i].reduce((s, x, k) => s + x * dirs[j][k], 0));
      if (c > max) max = c;
      sum += c; count += 1;
    }
  }
  if (count === 0) throw new Error('coherenceStats: need at least two directions');
  return { max, mean: sum / count };
}

// Samples x = sum_i a_i * feat_i with sparse a. Returns flat arrays:
// x is count x dims, a is count x features (ground truth, eval only).
export function generateData(dirs, count, seed) {
  const { dims, features, activeProb, magLo, magHi } = TOY;
  const random = createRandom(seed);
  const x = new Float64Array(count * dims);
  const a = new Float64Array(count * features);
  for (let n = 0; n < count; n += 1) {
    for (let i = 0; i < features; i += 1) {
      if (random() < activeProb) {
        const mag = magLo + random() * (magHi - magLo);
        a[n * features + i] = mag;
        for (let k = 0; k < dims; k += 1) x[n * dims + k] += mag * dirs[i][k];
      }
    }
  }
  return { x, a, count };
}

let cachedData = null;
export function toyData() {
  if (cachedData) return cachedData;
  const dirs = plantedFeatures();
  const train = generateData(dirs, TOY.trainCount, TOY.trainSeed);
  const evaluation = generateData(dirs, TOY.evalCount, TOY.evalSeed);
  cachedData = { dirs, train, evaluation };
  return cachedData;
}

// SAE parameters. Decoder columns are generated latent by latent so a
// narrower SAE's initial dictionary is a prefix of a wider one's:
// width comparisons share initialisation, not just a seed label.
export function initSae(width = TOY.width, seed = TOY.initSeed) {
  const { dims, encoderInitScale } = TOY;
  const random = createRandom(seed);
  const wDec = new Float64Array(width * dims); // column j at [j*dims ..]
  const wEnc = new Float64Array(width * dims); // row j at [j*dims ..]
  for (let j = 0; j < width; j += 1) {
    const v = Array.from({ length: dims }, () => gaussian(random));
    const n = norm(v);
    if (!(n > 0)) throw new Error('initSae: zero decoder direction drawn');
    for (let k = 0; k < dims; k += 1) {
      wDec[j * dims + k] = v[k] / n;
      wEnc[j * dims + k] = (v[k] / n) * encoderInitScale;
    }
  }
  return {
    width,
    wEnc,
    bEnc: new Float64Array(width),
    wDec,
    bDec: new Float64Array(dims), // set from training mean in trainSae
  };
}

// Encode one activation. Returns the sparse code as parallel arrays
// of latent indices and values (only firing latents, after TopK).
export function encode(sae, x, offset, topK = null) {
  const { dims } = TOY;
  const pre = new Float64Array(sae.width);
  for (let j = 0; j < sae.width; j += 1) {
    let s = sae.bEnc[j];
    for (let k = 0; k < dims; k += 1) s += sae.wEnc[j * dims + k] * (x[offset + k] - sae.bDec[k]);
    pre[j] = s > 0 ? s : 0;
  }
  let indices = [];
  for (let j = 0; j < sae.width; j += 1) if (pre[j] > 0) indices.push(j);
  if (topK !== null) {
    if (!Number.isInteger(topK) || topK < 1 || topK > sae.width) {
      throw new Error(`encode: topK must be an integer in [1, width], got ${topK}`);
    }
    indices.sort((p, q) => pre[q] - pre[p]);
    indices = indices.slice(0, topK);
  }
  return { indices, values: indices.map((j) => pre[j]), pre };
}

export function decode(sae, code) {
  const { dims } = TOY;
  const out = Array.from(sae.bDec);
  code.indices.forEach((j, t) => {
    for (let k = 0; k < dims; k += 1) out[k] += code.values[t] * sae.wDec[j * dims + k];
  });
  return out;
}

// Soft-threshold identity behind L1 shrinkage: for a unit decoder
// direction, minimising (a - f)^2 + lambda f over f >= 0 gives
// f = max(a - lambda/2, 0). Exported for the lesson and its tests.
export function l1ShrunkActivation(a, lambda) {
  if (!(lambda >= 0)) throw new Error(`l1ShrunkActivation: lambda must be >= 0, got ${lambda}`);
  return Math.max(a - lambda / 2, 0);
}

// Train one SAE. Exactly one of lambda (L1) or topK must be given;
// lambda = 0 is the dense autoencoder control.
export function trainSae({ width = TOY.width, lambda = null, topK = null } = {}) {
  if ((lambda === null) === (topK === null)) {
    throw new Error('trainSae: give exactly one of lambda or topK');
  }
  if (lambda !== null && !(lambda >= 0)) throw new Error(`trainSae: lambda must be >= 0, got ${lambda}`);
  const { dims, steps, batch, learningRate } = TOY;
  const { train } = toyData();
  const sae = initSae(width);
  // Decoder bias starts at the training mean (standard practice);
  // computed from x alone, no ground truth involved.
  for (let n = 0; n < train.count; n += 1) {
    for (let k = 0; k < dims; k += 1) sae.bDec[k] += train.x[n * dims + k] / train.count;
  }
  const initialDec = Float64Array.from(sae.wDec);

  const params = [sae.wEnc, sae.bEnc, sae.wDec];
  const m = params.map((p) => new Float64Array(p.length));
  const v = params.map((p) => new Float64Array(p.length));
  const grads = params.map((p) => new Float64Array(p.length));
  const { wEnc, bEnc, wDec, bDec } = sae;
  const batchRandom = createRandom(TOY.batchSeed);
  const err = new Float64Array(dims);
  const centred = new Float64Array(dims);
  const pre = new Float64Array(width);
  const active = new Int32Array(width);

  for (let step = 1; step <= steps; step += 1) {
    grads.forEach((g) => g.fill(0));
    for (let b = 0; b < batch; b += 1) {
      const n = Math.floor(batchRandom() * train.count);
      const offset = n * dims;
      for (let k = 0; k < dims; k += 1) centred[k] = train.x[offset + k] - bDec[k];
      // Encode inline with preallocated buffers (this loop is the
      // page-load hot path; encode() above is the readable version
      // and the tests pin the two to the same result via training).
      let activeCount = 0;
      for (let j = 0; j < width; j += 1) {
        let sum = bEnc[j];
        const base = j * dims;
        for (let k = 0; k < dims; k += 1) sum += wEnc[base + k] * centred[k];
        pre[j] = sum > 0 ? sum : 0;
        if (pre[j] > 0) { active[activeCount] = j; activeCount += 1; }
      }
      if (topK !== null && activeCount > topK) {
        // Keep the topK largest by repeated selection (topK <= 4 here).
        for (let t = 0; t < topK; t += 1) {
          let bestAt = t;
          for (let u = t + 1; u < activeCount; u += 1) {
            if (pre[active[u]] > pre[active[bestAt]]) bestAt = u;
          }
          const tmp = active[t]; active[t] = active[bestAt]; active[bestAt] = tmp;
        }
        activeCount = topK;
      }
      for (let k = 0; k < dims; k += 1) err[k] = -centred[k];
      for (let t = 0; t < activeCount; t += 1) {
        const j = active[t]; const base = j * dims;
        for (let k = 0; k < dims; k += 1) err[k] += pre[j] * wDec[base + k];
      }
      // Gradients of (1/batch) * [||err||^2 + lambda * sum f].
      // Only firing latents carry gradient; a latent that never
      // fires (dead, or never in the TopK) receives exactly zero
      // gradient and cannot revive under this training rule.
      for (let t = 0; t < activeCount; t += 1) {
        const j = active[t]; const base = j * dims;
        let gf = lambda === null ? 0 : lambda / batch;
        for (let k = 0; k < dims; k += 1) {
          gf += (2 * err[k] * wDec[base + k]) / batch;
          grads[2][base + k] += (2 * err[k] * pre[j]) / batch;
        }
        grads[1][j] += gf;
        for (let k = 0; k < dims; k += 1) grads[0][base + k] += gf * centred[k];
      }
    }
    // Adam update.
    const bc1 = 1 - 0.9 ** step;
    const bc2 = 1 - 0.999 ** step;
    params.forEach((p, pi) => {
      for (let i = 0; i < p.length; i += 1) {
        m[pi][i] = 0.9 * m[pi][i] + 0.1 * grads[pi][i];
        v[pi][i] = 0.999 * v[pi][i] + 0.001 * grads[pi][i] * grads[pi][i];
        const mh = m[pi][i] / bc1;
        const vh = v[pi][i] / bc2;
        p[i] -= (learningRate * mh) / (Math.sqrt(vh) + 1e-8);
      }
    });
    // Unit-norm decoder columns, renormalised after every step so
    // the L1 penalty cannot be dodged by shrinking f and inflating
    // the decoder (the classic scale degeneracy).
    for (let j = 0; j < width; j += 1) {
      let s = 0;
      for (let k = 0; k < dims; k += 1) s += sae.wDec[j * dims + k] ** 2;
      const nrm = Math.sqrt(s);
      if (!(nrm > 0)) throw new Error('trainSae: decoder column collapsed to zero');
      for (let k = 0; k < dims; k += 1) sae.wDec[j * dims + k] /= nrm;
    }
  }
  return { sae, initialDec, config: { width, lambda, topK } };
}

// Evaluation against planted ground truth (evaluation only; nothing
// here feeds training). Dead = never fires on the eval set.
export function evaluateSae(trained) {
  const { sae, config } = trained;
  const { dims, features } = TOY;
  const { dirs, evaluation } = toyData();
  const { x, a, count } = evaluation;

  // Decoder-to-true cosine table, width x features.
  const cos = [];
  for (let j = 0; j < sae.width; j += 1) {
    const row = [];
    for (let i = 0; i < features; i += 1) {
      let s = 0;
      for (let k = 0; k < dims; k += 1) s += sae.wDec[j * dims + k] * dirs[i][k];
      row.push(s);
    }
    cos.push(row);
  }

  let mse = 0; let l0 = 0;
  const fired = new Float64Array(sae.width);
  const codes = [];
  // Mean predictor variance (FVU denominator), from eval x alone.
  const mean = new Float64Array(dims);
  for (let n = 0; n < count; n += 1) for (let k = 0; k < dims; k += 1) mean[k] += x[n * dims + k] / count;
  let variance = 0;
  for (let n = 0; n < count; n += 1) {
    for (let k = 0; k < dims; k += 1) variance += (x[n * dims + k] - mean[k]) ** 2 / count;
  }
  if (!(variance > 0)) throw new Error('evaluateSae: eval variance is zero, FVU undefined');

  for (let n = 0; n < count; n += 1) {
    const code = encode(sae, x, n * dims, config.topK);
    codes.push(code);
    l0 += code.indices.length / count;
    code.indices.forEach((j) => { fired[j] += 1; });
    const xHat = decode(sae, code);
    for (let k = 0; k < dims; k += 1) mse += (xHat[k] - x[n * dims + k]) ** 2 / count;
  }
  const dead = fired.filter((c) => c === 0).length;

  // Recovery: best signed cosine per planted feature (sign matters:
  // codes and magnitudes are non-negative, so an anti-aligned latent
  // cannot stand in for a feature).
  const bestCos = []; const bestLatent = []; const splitCounts = [];
  for (let i = 0; i < features; i += 1) {
    let best = -Infinity; let arg = -1; let splits = 0;
    for (let j = 0; j < sae.width; j += 1) {
      if (cos[j][i] > best) { best = cos[j][i]; arg = j; }
      if (cos[j][i] > 0.7) splits += 1;
    }
    bestCos.push(best); bestLatent.push(arg); splitCounts.push(splits);
  }
  const sharedBest = features - new Set(bestLatent).size;
  const pureLatents = cos.filter((row) => Math.max(...row) > 0.9).length;
  // Absorption proxy: per alive latent, the second-highest true
  // cosine. A latent standing in for two features scores high here.
  const secondBest = cos
    .filter((_, j) => fired[j] > 0)
    .map((row) => [...row].sort((p, q) => q - p)[1]);
  if (secondBest.length === 0) throw new Error('evaluateSae: no alive latents, absorption undefined');

  // Matched activation quality per planted feature: correlation of
  // the best latent's activation with the true magnitude, and the
  // projected-magnitude slope sum_j f_j cos(dec_j, feat_i) vs a_i
  // (slope below 1 is shrinkage / splitting loss).
  const correlations = []; const slopes = [];
  for (let i = 0; i < features; i += 1) {
    const j = bestLatent[i];
    let ma = 0; let mf = 0;
    const fVals = new Float64Array(count);
    codes.forEach((code, n) => {
      const t = code.indices.indexOf(j);
      fVals[n] = t === -1 ? 0 : code.values[t];
    });
    for (let n = 0; n < count; n += 1) { ma += a[n * features + i] / count; mf += fVals[n] / count; }
    let cov = 0; let va = 0; let vf = 0;
    for (let n = 0; n < count; n += 1) {
      cov += (a[n * features + i] - ma) * (fVals[n] - mf);
      va += (a[n * features + i] - ma) ** 2;
      vf += (fVals[n] - mf) ** 2;
    }
    // A best-matching latent that never fires has constant (zero)
    // activation: its correlation is genuinely undefined. Report
    // null and count it, never a plausible-looking zero.
    correlations.push(va > 0 && vf > 0 ? cov / Math.sqrt(va * vf) : null);
    let num = 0; let den = 0;
    codes.forEach((code, n) => {
      let projected = 0;
      code.indices.forEach((jj, t) => { projected += code.values[t] * cos[jj][i]; });
      num += a[n * features + i] * projected;
      den += a[n * features + i] ** 2;
    });
    if (!(den > 0)) throw new Error(`evaluateSae: feature ${i} never active in eval set`);
    slopes.push(num / den);
  }

  const meanOf = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
  return {
    ...config,
    mse,
    fvu: mse / variance,
    l0,
    dead,
    deadShare: dead / sae.width,
    recoveryMean: meanOf(bestCos),
    recoveryMin: Math.min(...bestCos),
    recovered90: bestCos.filter((c) => c > 0.9).length,
    splitMean: meanOf(splitCounts),
    splitMax: Math.max(...splitCounts),
    pureLatents,
    sharedBest,
    secondBestMean: meanOf(secondBest),
    correlationMean: correlations.every((c) => c === null)
      ? null
      : meanOf(correlations.filter((c) => c !== null)),
    correlationMin: correlations.every((c) => c === null)
      ? null
      : Math.min(...correlations.filter((c) => c !== null)),
    undefinedCorrelations: correlations.filter((c) => c === null).length,
    slopeMean: meanOf(slopes),
    bestCos,
    bestLatent,
    cos,
    fired: Array.from(fired),
  };
}

// Oracle baseline (evaluation only, labelled as such wherever shown):
// reconstruct from the TRUE code truncated to its k largest entries
// with the TRUE dictionary. No SAE encoder can see this; it prices
// how much FVU a perfect sparse code at that L0 would still leave.
export function oracleTopKFvu(k) {
  const { dims, features } = TOY;
  const { dirs, evaluation } = toyData();
  const { x, a, count } = evaluation;
  const mean = new Float64Array(dims);
  for (let n = 0; n < count; n += 1) for (let d = 0; d < dims; d += 1) mean[d] += x[n * dims + d] / count;
  let variance = 0; let mse = 0;
  for (let n = 0; n < count; n += 1) {
    for (let d = 0; d < dims; d += 1) variance += (x[n * dims + d] - mean[d]) ** 2 / count;
    const order = Array.from({ length: features }, (_, i) => i)
      .sort((p, q) => a[n * features + q] - a[n * features + p])
      .slice(0, k);
    const xHat = new Float64Array(dims);
    order.forEach((i) => {
      for (let d = 0; d < dims; d += 1) xHat[d] += a[n * features + i] * dirs[i][d];
    });
    for (let d = 0; d < dims; d += 1) mse += (xHat[d] - x[n * dims + d]) ** 2 / count;
  }
  if (!(variance > 0)) throw new Error('oracleTopKFvu: eval variance is zero');
  return mse / variance;
}

// Deterministic 2D projection for dictionary pictures: the top two
// principal components of the planted feature directions, by power
// iteration with deflation (seeded start, sign fixed by making the
// largest-|component| entry positive). Projected length is the share
// of a direction lying in that plane; the picture caption says so.
export function featurePlane(dirs) {
  const { dims } = TOY;
  const cov = Array.from({ length: dims }, () => new Float64Array(dims));
  dirs.forEach((f) => {
    for (let i = 0; i < dims; i += 1) {
      for (let j = 0; j < dims; j += 1) cov[i][j] += (f[i] * f[j]) / dirs.length;
    }
  });
  const topComponent = (matrix, seed) => {
    const random = createRandom(seed);
    let v = Array.from({ length: dims }, () => gaussian(random));
    for (let iter = 0; iter < 500; iter += 1) {
      const w = matrix.map((row) => row.reduce((s, x, k) => s + x * v[k], 0));
      const n = norm(w);
      if (!(n > 0)) throw new Error('featurePlane: power iteration collapsed');
      v = w.map((x) => x / n);
    }
    const pivot = v.reduce((bi, x, i) => (Math.abs(x) > Math.abs(v[bi]) ? i : bi), 0);
    if (v[pivot] < 0) v = v.map((x) => -x);
    return v;
  };
  const pc1 = topComponent(cov, 101);
  const lambda1 = pc1.reduce(
    (s, x, i) => s + x * cov[i].reduce((t, y, k) => t + y * pc1[k], 0), 0,
  );
  const deflated = cov.map((row, i) => row.map((x, j) => x - lambda1 * pc1[i] * pc1[j]));
  const pc2 = topComponent(deflated, 202);
  const project = (v) => [
    v.reduce((s, x, k) => s + x * pc1[k], 0),
    v.reduce((s, x, k) => s + x * pc2[k], 0),
  ];
  return { pc1, pc2, project };
}

let cachedLab = null;
export function buildSaeLab() {
  if (cachedLab) return cachedLab;
  const { dirs, evaluation } = toyData();
  const run = (cfg) => {
    const trained = trainSae(cfg);
    return { trained, metrics: evaluateSae(trained) };
  };
  const l1 = [0, 0.1, 0.3, 1].map((lambda) => run({ lambda }));
  const topK = [2, 3, 4].map((k) => run({ topK: k }));
  const widthTopK3 = [run({ width: 12, topK: 3 }), topK[1], run({ width: 72, topK: 3 })];
  const trueL0 = evaluation.a.reduce((s, v) => s + (v > 0 ? 1 : 0), 0) / evaluation.count;
  cachedLab = {
    dirs,
    coherence: coherenceStats(dirs),
    trueL0,
    l1,
    topK,
    widthTopK3,
    headline: topK[1], // TopK 3, width 36
    oracle: { k2: oracleTopKFvu(2), k3: oracleTopKFvu(3), k4: oracleTopKFvu(4) },
    plane: featurePlane(dirs),
  };
  return cachedLab;
}
