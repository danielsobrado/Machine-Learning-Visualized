/*
 * Multimodal LLM toy: a seeded synthetic scene with planted objects of
 * known size, exact patch-coverage arithmetic, and a labelled stand-in
 * reader. What is exact: patch/token counts, coverage dilution when an
 * object is smaller than a patch (or a pooled block), connector token
 * counts, detail-recall counting for a query bottleneck, parameter and
 * KV accounting, and the ridge-regression alignment toy. What is a
 * stand-in: the reader, which turns surviving evidence and a language
 * prior into an answer probability through a logistic. It is not a
 * trained vision-language model; it exists so resolution, compression
 * and prior conflict can be measured against planted ground truth.
 */

export function createRandom(seed = 20261224) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/* ------------------------------------------------------------------ */
/* Patch tokens, tiling, sequence cost                                 */
/* ------------------------------------------------------------------ */

export function patchTokens({ resolution = 336, patch = 14, tiles = 1, thumbnail = false } = {}) {
  const perTile = (resolution / patch) ** 2;
  return Math.round(perTile * tiles + (thumbnail ? perTile : 0));
}

export function sequenceCost({ visualTokens, textTokens = 128, layers = 32, kvHeads = 8, headDim = 128, bytesPerElement = 2 }) {
  const seq = visualTokens + textTokens;
  return {
    seq,
    attentionPairs: seq * seq,
    // KV cache for the visual tokens alone: 2 (K and V) per layer.
    visualKvBytes: 2 * layers * kvHeads * headDim * bytesPerElement * visualTokens,
    kvBytesPerToken: 2 * layers * kvHeads * headDim * bytesPerElement,
  };
}

/* ------------------------------------------------------------------ */
/* Exact patch coverage: an object of side `size` (fraction of image   */
/* width) placed at a random offset; the strongest patch signal is     */
/* the largest fraction of any one patch cell the object covers.       */
/* Pooling m x m patches into one token dilutes by the same arithmetic */
/* with a cell m times wider.                                          */
/* ------------------------------------------------------------------ */

export function maxCoverage(size, grid, rand) {
  const cell = 1 / grid;
  const x0 = rand() * (1 - size);
  const y0 = rand() * (1 - size);
  let best = 0;
  const i0 = Math.floor(x0 / cell);
  const i1 = Math.min(grid - 1, Math.floor((x0 + size) / cell));
  const j0 = Math.floor(y0 / cell);
  const j1 = Math.min(grid - 1, Math.floor((y0 + size) / cell));
  for (let i = i0; i <= i1; i += 1) {
    const ox = Math.max(0, Math.min(x0 + size, (i + 1) * cell) - Math.max(x0, i * cell));
    for (let j = j0; j <= j1; j += 1) {
      const oy = Math.max(0, Math.min(y0 + size, (j + 1) * cell) - Math.max(y0, j * cell));
      best = Math.max(best, (ox * oy) / (cell * cell));
    }
  }
  return best;
}

/*
 * Reader stand-in: evidence is the surviving coverage contrast.
 * P(answer matches the image) = sigmoid(gain * evidence - prior),
 * where prior > 0 means the language prior pushes toward a different,
 * more typical answer than the one planted. Averaged over seeded
 * placements, so rates are expected values, not sampled coin flips.
 */
export const READER = { gain: 7, bias: -1.6 };

export function answerRate({ size, grid, pool = 1, prior = 0, trials = 400, seed = 7 }) {
  const rand = createRandom(seed);
  const effectiveGrid = Math.max(1, Math.round(grid / pool));
  let total = 0;
  let coverage = 0;
  for (let t = 0; t < trials; t += 1) {
    const cov = maxCoverage(size, effectiveGrid, rand);
    coverage += cov;
    total += sigmoid(READER.gain * cov + READER.bias - prior);
  }
  return { rate: total / trials, meanCoverage: coverage / trials };
}

/* Object classes as fractions of image width. */
export const OBJECTS = [
  { id: 'large', label: 'Large object (1/3 of width)', size: 1 / 3 },
  { id: 'medium', label: 'Medium object (1/10)', size: 0.1 },
  { id: 'small', label: 'Small object (1/28)', size: 1 / 28 },
  { id: 'glyph', label: 'Text glyph stroke (1/90)', size: 1 / 90 },
];

/* ------------------------------------------------------------------ */
/* Connectors: what reaches the language model                         */
/* ------------------------------------------------------------------ */

export function connectorPlan({ grid = 24, connector = 'projector', queries = 32, pool = 2, details = 48 } = {}) {
  const patches = grid * grid;
  if (connector === 'projector') {
    return {
      id: connector, visualTokens: patches, inSequence: true,
      detailRecall: 1, spatialPool: 1,
      note: 'MLP projector: every patch token enters the sequence (LLaVA-style).',
    };
  }
  if (connector === 'pooling') {
    return {
      id: connector, visualTokens: Math.round(patches / (pool * pool)), inSequence: true,
      detailRecall: 1, spatialPool: pool,
      note: `${pool}x${pool} pooling before the projector: fewer tokens, small objects diluted ${pool * pool}x in area.`,
    };
  }
  if (connector === 'qformer') {
    return {
      id: connector, visualTokens: queries, inSequence: true,
      // Counting bound: Q learned queries can carry at most Q distinct
      // details into the sequence, however good the cross-attention is.
      detailRecall: Math.min(1, queries / details), spatialPool: 1,
      note: 'Q-Former / resampler: fixed query budget, sequence cost independent of resolution (BLIP-2, Flamingo-style).',
    };
  }
  // Cross-attention: visual tokens stay out of the text sequence; the
  // LLM cross-attends to resampler outputs in some layers.
  return {
    id: connector, visualTokens: queries, inSequence: false,
    detailRecall: Math.min(1, queries / details), spatialPool: 1,
    note: 'Cross-attention connector: text sequence unchanged, visual evidence injected per layer.',
  };
}

export function evaluateConnector({ grid = 24, connector = 'projector', queries = 32, pool = 2, prior = 0, details = 48 } = {}) {
  const plan = connectorPlan({ grid, connector, queries, pool, details });
  const byObject = {};
  for (const obj of OBJECTS) {
    const { rate, meanCoverage } = answerRate({
      size: obj.size, grid, pool: plan.spatialPool, prior,
    });
    // A detail the bottleneck dropped cannot be answered from evidence;
    // the reader then falls back to the prior, right with prob sigmoid(-prior+bias-ish).
    const fallback = sigmoid(READER.bias - prior);
    byObject[obj.id] = {
      rate: plan.detailRecall * rate + (1 - plan.detailRecall) * fallback,
      meanCoverage,
    };
  }
  const cost = sequenceCost({ visualTokens: plan.inSequence ? plan.visualTokens : 0 });
  return { plan, byObject, cost };
}

/* ------------------------------------------------------------------ */
/* Language prior vs image evidence, and hallucination                 */
/* ------------------------------------------------------------------ */

/*
 * The question asks about an object the prior expects. Two worlds:
 * present (evidence = coverage) and absent (evidence = background
 * noise level). Hallucination = saying yes when absent; grounding
 * failure = saying the prior's answer when the image disagrees.
 */
export function priorSweep({ size = 1 / 28, grid = 24, pool = 1, priors = [0, 1, 2, 3, 4, 5] } = {}) {
  return priors.map((prior) => {
    const present = answerRate({ size, grid, pool, prior });
    // Absent: no object, only background texture at 4% contrast.
    const absentYes = sigmoid(READER.gain * 0.04 + READER.bias + prior);
    return {
      prior,
      correctWhenPresent: present.rate,
      hallucinationWhenAbsent: absentYes,
      meanCoverage: present.meanCoverage,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Alignment training: ridge projector, freezing, forgetting           */
/* ------------------------------------------------------------------ */

function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let piv = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const f = M[r][col] / d;
      for (let c = col; c <= n; c += 1) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/*
 * Vision features v, language targets t = A v + noise, A an unknown
 * rotation-like map. The projector is ridge regression from n paired
 * examples; test MSE on fresh pairs is exact arithmetic. Freezing the
 * encoder and LLM is what makes this small problem sufficient.
 */
export function alignmentCurve({ dim = 12, pairsList = [8, 16, 32, 64, 128, 512], noise = 0.15, seed = 31 } = {}) {
  const rand = createRandom(seed);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.7;
  // Random orthogonal-ish A via Gram-Schmidt on gaussian columns.
  const cols = [];
  for (let c = 0; c < dim; c += 1) {
    let v = Array.from({ length: dim }, gauss);
    for (const q of cols) {
      const dot = v.reduce((s, x, i) => s + x * q[i], 0);
      v = v.map((x, i) => x - dot * q[i]);
    }
    const norm = Math.hypot(...v);
    cols.push(v.map((x) => x / norm));
  }
  const applyA = (v) => Array.from({ length: dim }, (_, i) => cols.reduce((s, q, c) => s + q[i] * v[c], 0));
  const sample = () => {
    const v = Array.from({ length: dim }, gauss);
    const t = applyA(v).map((x) => x + noise * gauss());
    return { v, t };
  };
  const test = Array.from({ length: 300 }, sample);
  return pairsList.map((pairs) => {
    const train = Array.from({ length: pairs }, sample);
    // Ridge per output dimension: W = (V^T V + lam I)^-1 V^T T.
    const lam = 1.0;
    const gram = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (
      train.reduce((s, { v }) => s + v[i] * v[j], 0) + (i === j ? lam : 0)
    )));
    const W = Array.from({ length: dim }, (_, o) => solveLinear(
      gram.map((row) => [...row]),
      Array.from({ length: dim }, (_, i) => train.reduce((s, { v, t }) => s + v[i] * t[o], 0)),
    ));
    let mse = 0;
    for (const { v, t } of test) {
      for (let o = 0; o < dim; o += 1) {
        const pred = W[o].reduce((s, w, i) => s + w * v[i], 0);
        mse += (pred - t[o]) ** 2;
      }
    }
    return { pairs, msePerDim: mse / (test.length * dim) };
  });
}

/*
 * Text-only forgetting stand-in: vocabulary embeddings, nearest-
 * neighbour retrieval under noise. Full fine-tuning on image-text
 * pairs shifts every embedding by a random drift of magnitude `drift`
 * (labelled stand-in for gradient updates the text task never asked
 * for); a frozen LLM has drift exactly 0.
 */
export function forgettingCurve({ vocab = 96, dim = 16, drifts = [0, 0.1, 0.2, 0.35, 0.5, 0.8], seed = 47 } = {}) {
  const rand = createRandom(seed);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.7;
  const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
  const embeddings = Array.from({ length: vocab }, () => unit(Array.from({ length: dim }, gauss)));
  const queries = embeddings.map((e, i) => ({
    target: i,
    q: unit(e.map((x) => x + 0.18 * gauss())),
  }));
  return drifts.map((drift) => {
    const driftRand = createRandom(seed + 1000);
    const dgauss = () => (driftRand() + driftRand() + driftRand() + driftRand() - 2) * 1.7;
    const shifted = embeddings.map((e) => unit(e.map((x) => x + drift * dgauss() / Math.sqrt(dim))));
    let correct = 0;
    for (const { target, q } of queries) {
      let best = -Infinity;
      let arg = -1;
      shifted.forEach((e, i) => {
        const dot = e.reduce((s, x, j) => s + x * q[j], 0);
        if (dot > best) { best = dot; arg = i; }
      });
      if (arg === target) correct += 1;
    }
    return { drift, textAccuracy: correct / queries.length };
  });
}

/* Trainable-parameter accounting for the usual stages. */
export function stageAccounting({
  visionParams = 0.3e9, llmParams = 7e9, visionDim = 1024, llmDim = 4096,
} = {}) {
  const projector = visionDim * llmDim + llmDim * llmDim; // two-layer MLP
  const stages = [
    { id: 'align', label: 'Stage 1: align projector only', trainable: projector, frozen: 'vision + LLM' },
    { id: 'instruct', label: 'Stage 2: projector + LLM (vision frozen)', trainable: projector + llmParams, frozen: 'vision' },
    { id: 'full', label: 'Stage 3: everything trainable', trainable: projector + llmParams + visionParams, frozen: 'nothing' },
  ];
  return stages.map((s) => ({
    ...s,
    projector,
    // Adam mixed precision: fp32 master + m + v + grad ≈ 16 bytes/param.
    optimizerBytes: s.trainable * 16,
  }));
}

/* ------------------------------------------------------------------ */
/* Showpiece plan: one planted scene, patches -> connector -> answer   */
/* ------------------------------------------------------------------ */

export function planMultimodal({
  seed = 20261224, grid = 24, connector = 'projector', queries = 32, pool = 2, prior = 2,
} = {}) {
  const rand = createRandom(seed);
  // Planted scene: a large object, a small object, a glyph-like stroke.
  const planted = [
    { id: 'large', size: 1 / 3, x: 0.08, y: 0.1 },
    { id: 'small', size: 1 / 28, x: 0.62 + rand() * 0.2, y: 0.55 + rand() * 0.25 },
    { id: 'glyph', size: 1 / 90, x: 0.3 + rand() * 0.3, y: 0.78 },
  ];
  const cell = 1 / grid;
  const patches = [];
  for (let i = 0; i < grid; i += 1) {
    for (let j = 0; j < grid; j += 1) {
      let signal = 0;
      let owner = null;
      for (const obj of planted) {
        const ox = Math.max(0, Math.min(obj.x + obj.size, (i + 1) * cell) - Math.max(obj.x, i * cell));
        const oy = Math.max(0, Math.min(obj.y + obj.size, (j + 1) * cell) - Math.max(obj.y, j * cell));
        const cov = (ox * oy) / (cell * cell);
        if (cov > signal) { signal = cov; owner = obj.id; }
      }
      patches.push({ i, j, signal, owner });
    }
  }
  const evaluation = evaluateConnector({ grid, connector, queries, pool, prior });
  const sweep = priorSweep({ grid, pool: evaluation.plan.spatialPool, priors: [prior] });
  return {
    grid, connector, prior, patches, planted,
    plan: evaluation.plan,
    byObject: evaluation.byObject,
    cost: evaluation.cost,
    hallucination: sweep[0].hallucinationWhenAbsent,
  };
}
