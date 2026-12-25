/*
 * Long context: advertised length vs effective length.
 * 1. Seeded attention-retrieval toy: planted needle keys, random and
 *    similar distractors, planted U-shaped position bias. Exact scores,
 *    softmax mass, ranks, success. Mechanism demo, not a model measure.
 * 2. Accounting from disclosed configs (checked 2026-12-24). Closed
 *    models are null: no config, no numbers.
 */
export function createRandom(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let v = Math.imul(state ^ (state >>> 15), 1 | state);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussian(random) {
  let u = 0;
  while (u === 0) u = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}
const DIM = 32;
export function positionBias(fraction, edgeBoost = 0.18) {
  const tau = 0.08;
  return edgeBoost * (Math.exp(-fraction / tau) + Math.exp(-(1 - fraction) / tau));
}
export function retrievalTrial({
  tokens = 4096, position = 0.5, needles = 1, similarShare = 0.02,
  needleAlignment = 0.82, similarAlignment = 0.58, edgeBoost = 0.18,
  temperature = 0.08, seed = 1,
} = {}) {
  const random = createRandom(seed);
  const needleIdx = new Set();
  for (let i = 0; i < needles; i += 1) {
    const f = needles === 1 ? position
      : Math.min(0.98, Math.max(0.02, position + (i - (needles - 1) / 2) * 0.18));
    needleIdx.add(Math.round(f * (tokens - 1)));
  }
  const scores = new Array(tokens);
  const isNeedle = new Array(tokens).fill(false);
  const isSimilar = new Array(tokens).fill(false);
  for (let i = 0; i < tokens; i += 1) {
    const f = tokens === 1 ? 1 : i / (tokens - 1);
    // Only q.k matters: needle/similar alignments carry seeded noise,
    // random keys have dot sd 1/sqrt(DIM). Exact marginals, fast.
    let align;
    if (needleIdx.has(i)) { align = needleAlignment + 0.05 * gaussian(random); isNeedle[i] = true; }
    else if (random() < similarShare) { align = similarAlignment + 0.09 * gaussian(random); isSimilar[i] = true; }
    else align = gaussian(random) / Math.sqrt(DIM);
    scores[i] = align + positionBias(f, edgeBoost);
  }
  const max = Math.max(...scores);
  let denom = 0;
  const raw = scores.map((s) => { const w = Math.exp((s - max) / temperature); denom += w; return w; });
  const weights = raw.map((w) => w / denom);
  let needleMass = 0; let similarMass = 0; let bestDistractor = -Infinity;
  let worstNeedle = Infinity; let needleRankSum = 0;
  const order = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
  const rankOf = new Array(tokens);
  order.forEach(([, i], r) => { rankOf[i] = r + 1; });
  for (let i = 0; i < tokens; i += 1) {
    if (isNeedle[i]) {
      needleMass += weights[i]; worstNeedle = Math.min(worstNeedle, scores[i]);
      needleRankSum += rankOf[i];
    } else {
      if (isSimilar[i]) similarMass += weights[i];
      bestDistractor = Math.max(bestDistractor, scores[i]);
    }
  }
  return {
    success: worstNeedle > bestDistractor, needleMass, similarMass,
    meanNeedleRank: needleRankSum / needles, margin: worstNeedle - bestDistractor,
    scores, isNeedle, isSimilar, weights,
  };
}
export function retrievalRate({ trials = 40, seed = 1000, ...opts } = {}) {
  let success = 0; let mass = 0; let rank = 0; let margin = 0;
  for (let t = 0; t < trials; t += 1) {
    const r = retrievalTrial({ ...opts, seed: seed + t * 7919 });
    if (r.success) success += 1;
    mass += r.needleMass; rank += r.meanNeedleRank; margin += r.margin;
  }
  return { successRate: success / trials, needleMass: mass / trials,
    meanNeedleRank: rank / trials, margin: margin / trials, trials };
}
export function positionSweep(opts = {}) {
  return [0.02, 0.1, 0.25, 0.5, 0.75, 0.9, 0.98].map((position) => ({
    position, ...retrievalRate({ ...opts, position }),
  }));
}
export function lengthSweep(opts = {}) {
  return [512, 1024, 2048, 4096, 8192, 16384, 32768].map((tokens) => ({
    tokens, ...retrievalRate({ ...opts, tokens, trials: opts.trials ?? 24 }),
  }));
}
export function effectiveLength({ threshold = 0.8, ...opts } = {}) {
  const rows = lengthSweep(opts);
  const ok = rows.filter((r) => r.successRate >= threshold);
  return { rows, effective: ok.length ? ok[ok.length - 1].tokens : null, threshold };
}
/*
 * RAG crossover paired on corpus size. Full: toy over corpus/16
 * positions (labelled scale). RAG: seeded retriever recall@k, then
 * reader toy over k chunks. Neither stage sees the answer.
 */
export function ragCrossover({
  corpusTokens = 262144, chunkTokens = 1024, topK = 8,
  retrieverSignal = 3.2, similarShare = 0.02, trials = 40, seed = 5000,
} = {}) {
  const chunks = Math.max(1, Math.round(corpusTokens / chunkTokens));
  const toyScale = 16;
  const full = retrievalRate({
    tokens: Math.max(64, Math.round(corpusTokens / toyScale)),
    similarShare, trials: 24, seed,
  });
  let recalled = 0;
  for (let t = 0; t < trials; t += 1) {
    const random = createRandom(seed + 100000 + t * 104729);
    const gold = retrieverSignal + gaussian(random);
    let above = 0;
    for (let c = 0; c < chunks - 1; c += 1) {
      const mean = random() < similarShare * 8 ? 1.6 : 0;
      if (mean + gaussian(random) > gold) above += 1;
    }
    if (above < topK) recalled += 1;
  }
  const recall = recalled / trials;
  const reader = retrievalRate({
    tokens: Math.max(64, Math.round((topK * chunkTokens) / toyScale)),
    similarShare, trials: 24, seed: seed + 7,
  });
  return { chunks, recall, readerSuccess: reader.successRate,
    ragSuccess: recall * reader.successRate, fullSuccess: full.successRate,
    readerTokens: topK * chunkTokens, tokenRatio: (topK * chunkTokens) / corpusTokens };
}
export const CONFIGS = [
  { id: 'qwen3-32b', name: 'Qwen3-32B', kind: 'dense, GQA',
    source: 'Qwen/Qwen3-32B config.json (checked 2026-12-24)',
    configContext: 40960, layers: 64, heads: 64, kvHeads: 8, headDim: 128,
    attention: 'gqa', slidingLayers: 0, slidingWindow: null, latentPerToken: null },
  { id: 'gpt-oss-120b', name: 'gpt-oss-120b', kind: 'MoE, GQA + sliding',
    source: 'openai/gpt-oss-120b config.json (checked 2026-12-24)',
    configContext: 131072, layers: 36, heads: 64, kvHeads: 8, headDim: 64,
    attention: 'gqa', slidingLayers: 18, slidingWindow: 128, latentPerToken: null },
  { id: 'deepseek-v3', name: 'DeepSeek-V3', kind: 'MoE, MLA',
    source: 'deepseek-ai/DeepSeek-V3 config.json (checked 2026-12-24)',
    configContext: 163840, layers: 61, heads: 128, kvHeads: null, headDim: 128,
    attention: 'mla', slidingLayers: 0, slidingWindow: null, latentPerToken: 576 },
  { id: 'closed', name: 'Closed frontier model', kind: 'undisclosed',
    source: 'no config published', configContext: null, layers: null, heads: null,
    kvHeads: null, headDim: null, attention: null, slidingLayers: null,
    slidingWindow: null, latentPerToken: null },
];
export function kvBytes(config, tokens, bytesPerElement = 2) {
  if (!config || config.layers == null) return null;
  if (config.attention === 'mla') {
    return tokens * config.layers * config.latentPerToken * bytesPerElement;
  }
  const perLayerToken = 2 * config.kvHeads * config.headDim * bytesPerElement;
  const fullLayers = config.layers - config.slidingLayers;
  const slidingTokens = Math.min(tokens, config.slidingWindow ?? tokens);
  return perLayerToken * (fullLayers * tokens + config.slidingLayers * slidingTokens);
}
export function causalPairs(tokens) { return (tokens * (tokens + 1)) / 2; }
export function attentionMacs(config, tokens) {
  if (!config || config.layers == null) return null;
  const dim = config.attention === 'mla' ? config.latentPerToken : config.headDim;
  const perPair = config.layers * config.heads * 2 * dim;
  return { prefill: causalPairs(tokens) * perPair,
    decodePerToken: tokens * perPair, kvReadPerDecodeToken: kvBytes(config, tokens) };
}
export function promptCacheCost({ prefixTokens, suffixTokens, questions, outputTokens = 256 }) {
  const uncached = questions * causalPairs(prefixTokens + suffixTokens);
  const cached = causalPairs(prefixTokens)
    + questions * (suffixTokens * prefixTokens + causalPairs(suffixTokens));
  const decodePairs = questions * outputTokens * (prefixTokens + suffixTokens);
  return { uncachedPrefillPairs: uncached, cachedPrefillPairs: cached, decodePairs,
    prefillSavedShare: 1 - cached / uncached,
    totalSavedShare: 1 - (cached + decodePairs) / (uncached + decodePairs) };
}
export function unseenDistanceShare(tokens, trainTokens) {
  if (tokens <= trainTokens) return 0;
  return causalPairs(tokens - trainTokens) / causalPairs(tokens);
}
export function extrapolationRows(trainTokens = 8192) {
  return [1, 2, 4, 8, 16].map((factor) => ({
    factor, tokens: trainTokens * factor,
    unseenShare: unseenDistanceShare(trainTokens * factor, trainTokens),
    neighbourAngleScale: 1 / factor,
  }));
}
export function planNeedle({ tokens = 4096, position = 0.5, similarShare = 0.02, seed = 7 } = {}) {
  const trial = retrievalTrial({ tokens, position, similarShare, seed });
  const blocks = 96;
  const per = Math.ceil(tokens / blocks);
  const cells = [];
  for (let b = 0; b < blocks; b += 1) {
    let mass = 0; let needle = false; let similar = false; let best = -Infinity;
    for (let i = b * per; i < Math.min(tokens, (b + 1) * per); i += 1) {
      mass += trial.weights[i];
      if (trial.isNeedle[i]) needle = true;
      if (trial.isSimilar[i]) similar = true;
      best = Math.max(best, trial.scores[i]);
    }
    cells.push({ fraction: (b + 0.5) / blocks, mass, needle, similar, best });
  }
  const exact = retrievalRate({ tokens, position, similarShare, trials: 32, seed: 1000 });
  const edge = retrievalRate({ tokens, position: 0.98, similarShare, trials: 32, seed: 1000 });
  return { cells, tokens, position, needleMass: trial.needleMass, success: trial.success,
    exactSuccess: exact.successRate, exactMass: exact.needleMass, edgeSuccess: edge.successRate };
}
