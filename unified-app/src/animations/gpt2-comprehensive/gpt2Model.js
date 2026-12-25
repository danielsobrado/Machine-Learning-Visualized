import { createRandom } from '../../components/terrain/terrainModel.js';

/*
 * GPT-2, counted the way the released checkpoints count.
 *
 * Convention used everywhere in this lesson (and in the showpiece): every
 * parameter is counted once, biases and layer-norm gains/biases included,
 * the token table counted once because the output head is tied to it, and
 * the final layer norm included. Under that convention the four released
 * sizes are exactly 124,439,808 / 354,823,168 / 774,030,080 /
 * 1,557,611,200. The paper's table rounds differently (117M / 345M / 762M /
 * 1,542M); those are the same architectures under a different, unstated
 * accounting, not different models. Say which convention you mean.
 */

export const VOCABULARY = 50257;
export const CONTEXT = 1024;
export const LAYER_NORM_EPSILON = 1e-5;
export const END_OF_TEXT = 50256;

export const GPT2_CONFIGS = [
  { id: 'small', label: 'Small', layers: 12, heads: 12, width: 768, paperMillions: 117 },
  { id: 'medium', label: 'Medium', layers: 24, heads: 16, width: 1024, paperMillions: 345 },
  { id: 'large', label: 'Large', layers: 36, heads: 20, width: 1280, paperMillions: 762 },
  { id: 'xl', label: 'XL', layers: 48, heads: 25, width: 1600, paperMillions: 1542 },
].map((config) => ({ ...config, vocabulary: VOCABULARY, context: CONTEXT }));

export function configById(id) {
  const config = GPT2_CONFIGS.find((entry) => entry.id === id);
  if (!config) throw new Error(`unknown GPT-2 size ${id}`);
  return config;
}

// A dense layer from `from` to `to` has from*to weights and `to` biases.
// GPT-2 keeps biases everywhere, including the fused QKV projection.
const dense = (from, to) => from * to + to;

export function countWeights(config) {
  const { vocabulary, context, width: d, layers } = config;
  const block = dense(d, 3 * d) // fused c_attn: Q, K, V in one projection
    + dense(d, d) // attention output projection
    + dense(d, 4 * d) // MLP up
    + dense(4 * d, d) // MLP down
    + 2 * (2 * d); // two pre-LNs, gain + bias each
  return {
    tokenEmbedding: vocabulary * d,
    positionEmbedding: context * d,
    perBlock: block,
    blocks: layers * block,
    finalNorm: 2 * d,
    // Tied head: the token table is reused, so it adds nothing here.
    total: (vocabulary + context) * d + layers * block + 2 * d,
  };
}

// What tying saves: a second vocabulary-by-width table that never exists.
export function tyingSaving(config) {
  const { total } = countWeights(config);
  const table = config.vocabulary * config.width;
  return { table, shareOfTotal: table / total, untiedTotal: total + table };
}

/*
 * KV cache for one sequence: keys and values, every layer, every cached
 * position, full width (GPT-2 has no grouped-query sharing: heads split
 * the width, they do not shrink it). Context beyond the 1,024 learned
 * positions is flagged, not silently priced: vanilla GPT-2 has no
 * position vector to add there.
 */
export function kvCacheBytes(config, context = config.context, bytesPerValue = 2) {
  return 2 * config.layers * context * config.width * bytesPerValue;
}

export function kvCacheInfo(config, context = config.context, bytesPerValue = 2) {
  const bytes = kvCacheBytes(config, context, bytesPerValue);
  return {
    bytes,
    mebibytes: bytes / (1024 * 1024),
    perTokenBytes: kvCacheBytes(config, 1, bytesPerValue),
    overflow: context > config.context,
  };
}

/*
 * Causal attention weights from raw scores: row i may read columns
 * j <= i; future columns are exactly zero, and every row sums to one.
 * Masking happens before the softmax (equivalently, -inf scores), never
 * by zeroing weights afterwards without renormalising.
 */
export function attentionWeights(scores) {
  return scores.map((row, i) => {
    const allowed = row.slice(0, i + 1);
    const top = Math.max(...allowed);
    const raised = allowed.map((score) => Math.exp(score - top));
    const total = raised.reduce((sum, value) => sum + value, 0);
    return row.map((_, j) => (j <= i ? raised[j] / total : 0));
  });
}

// Pre-LN layer norm with the released epsilon, gain and bias applied.
export function layerNorm(x, gain, bias, epsilon = LAYER_NORM_EPSILON) {
  const mean = x.reduce((sum, value) => sum + value, 0) / x.length;
  const variance = x.reduce((sum, value) => sum + (value - mean) ** 2, 0) / x.length;
  const scale = 1 / Math.sqrt(variance + epsilon);
  return x.map((value, i) => (value - mean) * scale * (gain?.[i] ?? 1) + (bias?.[i] ?? 0));
}

// The released activation is the tanh approximation, gelu_new in the
// config, not the exact erf GELU and not ReLU.
export function geluNew(x) {
  return 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3)));
}

/*
 * Next-token sampling, in the order this lesson states: divide logits by
 * temperature, softmax, sort descending, cut to top-k, then cut to the
 * smallest prefix whose cumulative probability reaches top-p (the token
 * that crosses the threshold is kept, so kept mass can exceed p), then
 * renormalise the survivors to sum to one before drawing. Temperature 0
 * is greedy. Drawing uses a seeded generator so a run replays exactly.
 */
export function samplingDistribution(logits, { temperature = 1, topK = 0, topP = 1 } = {}) {
  const scaled = temperature > 0 ? logits.map((logit) => logit / temperature) : [...logits];
  const top = Math.max(...scaled);
  const raised = scaled.map((logit) => Math.exp(logit - top));
  const total = raised.reduce((sum, value) => sum + value, 0);
  let ranked = raised
    .map((value, index) => ({ index, raw: value / total }))
    .sort((a, b) => b.raw - a.raw || a.index - b.index);
  if (temperature === 0) ranked = ranked.slice(0, 1);
  if (topK > 0) ranked = ranked.slice(0, topK);
  if (topP < 1) {
    let cumulative = 0;
    const kept = [];
    for (const entry of ranked) {
      kept.push(entry);
      cumulative += entry.raw;
      if (cumulative >= topP) break;
    }
    ranked = kept;
  }
  const keptMass = ranked.reduce((sum, entry) => sum + entry.raw, 0);
  return {
    kept: ranked.map((entry) => ({ ...entry, probability: entry.raw / keptMass })),
    keptMass,
  };
}

export function sampleNext(logits, { temperature = 1, topK = 0, topP = 1, random } = {}) {
  const { kept, keptMass } = samplingDistribution(logits, { temperature, topK, topP });
  if (temperature === 0 || kept.length === 1) {
    return { index: kept[0].index, probability: kept[0].probability, kept, keptMass };
  }
  const draw = (random ?? createRandom(1))();
  let cumulative = 0;
  for (const entry of kept) {
    cumulative += entry.probability;
    if (draw < cumulative) return { index: entry.index, probability: entry.probability, kept, keptMass };
  }
  const last = kept.at(-1);
  return { index: last.index, probability: last.probability, kept, keptMass };
}

/*
 * A reproduction recipe's schedule (nanoGPT/llm.c style for the small
 * model), labelled as such: the GPT-2 paper does not publish every
 * training constant, so these numbers must not be quoted as OpenAI's.
 * Linear warmup, then a true cosine decay to the floor — not a bezier
 * that merely looks like one.
 */
export const REPRODUCTION_RECIPE = { peak: 6e-4, floor: 6e-5, warmup: 2000, total: 600000 };

export function lrAt(step, { peak, floor, warmup, total } = REPRODUCTION_RECIPE) {
  if (step < warmup) return (peak * step) / warmup;
  if (step >= total) return floor;
  const ratio = (step - warmup) / (total - warmup);
  return floor + 0.5 * (peak - floor) * (1 + Math.cos(Math.PI * ratio));
}

/*
 * Gradient accumulation: microbatch gradients are averaged, so each
 * microbatch loss is divided by the number of accumulation steps before
 * backward. Forgetting that division multiplies the effective gradient
 * (and roughly the step) by the step count.
 */
export function accumulatedGradient(microGradients) {
  const steps = microGradients.length;
  return microGradients[0].map((_, i) => microGradients.reduce((sum, grad) => sum + grad[i], 0) / steps);
}

export function effectiveBatchTokens({ microBatch, sequence, steps, devices = 1 }) {
  return microBatch * sequence * steps * devices;
}

/*
 * Approximate decode cost per generated token, in multiply-adds, ignoring
 * biases, norms and the softmax itself. With a KV cache only the new
 * token is projected (12 d^2 per layer: fused QKV, output, MLP up/down)
 * and attention reads the cached prefix (2 * context * d per layer), so
 * a step is O(d^2 + context*d), not O(context^2). Without a cache the
 * whole prefix is recomputed, multiplying the projection term by the
 * context length. Prefill of a prompt is the quadratic part.
 */
export function decodeCost(config, context) {
  const d = config.width;
  const projections = config.layers * 12 * d * d;
  const attentionRead = config.layers * 2 * context * d;
  return {
    withCache: projections + attentionRead,
    withoutCache: context * projections + attentionRead,
    attentionRead,
    projections,
  };
}

// Verified against the released GPT-2 tokenizer. A leading space belongs
// to the following token, so "hello" and " hello" are different ids, and
// case is not folded: HELLO has no single entry and splits in three.
export const TOKEN_EXAMPLES = [
  { text: 'Hello', ids: [15496] },
  { text: ' world', ids: [995] },
  { text: 'hello', ids: [31373] },
  { text: ' hello', ids: [23748] },
  { text: 'HELLO', ids: [13909, 3069, 46] },
  { text: '<|endoftext|>', ids: [END_OF_TEXT] },
];
