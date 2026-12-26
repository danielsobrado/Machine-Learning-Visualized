export const SELF_ATTENTION_TOKENS = Object.freeze([
  Object.freeze({ token: 'The', embedding: Object.freeze([0.2, 0.1, 0.1, 0.0]) }),
  Object.freeze({ token: 'animal', embedding: Object.freeze([1.0, 0.2, 0.1, 0.4]) }),
  Object.freeze({ token: 'crossed', embedding: Object.freeze([0.1, 1.0, 0.2, 0.1]) }),
  Object.freeze({ token: 'street', embedding: Object.freeze([0.0, 0.9, 0.6, 0.2]) }),
  Object.freeze({ token: 'tired', embedding: Object.freeze([0.8, 0.1, 0.3, 0.7]) }),
]);

export const SELF_ATTENTION_PROJECTIONS = Object.freeze({
  query: Object.freeze([
    Object.freeze([0.75, 0.10, 0.15]),
    Object.freeze([0.05, 0.80, 0.10]),
    Object.freeze([0.15, 0.10, 0.70]),
    Object.freeze([0.35, 0.05, 0.30]),
  ]),
  key: Object.freeze([
    Object.freeze([0.80, 0.05, 0.10]),
    Object.freeze([0.10, 0.75, 0.15]),
    Object.freeze([0.10, 0.20, 0.65]),
    Object.freeze([0.25, 0.10, 0.35]),
  ]),
  value: Object.freeze([
    Object.freeze([0.80, 0.10]),
    Object.freeze([0.10, 0.75]),
    Object.freeze([0.35, 0.45]),
    Object.freeze([0.55, 0.25]),
  ]),
});

function requireFiniteVector(vector, name) {
  if (!Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty finite vector`);
  }
}

function requireMatrix(matrix, inputSize, name) {
  if (!Array.isArray(matrix) || matrix.length !== inputSize) {
    throw new RangeError(`${name} must have one row per input feature`);
  }
  const width = matrix[0]?.length;
  if (!width || matrix.some((row) => !Array.isArray(row) || row.length !== width || row.some((value) => !Number.isFinite(value)))) {
    throw new RangeError(`${name} must be a rectangular finite matrix`);
  }
}

export function projectVector(vector, matrix) {
  requireFiniteVector(vector, 'vector');
  requireMatrix(matrix, vector.length, 'matrix');
  return Array.from({ length: matrix[0].length }, (_, column) => (
    vector.reduce((sum, value, row) => sum + value * matrix[row][column], 0)
  ));
}

export function dotProduct(left, right) {
  requireFiniteVector(left, 'left');
  requireFiniteVector(right, 'right');
  if (left.length !== right.length) throw new RangeError('dot product dimensions must match');
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
}

export function softmax(logits, temperature = 1) {
  requireFiniteVector(logits, 'logits');
  if (!Number.isFinite(temperature) || temperature <= 0) throw new RangeError('temperature must be positive');
  const scaled = logits.map((value) => value / temperature);
  const max = Math.max(...scaled);
  const exponentials = scaled.map((value) => Math.exp(value - max));
  const denominator = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / denominator);
}

export function weightedSum(weights, vectors) {
  requireFiniteVector(weights, 'weights');
  if (!Array.isArray(vectors) || vectors.length !== weights.length || vectors.length === 0) {
    throw new RangeError('weights and vectors must have matching non-zero lengths');
  }
  vectors.forEach((vector, index) => requireFiniteVector(vector, `vectors[${index}]`));
  const width = vectors[0].length;
  if (vectors.some((vector) => vector.length !== width)) throw new RangeError('value vectors must share a dimension');
  return Array.from({ length: width }, (_, column) => (
    vectors.reduce((sum, vector, index) => sum + weights[index] * vector[column], 0)
  ));
}

export function buildTokenProjections(tokens = SELF_ATTENTION_TOKENS, projections = SELF_ATTENTION_PROJECTIONS) {
  return tokens.map(({ token, embedding }) => ({
    token,
    embedding: [...embedding],
    q: projectVector(embedding, projections.query),
    k: projectVector(embedding, projections.key),
    v: projectVector(embedding, projections.value),
  }));
}

function maskedSoftmax(scores, blocked, temperature) {
  const visibleScores = scores.filter((_, index) => !blocked[index]);
  const visibleWeights = softmax(visibleScores, temperature);
  let cursor = 0;
  return scores.map((_, index) => {
    if (blocked[index]) return 0;
    const value = visibleWeights[cursor];
    cursor += 1;
    return value;
  });
}

export function attentionRow({
  projections,
  queryIndex,
  causal = false,
  temperature = 1,
  queryFeatureOffset = 0,
  useScaling = true,
}) {
  if (!Array.isArray(projections) || projections.length === 0) throw new TypeError('projections are required');
  if (!Number.isInteger(queryIndex) || queryIndex < 0 || queryIndex >= projections.length) {
    throw new RangeError('queryIndex is outside the token range');
  }
  const baseQuery = projections[queryIndex].q;
  const query = baseQuery.map((value, index) => (index === 0 ? value + queryFeatureOffset : value));
  const scale = Math.sqrt(query.length);
  const blocked = projections.map((_, index) => causal && index > queryIndex);
  const dotProducts = projections.map(({ k }) => dotProduct(query, k));
  const effectiveScale = useScaling ? scale : 1;
  const scaledScores = dotProducts.map((value) => value / effectiveScale);
  const weights = maskedSoftmax(scaledScores, blocked, temperature);
  const output = weightedSum(weights, projections.map(({ v }) => v));
  const winnerIndex = weights.reduce((best, value, index) => (value > weights[best] ? index : best), 0);
  return {
    query,
    scale,
    effectiveScale,
    blocked,
    dotProducts,
    scaledScores,
    weights,
    output,
    winnerIndex,
  };
}

export function attentionMatrix({
  projections,
  causal = false,
  temperature = 1,
  selectedQueryIndex = null,
  queryFeatureOffset = 0,
  useScaling = true,
}) {
  return projections.map((_, queryIndex) => attentionRow({
    projections,
    queryIndex,
    causal,
    temperature,
    useScaling,
    queryFeatureOffset: queryIndex === selectedQueryIndex ? queryFeatureOffset : 0,
  }));
}

export function entropy(probabilities) {
  requireFiniteVector(probabilities, 'probabilities');
  return -probabilities.reduce((sum, probability) => (
    sum + (probability > 0 ? probability * Math.log(probability) : 0)
  ), 0);
}

function standardDeviation(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

// Deterministic PRNG so the scaling demo shows the same vectors on every load.
function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  // Box-Muller; clamp away from 0 so log stays finite.
  const u = Math.max(random(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

/**
 * Why divide by sqrt(d_k)? With q and k components ~ N(0, 1), a dot product
 * over d_k dimensions has variance d_k, so raw scores grow like sqrt(d_k)
 * and softmax saturates. Dividing by sqrt(d_k) keeps score variance ~1 at
 * any head dimension. This simulates one query against `keyCount` keys.
 */
export function scalingSimulation({ dimension, keyCount = 8, seed = 42 } = {}) {
  if (!Number.isInteger(dimension) || dimension < 1) throw new RangeError('dimension must be a positive integer');
  if (!Number.isInteger(keyCount) || keyCount < 2) throw new RangeError('keyCount must be an integer >= 2');
  const random = mulberry32(seed);
  const query = Array.from({ length: dimension }, () => gaussian(random));
  const keys = Array.from({ length: keyCount }, () => (
    Array.from({ length: dimension }, () => gaussian(random))
  ));
  const rawScores = keys.map((key) => dotProduct(query, key));
  const scale = Math.sqrt(dimension);
  const scaledScores = rawScores.map((value) => value / scale);
  const rawWeights = softmax(rawScores);
  const scaledWeights = softmax(scaledScores);
  return {
    dimension,
    scale,
    rawScores,
    scaledScores,
    rawWeights,
    scaledWeights,
    rawStdDev: standardDeviation(rawScores),
    scaledStdDev: standardDeviation(scaledScores),
    rawEntropy: entropy(rawWeights),
    scaledEntropy: entropy(scaledWeights),
    rawMaxWeight: Math.max(...rawWeights),
    scaledMaxWeight: Math.max(...scaledWeights),
  };
}

// --- Audit additions (2026-12-26): content addressing and its limits ---

function gaussianVector(random, dimension) {
  return Array.from({ length: dimension }, () => gaussian(random));
}

/**
 * Planted associative recall: keys are seeded Gaussian vectors, the query is
 * one stored key exactly (content addressing — position never enters), values
 * are seeded unit vectors. Measures how often argmax finds the planted item,
 * how much softmax mass it gets, and the relative error of the mixed value.
 * Identical keys/queries are reused across sequence lengths (prefix), so the
 * sweep is paired.
 */
export function retrievalSweep({ dimension = 16, lengths = [8, 32, 128, 512], trials = 48, seed = 7 } = {}) {
  const maxN = Math.max(...lengths);
  const totals = lengths.map(() => ({ hits: 0, mass: 0, relErr: 0 }));
  for (let trial = 0; trial < trials; trial += 1) {
    const random = mulberry32(seed + trial * 1009);
    const keys = Array.from({ length: maxN }, () => gaussianVector(random, dimension));
    const values = Array.from({ length: maxN }, () => {
      const v = gaussianVector(random, 8);
      const norm = Math.hypot(...v);
      return v.map((x) => x / norm);
    });
    lengths.forEach((n, li) => {
      const target = trial % n;
      const scores = keys.slice(0, n).map((k) => dotProduct(keys[target], k) / Math.sqrt(dimension));
      const weights = softmax(scores);
      if (weights.indexOf(Math.max(...weights)) === target) totals[li].hits += 1;
      totals[li].mass += weights[target];
      const out = weightedSum(weights, values.slice(0, n));
      totals[li].relErr += Math.hypot(...out.map((x, i) => x - values[target][i]));
    });
  }
  return lengths.map((n, li) => ({
    n,
    dimension,
    argmaxAccuracy: totals[li].hits / trials,
    targetMass: totals[li].mass / trials,
    relativeValueError: totals[li].relErr / trials,
  }));
}

/** Permuting tokens permutes outputs identically (no position in the formula);
 * adding position vectors first breaks that. Returns max abs differences. */
export function permutationCheck() {
  const projections = buildTokenProjections();
  const perm = [3, 0, 4, 1, 2];
  const base = attentionMatrix({ projections }).map((row) => row.output);
  const permuted = attentionMatrix({ projections: perm.map((i) => projections[i]) }).map((row) => row.output);
  let plain = 0;
  perm.forEach((orig, pos) => {
    permuted[pos].forEach((x, j) => { plain = Math.max(plain, Math.abs(x - base[orig][j])); });
  });
  // Same tokens, but position vectors added to embeddings before projecting.
  const withPos = (order) => buildTokenProjections(
    order.map((orig, pos) => ({
      token: SELF_ATTENTION_TOKENS[orig].token,
      embedding: SELF_ATTENTION_TOKENS[orig].embedding.map((x, j) => x + (j === pos % 4 ? 0.9 : 0)),
    })),
  );
  const posBase = attentionMatrix({ projections: withPos([0, 1, 2, 3, 4]) }).map((row) => row.output);
  const posPerm = attentionMatrix({ projections: withPos(perm) }).map((row) => row.output);
  let positioned = 0;
  perm.forEach((orig, pos) => {
    posPerm[pos].forEach((x, j) => { positioned = Math.max(positioned, Math.abs(x - posBase[orig][j])); });
  });
  return { plainMaxDiff: plain, positionedMaxDiff: positioned };
}

/** Softmax dilution: one target with score advantage `gap` over n-1 equal
 * distractors. Keeping half the mass needs gap = ln(n-1). */
export function dilution({ n, gap }) {
  const weight = 1 / (1 + (n - 1) * Math.exp(-gap));
  return { n, gap, targetWeight: weight, gapForHalf: Math.log(n - 1) };
}

/** Identical keys are inseparable: m copies split mass exactly, whatever
 * values they carry. Returns per-copy and total weight at equal scores. */
export function duplicateKeys({ copies, others = 0, gap = 0 }) {
  const denom = copies * Math.exp(gap) + others;
  return { copies, perCopy: Math.exp(gap) / denom, total: (copies * Math.exp(gap)) / denom };
}

function matrixRank(matrix, tol = 1e-9) {
  const a = matrix.map((row) => [...row]);
  let rank = 0;
  for (let col = 0; col < a[0].length && rank < a.length; col += 1) {
    let pivot = rank;
    for (let r = rank + 1; r < a.length; r += 1) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (Math.abs(a[pivot][col]) < tol) continue;
    [a[rank], a[pivot]] = [a[pivot], a[rank]];
    for (let r = 0; r < a.length; r += 1) {
      if (r === rank) continue;
      const factor = a[r][col] / a[rank][col];
      for (let c = col; c < a[0].length; c += 1) a[r][c] -= factor * a[rank][c];
    }
    rank += 1;
  }
  return rank;
}

/**
 * Rank and convex-hull limits. Scores QK^T have rank at most d_k, so a target
 * score pattern of higher rank cannot be represented: a permutation matrix
 * (all singular values 1) keeps relative Frobenius error sqrt((n-r)/n) under
 * the best rank-r approximation. And each output is a convex combination of
 * values: inside their hull, norm at most the largest value norm.
 */
export function rankAndHull({ n = 8, dimension = 3, seed = 11 } = {}) {
  const random = mulberry32(seed);
  const q = Array.from({ length: n }, () => gaussianVector(random, dimension));
  const k = Array.from({ length: n }, () => gaussianVector(random, dimension));
  const scores = q.map((qi) => k.map((kj) => dotProduct(qi, kj) / Math.sqrt(dimension)));
  const projections = buildTokenProjections();
  const rows = attentionMatrix({ projections });
  const maxValueNorm = Math.max(...projections.map(({ v }) => Math.hypot(...v)));
  const maxOutputNorm = Math.max(...rows.map(({ output }) => Math.hypot(...output)));
  return {
    n, dimension,
    scoreRank: matrixRank(scores),
    permutationBestRelativeError: Math.sqrt((n - dimension) / n),
    maxValueNorm, maxOutputNorm,
  };
}

/**
 * Multi-head accounting at fixed width d: splitting into h heads keeps
 * projection parameters (4d^2 with output) and attention MACs (2N^2 d)
 * constant, while giving h separate row-stochastic mixes of dimension d/h.
 * Planted two-source case: one head's convex mix of [1,0] and [0,1] cannot
 * reach [1,1] (best error sqrt(1/2)); two heads each take one source and the
 * concatenation, after the output projection, reaches it exactly.
 */
export function multiHeadAccounting({ d = 64, n = 128, headsList = [1, 2, 4, 8] } = {}) {
  const rows = headsList.map((heads) => ({
    heads,
    headDim: d / heads,
    projectionParams: 4 * d * d,
    attentionMacs: 2 * n * n * d,
    mixes: heads,
  }));
  // Best single convex mix w*[1,0] + (1-w)*[0,1] against target [1,1]: w=1/2.
  const singleHeadError = Math.hypot(0.5 - 1, 0.5 - 1);
  return { d, n, rows, singleHeadError, twoHeadError: 0 };
}

/** Q/K/V roles are not symmetric: swapping Wq and Wk changes the weights;
 * scaling Wq by c is exactly temperature 1/c; Wv never touches the weights. */
export function roleAsymmetry() {
  const base = buildTokenProjections();
  const swapped = buildTokenProjections(SELF_ATTENTION_TOKENS, {
    query: SELF_ATTENTION_PROJECTIONS.key,
    key: SELF_ATTENTION_PROJECTIONS.query,
    value: SELF_ATTENTION_PROJECTIONS.value,
  });
  const wBase = attentionRow({ projections: base, queryIndex: 4 }).weights;
  const wSwap = attentionRow({ projections: swapped, queryIndex: 4 }).weights;
  const matrix = attentionMatrix({ projections: base }).map((row) => row.weights);
  const asymmetry = Math.max(...matrix.flatMap((row, i) => row.map((x, j) => Math.abs(x - matrix[j][i]))));
  const scaledQ = base.map((p) => ({ ...p, q: p.q.map((x) => x * 2) }));
  const wScaledQ = attentionRow({ projections: scaledQ, queryIndex: 4 }).weights;
  const wHalfTemp = attentionRow({ projections: base, queryIndex: 4, temperature: 0.5 }).weights;
  const otherV = base.map((p) => ({ ...p, v: p.v.map((x) => x * 3 + 1) }));
  const rowOtherV = attentionRow({ projections: otherV, queryIndex: 4 });
  const maxDiff = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  return {
    swapMaxWeightDiff: maxDiff(wBase, wSwap),
    matrixAsymmetry: asymmetry,
    scaleQueryVsTemperatureDiff: maxDiff(wScaledQ, wHalfTemp),
    valueChangeWeightDiff: maxDiff(wBase, rowOtherV.weights),
  };
}

export function planSelfAttention() {
  return {
    retrieval16: retrievalSweep({ dimension: 16 }),
    retrieval4: retrievalSweep({ dimension: 4 }),
    permutation: permutationCheck(),
    dilution128: dilution({ n: 128, gap: 2 }),
    dilution8192: dilution({ n: 8192, gap: 2 }),
    duplicates: duplicateKeys({ copies: 4, others: 4, gap: 1 }),
    rankHull: rankAndHull(),
    multiHead: multiHeadAccounting(),
    roles: roleAsymmetry(),
  };
}
