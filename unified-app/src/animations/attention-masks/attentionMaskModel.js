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

// --- Audit additions (2026-12-26): finite-bias leakage, padding side,
// packed-document masks, sliding-window receptive field, dense compute.
// All seeded/paired; scores are a disclosed toy, identities are exact.

export function seededRandom(seed = 1234567) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededScores(n, seed) {
  const rand = seededRandom(seed);
  return Array.from({ length: n }, () => Array.from({ length: n }, () => (rand() * 2 - 1) * 2));
}

function maskedRowWeights(scores, allowed) {
  return maskBeforeSoftmax({ scores, allowed });
}

// A finite additive bias is a soft mask: the blocked key keeps weight
// sigmoid(blockedScore + bias - allowedScore) in the two-key case, so
// leakage depends on the score gap, not the bias alone. Only when
// bias + gap is far below zero does exp() underflow to exactly 0.
export function finiteBiasLeakage({ allowedScore = 0, blockedScore = 5, biases = [-5, -10, -15, -20, -30, -1e9] } = {}) {
  const rows = biases.map((bias) => {
    const weights = softmax([allowedScore, blockedScore + bias]);
    return { bias, blockedWeight: weights[1], allowedWeight: weights[0] };
  });
  // Bias needed for leakage below eps: bias < ln(eps/(1-eps)) - gap.
  const biasForLeakage = (eps) => Math.log(eps / (1 - eps)) - (blockedScore - allowedScore);
  return { allowedScore, blockedScore, gap: blockedScore - allowedScore, rows, biasFor1e6: biasForLeakage(1e-6), biasFor1e3: biasForLeakage(1e-3) };
}

// Padding side interacts with the causal mask. Right padding: real queries
// sit before the pads, so causal masking already hides pad keys (mass
// exactly 0 even with no padding mask). Left padding (used for batched
// generation so the last position is real): pads are in every real query's
// past, so without a padding mask they steal mass. Bidirectional leaks
// either way.
export function paddingSideExperiment({ realTokens = 4, padTokens = 3, seed = 42 } = {}) {
  const n = realTokens + padTokens;
  const scores = seededScores(n, seed);
  const layouts = {
    right: Array.from({ length: n }, (_, i) => i >= realTokens),
    left: Array.from({ length: n }, (_, i) => i < padTokens),
  };
  const result = {};
  for (const [side, isPad] of Object.entries(layouts)) {
    const realRows = [...Array(n).keys()].filter((i) => !isPad[i]);
    const mass = (causal, usePaddingMask) => {
      const perRow = realRows.map((row) => {
        const allowed = [...Array(n).keys()].map((col) =>
          (!causal || col <= row) && (!usePaddingMask || !isPad[col]));
        const weights = maskedRowWeights(scores[row], allowed);
        return weights.reduce((sum, w, col) => sum + (isPad[col] ? w : 0), 0);
      });
      return { mean: perRow.reduce((a, b) => a + b, 0) / perRow.length, max: Math.max(...perRow) };
    };
    result[side] = {
      isPad,
      causalNoPaddingMask: mass(true, false),
      causalWithPaddingMask: mass(true, true),
      bidirectionalNoPaddingMask: mass(false, false),
      lastPositionIsReal: !isPad[n - 1],
    };
  }
  return { realTokens, padTokens, ...result };
}

// Packed sequences: causal masking alone lets later documents read earlier
// ones. A block-diagonal (same-document) mask removes exactly the
// cross-document pairs; position ids must also reset per document.
export function documentMaskExperiment({ docLengths = [4, 4], seed = 7 } = {}) {
  const n = docLengths.reduce((a, b) => a + b, 0);
  const docOf = docLengths.flatMap((len, doc) => Array(len).fill(doc));
  const scores = seededScores(n, seed);
  let causalPairs = 0;
  let blockPairs = 0;
  let crossPairs = 0;
  const crossMassRows = [];
  for (let row = 0; row < n; row += 1) {
    const causalAllowed = [...Array(n).keys()].map((col) => col <= row);
    const blockAllowed = causalAllowed.map((ok, col) => ok && docOf[col] === docOf[row]);
    causalPairs += causalAllowed.filter(Boolean).length;
    blockPairs += blockAllowed.filter(Boolean).length;
    crossPairs += causalAllowed.filter((ok, col) => ok && docOf[col] !== docOf[row]).length;
    if (docOf[row] > 0) {
      const weights = maskedRowWeights(scores[row], causalAllowed);
      crossMassRows.push(weights.reduce((sum, w, col) => sum + (docOf[col] !== docOf[row] ? w : 0), 0));
    }
  }
  return {
    docLengths, n, causalPairs, blockPairs, crossPairs,
    meanCrossMassCausalOnly: crossMassRows.reduce((a, b) => a + b, 0) / crossMassRows.length,
    meanCrossMassBlockMask: 0,
  };
}

// Sliding window W (including self) stacked L layers: information travels
// at most W-1 positions per layer, so the receptive field is
// min(N, L*(W-1)+1). Exact reachability by boolean DP; residuals and the
// MLP are per-token and do not extend it. An attention-sink/global token
// is the deliberate exception.
export function slidingReceptiveField({ windowSize = 4, layers = 3, sequenceLength = 64 } = {}) {
  if (![windowSize, layers, sequenceLength].every((v) => Number.isInteger(v) && v > 0)) {
    throw new RangeError('windowSize, layers and sequenceLength must be positive integers');
  }
  // Boolean DP verifies the formula at toy sizes; the reachable set is a
  // contiguous interval, so large cases use the closed form directly.
  let lastReach = Math.min(sequenceLength, layers * (windowSize - 1) + 1);
  if (sequenceLength <= 256) {
    let reach = Array.from({ length: sequenceLength }, (_, i) => new Set([i]));
    for (let layer = 0; layer < layers; layer += 1) {
      reach = reach.map((_, row) => {
        const next = new Set();
        for (let col = Math.max(0, row - windowSize + 1); col <= row; col += 1) {
          reach[col].forEach((src) => next.add(src));
        }
        return next;
      });
    }
    lastReach = reach[sequenceLength - 1].size;
  }
  return {
    windowSize, layers, sequenceLength,
    formulaReach: Math.min(sequenceLength, layers * (windowSize - 1) + 1),
    measuredReach: lastReach,
    earliestVisible: sequenceLength - lastReach,
  };
}

// A mask is a visibility rule, not sparsity: a dense kernel still forms
// every score, adds the mask and runs softmax over N x N, so FLOPs and
// score memory are unchanged by masking. Savings need a kernel that
// skips blocks (FlashAttention causal tile skipping, block-sparse).
export function denseMaskCompute({ sequenceLength = 4096, headDim = 128, bytesPerScore = 2 } = {}) {
  const n = sequenceLength;
  const densePairs = n * n;
  const causalPairs = (n * (n + 1)) / 2;
  return {
    sequenceLength: n, headDim,
    densePairs,
    causalPairs,
    causalShare: causalPairs / densePairs,
    denseMacsQkAv: 2 * densePairs * headDim,
    causalOnlyMacsQkAv: 2 * causalPairs * headDim,
    scoreMatrixBytes: densePairs * bytesPerScore,
    maskBytesIfMaterialised: densePairs * bytesPerScore,
  };
}
