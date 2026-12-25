/*
 * Frontier architecture accounting from disclosed configs.
 *
 * Every number below is computed from a published config.json (checked
 * 2026-12-24) or is explicitly null. Closed frontier models publish no
 * architecture, so their entry is all nulls: any total/active/KV figure
 * for them in a blog post is a rumour, and this lesson refuses to print
 * one. Reported totals are the vendors' own; computed totals rebuild
 * them from the config dimensions (embeddings, attention, MLP/experts;
 * norms and biases are rounding) and land within ~1%.
 *
 * Conventions: parameter counts in billions; bytes are decimal GB;
 * KV cache in bf16 (2 bytes/element) unless stated; "active" here
 * includes embedding + lm_head, which some vendors exclude — that
 * convention gap is itself one of the findings.
 */

export const CHECKED = '2026-12-24';

export const MODELS = [
  {
    id: 'qwen3-32b',
    name: 'Qwen3-32B',
    year: 2025,
    kind: 'dense, GQA',
    source: 'Qwen/Qwen3-32B config.json',
    reported: { totalB: 32.8, activeB: 32.8 },
    config: {
      hidden: 5120, layers: 64, heads: 64, kvHeads: 8, headDim: 128,
      vocab: 151936, tieEmbeddings: false, context: 40960,
      denseLayers: 64, denseIntermediate: 25600,
      moeLayers: 0, experts: 0, sharedExperts: 0, topK: 0, expertIntermediate: 0,
      attention: 'gqa', slidingLayers: 0, slidingWindow: null,
    },
  },
  {
    id: 'gpt-oss-120b',
    name: 'gpt-oss-120b',
    year: 2025,
    kind: 'MoE, GQA + sliding window',
    source: 'openai/gpt-oss-120b config.json',
    reported: { totalB: 117, activeB: 5.1 },
    config: {
      hidden: 2880, layers: 36, heads: 64, kvHeads: 8, headDim: 64,
      vocab: 201088, tieEmbeddings: false, context: 131072,
      denseLayers: 0, denseIntermediate: 0,
      moeLayers: 36, experts: 128, sharedExperts: 0, topK: 4, expertIntermediate: 2880,
      attention: 'gqa', slidingLayers: 18, slidingWindow: 128,
    },
  },
  {
    id: 'qwen3-235b',
    name: 'Qwen3-235B-A22B',
    year: 2025,
    kind: 'MoE, GQA',
    source: 'Qwen/Qwen3-235B-A22B config.json',
    reported: { totalB: 235, activeB: 22 },
    config: {
      hidden: 4096, layers: 94, heads: 64, kvHeads: 4, headDim: 128,
      vocab: 151936, tieEmbeddings: false, context: 40960,
      denseLayers: 0, denseIntermediate: 0,
      moeLayers: 94, experts: 128, sharedExperts: 0, topK: 8, expertIntermediate: 1536,
      attention: 'gqa', slidingLayers: 0, slidingWindow: null,
    },
  },
  {
    id: 'deepseek-v3',
    name: 'DeepSeek-V3',
    year: 2024,
    kind: 'MoE, MLA',
    source: 'deepseek-ai/DeepSeek-V3 config.json; totals from the V3 paper',
    reported: { totalB: 671, activeB: 37 },
    config: {
      hidden: 7168, layers: 61, heads: 128, kvHeads: null, headDim: null,
      vocab: 129280, tieEmbeddings: false, context: 163840,
      denseLayers: 3, denseIntermediate: 18432,
      moeLayers: 58, experts: 256, sharedExperts: 1, topK: 8, expertIntermediate: 2048,
      attention: 'mla', slidingLayers: 0, slidingWindow: null,
      kvLoraRank: 512, qLoraRank: 1536, qkNopeDim: 128, qkRopeDim: 64, vHeadDim: 128,
    },
  },
  {
    id: 'llama4-maverick',
    name: 'Llama 4 Maverick',
    year: 2025,
    kind: 'MoE, GQA + chunked attention',
    source: 'meta-llama/Llama-4-Maverick-17B-128E config.json; totals from Meta',
    reported: { totalB: 400, activeB: 17 },
    config: {
      hidden: 5120, layers: 48, heads: 40, kvHeads: 8, headDim: 128,
      vocab: 202048, tieEmbeddings: false, context: 1048576,
      denseLayers: 24, denseIntermediate: 16384,
      moeLayers: 24, experts: 128, sharedExperts: 1, topK: 1, expertIntermediate: 8192,
      attention: 'gqa', slidingLayers: 36, slidingWindow: 8192,
    },
  },
  {
    id: 'closed-frontier',
    name: 'Closed frontier model',
    year: null,
    kind: 'undisclosed',
    source: 'no config published; architecture, size and KV layout are not disclosed',
    reported: { totalB: null, activeB: null },
    config: null,
  },
];

export const modelById = (id) => MODELS.find((m) => m.id === id);

const B = 1e9;

/* Parameter breakdown in billions, or null when undisclosed. */
export function paramBreakdown(model) {
  const c = model.config;
  if (!c) return null;
  const embedding = (c.vocab * c.hidden) / B;
  const lmHead = c.tieEmbeddings ? 0 : embedding;
  let attentionPerLayer;
  if (c.attention === 'mla') {
    attentionPerLayer = (
      c.hidden * c.qLoraRank
      + c.qLoraRank * c.heads * (c.qkNopeDim + c.qkRopeDim)
      + c.hidden * (c.kvLoraRank + c.qkRopeDim)
      + c.kvLoraRank * c.heads * (c.qkNopeDim + c.vHeadDim)
      + c.heads * c.vHeadDim * c.hidden
    ) / B;
  } else {
    attentionPerLayer = (
      c.hidden * c.heads * c.headDim
      + 2 * c.hidden * c.kvHeads * c.headDim
      + c.heads * c.headDim * c.hidden
    ) / B;
  }
  const attention = attentionPerLayer * c.layers;
  const denseMlp = (c.denseLayers * 3 * c.hidden * c.denseIntermediate) / B;
  const perExpert = (3 * c.hidden * c.expertIntermediate) / B;
  const expertsTotal = c.moeLayers * (c.experts + c.sharedExperts) * perExpert;
  const expertsActive = c.moeLayers * (c.topK + c.sharedExperts) * perExpert;
  const total = embedding + lmHead + attention + denseMlp + expertsTotal;
  const active = embedding + lmHead + attention + denseMlp + expertsActive;
  return {
    embedding, lmHead, attention, denseMlp, expertsTotal, expertsActive,
    inactiveExperts: expertsTotal - expertsActive,
    total, active,
    activeShare: active / total,
    embeddingShare: (embedding + lmHead) / total,
    embeddingShareOfActive: (embedding + lmHead) / active,
  };
}

/*
 * KV cache elements. GQA caches K and V per kv head; MLA caches one
 * latent (kvLoraRank) plus the shared RoPE key per layer; sliding
 * layers stop growing at the window. Returns total elements held at
 * `context` tokens and the marginal elements each further token adds.
 */
export function kvElements(model, context) {
  const c = model.config;
  if (!c) return null;
  if (c.attention === 'mla') {
    const perToken = c.layers * (c.kvLoraRank + c.qkRopeDim);
    return { total: perToken * context, marginalPerToken: perToken };
  }
  const perLayerToken = 2 * c.kvHeads * c.headDim;
  const fullLayers = c.layers - c.slidingLayers;
  const total = perLayerToken
    * (fullLayers * context + c.slidingLayers * Math.min(context, c.slidingWindow ?? context));
  return { total, marginalPerToken: perLayerToken * fullLayers };
}

export function kvBytes(model, context, bytesPerElement = 2) {
  const kv = kvElements(model, context);
  return kv === null ? null : kv.total * bytesPerElement;
}

/* Counterfactual: same model with MHA (kvHeads = heads). */
export function mhaKvElements(model, context) {
  const c = model.config;
  if (!c || c.attention !== 'gqa') return null;
  return c.layers * 2 * c.heads * c.headDim * context;
}

export function weightBytes(model, bytesPerParam) {
  const p = paramBreakdown(model);
  return p === null ? null : p.total * B * bytesPerParam;
}

/* Decode FLOPs per token: 2 per active weight, plus attention over the
 * cached prefix (scores + weighted sum, full layers only grow). */
export function decodeFlopsPerToken(model, context) {
  const c = model.config;
  const p = paramBreakdown(model);
  if (!c || !p) return null;
  const headDim = c.attention === 'mla' ? c.qkNopeDim + c.qkRopeDim : c.headDim;
  const fullLayers = c.layers - c.slidingLayers;
  const slidingTokens = c.slidingLayers * Math.min(context, c.slidingWindow ?? context);
  const attentionFlops = 2 * 2 * c.heads * headDim
    * (fullLayers * context + slidingTokens);
  return { weights: 2 * p.active * B, attention: attentionFlops, total: 2 * p.active * B + attentionFlops };
}

/*
 * Batch-1 decode reads, per generated token: the active weights once,
 * plus the whole KV cache once. Whichever is larger is the bottleneck
 * a memory-bound decoder actually feels.
 */
export function decodeReads(model, { context, bytesPerParam = 1, kvBytesPerElement = 2 }) {
  const p = paramBreakdown(model);
  const kv = kvBytes(model, context, kvBytesPerElement);
  if (!p || kv === null) return null;
  const activeWeightBytes = p.active * B * bytesPerParam;
  return {
    activeWeightBytes,
    kvReadBytes: kv,
    kvShare: kv / (kv + activeWeightBytes),
    crossoverContext: context * (activeWeightBytes / kv),
  };
}

/* Training compute estimate 6 * active params * tokens (Kaplan/Chinchilla
 * rule; MoE uses active, embeddings usually excluded — labelled estimate). */
export function trainingFlops(activeB, tokens) {
  return 6 * activeB * B * tokens;
}

/*
 * Showpiece plan: one tower per disclosed model, segmented by where the
 * parameters live, plus the closed model as an empty plinth. Heights
 * are sqrt-scaled so a 671B tower and a 33B tower share a plate; the
 * caption says so. Metric switches what the height means.
 */
export function planTowers({ metric = 'total', context = 131072 } = {}) {
  const towers = MODELS.map((model) => {
    const p = paramBreakdown(model);
    if (!p) {
      return {
        id: model.id, name: model.name, disclosed: false,
        segments: [], value: null, total: null, active: null, kvPerTokenKiB: null,
      };
    }
    const kv = kvElements(model, context);
    const segments = [
      { id: 'embedding', label: 'embedding + head', value: p.embedding + p.lmHead },
      { id: 'attention', label: 'attention', value: p.attention },
      { id: 'dense', label: 'dense MLP', value: p.denseMlp },
      { id: 'activeExperts', label: 'active experts', value: p.expertsActive },
      { id: 'inactiveExperts', label: 'inactive experts', value: p.inactiveExperts },
    ].filter((s) => s.value > 0);
    const value = metric === 'active' ? p.active
      : metric === 'kv' ? kv.total * 2 / 1e9
        : p.total;
    return {
      id: model.id, name: model.name, disclosed: true, segments, value,
      total: p.total, active: p.active, activeShare: p.activeShare,
      kvPerTokenKiB: (kv.marginalPerToken * 2) / 1024,
      kvAtContextGB: (kv.total * 2) / 1e9,
    };
  });
  const max = Math.max(...towers.filter((t) => t.disclosed).map((t) => t.value));
  for (const t of towers) t.height = t.disclosed ? Math.sqrt(t.value / max) : 0;
  return { metric, context, towers };
}
