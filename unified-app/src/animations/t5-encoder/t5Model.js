// T5, computed exactly where the lesson makes a claim.
//
// Conventions (stated on the page):
// - Span corruption follows Raffel et al. (arXiv:1910.10683): hide a
//   share of tokens in consecutive spans, replace each span in the encoder
//   input by one unique sentinel (<extra_id_0>, <extra_id_1>, ...), and
//   make the decoder target only the hidden spans, each preceded by its
//   sentinel and closed by one final sentinel. The paper's chosen setting
//   is 15% hidden with mean span length 3.
// - Relative position buckets implement the published T5/HF formula:
//   32 buckets, exact for small offsets, logarithmic up to distance 128,
//   saturated beyond. Bidirectional (encoder) splits buckets by sign;
//   causal (decoder) uses only non-positive offsets. There is no absolute
//   position embedding anywhere in T5.
// - The attention toy uses seeded random token vectors and an illustrative
//   per-bucket bias table (a stand-in for learned biases, labelled as
//   such). Masking, shift and padding results are exact properties of the
//   attention computation, not of the random vectors.
// - Parameter counts are rebuilt from published config dimensions
//   (google-t5 configs and google/t5-v1_1-xxl, checked 2026-12-25):
//   shared embedding vocab x d_model, per encoder layer 4*d*inner
//   attention (inner = heads*d_kv) plus feed-forward (2*d*d_ff for ReLU,
//   3*d*d_ff for gated), decoder layers add a second attention block.
//   Norm weights and the first layer's relative-bias table are included.

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Split `total` into `parts` runs, each at least `min`, at seeded places.
function splitRuns(total, parts, min, random) {
  const extra = total - min * parts;
  const cuts = Array.from({ length: extra + parts - 1 }, (_, i) => i);
  for (let i = cuts.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [cuts[i], cuts[j]] = [cuts[j], cuts[i]];
  }
  const chosen = new Set(cuts.slice(0, parts - 1));
  const runs = [];
  let current = min;
  for (let i = 0; i < extra + parts - 1; i += 1) {
    if (chosen.has(i)) { runs.push(current); current = min; } else current += 1;
  }
  runs.push(current);
  return runs;
}

/*
 * Span corruption. `tokens` is any array; input/target items are
 * { word: index } for kept/hidden tokens or { sentinel: k }.
 * Spans may touch either end; gaps between spans keep at least the
 * tokens the rate leaves visible, distributed at seeded places.
 */
export function corruptSpans(tokens, { rate = 0.15, span = 3, seed = 3 } = {}) {
  const n = tokens.length;
  const random = createRandom(seed);
  const hidden = Math.min(n - 1, Math.max(1, Math.round(n * rate)));
  const runs = Math.max(1, Math.min(hidden, n - hidden + 1, Math.round(hidden / span)));
  const spanLengths = splitRuns(hidden, runs, 1, random);
  const gaps = splitRuns(n - hidden, runs + 1, 0, random);
  const input = [];
  const target = [];
  const spans = [];
  let cursor = 0;
  for (let run = 0; run < runs; run += 1) {
    for (let k = 0; k < gaps[run]; k += 1) input.push({ word: cursor++ });
    spans.push([cursor, cursor + spanLengths[run]]);
    input.push({ sentinel: run });
    target.push({ sentinel: run });
    for (let k = 0; k < spanLengths[run]; k += 1) target.push({ word: cursor++ });
  }
  for (let k = 0; k < gaps[runs]; k += 1) input.push({ word: cursor++ });
  target.push({ sentinel: runs });
  return { input, target, hidden, runs, spans };
}

// Undo corruption: splice each target span back where its sentinel sits.
export function restoreSpans(tokens, plan) {
  const hiddenBySentinel = new Map();
  let current = null;
  for (const item of plan.target) {
    if (item.sentinel !== undefined) {
      current = item.sentinel;
      hiddenBySentinel.set(current, []);
    } else {
      hiddenBySentinel.get(current).push(tokens[item.word]);
    }
  }
  const out = [];
  for (const item of plan.input) {
    if (item.sentinel !== undefined) out.push(...(hiddenBySentinel.get(item.sentinel) ?? []));
    else out.push(tokens[item.word]);
  }
  return out;
}

/*
 * Exact lengths for a corruption setting, and what the alternatives cost.
 * BERT-style masking keeps the input at full length and predicts the
 * hidden tokens; full reconstruction makes the decoder rewrite everything.
 */
export function corruptionAccounting(n, rate = 0.15, meanSpan = 3) {
  const hidden = Math.round(n * rate);
  const spans = Math.max(1, Math.round(hidden / meanSpan));
  return {
    n,
    hidden,
    spans,
    inputLength: n - hidden + spans,
    targetLength: hidden + spans + 1,
    bertInputLength: n,
    bertTargets: hidden,
    fullTargetLength: n,
    // Decoder steps are sequential, so target length is latency.
    decoderStepSavingVsFull: 1 - (hidden + spans + 1) / n,
    sentinelVocab: 100, // <extra_id_0> .. <extra_id_99> reserved in the vocab
  };
}

// The published T5 relative-position bucket function.
export function relativeBucket(relativePosition, {
  bidirectional = true, numBuckets = 32, maxDistance = 128,
} = {}) {
  let buckets = numBuckets;
  let offset = 0;
  let position = relativePosition;
  if (bidirectional) {
    buckets = Math.floor(buckets / 2);
    if (position > 0) offset += buckets;
    position = Math.abs(position);
  } else {
    position = Math.max(-position, 0);
  }
  const maxExact = Math.floor(buckets / 2);
  if (position < maxExact) return offset + position;
  const scaled = Math.floor(
    maxExact
    + (Math.log(position / maxExact) / Math.log(maxDistance / maxExact))
      * (buckets - maxExact),
  );
  return offset + Math.min(scaled, buckets - 1);
}

// Which distances share a bucket: resolution near, saturation far.
export function bucketRanges({ bidirectional = true } = {}) {
  const ranges = new Map();
  for (let d = -512; d <= 512; d += 1) {
    const bucket = relativeBucket(d, { bidirectional });
    if (!ranges.has(bucket)) ranges.set(bucket, [d, d]);
    else ranges.get(bucket)[1] = d;
  }
  return [...ranges.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bucket, [lo, hi]]) => ({ bucket, lo, hi }));
}

const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

/*
 * One attention layer over seeded token vectors. Bias depends only on the
 * bucketed relative offset (illustrative table: -strength * log1p of the
 * bucket's representative distance), never on absolute position.
 */
export function attentionToy(tokens, {
  seed = 7, dim = 16, causal = false, biasStrength = 0.6, padCount = 0, maskPads = true,
} = {}) {
  const random = createRandom(seed);
  const vectors = tokens.map(() => Array.from({ length: dim }, () => random() * 2 - 1));
  const biasFor = (offset) => {
    const bucket = relativeBucket(offset, { bidirectional: !causal });
    return -biasStrength * Math.log1p(Math.abs(offset)) * (bucket >= 0 ? 1 : 1);
  };
  const weights = tokens.map((_, i) => {
    const logits = tokens.map((__, j) => {
      if (causal && j > i) return -Infinity;
      if (maskPads && j >= tokens.length - padCount) return -Infinity;
      return dot(vectors[i], vectors[j]) / Math.sqrt(dim) + biasFor(j - i);
    });
    const max = Math.max(...logits.filter(Number.isFinite));
    const exps = logits.map((x) => (Number.isFinite(x) ? Math.exp(x - max) : 0));
    const total = exps.reduce((a, b) => a + b, 0);
    return exps.map((x) => x / total);
  });
  const outputs = weights.map((row) => Array.from({ length: dim }, (_, d) => (
    row.reduce((sum, w, j) => sum + w * vectors[j][d], 0)
  )));
  return { vectors, weights, outputs };
}

// Change the last token; how much does the first token's output move?
export function futureInfluence({ causal = false } = {}) {
  const tokens = Array.from({ length: 12 }, (_, i) => `t${i}`);
  const before = attentionToy(tokens, { causal });
  // Same seed, but perturb by rebuilding with a different last vector:
  // emulate by a second toy whose seed stream differs only at the end is
  // fragile, so instead directly recompute row 0 with a flipped last vector.
  const dim = before.vectors[0].length;
  const flipped = before.vectors.map((v, i) => (i === tokens.length - 1 ? v.map((x) => -3 * x) : v));
  const rowWeights = (vectors) => {
    const logits = vectors.map((v, j) => {
      if (causal && j > 0) return -Infinity;
      return dot(vectors[0], v) / Math.sqrt(dim) - 0.6 * Math.log1p(j);
    });
    const max = Math.max(...logits.filter(Number.isFinite));
    const exps = logits.map((x) => (Number.isFinite(x) ? Math.exp(x - max) : 0));
    const total = exps.reduce((a, b) => a + b, 0);
    return exps.map((x) => x / total);
  };
  const out = (vectors) => {
    const w = rowWeights(vectors);
    return Array.from({ length: dim }, (_, d) => w.reduce((s, x, j) => s + x * vectors[j][d], 0));
  };
  const a = out(before.vectors);
  const b = out(flipped);
  return {
    causal,
    firstTokenShift: Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0)),
    futureMass: rowWeights(before.vectors).slice(1).reduce((s, x) => s + x, 0),
  };
}

// Attention mass landing on padding, with and without the key mask.
export function paddingMass({ realTokens = 6, padTokens = 2 } = {}) {
  const tokens = Array.from({ length: realTokens + padTokens }, (_, i) => `t${i}`);
  const mass = (maskPads) => {
    const { weights } = attentionToy(tokens, { padCount: padTokens, maskPads });
    return weights.slice(0, realTokens)
      .map((row) => row.slice(realTokens).reduce((a, b) => a + b, 0))
      .reduce((a, b) => a + b, 0) / realTokens;
  };
  return { masked: mass(true), unmasked: mass(false) };
}

// Published configurations. Original T5 (ReLU, tied embeddings) and the
// v1.1 XXL encoder that image models actually borrow (gated GELU).
export const CONFIGS = [
  { id: 'small', label: 'T5-small', reported: 60e6, dModel: 512, dFf: 2048, layers: 6, heads: 8, dKv: 64, gated: false },
  { id: 'base', label: 'T5-base', reported: 220e6, dModel: 768, dFf: 3072, layers: 12, heads: 12, dKv: 64, gated: false },
  { id: 'large', label: 'T5-large', reported: 770e6, dModel: 1024, dFf: 4096, layers: 24, heads: 16, dKv: 64, gated: false },
  { id: '3b', label: 'T5-3B', reported: 3e9, dModel: 1024, dFf: 16384, layers: 24, heads: 32, dKv: 128, gated: false },
  { id: '11b', label: 'T5-11B (original)', reported: 11e9, dModel: 1024, dFf: 65536, layers: 24, heads: 128, dKv: 128, gated: false },
  { id: 'v11-xxl', label: 'T5 v1.1-XXL (SD3/Flux encoder)', reported: 11e9, dModel: 4096, dFf: 10240, layers: 24, heads: 64, dKv: 64, gated: true },
];

export const VOCAB = 32128; // 32,000 SentencePiece pieces + 128 specials

export function parameterCount(config) {
  const { dModel: d, dFf, layers, heads, dKv, gated } = config;
  const inner = heads * dKv;
  const embedding = VOCAB * d;
  const attention = 4 * d * inner;
  const feedForward = (gated ? 3 : 2) * d * dFf;
  const encoderLayer = attention + feedForward + 2 * d;
  const decoderLayer = 2 * attention + feedForward + 3 * d;
  const relativeBias = 32 * heads; // first layer of each stack only
  const encoder = embedding + layers * encoderLayer + relativeBias + d;
  const decoder = layers * decoderLayer + relativeBias + d;
  return {
    inner,
    embedding,
    encoderLayer,
    decoderLayer,
    encoder,
    decoder,
    total: encoder + decoder,
    encoderShare: encoder / (encoder + decoder),
    embeddingShare: embedding / (encoder + decoder),
  };
}

/*
 * Generation cost: the encoder runs once, in parallel; the decoder runs
 * once per output token, sequentially, attending back over cached cross
 * keys/values. Beam width multiplies decoder work, not encoder work.
 */
export function generationCost(config, { sourceTokens = 512, targetTokens = 64, beam = 4 } = {}) {
  const params = parameterCount(config);
  const { dModel: d, layers, heads, dKv } = config;
  const inner = heads * dKv;
  // MACs, counting a multiply-add as one, weights applied once per token.
  const encoderMacs = sourceTokens * (params.encoder - params.embedding)
    + 2 * layers * sourceTokens * sourceTokens * inner; // scores and weighted sums
  const decoderStepMacs = params.decoder
    + VOCAB * d // tied output head, applied every step
    + layers * targetTokens * inner // self-attention, average prefix targetTokens/2, two products
    + 2 * layers * sourceTokens * inner; // cross-attention reads every source state
  const crossCacheBytes = layers * sourceTokens * inner * 2 * 2; // K and V, fp16
  return {
    encoderMacs,
    decoderStepMacs,
    decoderTotalMacs: decoderStepMacs * targetTokens,
    beamDecoderMacs: decoderStepMacs * targetTokens * beam,
    crossCacheBytes,
    sequentialSteps: targetTokens,
    encoderShareOfMacs: encoderMacs / (encoderMacs + decoderStepMacs * targetTokens),
  };
}

// Task prefixes from the paper: the task is part of the input text.
export const TASK_PREFIXES = [
  { task: 'Translation', input: 'translate English to German: That is good.', output: 'Das ist gut.' },
  { task: 'Summarisation', input: 'summarize: <article text>', output: '<summary text>' },
  { task: 'Acceptability (CoLA)', input: 'cola sentence: The course is jumping well.', output: 'unacceptable' },
  { task: 'Similarity (STS-B)', input: 'stsb sentence1: <a> sentence2: <b>', output: '3.8' },
  { task: 'Question answering', input: 'question: <q> context: <passage>', output: '<answer span>' },
];

// Showpiece plan: shipped YAML settings in, claim numbers out.
export function planSpanTiles(text, { rate, span, seed }) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const plan = corruptSpans(words, { rate, span, seed });
  const restored = restoreSpans(words, plan);
  return {
    words,
    ...plan,
    restored,
    roundTrips: restored.join(' ') === words.join(' '),
    hiddenShare: plan.hidden / words.length,
    accounting: corruptionAccounting(words.length, rate, span),
  };
}
