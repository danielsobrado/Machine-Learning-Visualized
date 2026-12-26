function requireVector(vector, name) {
  if (!Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty finite vector`);
  }
}

function requireMatrix(matrix, name) {
  if (!Array.isArray(matrix) || matrix.length === 0) throw new TypeError(`${name} must be a non-empty matrix`);
  matrix.forEach((row, index) => requireVector(row, `${name}[${index}]`));
  const width = matrix[0].length;
  if (matrix.some((row) => row.length !== width)) throw new RangeError(`${name} rows must have equal length`);
}

export function dotProduct(first, second) {
  requireVector(first, 'first');
  requireVector(second, 'second');
  if (first.length !== second.length) throw new RangeError('vectors must have equal dimension');
  return first.reduce((sum, value, index) => sum + value * second[index], 0);
}

export function softmax(logits) {
  requireVector(logits, 'logits');
  const max = Math.max(...logits);
  const exponentials = logits.map((value) => Math.exp(value - max));
  const denominator = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / denominator);
}

export function entropy(probabilities) {
  requireVector(probabilities, 'probabilities');
  const sum = probabilities.reduce((total, value) => total + value, 0);
  if (probabilities.some((value) => value < 0) || Math.abs(sum - 1) > 1e-9) throw new RangeError('probabilities must be non-negative and sum to one');
  return -probabilities.reduce((total, probability) => total + (probability === 0 ? 0 : probability * Math.log(probability)), 0);
}

export function weightedSum(weights, values) {
  requireVector(weights, 'weights');
  requireMatrix(values, 'values');
  if (weights.length !== values.length) throw new RangeError('weights and values must have matching rows');
  const sum = weights.reduce((total, value) => total + value, 0);
  if (Math.abs(sum - 1) > 1e-9 || weights.some((value) => value < 0)) throw new RangeError('weights must be a probability distribution');
  return Array.from({ length: values[0].length }, (_, column) => (
    values.reduce((total, row, index) => total + weights[index] * row[column], 0)
  ));
}

export function scaledDotProductAttention({ query, keys, values, scale = true }) {
  requireVector(query, 'query');
  requireMatrix(keys, 'keys');
  requireMatrix(values, 'values');
  if (keys.length !== values.length) throw new RangeError('keys and values must have matching rows');
  if (keys.some((key) => key.length !== query.length)) throw new RangeError('query and key dimensions must match');
  const divisor = scale ? Math.sqrt(query.length) : 1;
  const scores = keys.map((key) => dotProduct(query, key) / divisor);
  const weights = softmax(scores);
  return { scores, weights, output: weightedSum(weights, values), divisor };
}

export function qkvExperiment(query = [1, 0]) {
  requireVector(query, 'query');
  if (query.length !== 2) throw new RangeError('qkvExperiment query must have dimension 2');
  const keys = [[1, 0], [0, 1], [-1, 0]];
  const values = [[8, 1], [0, 6], [-4, 2]];
  return { query: [...query], keys, values, ...scaledDotProductAttention({ query, keys, values }) };
}

export function scalingExperiment(dimension) {
  if (!Number.isInteger(dimension) || dimension <= 0) throw new RangeError('dimension must be a positive integer');
  const baseScores = [1, 0, -1];
  const rawScores = baseScores.map((value) => value * Math.sqrt(dimension));
  const scaledScores = baseScores;
  const rawWeights = softmax(rawScores);
  const scaledWeights = softmax(scaledScores);
  return {
    dimension,
    rawScores,
    scaledScores,
    rawWeights,
    scaledWeights,
    rawEntropy: entropy(rawWeights),
    scaledEntropy: entropy(scaledWeights),
  };
}

export function multiHeadExperiment() {
  const values = [[1], [5], [9]];
  const headAScores = [2, 0, -1];
  const headBScores = [-1, 0, 2];
  const headAWeights = softmax(headAScores);
  const headBWeights = softmax(headBScores);
  const headAOutput = weightedSum(headAWeights, values)[0];
  const headBOutput = weightedSum(headBWeights, values)[0];
  return {
    values,
    headAScores,
    headBScores,
    headAWeights,
    headBWeights,
    headAOutput,
    headBOutput,
    concatenated: [headAOutput, headBOutput],
    averaged: (headAOutput + headBOutput) / 2,
  };
}

export function selfAttentionExperiment() {
  const tokenNames = ['red', 'fox', 'runs'];
  const embeddings = [[1, 0], [0.8, 0.2], [0, 1]];
  const rows = embeddings.map((query) => scaledDotProductAttention({ query, keys: embeddings, values: embeddings }));
  return { tokenNames, embeddings, rows };
}

export function attentionInterpretationTrap() {
  const caseA = {
    label: 'Diffuse weights, different values',
    weights: [0.5, 0.5],
    values: [[0], [2]],
  };
  const caseB = {
    label: 'Sharp weights, identical values',
    weights: [0.9, 0.1],
    values: [[1], [1]],
  };
  const outputA = weightedSum(caseA.weights, caseA.values)[0];
  const outputB = weightedSum(caseB.weights, caseB.values)[0];
  return { ...{ caseA, caseB }, outputA, outputB, outputsMatch: Math.abs(outputA - outputB) < 1e-12 };
}

// --- Multi-head audit additions (2026-12-26) ---
// Planted/hand-set constructions, disclosed as such in the panel: they prove
// what splitting can and cannot buy, they are not trained heads.

export function headSplitAccounting({ dModel = 64, sequenceLength = 128, headCounts = [1, 2, 4, 8, 16, 32] } = {}) {
  if (!Number.isInteger(dModel) || dModel <= 0) throw new RangeError('dModel must be a positive integer');
  return headCounts.map((heads) => {
    if (!Number.isInteger(heads) || heads <= 0 || dModel % heads !== 0) throw new RangeError('heads must divide dModel');
    const headDim = dModel / heads;
    return {
      heads,
      headDim,
      // Q, K, V and output projections, biases excluded: 4*d^2 for any split.
      projectionParams: 4 * dModel * dModel,
      // QK^T plus AV MACs for one query over the sequence: 2*N*d, any split.
      attentionMacsPerQuery: 2 * sequenceLength * dModel,
      // What does grow: one softmax row per head.
      softmaxElementsPerQuery: heads * sequenceLength,
      // MHA KV cache bytes per token per layer at bf16: K and V, 2*d numbers.
      kvBytesPerToken: 2 * dModel * 2,
      // Score matrix rank is at most headDim; relative Frobenius error of the
      // best rank-headDim approximation to a 16x16 identity score pattern
      // (all singular values 1) is sqrt(1 - headDim/16), floored at 0.
      identityPatternRankError: Math.sqrt(Math.max(0, 1 - headDim / 16)),
      // The other convention: headDim fixed at 64 means width grows with heads.
      fixedHeadDimParams: 4 * (64 * heads) * (64 * heads),
    };
  });
}

export function multiRelationExperiment(gap = 6) {
  if (!Number.isFinite(gap) || gap < 0) throw new RangeError('gap must be a non-negative number');
  // Four tokens. Relation A matches token 0, relation B matches token 2.
  // Target output is [1, 1]: both retrieved contents at once.
  const values = [[1, 0], [0, 0], [0, 1], [0, 0]];
  const target = [1, 1];
  const headAWeights = softmax([gap, 0, 0, 0]);
  const headBWeights = softmax([0, 0, gap, 0]);
  // Each head reads its own value coordinate; concat keeps both.
  const concatenated = [
    headAWeights.reduce((sum, w, i) => sum + w * values[i][0], 0),
    headBWeights.reduce((sum, w, i) => sum + w * values[i][1], 0),
  ];
  const twoHeadError = Math.hypot(target[0] - concatenated[0], target[1] - concatenated[1]);
  // One head produces one convex mix of the values. The best mix puts half
  // its mass on each matching token: output [0.5, 0.5], error sqrt(0.5).
  // No score gap fixes this; it is one mix, not two.
  const singleHeadBest = [0.5, 0.5];
  const singleHeadBestError = Math.hypot(target[0] - singleHeadBest[0], target[1] - singleHeadBest[1]);
  // Specialization evidence is this measured alignment matrix (mass each
  // head puts on each relation's matching token), not a name given to a head.
  const alignment = [
    [headAWeights[0], headAWeights[2]],
    [headBWeights[0], headBWeights[2]],
  ];
  // Output projection as a sum over head blocks: out = sum_h Wo_h * head_h.
  // Permuting heads together with their Wo blocks changes nothing, so head
  // identity/order carries no meaning by itself.
  const woBlocks = [[2, 0], [0, 3]];
  const projected = [
    woBlocks[0][0] * concatenated[0] + woBlocks[1][0] * concatenated[1],
    woBlocks[0][1] * concatenated[0] + woBlocks[1][1] * concatenated[1],
  ];
  const permuted = [
    woBlocks[1][0] * concatenated[1] + woBlocks[0][0] * concatenated[0],
    woBlocks[1][1] * concatenated[1] + woBlocks[0][1] * concatenated[0],
  ];
  return {
    gap, values, target, headAWeights, headBWeights, concatenated,
    twoHeadError, singleHeadBest, singleHeadBestError, alignment,
    projected, permuted,
    permutationDiff: Math.max(Math.abs(projected[0] - permuted[0]), Math.abs(projected[1] - permuted[1])),
  };
}

export function headPruningExperiment() {
  // Per-head contributions Wo_h * head_h to one output vector. Heads 1 and 2
  // are exact duplicates, head 3 is unique, head 4 is near-silent.
  const contributions = [[0.6, 0], [0.6, 0], [0, 0.8], [0.01, 0.01]];
  const patterns = [
    [0.8, 0.1, 0.1],
    [0.8, 0.1, 0.1],
    [0.1, 0.1, 0.8],
    [1 / 3, 1 / 3, 1 / 3],
  ];
  const total = contributions.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1]], [0, 0]);
  const cosine = (a, b) => dotProduct(a, b) / Math.sqrt(dotProduct(a, a) * dotProduct(b, b));
  const heads = contributions.map((contribution, index) => ({
    contribution,
    // Ablating a head (zeroing its Wo block, no retraining) moves the
    // output by exactly its contribution norm -- duplicates included.
    ablationDelta: Math.hypot(contribution[0], contribution[1]),
    patternCosineToFirst: cosine(patterns[index], patterns[0]),
  }));
  // Removing one duplicate and doubling the survivor restores the output
  // exactly; removing the unique head cannot be compensated this way.
  const compensated = [2 * contributions[0][0] + contributions[2][0] + contributions[3][0],
    2 * contributions[0][1] + contributions[2][1] + contributions[3][1]];
  const withoutUnique = [contributions[0][0] + contributions[1][0] + contributions[3][0],
    contributions[0][1] + contributions[1][1] + contributions[3][1]];
  return {
    contributions, patterns, total, heads,
    duplicateCompensationError: Math.hypot(total[0] - compensated[0], total[1] - compensated[1]),
    uniqueRemovalError: Math.hypot(total[0] - withoutUnique[0], total[1] - withoutUnique[1]),
  };
}
