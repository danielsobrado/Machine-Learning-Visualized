/*
 * Multi-head latent attention (DeepSeek-V2, arXiv:2405.04434) as an
 * exact seeded toy plus config accounting.
 *
 * The toy has real matrices: a down-projection W_DKV compresses each
 * hidden state to a latent c, per-head up-projections W_UK / W_UV
 * rebuild content keys and values, and a shared decoupled RoPE key
 * carries position. Two inference paths are computed on identical
 * weights and inputs:
 *   explicit  - rebuild every head's K and V from the cached latent
 *   absorbed  - fold W_UK into the query and W_UV into the output
 *               projection, attending to the latent directly
 * They must agree to machine precision; that identity is the lesson.
 * Putting RoPE on the content keys instead breaks it, and the size
 * of that breakage is measured too.
 *
 * Cache and compute accounting uses the published DeepSeek-V2/V3
 * dimensions. The rank-bottleneck panel uses a planted singular
 * spectrum, labelled as such: it shows what a latent of width c can
 * and cannot represent, not what a trained model achieves.
 */

export function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const vec = (n, rng, scale = 1) => Array.from({ length: n }, () => gauss(rng) * scale);
const mat = (rows, cols, rng) => {
  const scale = 1 / Math.sqrt(cols);
  return Array.from({ length: rows }, () => vec(cols, rng, scale));
};
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const matVec = (m, x) => m.map((row) => dot(row, x));
const transposeVec = (m, y) => m[0].map((_, j) => m.reduce((sum, row, i) => sum + row[j] * y[i], 0));

export const TOY = { d: 32, heads: 8, headDim: 8, latent: 16, ropeDim: 4, tokens: 24 };

export function makeToy({ seed = 7, latent = TOY.latent, tokens = TOY.tokens } = {}) {
  const { d, heads, headDim, ropeDim } = TOY;
  const rng = createRng(seed);
  return {
    d, heads, headDim, ropeDim, latent, tokens,
    hidden: Array.from({ length: tokens }, () => vec(d, rng)),
    wDkv: mat(latent, d, rng),
    wUk: Array.from({ length: heads }, () => mat(headDim, latent, rng)),
    wUv: Array.from({ length: heads }, () => mat(headDim, latent, rng)),
    wQ: Array.from({ length: heads }, () => mat(headDim, d, rng)),
    wQr: Array.from({ length: heads }, () => mat(ropeDim, d, rng)),
    wKr: mat(ropeDim, d, rng),
    wO: mat(d, heads * headDim, rng),
  };
}

export function ropeRotate(x, position, base = 10000) {
  const out = [...x];
  for (let i = 0; i + 1 < x.length; i += 2) {
    const angle = position * base ** (-i / x.length);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    out[i] = x[i] * cos - x[i + 1] * sin;
    out[i + 1] = x[i] * sin + x[i + 1] * cos;
  }
  return out;
}

const softmax = (scores) => {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
};

/*
 * One decode step at queryPos attending to tokens 0..queryPos.
 * Returns per-head weights, the output vector, and the cache the
 * step reads. `path` is 'explicit' or 'absorbed'.
 */
export function decodeStep(toy, queryPos, path) {
  const { heads, headDim, ropeDim } = toy;
  const scale = 1 / Math.sqrt(headDim + ropeDim);
  const latents = toy.hidden.slice(0, queryPos + 1).map((h) => matVec(toy.wDkv, h));
  const ropeKeys = toy.hidden.slice(0, queryPos + 1)
    .map((h, pos) => ropeRotate(matVec(toy.wKr, h), pos));
  const hq = toy.hidden[queryPos];
  const headOutputs = [];
  const allWeights = [];

  for (let head = 0; head < heads; head += 1) {
    const qContent = matVec(toy.wQ[head], hq);
    const qRope = ropeRotate(matVec(toy.wQr[head], hq), queryPos);
    const scores = latents.map((c, pos) => {
      const content = path === 'explicit'
        ? dot(qContent, matVec(toy.wUk[head], c))
        : dot(transposeVec(toy.wUk[head], qContent), c);
      return (content + dot(qRope, ropeKeys[pos])) * scale;
    });
    const weights = softmax(scores);
    allWeights.push(weights);
    if (path === 'explicit') {
      const out = new Array(headDim).fill(0);
      weights.forEach((w, pos) => {
        const v = matVec(toy.wUv[head], latents[pos]);
        v.forEach((x, i) => { out[i] += w * x; });
      });
      headOutputs.push(out);
    } else {
      // Mix in latent space; W_UV is applied once, after the sum.
      const mixed = new Array(toy.latent).fill(0);
      weights.forEach((w, pos) => {
        latents[pos].forEach((x, i) => { mixed[i] += w * x; });
      });
      headOutputs.push(matVec(toy.wUv[head], mixed));
    }
  }
  const concat = headOutputs.flat();
  return { weights: allWeights, output: matVec(toy.wO, concat), latents, ropeKeys };
}

export function absorptionCheck(toy, queryPos = toy.tokens - 1) {
  const explicit = decodeStep(toy, queryPos, 'explicit');
  const absorbed = decodeStep(toy, queryPos, 'absorbed');
  let maxWeightDiff = 0;
  explicit.weights.forEach((row, head) => {
    row.forEach((w, pos) => {
      maxWeightDiff = Math.max(maxWeightDiff, Math.abs(w - absorbed.weights[head][pos]));
    });
  });
  const maxOutputDiff = Math.max(
    ...explicit.output.map((x, i) => Math.abs(x - absorbed.output[i])),
  );
  return { maxWeightDiff, maxOutputDiff, weights: explicit.weights };
}

/*
 * What goes wrong if RoPE rotates the content keys: the true score
 * is q . R_s W_UK c, and the absorbed form would need
 * (W_UK^T R_s^T q) . c, a different absorbed query for every source
 * position s. Ignoring the rotation (absorbing as if it were not
 * there) gives the measured error below.
 */
export function ropeOnContentError(toy, queryPos = toy.tokens - 1) {
  const { heads, headDim } = toy;
  const latents = toy.hidden.slice(0, queryPos + 1).map((h) => matVec(toy.wDkv, h));
  let maxError = 0;
  let sumError = 0;
  let count = 0;
  for (let head = 0; head < heads; head += 1) {
    const q = matVec(toy.wQ[head], toy.hidden[queryPos]);
    const qAbsorbed = transposeVec(toy.wUk[head], q);
    latents.forEach((c, pos) => {
      const key = matVec(toy.wUk[head], c);
      // RoPE pairs within the head; pad the toy headDim rotation.
      const rotated = ropeRotate(key, pos, 100);
      const truth = dot(q, rotated) / Math.sqrt(headDim);
      const naive = dot(qAbsorbed, c) / Math.sqrt(headDim);
      const err = Math.abs(truth - naive);
      maxError = Math.max(maxError, err);
      sumError += err;
      count += 1;
    });
  }
  return { maxError, meanError: sumError / count };
}

/* ---- Cache accounting ------------------------------------------- */

export const DEEPSEEK = {
  v2: {
    label: 'DeepSeek-V2', layers: 60, heads: 128, headDim: 128,
    latent: 512, ropeDim: 64, queryLatent: 1536, hidden: 5120,
  },
  v3: {
    label: 'DeepSeek-V3', layers: 61, heads: 128, headDim: 128,
    latent: 512, ropeDim: 64, queryLatent: 1536, hidden: 7168,
  },
};

export function cachePerToken({ heads, headDim, latent, ropeDim, kvHeads = 8 }) {
  return {
    mha: 2 * heads * headDim,
    gqa: 2 * kvHeads * headDim,
    mqa: 2 * headDim,
    mla: latent + ropeDim,
  };
}

export function cacheAccounting(config, { context = 131072, bytes = 2, kvHeads = 8 } = {}) {
  const perToken = cachePerToken({ ...config, kvHeads });
  const total = (elements) => elements * config.layers * context * bytes;
  return {
    perToken,
    totalBytes: {
      mha: total(perToken.mha), gqa: total(perToken.gqa),
      mqa: total(perToken.mqa), mla: total(perToken.mla),
    },
    mlaVsMha: perToken.mla / perToken.mha,
    // The GQA group count with the same cache as this MLA.
    equivalentGqaHeads: perToken.mla / (2 * config.headDim),
  };
}

/* ---- Compute accounting ----------------------------------------- */

/*
 * MACs for one decode step in one layer, attention core only
 * (scores + mixing), context = cached tokens. MHA dots over
 * headDim; absorbed MLA dots over latent + ropeDim for scores and
 * latent for mixing, so its attention core is more arithmetic per
 * cached token. The saving is bytes read, not FLOPs.
 */
export function decodeCoreMacs({ heads, headDim, latent, ropeDim }, context) {
  return {
    mha: 2 * heads * context * headDim,
    mlaAbsorbed: heads * context * (2 * latent + ropeDim),
    // Rebuilding every K and V from the latent each step.
    mlaMaterialized: 2 * context * heads * headDim * latent
      + 2 * heads * context * headDim,
    // One-time per token: absorb W_UK into each head's query.
    queryAbsorption: heads * headDim * latent,
  };
}

export function prefillMacs(config, tokens) {
  const { hidden, heads, headDim, latent } = config;
  return {
    // K and V projections for all tokens.
    mhaProjections: 2 * tokens * hidden * heads * headDim,
    // Down-projection plus explicit up-projections (training path).
    mlaProjections: tokens * hidden * latent
      + 2 * tokens * latent * heads * headDim,
    mhaCore: 2 * heads * tokens * tokens * headDim,
    mlaAbsorbedCore: heads * tokens * tokens * (2 * latent + config.ropeDim),
  };
}

/* Query compression: training activation memory, not cache. */
export function queryCompression({ hidden, heads, headDim, ropeDim, queryLatent }) {
  const queryWidth = heads * (headDim + ropeDim);
  return {
    fullParams: hidden * queryWidth,
    lowRankParams: hidden * queryLatent + queryLatent * queryWidth,
    fullActivation: queryWidth,
    lowRankActivation: queryLatent,
  };
}

/* ---- Rank bottleneck (planted spectrum) -------------------------- */

function orthonormal(rows, cols, rng) {
  const columns = [];
  for (let c = 0; c < cols; c += 1) {
    let v = vec(rows, rng);
    for (const q of columns) {
      const proj = dot(v, q);
      v = v.map((x, i) => x - proj * q[i]);
    }
    const norm = Math.hypot(...v);
    columns.push(v.map((x) => x / norm));
  }
  return columns;
}

/*
 * A target key matrix (tokens x heads*headDim) with a planted
 * decaying singular spectrum. Best rank-c approximation error is
 * exact from the spectrum (Eckart-Young). The GQA comparison
 * replaces each group's head keys by their mean, the best shared
 * key in least squares, on the same target.
 */
export function rankBottleneck({ seed = 11, tokens = 64, heads = 8, headDim = 8, decay = 0.82 } = {}) {
  const width = heads * headDim;
  const rank = Math.min(tokens, width);
  const rng = createRng(seed);
  const u = orthonormal(tokens, rank, rng);
  const v = orthonormal(width, rank, rng);
  const spectrum = Array.from({ length: rank }, (_, i) => decay ** i);
  const target = Array.from({ length: tokens }, (_, t) => Array.from(
    { length: width },
    (_, j) => spectrum.reduce((sum, s, i) => sum + s * u[i][t] * v[i][j], 0),
  ));
  const totalEnergy = spectrum.reduce((sum, s) => sum + s * s, 0);
  const mlaError = (latent) => Math.sqrt(
    spectrum.slice(latent).reduce((sum, s) => sum + s * s, 0) / totalEnergy,
  );
  const gqaError = (kvHeads) => {
    const group = heads / kvHeads;
    let errorEnergy = 0;
    let targetEnergy = 0;
    for (let t = 0; t < tokens; t += 1) {
      for (let g = 0; g < kvHeads; g += 1) {
        for (let j = 0; j < headDim; j += 1) {
          const entries = Array.from(
            { length: group },
            (_, k) => target[t][(g * group + k) * headDim + j],
          );
          const mean = entries.reduce((a, b) => a + b, 0) / group;
          entries.forEach((x) => {
            errorEnergy += (x - mean) ** 2;
            targetEnergy += x * x;
          });
        }
      }
    }
    return Math.sqrt(errorEnergy / targetEnergy);
  };
  return { spectrum, mlaError, gqaError, width };
}

/* ---- Showpiece plan ---------------------------------------------- */

export function planLatentBottleneck({ latent = 16, tokens = 24, seed = 7 } = {}) {
  const toy = makeToy({ seed, latent, tokens });
  const check = absorptionCheck(toy, tokens - 1);
  const { latents, ropeKeys } = decodeStep(toy, tokens - 1, 'absorbed');
  const meanWeight = latents.map((_, pos) => (
    check.weights.reduce((sum, row) => sum + row[pos], 0) / toy.heads
  ));
  const cache = cachePerToken({
    heads: toy.heads, headDim: toy.headDim, latent, ropeDim: toy.ropeDim,
  });
  return {
    toy,
    latents,
    ropeKeys,
    meanWeight,
    maxWeightDiff: check.maxWeightDiff,
    maxOutputDiff: check.maxOutputDiff,
    cache,
    // Per-head latent column norms: how strongly each head reads
    // each latent dimension through W_UK.
    headLatentNorms: toy.wUk.map((w) => Array.from(
      { length: latent },
      (_, j) => Math.hypot(...w.map((row) => row[j])),
    )),
  };
}
