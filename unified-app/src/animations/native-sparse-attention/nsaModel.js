// Exact seeded toy for Native Sparse Attention (Yuan et al., arXiv:2502.11089).
// One query, n past tokens, small head dim. Dense attention is ground truth;
// the three NSA branches (compression / selection / sliding window) run on the
// same Q,K,V so recall and output error are measured, not asserted.
// Compression here is mean-pooling, a stand-in for the paper's learned MLP with
// intra-block position encoding; selection importance is derived from the
// compression branch's own attention scores, as in the paper.

export function createRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));

export function softmax(scores) {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
}

export const PATTERNS = ['needle', 'local', 'clustered', 'diffuse'];

// Build Q,K,V for one pattern. Signal tokens get keys aligned with the query
// direction; their values share a signal direction so missing them moves the
// output. Everything else is seeded noise.
export function buildToy({ pattern = 'needle', n = 512, dim = 16, sharpness = 16, seed = 7 } = {}) {
  const rand = createRandom(seed);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.4;
  const unit = () => {
    const v = Array.from({ length: dim }, gauss);
    const len = norm(v) || 1;
    return v.map((x) => x / len);
  };
  const u = unit(); // query / signal-key direction
  const signalValue = unit();
  const query = u.map((x) => x * sharpness);

  const signal = new Set();
  if (pattern === 'needle') signal.add(Math.floor(n * 0.38));
  else if (pattern === 'local') for (let i = n - 24; i < n; i += 1) signal.add(i);
  else if (pattern === 'clustered') {
    for (const centre of [0.18, 0.47, 0.72]) {
      const start = Math.floor(n * centre);
      for (let i = start; i < Math.min(n, start + 20); i += 1) signal.add(i);
    }
  } else if (pattern === 'diffuse') {
    // Every fifth token weakly relevant: no block stands out.
    for (let i = 0; i < n; i += 5) signal.add(i);
  }
  const strength = pattern === 'diffuse' ? 0.35 : 1;

  const keys = [];
  const values = [];
  for (let i = 0; i < n; i += 1) {
    const noise = unit();
    if (signal.has(i)) {
      keys.push(u.map((x, j) => 1.3 * strength * x + 0.18 * noise[j]));
      values.push(signalValue.map((x, j) => x + 0.3 * gauss() * (j === 0 ? 1 : 0.3)));
    } else {
      keys.push(noise.map((x) => 0.3 * x));
      values.push(Array.from({ length: dim }, () => gauss() * 0.22));
    }
  }
  return { query, keys, values, signal: [...signal].sort((a, b) => a - b), n, dim };
}

function attend(query, keys, values, indices) {
  const scale = 1 / Math.sqrt(query.length);
  const weights = softmax(indices.map((i) => dot(query, keys[i]) * scale));
  const out = new Array(query.length).fill(0);
  indices.forEach((idx, t) => {
    for (let j = 0; j < out.length; j += 1) out[j] += weights[t] * values[idx][j];
  });
  return { weights, out };
}

// Overlapping compression blocks [start, start+l) every stride d, mean-pooled.
// Returns compressed K/V plus each block's token range.
export function compress(keys, values, blockLen, stride) {
  const n = keys.length;
  const blocks = [];
  for (let start = 0; start + 1 <= n; start += stride) {
    const end = Math.min(n, start + blockLen);
    const mean = (rows) => {
      const out = new Array(rows[0].length).fill(0);
      for (let i = start; i < end; i += 1) for (let j = 0; j < out.length; j += 1) out[j] += rows[i][j] / (end - start);
      return out;
    };
    // Variance-scaled mean pool for keys: plain averaging shrinks key norms
    // by ~sqrt(l) and flattens the scores selection depends on. The paper's
    // learned MLP can learn this rescaling; values stay plain means.
    const keyScale = Math.sqrt(end - start);
    blocks.push({ start, end, key: mean(keys).map((x) => x * keyScale), value: mean(values) });
    if (end === n) break;
  }
  return blocks;
}

// Selection-block importance derived from compression attention scores:
// each compressed token's score is shared across the selection blocks it
// overlaps, in proportion to the overlap. Sum of importances = 1.
export function blockImportance(compressed, cmpWeights, n, selBlock) {
  const count = Math.ceil(n / selBlock);
  const importance = new Array(count).fill(0);
  compressed.forEach((block, m) => {
    const span = block.end - block.start;
    for (let b = Math.floor(block.start / selBlock); b * selBlock < block.end; b += 1) {
      const overlap = Math.min(block.end, (b + 1) * selBlock) - Math.max(block.start, b * selBlock);
      if (overlap > 0) importance[b] += cmpWeights[m] * (overlap / span);
    }
  });
  return importance;
}

// Top-k blocks, always keeping the initial block and the most recent block
// (the paper fixes an initial block and local blocks inside its budget).
export function selectBlocks(importance, k) {
  const count = importance.length;
  const budget = Math.max(0, Math.min(k, count));
  const chosen = new Set();
  if (budget > 0) { chosen.add(0); }
  if (budget > 1) { chosen.add(count - 1); }
  const ranked = importance.map((score, id) => ({ score, id }))
    .sort((a, b) => b.score - a.score || a.id - b.id);
  for (const { id } of ranked) {
    if (chosen.size >= budget) break;
    chosen.add(id);
  }
  return [...chosen].sort((a, b) => a - b);
}

const relError = (out, truth) => norm(out.map((x, j) => x - truth[j])) / (norm(truth) || 1);

// Full NSA forward on the toy. Gates are independent in [0,1] (MLP+sigmoid in
// the paper), NOT renormalised to sum to 1.
export function runNsa(toy, {
  cmpLen = 32, cmpStride = 16, selBlock = 64, topK = 4, window = 64,
  gates = { cmp: 0.2, slc: 0.6, win: 0.2 },
} = {}) {
  const { query, keys, values, n } = toy;
  const all = Array.from({ length: n }, (_, i) => i);
  const dense = attend(query, keys, values, all);

  const compressed = compress(keys, values, cmpLen, cmpStride);
  const cmp = attend(query, compressed.map((b) => b.key), compressed.map((b) => b.value),
    compressed.map((_, i) => i));

  const importance = blockImportance(compressed, cmp.weights, n, selBlock);
  const selected = selectBlocks(importance, topK);
  const selIndices = selected.flatMap((b) =>
    Array.from({ length: Math.min(selBlock, n - b * selBlock) }, (_, t) => b * selBlock + t));
  const slc = selIndices.length
    ? attend(query, keys, values, selIndices)
    : { weights: [], out: new Array(query.length).fill(0) };

  const winIndices = all.slice(Math.max(0, n - window));
  const win = attend(query, keys, values, winIndices);

  const gated = query.map((_, j) =>
    gates.cmp * cmp.out[j] + gates.slc * slc.out[j] + gates.win * win.out[j]);

  const denseMassIn = (indices) => indices.reduce((sum, i) => sum + dense.weights[i], 0);
  const signalSet = new Set(toy.signal);
  return {
    dense, cmp, slc, win, gated, compressed, importance, selected, selIndices, winIndices,
    errors: {
      cmp: relError(cmp.out, dense.out),
      slc: relError(slc.out, dense.out),
      win: relError(win.out, dense.out),
      gated: relError(gated, dense.out),
    },
    recall: {
      selectedMass: denseMassIn(selIndices),
      windowMass: denseMassIn(winIndices),
      signalInSelected: toy.signal.filter((i) => selIndices.includes(i)).length,
      signalTotal: toy.signal.length,
      needleSelected: toy.signal.length === 1
        ? selected.includes(Math.floor(toy.signal[0] / selBlock)) : null,
    },
    reads: {
      cmp: compressed.length,
      slc: selIndices.length,
      win: winIndices.length,
      total: compressed.length + selIndices.length + winIndices.length,
      dense: n,
    },
    gateSum: gates.cmp + gates.slc + gates.win,
    signalSet,
  };
}

// Paper-scale KV tokens loaded per decode step (Table 4 accounting):
// compressed summaries + selected fine tokens + window, overlaps counted.
export function paperReads(seq, { l = 32, d = 16, selBlock = 64, topK = 16, window = 512 } = {}) {
  const cmp = Math.floor((seq - l) / d) + 1;
  const total = cmp + topK * selBlock + window;
  return { cmp, slc: topK * selBlock, win: window, total, ratio: seq / total };
}

// Decode arithmetic intensity for one query position with a GQA group of
// `heads` query heads sharing one KV head. FLOPs ~ 4*heads*reads*dim
// (QK^T and PV); KV bytes loaded once if the group shares selected blocks,
// `heads` times if each head loads its own. bf16 = 2 bytes.
export function arithmeticIntensity({ reads, dim = 128, heads = 8, shared = true, bytes = 2 }) {
  const flops = 4 * heads * reads * dim;
  const kvBytes = 2 * reads * dim * bytes * (shared ? 1 : heads);
  return flops / kvBytes;
}

// Scattered token top-k: picking the same number of individual tokens the
// selection branch reads, but spread out, touches far more 64-token blocks;
// hardware loads whole blocks, so effective reads inflate.
export function scatteredReads(denseWeights, budget, blockSize = 64) {
  const ranked = denseWeights.map((w, i) => ({ w, i })).sort((a, b) => b.w - a.w);
  const picked = ranked.slice(0, budget).map((r) => r.i);
  const touched = new Set(picked.map((i) => Math.floor(i / blockSize)));
  return { picked, blocksTouched: touched.size, effectiveReads: touched.size * blockSize };
}

// Showpiece plan: per selection block, importance, dense mass, selected flag.
export function planBlocks({ pattern = 'needle', topK = 4, sharpness = 16, seed = 7, n = 512 } = {}) {
  const toy = buildToy({ pattern, n, sharpness, seed });
  const run = runNsa(toy, { topK });
  const selBlock = 64;
  const blocks = run.importance.map((importance, id) => {
    let denseMass = 0;
    for (let i = id * selBlock; i < Math.min(n, (id + 1) * selBlock); i += 1) denseMass += run.dense.weights[i];
    return {
      id, importance, denseMass,
      selected: run.selected.includes(id),
      local: id === run.importance.length - 1,
      hasSignal: toy.signal.some((i) => Math.floor(i / selBlock) === id),
    };
  });
  return {
    blocks, pattern, topK,
    recall: run.recall.selectedMass,
    gatedError: run.errors.gated,
    reads: run.reads.total, denseReads: n,
    needleSelected: run.recall.needleSelected,
  };
}
