import assert from 'node:assert/strict';
import test from 'node:test';

import { ATTENTION_INTUITION_SCENARIOS } from './attentionIntuitionScenarios.js';
import {
  attentionInterpretationTrap,
  dotProduct,
  headPruningExperiment,
  headSplitAccounting,
  multiHeadExperiment,
  multiRelationExperiment,
  qkvExperiment,
  scaledDotProductAttention,
  scalingExperiment,
  selfAttentionExperiment,
  softmax,
} from './attentionModel.js';

function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('stable softmax returns a normalized distribution', () => {
  const probabilities = softmax([1000, 999, 998]);
  close(probabilities.reduce((sum, value) => sum + value, 0), 1);
  assert.ok(probabilities[0] > probabilities[1]);
});

test('scaled dot-product attention normalizes query-key scores by sqrt(dk)', () => {
  const result = scaledDotProductAttention({
    query: [1, 1, 1, 1],
    keys: [[1, 1, 1, 1], [0, 0, 0, 0]],
    values: [[2], [0]],
  });
  close(result.divisor, 2);
  close(result.scores[0], 2);
  close(result.weights.reduce((sum, value) => sum + value, 0), 1);
});

test('intuition scenarios use normalized attention rather than arbitrary relevance percentages', () => {
  Object.values(ATTENTION_INTUITION_SCENARIOS).forEach((scenario) => {
    const result = scaledDotProductAttention({
      query: scenario.query,
      keys: scenario.items.map((item) => item.key),
      values: scenario.items.map((item) => item.value),
    });
    close(result.weights.reduce((sum, value) => sum + value, 0), 1);
    assert.ok(result.weights.every((weight) => weight >= 0 && weight <= 1));
  });
});

test('QKV experiment uses keys for routing and values for output content', () => {
  const result = qkvExperiment();
  assert.ok(result.weights[0] > result.weights[1]);
  assert.notDeepEqual(result.keys, result.values);
  assert.equal(result.output.length, 2);
  close(result.weights.reduce((sum, value) => sum + value, 0), 1);
});

test('QKV experiment accepts a live two-dimensional query', () => {
  const towardFirst = qkvExperiment([1, 0]);
  const towardSecond = qkvExperiment([0, 1]);
  const towardThird = qkvExperiment([-1, 0]);

  assert.equal(towardFirst.weights.indexOf(Math.max(...towardFirst.weights)), 0);
  assert.equal(towardSecond.weights.indexOf(Math.max(...towardSecond.weights)), 1);
  assert.equal(towardThird.weights.indexOf(Math.max(...towardThird.weights)), 2);
  assert.notDeepEqual(towardFirst.output, towardThird.output);
  assert.throws(() => qkvExperiment([1, 0, 0]), RangeError);
});

test('without scaling, increasing dk makes the same score pattern more peaky', () => {
  const small = scalingExperiment(4);
  const large = scalingExperiment(256);
  assert.ok(large.rawEntropy < small.rawEntropy);
  close(large.scaledEntropy, small.scaledEntropy);
});

test('multi-head experiment preserves distinct routing patterns before projection', () => {
  const result = multiHeadExperiment();
  assert.ok(result.headAWeights[0] > result.headAWeights[2]);
  assert.ok(result.headBWeights[2] > result.headBWeights[0]);
  assert.notEqual(result.headAOutput, result.headBOutput);
});

test('self-attention computes one attention distribution per query token', () => {
  const result = selfAttentionExperiment();
  assert.equal(result.rows.length, result.tokenNames.length);
  result.rows.forEach((row) => close(row.weights.reduce((sum, value) => sum + value, 0), 1));
});

test('different attention weights can produce the same output when values differ', () => {
  const result = attentionInterpretationTrap();
  assert.equal(result.outputsMatch, true);
  assert.notDeepEqual(result.caseA.weights, result.caseB.weights);
  close(result.outputA, 1);
  close(result.outputB, 1);
});

test('attention helpers reject malformed shapes', () => {
  assert.throws(() => dotProduct([1], [1, 2]), RangeError);
  assert.throws(() => scaledDotProductAttention({ query: [1], keys: [[1]], values: [[1], [2]] }), RangeError);
  assert.throws(() => scalingExperiment(0), RangeError);
});

test('head splitting at fixed width keeps params and MACs, shrinks head dim', () => {
  const rows = headSplitAccounting();
  rows.forEach((row) => {
    assert.equal(row.projectionParams, 16384);
    assert.equal(row.attentionMacsPerQuery, 16384);
    assert.equal(row.kvBytesPerToken, 256);
    assert.equal(row.heads * row.headDim, 64);
  });
  assert.equal(rows[0].softmaxElementsPerQuery, 128);
  assert.equal(rows.at(-1).softmaxElementsPerQuery, 4096);
  close(rows.find((r) => r.heads === 8).identityPatternRankError, Math.SQRT1_2);
  close(rows.find((r) => r.heads === 16).identityPatternRankError, Math.sqrt(0.75));
  assert.equal(rows.find((r) => r.heads === 8).fixedHeadDimParams, 1048576);
  assert.throws(() => headSplitAccounting({ headCounts: [3] }), RangeError);
});

test('two planted heads retrieve two relations; one head cannot', () => {
  const result = multiRelationExperiment(6);
  close(result.alignment[0][0], 0.9926186332070158);
  close(result.alignment[0][1], result.alignment[1][0]);
  assert.ok(result.twoHeadError < 0.011);
  close(result.singleHeadBestError, Math.SQRT1_2);
  assert.ok(multiRelationExperiment(2).twoHeadError > result.twoHeadError);
  close(result.permutationDiff, 0);
  assert.throws(() => multiRelationExperiment(-1), RangeError);
});

test('duplicate heads still cost full ablation delta; compensation is exact', () => {
  const result = headPruningExperiment();
  close(result.heads[0].patternCosineToFirst, 1);
  close(result.heads[1].ablationDelta, 0.6);
  close(result.heads[2].ablationDelta, 0.8);
  assert.ok(result.heads[3].ablationDelta < 0.02);
  close(result.duplicateCompensationError, 0);
  close(result.uniqueRemovalError, 0.8);
});
