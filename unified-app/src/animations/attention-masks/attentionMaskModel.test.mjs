import assert from 'node:assert/strict';
import test from 'node:test';

import {
  additiveMask,
  applyAdditiveMask,
  buildMaskMatrix,
  fullyMaskedRowExperiment,
  maskBeforeSoftmax,
  maskBroadcastShapes,
  maskOrderExperiment,
  renormalize,
  softmax,
  zeroAfterSoftmax,
} from './attentionMaskModel.js';

function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('softmax is normalized and numerically stable', () => {
  const weights = softmax([1000, 999, 998]);
  close(weights.reduce((sum, value) => sum + value, 0), 1);
  assert.ok(weights[0] > weights[1]);
});

test('every non-padding causal query row gets its own normalized distribution', () => {
  const matrix = buildMaskMatrix({ mode: 'causal', maskPadding: true });
  matrix.rows.slice(0, 3).forEach((row) => close(row.probabilitySum, 1));
  assert.notDeepEqual(matrix.rows[0].cells.map((cell) => cell.probability), matrix.rows[2].cells.map((cell) => cell.probability));
});

test('padding query rows carry zero attention mass', () => {
  const matrix = buildMaskMatrix({ mode: 'bidirectional', maskPadding: true });
  matrix.rows.slice(3).forEach((row) => close(row.probabilitySum, 0));
});

test('causal rows cannot attend to future keys', () => {
  const matrix = buildMaskMatrix({ mode: 'causal', maskPadding: false });
  matrix.rows.forEach((row) => row.cells.forEach((cell) => {
    if (cell.col > row.row) assert.equal(cell.probability, 0);
  }));
});

test('masking before softmax renormalizes visible keys to one', () => {
  const weights = maskBeforeSoftmax({ scores: [3, 2, 5], allowed: [true, true, false] });
  close(weights.reduce((sum, value) => sum + value, 0), 1);
  assert.equal(weights[2], 0);
});

test('naively zeroing masked probabilities after softmax loses probability mass', () => {
  const weights = zeroAfterSoftmax({ scores: [3, 2, 5], allowed: [true, true, false] });
  assert.ok(weights.reduce((sum, value) => sum + value, 0) < 0.2);
});

test('mask order changes the resulting weighted output when post-softmax zeroing is not renormalized', () => {
  const result = maskOrderExperiment();
  close(result.correctWeightSum, 1);
  assert.ok(result.naiveWeightSum < 1);
  assert.notEqual(result.correctOutput, result.naiveOutput);
});

test('invalid mask inputs fail explicitly', () => {
  assert.throws(() => buildMaskMatrix({ mode: 'magic' }), RangeError);
  assert.throws(() => maskBeforeSoftmax({ scores: [1], allowed: [] }), RangeError);
  assert.throws(() => softmax([]), TypeError);
});

test('sliding window allows only the last W keys including self', () => {
  const matrix = buildMaskMatrix({ mode: 'sliding', windowSize: 2, maskPadding: false, selfTokens: ['a', 'b', 'c', 'd'] });
  matrix.rows.forEach((row) => {
    row.cells.forEach((cell) => {
      const expected = cell.col <= row.row && cell.col > row.row - 2;
      assert.equal(cell.allowed, expected, `row ${row.row} col ${cell.col}`);
      if (!expected) assert.equal(cell.probability, 0);
    });
    close(row.probabilitySum, 1);
  });
  assert.throws(() => buildMaskMatrix({ mode: 'sliding', windowSize: 0 }), RangeError);
});

test('padding key columns are exactly zero in every mode that masks padding', () => {
  for (const mode of ['bidirectional', 'causal', 'padding', 'sliding', 'cross']) {
    const matrix = buildMaskMatrix({ mode, maskPadding: true });
    matrix.cells.filter((cell) => cell.keyToken === '[PAD]').forEach((cell) => {
      assert.equal(cell.probability, 0, mode);
      assert.equal(cell.maskedScore, -Infinity, mode);
    });
  }
});

test('editable sequence: turning every key to PAD fully masks real query rows', () => {
  const matrix = buildMaskMatrix({ mode: 'bidirectional', maskPadding: true, selfTokens: ['The', '[PAD]', '[PAD]'] });
  close(matrix.rows[0].probabilitySum, 1);
  assert.equal(matrix.rows[0].cells[0].probability, 1);
  close(matrix.rows[1].probabilitySum, 0);
});

test('additive mask: 0 for allowed, -Infinity blocked; finite stand-in underflows to 0', () => {
  assert.deepEqual(additiveMask([true, false]), [0, -Infinity]);
  assert.deepEqual(applyAdditiveMask([2, 5], [true, false]), [2, -Infinity]);
  const weights = maskBeforeSoftmax({ scores: applyAdditiveMask([2, 5], [true, false], -1e9), allowed: [true, true] });
  assert.equal(weights[1], 0);
  close(weights[0], 1);
});

test('after-softmax zeroing leaks mass; renormalising recovers the correct weights', () => {
  const result = maskOrderExperiment();
  close(result.leakedMass, 1 - result.naiveWeightSum);
  assert.ok(result.leakedMass > 0.8);
  result.renormalizedWeights.forEach((weight, i) => close(weight, result.correctWeights[i]));
  assert.deepEqual(renormalize([0, 0]), [0, 0]);
});

test('fully masked row: naive softmax is NaN, guarded weights are zero, uniform sums to 1', () => {
  const result = fullyMaskedRowExperiment();
  assert.ok(result.naiveWeights.every((w) => Number.isNaN(w)));
  assert.deepEqual(result.guardedWeights, [0, 0, 0]);
  close(result.uniformWeights.reduce((a, b) => a + b, 0), 1);
});

test('mask broadcast shapes: causal shared, padding per-sequence, combined full', () => {
  const shapes = maskBroadcastShapes({ batch: 2, heads: 8, queryLen: 3, keyLen: 4 });
  assert.deepEqual(shapes.scores, [2, 8, 3, 4]);
  assert.deepEqual(shapes.causal, [1, 1, 3, 4]);
  assert.deepEqual(shapes.padding, [2, 1, 1, 4]);
  assert.deepEqual(shapes.combined, [2, 8, 3, 4]);
  assert.equal(shapes.causalElements, 12);
  assert.equal(shapes.combinedElements, 192);
  assert.throws(() => maskBroadcastShapes({ queryLen: 0, keyLen: 4 }), RangeError);
});

test('cross-attention matrix is queryLen x keyLen and rows renormalise', () => {
  const matrix = buildMaskMatrix({ mode: 'cross', maskPadding: true });
  assert.equal(matrix.rows.length, 3);
  matrix.rows.forEach((row) => {
    assert.equal(row.cells.length, 4);
    close(row.probabilitySum, 1);
  });
});

test('model is deterministic across calls', () => {
  assert.deepEqual(buildMaskMatrix({ mode: 'sliding', windowSize: 3 }), buildMaskMatrix({ mode: 'sliding', windowSize: 3 }));
  assert.deepEqual(fullyMaskedRowExperiment(), fullyMaskedRowExperiment());
});

import {
  denseMaskCompute,
  documentMaskExperiment,
  finiteBiasLeakage,
  paddingSideExperiment,
  slidingReceptiveField,
} from './attentionMaskModel.js';

test('finite bias leaks sigmoid(gap+bias); only underflow blocks exactly', () => {
  const result = finiteBiasLeakage();
  const byBias = Object.fromEntries(result.rows.map((r) => [r.bias, r.blockedWeight]));
  close(byBias[-5], 0.5); // bias cancels the +5 gap exactly
  close(byBias[-10], 1 / (1 + Math.exp(5)));
  assert.ok(byBias[-10] > 0.006 && byBias[-15] > 0);
  assert.equal(byBias[-1e9], 0);
  // Threshold identity: at biasFor1e6 leakage is 1e-6.
  const atThreshold = finiteBiasLeakage({ biases: [result.biasFor1e6] });
  close(atThreshold.rows[0].blockedWeight, 1e-6, 1e-12);
  // Leakage grows with the score gap at fixed bias.
  const biggerGap = finiteBiasLeakage({ blockedScore: 10, biases: [-10] });
  close(biggerGap.rows[0].blockedWeight, 0.5);
});

test('padding side: right+causal leaks exactly 0, left+causal leaks without padding mask', () => {
  const result = paddingSideExperiment();
  assert.equal(result.right.causalNoPaddingMask.mean, 0);
  assert.equal(result.right.causalNoPaddingMask.max, 0);
  assert.ok(result.left.causalNoPaddingMask.mean > 0.3);
  assert.equal(result.left.causalWithPaddingMask.mean, 0);
  assert.ok(result.right.bidirectionalNoPaddingMask.mean > 0.3);
  assert.equal(result.left.lastPositionIsReal, true);
  assert.equal(result.right.lastPositionIsReal, false);
  assert.deepEqual(paddingSideExperiment(), result); // seeded, paired
});

test('packed documents: causal alone crosses the boundary, block mask is exact', () => {
  const result = documentMaskExperiment();
  assert.equal(result.causalPairs, 36);
  assert.equal(result.blockPairs, 20);
  assert.equal(result.crossPairs, 16);
  assert.equal(result.causalPairs, result.blockPairs + result.crossPairs);
  assert.ok(result.meanCrossMassCausalOnly > 0.4);
  assert.equal(result.meanCrossMassBlockMask, 0);
  const three = documentMaskExperiment({ docLengths: [2, 3, 1] });
  assert.equal(three.blockPairs, 3 + 6 + 1);
});

test('sliding receptive field is exactly min(N, L(W-1)+1) by boolean DP', () => {
  for (const [w, l, n] of [[1, 5, 64], [4, 3, 64], [8, 8, 64], [16, 12, 64], [4, 1, 10]]) {
    const result = slidingReceptiveField({ windowSize: w, layers: l, sequenceLength: n });
    assert.equal(result.measuredReach, Math.min(n, l * (w - 1) + 1), `W=${w} L=${l}`);
    assert.equal(result.measuredReach, result.formulaReach);
  }
  assert.equal(slidingReceptiveField({ windowSize: 4096, layers: 32, sequenceLength: 131072 }).measuredReach, 131041);
  assert.throws(() => slidingReceptiveField({ windowSize: 0 }), RangeError);
});

test('dense mask compute: masking changes allowed share, not dense FLOPs or bytes', () => {
  const result = denseMaskCompute({ sequenceLength: 4096, headDim: 128 });
  assert.equal(result.densePairs, 4096 * 4096);
  close(result.causalShare, (4096 + 1) / (2 * 4096));
  assert.equal(result.denseMacsQkAv, 2 * 4096 * 4096 * 128);
  assert.ok(result.causalOnlyMacsQkAv < result.denseMacsQkAv / 1.9);
  assert.equal(result.scoreMatrixBytes, 32 * 1048576);
});
