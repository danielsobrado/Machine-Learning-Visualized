import { CACHE_BYTES_PER_ELEMENT, GROUP_COLORS, KV_OPTIONS } from './groupedQueryAttentionConstants.js';

export function validKvHeadOptions(queryHeads) {
  validatePositiveInteger(queryHeads, 'queryHeads');
  return KV_OPTIONS.filter((heads) => heads <= queryHeads && queryHeads % heads === 0);
}

export function modeLabel(queryHeads, kvHeads) {
  validateHeadConfiguration(queryHeads, kvHeads);
  if (kvHeads === queryHeads) return 'Multi-head attention';
  if (kvHeads === 1) return 'Multi-query attention';
  return 'Grouped-query attention';
}

export function buildGroupedQueryStats({ queryHeads, kvHeads, sequenceLength, headDim }) {
  validateHeadConfiguration(queryHeads, kvHeads);
  validatePositiveInteger(sequenceLength, 'sequenceLength');
  validatePositiveInteger(headDim, 'headDim');

  const groupSize = queryHeads / kvHeads;
  const kvElements = sequenceLength * kvHeads * headDim * 2;
  const mhaElements = sequenceLength * queryHeads * headDim * 2;
  const memoryRatio = kvElements / mhaElements;
  const savedPercent = (1 - memoryRatio) * 100;
  const kvCacheBytes = kvElements * CACHE_BYTES_PER_ELEMENT;
  const mhaCacheBytes = mhaElements * CACHE_BYTES_PER_ELEMENT;

  const groups = Array.from({ length: kvHeads }, (_, groupIndex) => {
    const start = groupIndex * groupSize;
    return {
      id: groupIndex,
      color: GROUP_COLORS[groupIndex % GROUP_COLORS.length],
      kvLabel: `KV ${groupIndex + 1}`,
      queryHeads: Array.from({ length: groupSize }, (_, offset) => start + offset + 1),
    };
  });

  return {
    queryHeads,
    kvHeads,
    sequenceLength,
    headDim,
    groupSize,
    kvElements,
    mhaElements,
    memoryRatio,
    savedPercent,
    kvCacheBytes,
    mhaCacheBytes,
    uniqueKvReadRatio: memoryRatio,
    groups,
    label: modeLabel(queryHeads, kvHeads),
  };
}

function validateHeadConfiguration(queryHeads, kvHeads) {
  validatePositiveInteger(queryHeads, 'queryHeads');
  validatePositiveInteger(kvHeads, 'kvHeads');
  if (kvHeads > queryHeads || queryHeads % kvHeads !== 0) {
    throw new RangeError('kvHeads must divide queryHeads and cannot exceed it');
  }
}

function validatePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
}

// --- Audit additions: exact accounting, expansion equivalence, conversion ---
// Convention: dModel = queryHeads * headDim (the standard layout the controls
// imply). Biases excluded; stated on the page.

export function attentionAccounting({ queryHeads, kvHeads, sequenceLength, headDim }) {
  validateHeadConfiguration(queryHeads, kvHeads);
  validatePositiveInteger(sequenceLength, 'sequenceLength');
  validatePositiveInteger(headDim, 'headDim');
  const dModel = queryHeads * headDim;
  const params = {
    q: dModel * dModel,
    k: dModel * kvHeads * headDim,
    v: dModel * kvHeads * headDim,
    o: dModel * dModel,
  };
  params.total = params.q + params.k + params.v + params.o;
  params.mhaTotal = 4 * dModel * dModel;
  return {
    dModel,
    groupSize: queryHeads / kvHeads,
    params,
    paramRatio: params.total / params.mhaTotal,
    // Per decode step, per layer: every query head still scores every cached
    // position. Sharing KV heads does not reduce attention MACs or softmax.
    decodeAttentionMacs: 2 * queryHeads * sequenceLength * headDim,
    softmaxElements: queryHeads * sequenceLength,
    // Projection MACs for one new token (Q, K, V, O).
    projectionMacsPerToken: params.total,
    cacheBytesPerTokenPerLayer: 2 * kvHeads * headDim * CACHE_BYTES_PER_ELEMENT,
    mhaCacheBytesPerTokenPerLayer: 2 * queryHeads * headDim * CACHE_BYTES_PER_ELEMENT,
    // Unique K/V bytes a broadcasting kernel reads per decode step, per layer.
    uniqueKvReadBytesPerStep: sequenceLength * 2 * kvHeads * headDim * CACHE_BYTES_PER_ELEMENT,
    // Materialising repeat_interleave expansion stores/reads the MHA payload.
    expandedCacheBytesPerLayer: sequenceLength * 2 * queryHeads * headDim * CACHE_BYTES_PER_ELEMENT,
  };
}

// repeat_interleave order: contiguous groups [kv0, kv0, kv1, kv1], matching
// query heads [0,1] -> kv0, [2,3] -> kv1. Plain repeat [kv0, kv1, kv0, kv1]
// pairs query heads with the wrong KV head.
export function expandKvHeads(kvHeadsData, groupSize) {
  validatePositiveInteger(groupSize, 'groupSize');
  const expanded = [];
  for (const head of kvHeadsData) {
    for (let copy = 0; copy < groupSize; copy += 1) expanded.push(head);
  }
  return expanded;
}

function softmaxRow(scores) {
  const max = Math.max(...scores);
  const exps = scores.map((score) => Math.exp(score - max));
  const total = exps.reduce((sum, value) => sum + value, 0);
  return exps.map((value) => value / total);
}

// queries: one vector per query head; keys/values: one [positions][headDim]
// matrix per KV head. Grouped computation, no expansion materialised.
export function groupedAttention({ queries, keys, values }) {
  const kvHeads = keys.length;
  const queryHeads = queries.length;
  if (queryHeads % kvHeads !== 0) throw new RangeError('query heads must divide into KV groups');
  const groupSize = queryHeads / kvHeads;
  const headDim = queries[0].length;
  return queries.map((query, head) => {
    const kv = Math.floor(head / groupSize);
    const scores = keys[kv].map((key) => key.reduce((sum, k, i) => sum + k * query[i], 0) / Math.sqrt(headDim));
    const weights = softmaxRow(scores);
    const output = new Array(headDim).fill(0);
    weights.forEach((weight, position) => {
      values[kv][position].forEach((value, i) => { output[i] += weight * value; });
    });
    return { weights, output };
  });
}

function mulberry32(seed) {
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
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

// MHA -> GQA conversion by mean-pooling the KV heads inside one group (the
// Ainslie et al. recipe), on planted heads whose within-group correlation is
// `similarity`. Identical heads pool exactly; unrelated heads do not.
// Seeded and paired: same queries/positions at every similarity.
export function conversionPooling({ seed = 7, groupSize = 4, headDim = 16, positions = 24, similarity = 0.9 } = {}) {
  validatePositiveInteger(groupSize, 'groupSize');
  if (similarity < 0 || similarity > 1) throw new RangeError('similarity must be in [0, 1]');
  const random = mulberry32(seed);
  const matrix = () => Array.from({ length: positions }, () => Array.from({ length: headDim }, () => gaussian(random)));
  const sharedK = matrix();
  const sharedV = matrix();
  const queries = Array.from({ length: groupSize }, () => Array.from({ length: headDim }, () => gaussian(random)));
  const mix = (shared) => {
    const own = matrix();
    return shared.map((row, p) => row.map((value, i) => Math.sqrt(similarity) * value + Math.sqrt(1 - similarity) * own[p][i]));
  };
  const headKeys = Array.from({ length: groupSize }, () => mix(sharedK));
  const headValues = Array.from({ length: groupSize }, () => mix(sharedV));
  const pool = (heads) => heads[0].map((row, p) => row.map((_, i) => heads.reduce((sum, head) => sum + head[p][i], 0) / groupSize));
  const original = groupedAttention({ queries, keys: headKeys, values: headValues });
  const pooled = groupedAttention({ queries, keys: [pool(headKeys)], values: [pool(headValues)] });
  let errorSquared = 0;
  let normSquared = 0;
  let massShift = 0;
  original.forEach((head, h) => {
    head.output.forEach((value, i) => {
      errorSquared += (value - pooled[h].output[i]) ** 2;
      normSquared += value ** 2;
    });
    head.weights.forEach((weight, p) => { massShift += Math.abs(weight - pooled[h].weights[p]); });
  });
  return {
    similarity,
    relativeOutputError: Math.sqrt(errorSquared / normSquared),
    meanMassShift: massShift / groupSize / 2,
  };
}

// Aligned-token bottleneck: if every query head in a group attends the same
// single token, the group's output is Wo applied to copies of one shared
// headDim vector, so the input->output map has rank <= headDim. Against an
// identity target on the groupSize*headDim concat space (what independent
// value heads can realise), the best rank-headDim approximation has this
// relative Frobenius error. Worst case, not typical quality.
export function alignedBottleneckError(groupSize) {
  validatePositiveInteger(groupSize, 'groupSize');
  return Math.sqrt(1 - 1 / groupSize);
}
