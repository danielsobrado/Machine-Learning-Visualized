import {
  ATTENTION_MASK_MODES,
  DECODER_TOKENS,
  ENCODER_TOKENS,
  MASK_ORDER_EXAMPLE,
  SELF_TOKENS,
} from './attentionMaskConstants.js';

export function softmax(values) {
  if (!Array.isArray(values) || values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError('values must be a non-empty array of finite numbers');
  }
  const max = Math.max(...values);
  const exps = values.map((value) => Math.exp(value - max));
  const total = exps.reduce((sum, value) => sum + value, 0);
  return exps.map((value) => value / total);
}

export function rawScore(row, col) {
  if (!Number.isInteger(row) || row < 0 || !Number.isInteger(col) || col < 0) {
    throw new RangeError('row and col must be non-negative integers');
  }
  return 1.25 - Math.abs(row - col) * 0.35 + Math.sin((row + 1) * (col + 2)) * 0.18;
}

function tokensForMode(mode) {
  if (!Object.hasOwn(ATTENTION_MASK_MODES, mode)) throw new RangeError(`Unknown mask mode: ${mode}`);
  return mode === 'cross'
    ? { queryTokens: DECODER_TOKENS, keyTokens: ENCODER_TOKENS }
    : { queryTokens: SELF_TOKENS, keyTokens: SELF_TOKENS };
}

function visibility({ mode, row, col, queryTokens, keyTokens, maskPadding, windowSize }) {
  const keyIsPad = keyTokens[col] === '[PAD]';
  const queryIsPad = queryTokens[row] === '[PAD]';
  if (queryIsPad) return { allowed: false, reason: 'Padding query ignored' };
  if ((mode === 'causal' || mode === 'sliding') && col > row) return { allowed: false, reason: 'Future token hidden' };
  if (mode === 'sliding' && col <= row - windowSize) return { allowed: false, reason: `Outside window of ${windowSize}` };
  if ((mode === 'padding' || mode === 'cross' || maskPadding) && keyIsPad) {
    return { allowed: false, reason: 'Padding token removed' };
  }
  return { allowed: true, reason: 'Visible context' };
}

export function buildMaskMatrix({ mode, maskPadding = true, windowSize = 3, selfTokens = SELF_TOKENS }) {
  if (!Number.isInteger(windowSize) || windowSize < 1) throw new RangeError('windowSize must be a positive integer');
  if (!Array.isArray(selfTokens) || selfTokens.length === 0) throw new RangeError('selfTokens must be a non-empty array');
  const base = tokensForMode(mode);
  const queryTokens = mode === 'cross' ? base.queryTokens : selfTokens;
  const keyTokens = mode === 'cross' ? base.keyTokens : selfTokens;
  const rows = queryTokens.map((queryToken, row) => {
    const cells = keyTokens.map((keyToken, col) => {
      const state = visibility({ mode, row, col, queryTokens, keyTokens, maskPadding, windowSize });
      const score = rawScore(row, col);
      return { row, col, queryToken, keyToken, score, maskedScore: state.allowed ? score : -Infinity, ...state };
    });
    const allowed = cells.filter((cell) => cell.allowed);
    const weights = allowed.length ? softmax(allowed.map((cell) => cell.score)) : [];
    let allowedIndex = 0;
    const enriched = cells.map((cell) => ({
      ...cell,
      probability: cell.allowed ? weights[allowedIndex++] : 0,
    }));
    return {
      row,
      queryToken,
      cells: enriched,
      probabilitySum: enriched.reduce((sum, cell) => sum + cell.probability, 0),
    };
  });
  return { queryTokens, keyTokens, rows, cells: rows.flatMap((row) => row.cells) };
}

export function maskBeforeSoftmax({ scores, allowed }) {
  if (!Array.isArray(scores) || !Array.isArray(allowed) || scores.length !== allowed.length || scores.length === 0) {
    throw new RangeError('scores and allowed must be non-empty arrays of equal length');
  }
  const visible = scores.filter((_, index) => allowed[index]);
  if (visible.length === 0) return scores.map(() => 0);
  const visibleWeights = softmax(visible);
  let visibleIndex = 0;
  return scores.map((_, index) => (allowed[index] ? visibleWeights[visibleIndex++] : 0));
}

export function zeroAfterSoftmax({ scores, allowed }) {
  const weights = softmax(scores);
  if (!Array.isArray(allowed) || allowed.length !== scores.length) throw new RangeError('allowed must match scores');
  return weights.map((weight, index) => (allowed[index] ? weight : 0));
}

export function weightedSum(weights, values) {
  if (!Array.isArray(weights) || !Array.isArray(values) || weights.length !== values.length || weights.some((value) => !Number.isFinite(value)) || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError('weights and values must be finite arrays of equal length');
  }
  return weights.reduce((sum, weight, index) => sum + weight * values[index], 0);
}

export function maskOrderExperiment(example = MASK_ORDER_EXAMPLE) {
  const correctWeights = maskBeforeSoftmax(example);
  const naiveWeights = zeroAfterSoftmax(example);
  return {
    ...example,
    correctWeights,
    naiveWeights,
    correctWeightSum: correctWeights.reduce((sum, value) => sum + value, 0),
    naiveWeightSum: naiveWeights.reduce((sum, value) => sum + value, 0),
    correctOutput: weightedSum(correctWeights, example.values),
    naiveOutput: weightedSum(naiveWeights, example.values),
    leakedMass: 1 - naiveWeights.reduce((sum, value) => sum + value, 0),
    renormalizedWeights: renormalize(naiveWeights),
  };
}

export function renormalize(weights) {
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return weights.map(() => 0);
  return weights.map((value) => value / total);
}

// Boolean allowed-mask -> additive mask M added to logits before softmax.
// Blocked cells get -Infinity in exact maths; kernels use a large finite
// negative (e.g. -1e9 in fp32, finfo.min) so exp() underflows to exactly 0.
export function additiveMask(allowed, blockedValue = -Infinity) {
  if (!Array.isArray(allowed) || allowed.length === 0) throw new RangeError('allowed must be a non-empty array');
  return allowed.map((ok) => (ok ? 0 : blockedValue));
}

export function applyAdditiveMask(scores, allowed, blockedValue = -Infinity) {
  if (!Array.isArray(scores) || !Array.isArray(allowed) || scores.length !== allowed.length) {
    throw new RangeError('scores and allowed must be arrays of equal length');
  }
  const mask = additiveMask(allowed, blockedValue);
  return scores.map((score, index) => score + mask[index]);
}

// A row where every key is masked: naive softmax over all -Infinity is
// exp(-inf - -inf) = NaN. Implementations guard it: return zeros (output
// row discarded, e.g. padding queries), clamp, or fall back to uniform.
export function fullyMaskedRowExperiment(scores = [1.2, 0.4, -0.3]) {
  const maskedScores = applyAdditiveMask(scores, scores.map(() => false));
  const max = Math.max(...maskedScores);
  const exps = maskedScores.map((value) => Math.exp(value - max));
  const total = exps.reduce((sum, value) => sum + value, 0);
  const naiveWeights = exps.map((value) => value / total);
  return {
    scores,
    maskedScores,
    naiveWeights,
    guardedWeights: maskBeforeSoftmax({ scores, allowed: scores.map(() => false) }),
    uniformWeights: scores.map(() => 1 / scores.length),
  };
}

// Mask shapes broadcast over batch and heads: one causal mask serves every
// sequence and head; padding differs per sequence but not per head.
export function maskBroadcastShapes({ batch = 2, heads = 8, queryLen, keyLen }) {
  if (![batch, heads, queryLen, keyLen].every((n) => Number.isInteger(n) && n > 0)) {
    throw new RangeError('batch, heads, queryLen and keyLen must be positive integers');
  }
  return {
    scores: [batch, heads, queryLen, keyLen],
    causal: [1, 1, queryLen, keyLen],
    padding: [batch, 1, 1, keyLen],
    combined: [batch, heads, queryLen, keyLen],
    causalElements: queryLen * keyLen,
    combinedElements: batch * heads * queryLen * keyLen,
  };
}
