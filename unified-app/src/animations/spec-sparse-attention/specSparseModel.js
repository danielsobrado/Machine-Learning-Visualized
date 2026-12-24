// Exact seeded toy for speculative decoding + sparse attention, covering the
// two papers this lesson combines:
//   SpecAttn (Yue et al., arXiv:2602.07223): sparse *drafting* guided by
//     attention logits collected during full-attention verification
//     (Collect-2-Query: first draft row + bonus row). Verification stays
//     dense, so the output distribution is the dense target's.
//   SpecSA (Wang et al., arXiv:2605.19893): sparse *verification* over
//     NSA-style per-query block layouts, with an exact merged schedule
//     (union loaded once, per-query masks preserved) and an approximate
//     shared-index layout (one representative set for the whole group).
//
// Toy: 2048 past tokens in 32 blocks of 64, head dim 16, a sequence of
// verifier/draft query rows whose direction drifts across planted signal
// clusters. Dense attention per row is ground truth. A fixed random
// next-token head maps attention outputs to token distributions, so the
// speculative acceptance alpha = sum min(p, q) is computed, not asserted.
// Block-level selection is a stand-in: SpecAttn selects individual KV
// entries; SpecSA selects NSA blocks. Everything is seeded.

export function createRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));
const relError = (out, truth) => norm(out.map((x, j) => x - truth[j])) / (norm(truth) || 1);

export function softmax(scores) {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
}

export const PATTERNS = ['needle', 'clustered', 'local', 'diffuse', 'shift'];
export const BLOCK_SIZE = 64;

// Signal clusters: token ranges whose keys align with a cluster direction.
// Queries rotate between cluster directions as the draft chain advances, so
// which blocks matter depends on the row — the mismatch in miniature.
function clustersFor(pattern, n) {
  // Block-aligned signal blocks: block selection cannot read half a block,
  // so the toy plants signal at the granularity the methods operate on.
  const block = (b) => [b * BLOCK_SIZE, Math.min(n, (b + 1) * BLOCK_SIZE)];
  switch (pattern) {
    case 'needle': return [{ range: block(12), dir: 0 }];
    case 'clustered': return [3, 8, 13, 18, 23, 28].map((b, i) => ({
      range: block(b), dir: i % 3,
    }));
    case 'local': return [{ range: [n - 2 * BLOCK_SIZE, n], dir: 0 }];
    case 'shift': return [
      { range: block(7), dir: 0 },
      { range: block(21), dir: 1 },
    ];
    default: return []; // diffuse: weak relevance everywhere
  }
}

// Query direction weights over cluster directions for row t of `rows`.
// Previous verification rows are 0..gamma, future draft rows gamma+1...
// `drift` scales how fast the mixture rotates along the chain.
function mixtureFor(pattern, t, rows, drift) {
  const phase = (t / 6) * drift;
  if (pattern === 'clustered') {
    // Every row needs the base cluster (dir 0); the second cluster it
    // leans on alternates along the chain. A set chosen from one row
    // covers base + that row's cluster and misses the other; boundary
    // rows lean on opposite clusters, so their summed logits cover
    // both — the diversity Collect-2-Query is after. `drift` scales
    // how strongly rows lean away from the base.
    const lean = 0.68 * drift;
    return t % 2 === 0 ? [0.78, lean, 0.12] : [0.78, 0.12, lean];
  }
  if (pattern === 'shift') {
    // Previous round needed cluster 0; the future needs cluster 1. The
    // switch happens at the round boundary (t = rows/2).
    return t < rows / 2 ? [1, 0, 0] : [0, 1, 0];
  }
  return [1, 0, 0];
}

export function buildToy({
  pattern = 'clustered', n = 2048, dim = 16, gamma = 5, drift = 1,
  sharpness = 16, seed = 11,
} = {}) {
  const rand = createRandom(seed);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.4;
  const unit = () => {
    const v = Array.from({ length: dim }, gauss);
    const len = norm(v) || 1;
    return v.map((x) => x / len);
  };
  // Orthonormal cluster directions, so one cluster's evidence cannot
  // leak into another cluster's scores by chance correlation.
  const orthonormal = (count) => {
    const out = [];
    while (out.length < count) {
      const v = unit();
      for (const u of out) {
        const c = dot(v, u);
        for (let j = 0; j < dim; j += 1) v[j] -= c * u[j];
      }
      const len = norm(v);
      if (len > 0.3) out.push(v.map((x) => x / len));
    }
    return out;
  };
  const dirs = orthonormal(3);
  const valueDirs = orthonormal(3);
  const clusters = clustersFor(pattern, n);
  const signalDir = new Array(n).fill(-1);
  for (const c of clusters) {
    for (let i = c.range[0]; i < c.range[1]; i += 1) signalDir[i] = c.dir;
  }

  const keys = [];
  const values = [];
  for (let i = 0; i < n; i += 1) {
    const noise = unit();
    if (signalDir[i] >= 0) {
      const d = signalDir[i];
      keys.push(dirs[d].map((x, j) => 1.35 * x + 0.14 * noise[j]));
      values.push(valueDirs[d].map((x) => x + 0.12 * gauss()));
    } else if (pattern === 'diffuse' && i % 5 === 0) {
      keys.push(dirs[0].map((x, j) => 0.35 * x + 0.28 * noise[j]));
      values.push(valueDirs[0].map((x) => 0.5 * x + 0.2 * gauss()));
    } else {
      keys.push(noise.map((x) => 0.28 * x));
      values.push(Array.from({ length: dim }, () => gauss() * 0.22));
    }
  }

  // Rows 0..gamma: previous verification pass (row gamma is the bonus row).
  // Rows gamma+1..2gamma+1: next round's draft chain.
  const rows = 2 * (gamma + 1);
  const queries = [];
  for (let t = 0; t < rows; t += 1) {
    const w = mixtureFor(pattern, t, rows, drift);
    const q = new Array(dim).fill(0);
    for (let d = 0; d < 3; d += 1) {
      for (let j = 0; j < dim; j += 1) q[j] += w[d] * dirs[d][j];
    }
    const len = norm(q) || 1;
    queries.push(q.map((x) => (x / len) * sharpness));
  }

  // Fixed random next-token head: attention output -> vocab logits.
  const vocab = 32;
  const head = Array.from({ length: vocab }, () =>
    Array.from({ length: dim }, () => gauss() * 1.6));

  return {
    pattern, n, dim, gamma, drift, sharpness, dirs, keys, values, queries, head,
    blocks: Math.ceil(n / BLOCK_SIZE),
    signalBlocks: [...new Set(clusters.flatMap((c) => {
      const out = [];
      for (let b = Math.floor(c.range[0] / BLOCK_SIZE);
        b * BLOCK_SIZE < c.range[1]; b += 1) out.push(b);
      return out;
    }))].sort((a, b) => a - b),
  };
}

function attend(query, keys, values, indices) {
  const scale = 1 / Math.sqrt(query.length);
  const logits = indices.map((i) => dot(query, keys[i]) * scale);
  const weights = softmax(logits);
  const out = new Array(query.length).fill(0);
  indices.forEach((idx, t) => {
    for (let j = 0; j < out.length; j += 1) out[j] += weights[t] * values[idx][j];
  });
  return { logits, weights, out };
}

const blockIndices = (toy, blocks) => blocks.flatMap((b) =>
  Array.from(
    { length: Math.min(BLOCK_SIZE, toy.n - b * BLOCK_SIZE) },
    (_, t) => b * BLOCK_SIZE + t,
  ));

// Dense ground truth for every row: weights, outputs, per-block mass.
export function denseRows(toy) {
  const all = Array.from({ length: toy.n }, (_, i) => i);
  return toy.queries.map((q) => {
    const r = attend(q, toy.keys, toy.values, all);
    const blockMass = new Array(toy.blocks).fill(0);
    r.weights.forEach((w, i) => { blockMass[Math.floor(i / BLOCK_SIZE)] += w; });
    return { ...r, blockMass };
  });
}

export function topBlocks(scores, k) {
  return scores.map((score, id) => ({ score, id }))
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, Math.max(0, Math.min(k, scores.length)))
    .map((x) => x.id)
    .sort((a, b) => a - b);
}

// Sparse attention for one row restricted to a block set.
export function sparseRow(toy, row, blocks) {
  const indices = blockIndices(toy, blocks);
  if (!indices.length) return { out: new Array(toy.dim).fill(0), weights: [] };
  return attend(toy.queries[row], toy.keys, toy.values, indices);
}

// Token distribution from an attention output through the toy head.
export function tokenDistribution(toy, out) {
  return softmax(toy.head.map((row) => dot(row, out)));
}

// Speculative acceptance between draft q and target p: sum min(p, q).
export const acceptance = (p, q) => p.reduce((s, v, i) => s + Math.min(v, q[i]), 0);

// Expected tokens per round given per-position acceptance alphas:
// sum over positions of P(all previous accepted), plus the bonus token.
export function expectedTokens(alphas) {
  let survive = 1;
  let total = 1; // bonus / correction token always arrives
  for (const a of alphas) {
    survive *= a;
    total += survive;
  }
  return total;
}

// --- SpecAttn: choose next round's sparse set from verification evidence ---
// Scores are attention *logits* summed over the collected rows and over the
// tokens in each block (the paper sums logits over collected rows and heads
// per KV entry; here one head, block granularity).
export function collectScores(toy, dense, rows) {
  const scores = new Array(toy.blocks).fill(0);
  for (const t of rows) {
    dense[t].logits.forEach((logit, i) => {
      scores[Math.floor(i / BLOCK_SIZE)] += logit;
    });
  }
  return scores;
}

export const SELECTORS = ['collect2', 'lastRow', 'allRows', 'local', 'random', 'oracle'];

// Evaluate one selector for the future draft rows (gamma+1 .. 2gamma+1).
// The same selected set guides every future draft step, as in SpecAttn.
// Oracle peeks at future dense mass: an upper bound, not a method.
export function evaluateSelector(toy, dense, selector, k, seed = 5) {
  const { gamma, blocks } = toy;
  const future = Array.from({ length: gamma + 1 }, (_, i) => gamma + 1 + i);
  let selected;
  if (selector === 'collect2') {
    selected = topBlocks(collectScores(toy, dense, [0, gamma]), k);
  } else if (selector === 'lastRow') {
    selected = topBlocks(collectScores(toy, dense, [gamma]), k);
  } else if (selector === 'allRows') {
    selected = topBlocks(
      collectScores(toy, dense, Array.from({ length: gamma + 1 }, (_, i) => i)), k);
  } else if (selector === 'local') {
    selected = Array.from({ length: k }, (_, i) => blocks - k + i)
      .filter((b) => b >= 0);
  } else if (selector === 'random') {
    const rand = createRandom(seed);
    selected = topBlocks(Array.from({ length: blocks }, () => rand()), k);
  } else if (selector === 'oracle') {
    const mass = new Array(blocks).fill(0);
    for (const t of future) dense[t].blockMass.forEach((m, b) => { mass[b] += m; });
    selected = topBlocks(mass, k);
  } else {
    throw new Error(`unknown selector ${selector}`);
  }

  let recall = 0;
  let error = 0;
  const alphas = [];
  for (const t of future) {
    recall += selected.reduce((s, b) => s + dense[t].blockMass[b], 0);
    const sparse = sparseRow(toy, t, selected);
    error += relError(sparse.out, dense[t].out);
    alphas.push(acceptance(
      tokenDistribution(toy, dense[t].out),
      tokenDistribution(toy, sparse.out),
    ));
  }
  const m = future.length;
  return {
    selector, selected,
    recall: recall / m,
    error: error / m,
    alpha: alphas.reduce((a, b) => a + b, 0) / m,
    alphas,
    tokens: expectedTokens(alphas.slice(0, gamma)),
  };
}

// --- SpecSA: sparse verification layouts and cross-query reuse ---
// Per-row selected sets from a block-summary router (mean key per block,
// variance-scaled): the stand-in for NSA's compression-derived importance.
// The router never sees dense weights.
export function routerSets(toy, k, rows) {
  const summaries = [];
  for (let b = 0; b < toy.blocks; b += 1) {
    const start = b * BLOCK_SIZE;
    const end = Math.min(toy.n, start + BLOCK_SIZE);
    const mean = new Array(toy.dim).fill(0);
    for (let i = start; i < end; i += 1) {
      for (let j = 0; j < toy.dim; j += 1) mean[j] += toy.keys[i][j] / (end - start);
    }
    summaries.push(mean.map((x) => x * Math.sqrt(end - start)));
  }
  const scale = 1 / Math.sqrt(toy.dim);
  return rows.map((t) => topBlocks(
    summaries.map((s) => dot(toy.queries[t], s) * scale), k));
}

// Grouped verification accounting. Groups of up to C adjacent rows.
// naive: each row loads its own set. exact: union per group loaded once,
// per-query masks preserved (outputs identical to naive). shared: the
// representative row's set (longest prefix = last row of the group) for all.
export function verifySchedules(toy, dense, { k = 4, group = 6 } = {}) {
  const rows = Array.from({ length: toy.gamma + 1 }, (_, i) => i);
  const sets = routerSets(toy, k, rows);
  const groups = [];
  for (let i = 0; i < rows.length; i += group) groups.push(rows.slice(i, i + group));

  const loads = { naive: 0, exact: 0, shared: 0, dense: toy.blocks };
  const sharedSets = new Array(rows.length);
  for (const g of groups) {
    loads.naive += g.reduce((s, t) => s + sets[t].length, 0);
    loads.exact += new Set(g.flatMap((t) => sets[t])).size;
    const rep = sets[g[g.length - 1]];
    loads.shared += rep.length;
    for (const t of g) sharedSets[t] = rep;
  }

  // Mean pairwise Jaccard overlap of the per-row sets.
  let jaccard = 0;
  let pairs = 0;
  for (let i = 0; i < sets.length; i += 1) {
    for (let j = i + 1; j < sets.length; j += 1) {
      const a = new Set(sets[i]);
      const inter = sets[j].filter((b) => a.has(b)).length;
      const union = new Set([...sets[i], ...sets[j]]).size;
      jaccard += union ? inter / union : 1;
      pairs += 1;
    }
  }

  let sparseError = 0; // per-row sparse vs dense (exact merged keeps this)
  let sharedError = 0; // shared-index vs dense
  let sharedVsSparse = 0; // the extra error sharing itself introduces
  let recall = 0;
  for (const t of rows) {
    const own = sparseRow(toy, t, sets[t]);
    const shared = sparseRow(toy, t, sharedSets[t]);
    sparseError += relError(own.out, dense[t].out);
    sharedError += relError(shared.out, dense[t].out);
    sharedVsSparse += relError(shared.out, own.out);
    recall += sets[t].reduce((s, b) => s + dense[t].blockMass[b], 0);
  }
  const m = rows.length;
  return {
    sets, sharedSets, groups, loads,
    overlap: pairs ? jaccard / pairs : 1,
    recall: recall / m,
    errors: {
      sparse: sparseError / m,
      shared: sharedError / m,
      sharedExtra: sharedVsSparse / m,
      exactExtra: 0, // by construction; asserted in tests via outputs
    },
  };
}

// Refresh/reuse across layers: layer l's query direction drifts from the
// refresh layer's, so inherited sets go stale. Returns mean recall of the
// inherited set vs freshly routed sets, over `layers` layers.
export function refreshReuse(toy, dense, { k = 4, layers = 16, refreshEvery = 4, layerDrift = 1 } = {}) {
  const baseRow = toy.gamma; // bonus row as the representative query
  let inherited = null;
  let recallInherited = 0;
  let recallFresh = 0;
  let routings = 0;
  for (let layer = 0; layer < layers; layer += 1) {
    // Each layer's query rotates from the base cluster direction toward
    // another cluster: indices routed at a refresh layer go stale as the
    // rotation accumulates, which is the risk reuse layers accept.
    const a = layers <= 1 ? 0 : (layer / (layers - 1)) * layerDrift;
    const mixed = toy.dirs[0].map((x, j) => (1 - a) * x + a * toy.dirs[1][j]);
    const len = norm(mixed) || 1;
    const q = mixed.map((x) => (x / len) * toy.sharpness);
    const layerToy = { ...toy, queries: toy.queries.map((old, t) => (t === baseRow ? q : old)) };
    const fresh = routerSets(layerToy, k, [baseRow])[0];
    if (layer % refreshEvery === 0) {
      inherited = fresh;
      routings += 1;
    }
    // Ground truth is this layer's own dense attention, not the base row's.
    const all = Array.from({ length: toy.n }, (_, i) => i);
    const layerDense = attend(q, toy.keys, toy.values, all);
    const mass = new Array(toy.blocks).fill(0);
    layerDense.weights.forEach((w, i) => { mass[Math.floor(i / BLOCK_SIZE)] += w; });
    recallInherited += inherited.reduce((sum, b) => sum + mass[b], 0);
    recallFresh += fresh.reduce((sum, b) => sum + mass[b], 0);
  }
  return {
    layers, refreshEvery, routings,
    recallInherited: recallInherited / layers,
    recallFresh: recallFresh / layers,
  };
}

// --- End-to-end cost model (Amdahl) ---
// One round: gamma sparse draft steps + one verification pass.
// Costs in units where loading the full KV cache once = `memoryShare` of a
// dense decode step and everything else (weights, FFN, launches) is the
// remaining 1 - memoryShare, paid per model pass. Draft steps are passes
// too — self-speculative drafting runs the same model — but read only
// k/blocks of the cache. Selection overhead is charged per round.
export function roundCost({
  gamma = 5, blocks = 32, k = 4, memoryShare = 0.8,
  verifyLoads = null, draftSparse = true, selectionOverhead = 0.02,
} = {}) {
  const fixed = 1 - memoryShare;
  const draft = gamma * (fixed + memoryShare * (draftSparse ? k / blocks : 1));
  const loads = verifyLoads === null ? blocks : verifyLoads;
  const verify = fixed + memoryShare * (loads / blocks) + selectionOverhead;
  return { draft, verify, total: draft + verify };
}

// Tokens per unit cost for the main strategies, using measured alphas.
// denseAr: 1 token per dense step (cost 1). specDense: sparse draft,
// dense verify (SpecAttn; output = dense target). specSparseExact /
// Shared: sparse draft + sparse verify (SpecSA); the verifier's own
// distribution is the sparse one, so acceptance is measured against it
// and quality error is reported separately by the caller.
export function strategies(toy, dense, { k = 4, group = 6, memoryShare = 0.8 } = {}) {
  const { gamma, blocks } = toy;
  const guided = evaluateSelector(toy, dense, 'collect2', k);
  const sched = verifySchedules(toy, dense, { k, group });

  // Acceptance of the guided draft against a sparse verifier. The draft
  // reads the guided set; the exact verifier reads each row's own routed
  // set, the shared verifier the representative set. Neither is the dense
  // target, so acceptance here is against the sparse model's distribution
  // and the quality gap to dense is reported as total variation.
  const future = Array.from({ length: gamma }, (_, i) => gamma + 1 + i);
  // The sparse verifier routes on its own (future) queries; only the
  // draft's guidance is stale by one round.
  const futureSets = routerSets(toy, k, future);
  const futureShared = future.map(() => futureSets[futureSets.length - 1]);
  const draftDist = (t) => tokenDistribution(toy, sparseRow(toy, t, guided.selected).out);
  const exactAlphas = future.map((t, i) => acceptance(
    tokenDistribution(toy, sparseRow(toy, t, futureSets[i]).out),
    draftDist(t),
  ));
  const sharedAlphas = future.map((t, i) => acceptance(
    tokenDistribution(toy, sparseRow(toy, t, futureShared[i]).out),
    draftDist(t),
  ));
  const tvToDense = (sets) => future.reduce((sum, t, i) => {
    const p = tokenDistribution(toy, dense[t].out);
    const q = tokenDistribution(toy, sparseRow(toy, t, sets[i % sets.length]).out);
    return sum + 0.5 * p.reduce((acc, v, j) => acc + Math.abs(v - q[j]), 0);
  }, 0) / future.length;

  const mk = (id, tokens, cost) => ({ id, tokens, cost: cost.total, rate: tokens / cost.total });
  return [
    { ...mk('denseAr', 1, { total: 1 }), tv: 0 },
    { ...mk('specDense', guided.tokens,
      roundCost({ gamma, blocks, k, memoryShare, verifyLoads: blocks })), tv: 0 },
    { ...mk('specSparseExact', expectedTokens(exactAlphas),
      roundCost({ gamma, blocks, k, memoryShare, verifyLoads: sched.loads.exact })),
    tv: tvToDense(futureSets) },
    { ...mk('specSparseShared', expectedTokens(sharedAlphas),
      roundCost({ gamma, blocks, k, memoryShare, verifyLoads: sched.loads.shared })),
    tv: tvToDense(futureShared) },
  ];
}

// Showpiece plan: blocks with guided selection, per-row router sets, and
// the headline readouts at shipped settings.
export function planSpecSparse({
  pattern = 'clustered', k = 4, drift = 1, gamma = 5, seed = 11,
} = {}) {
  const toy = buildToy({ pattern, gamma, drift, seed });
  const dense = denseRows(toy);
  const guided = evaluateSelector(toy, dense, 'collect2', k);
  const last = evaluateSelector(toy, dense, 'lastRow', k);
  const sched = verifySchedules(toy, dense, { k, group: gamma + 1 });
  const futureMass = new Array(toy.blocks).fill(0);
  for (let t = gamma + 1; t < toy.queries.length; t += 1) {
    dense[t].blockMass.forEach((m, b) => { futureMass[b] += m / (gamma + 1); });
  }
  return {
    pattern, k, drift, gamma,
    blocks: futureMass.map((mass, id) => ({
      id, mass,
      guided: guided.selected.includes(id),
      signal: toy.signalBlocks.includes(id),
      missed: mass > 0.08 && !guided.selected.includes(id),
    })),
    sets: sched.sets,
    recall: guided.recall,
    lastRecall: last.recall,
    alpha: guided.alpha,
    tokens: guided.tokens,
    loads: sched.loads,
    overlap: sched.overlap,
    sharedExtra: sched.errors.sharedExtra,
  };
}

// Logit-collection traffic for SpecAttn guidance: bf16 logits for the
// collected rows, per head, over the whole prefix. Collect-2-Query keeps
// this constant in gamma; collecting every row scales with gamma + 1.
export function logitCollectionBytes({ rowsCollected, n, heads = 32, bytes = 2 }) {
  return rowsCollected * n * heads * bytes;
}
