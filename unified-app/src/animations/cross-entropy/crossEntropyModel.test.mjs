import assert from 'node:assert/strict';
import test from 'node:test';
import {
  batchCrossEntropy,
  binaryCrossEntropy,
  buildOptimumLab,
  expectedCrossEntropy,
  focalLoss,
  focalOptimum,
  noisyLabelOptimum,
  perplexity,
  weightedOptimum,
  buildBatchReductionLab,
  buildCrossEntropyLab,
  categoricalCrossEntropy,
  crossEntropyFromLogits,
  entropy,
  klDivergence,
  logSumExp,
  naiveSoftmax,
  oneHot,
  softmax,
  softmaxCrossEntropyGradient,
} from './crossEntropyModel.js';
import { CROSS_ENTROPY_BATCH_EXAMPLES, CROSS_ENTROPY_SCENARIOS } from './crossEntropyConfig.js';

test('one-hot categorical loss reduces to negative log probability of the true class', () => {
  const target = oneHot(3, 1);
  const prediction = [0.1, 0.7, 0.2];
  assert.ok(Math.abs(categoricalCrossEntropy(target, prediction) + Math.log(0.7)) < 1e-12);
});

test('cross entropy from logits matches probability-space calculation', () => {
  const logits = [1.2, -0.4, 0.3];
  const target = [0.8, 0.1, 0.1];
  assert.ok(Math.abs(crossEntropyFromLogits(target, logits) - categoricalCrossEntropy(target, softmax(logits))) < 1e-12);
});

test('cross entropy decomposes into target entropy plus KL divergence', () => {
  const target = [0.7, 0.2, 0.1];
  const prediction = [0.5, 0.35, 0.15];
  const ce = categoricalCrossEntropy(target, prediction);
  assert.ok(Math.abs(ce - entropy(target) - klDivergence(target, prediction)) < 1e-12);
});

test('softmax cross-entropy gradient is prediction minus target and sums to zero', () => {
  const target = [1, 0, 0];
  const prediction = [0.6, 0.3, 0.1];
  const gradient = softmaxCrossEntropyGradient(target, prediction);
  assert.deepEqual(gradient, [-0.4, 0.3, 0.1]);
  assert.ok(Math.abs(gradient.reduce((sum, value) => sum + value, 0)) < 1e-12);
});

test('adding a constant to every logit does not change softmax or cross entropy', () => {
  const target = [1, 0, 0];
  const a = [2, 1, 0];
  const b = [1002, 1001, 1000];
  const pa = softmax(a);
  const pb = softmax(b);
  pa.forEach((value, index) => assert.ok(Math.abs(value - pb[index]) < 1e-12));
  assert.ok(Math.abs(crossEntropyFromLogits(target, a) - crossEntropyFromLogits(target, b)) < 1e-12);
});

test('stable log-sum-exp remains finite while raw exponentiation fails on extreme logits', () => {
  const logits = [1000, 999, -1000];
  assert.ok(Number.isFinite(logSumExp(logits)));
  assert.ok(Number.isFinite(crossEntropyFromLogits([1, 0, 0], logits)));
  assert.ok(naiveSoftmax(logits).some((value) => !Number.isFinite(value)));
});

test('overconfident wrong prediction is punished more than cautious wrong prediction', () => {
  const cautious = CROSS_ENTROPY_SCENARIOS.find((scenario) => scenario.id === 'wrong-cautious');
  const overconfident = CROSS_ENTROPY_SCENARIOS.find((scenario) => scenario.id === 'wrong-overconfident');
  const cautiousLab = buildCrossEntropyLab({ scenario: cautious, logitScale: 1, labelSmoothing: 0 });
  const overconfidentLab = buildCrossEntropyLab({ scenario: overconfident, logitScale: 1, labelSmoothing: 0 });
  assert.ok(overconfidentLab.loss > cautiousLab.loss);
});

test('two correct predictions can have identical accuracy but different cross entropy', () => {
  const cautious = CROSS_ENTROPY_SCENARIOS.find((scenario) => scenario.id === 'correct-cautious');
  const confident = CROSS_ENTROPY_SCENARIOS.find((scenario) => scenario.id === 'correct-confident');
  const cautiousLab = buildCrossEntropyLab({ scenario: cautious, logitScale: 1, labelSmoothing: 0 });
  const confidentLab = buildCrossEntropyLab({ scenario: confident, logitScale: 1, labelSmoothing: 0 });
  assert.equal(cautiousLab.correct, true);
  assert.equal(confidentLab.correct, true);
  assert.ok(confidentLab.loss < cautiousLab.loss);
});

test('binary cross entropy handles exact correct certainty and impossible truth', () => {
  assert.equal(binaryCrossEntropy(1, 1), 0);
  assert.equal(binaryCrossEntropy(0, 0), 0);
  assert.equal(binaryCrossEntropy(1, 0), Number.POSITIVE_INFINITY);
});

test('batch sum and mean reductions obey exact duplication semantics', () => {
  const lab = buildBatchReductionLab(CROSS_ENTROPY_BATCH_EXAMPLES);
  assert.ok(Math.abs(lab.sumLossRatio - 2) < 1e-12);
  assert.ok(Math.abs(lab.meanLossRatio - 1) < 1e-12);
  assert.ok(Math.abs(lab.sumGradientRatio - 2) < 1e-12);
  assert.ok(Math.abs(lab.meanGradientRatio - 1) < 1e-12);
});

test('mean reduction is the average of per-example losses for unit weights', () => {
  const losses = batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'none');
  const expected = losses.reduce((sum, value) => sum + value, 0) / losses.length;
  assert.ok(Math.abs(batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'mean') - expected) < 1e-12);
});

test('weighted mean reduction divides by total sample weight rather than raw batch size', () => {
  const weights = [3, 1, 1];
  const losses = batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'none');
  const expected = (3 * losses[0] + losses[1] + losses[2]) / 5;
  assert.ok(Math.abs(batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'mean', weights) - expected) < 1e-12);
});

test('invalid reductions and malformed weights fail explicitly', () => {
  assert.throws(() => batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'median'), RangeError);
  assert.throws(() => batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'mean', [1, -1, 1]), RangeError);
  assert.throws(() => batchCrossEntropy(CROSS_ENTROPY_BATCH_EXAMPLES, 'mean', [0, 0, 0]), RangeError);
});

test('proper scoring: reporting the truth minimises expected cross-entropy, excess is KL', () => {
  const lab = buildOptimumLab();
  assert.ok(Math.abs(lab.reports[0].expectedLoss - lab.truthEntropy) < 1e-12);
  assert.ok(Math.abs(lab.reports[0].excess) < 1e-12);
  // Sharpening 0.7 to 0.907 costs about 0.186 nats in expectation.
  assert.ok(Math.abs(lab.reports[1].excess - 0.1856) < 1e-3);
  assert.ok(Math.abs(lab.reports[2].expectedLoss - Math.log(3)) < 1e-12);
  const truth = [0.7, 0.2, 0.1];
  assert.ok(expectedCrossEntropy(truth, truth) < expectedCrossEntropy(truth, [0.34, 0.33, 0.33]));
});

test('label noise moves the optimum to the noisy label distribution', () => {
  assert.ok(Math.abs(noisyLabelOptimum(0.9, 0.2) - 0.74) < 1e-12);
  assert.equal(noisyLabelOptimum(0.9, 0), 0.9);
  assert.ok(Math.abs(noisyLabelOptimum(0.9, 0.5) - 0.5) < 1e-12);
  const lab = buildOptimumLab();
  assert.ok(lab.labelNoise.lossAtOptimum < lab.labelNoise.lossAtTruth);
  assert.throws(() => noisyLabelOptimum(0.9, 0.6), RangeError);
});

test('class weighting shifts the optimum to q proportional to w times p', () => {
  const [positive] = weightedOptimum([0.01, 0.99], [10, 1]);
  assert.ok(Math.abs(positive - 0.1 / 1.09) < 1e-12);
  const lab = buildOptimumLab();
  assert.ok(Math.abs(lab.classWeight.impliedThreshold - 1 / 11) < 1e-12);
  // Weight 99 at 1% prevalence makes the optimum report exactly 0.5.
  assert.ok(Math.abs(weightedOptimum([0.01, 0.99], [99, 1])[0] - 0.5) < 1e-12);
  assert.throws(() => weightedOptimum([0.01, 0.99], [0, 1]), RangeError);
});

test('focal loss is not proper: gamma 2 optimum under-reports a 0.9 truth', () => {
  assert.ok(Math.abs(focalOptimum(0.9, 0) - 0.9) < 1e-6);
  const optimum = focalOptimum(0.9, 2);
  assert.ok(Math.abs(optimum - 0.6942) < 1e-3);
  assert.ok(focalOptimum(0.9, 5) < optimum);
  assert.ok(Math.abs(focalLoss(0.9, 2) - 0.01 * -Math.log(0.9)) < 1e-12);
  assert.throws(() => focalLoss(0, 2), RangeError);
});

test('perplexity is exp(mean loss) and token-mean differs from sequence-mean', () => {
  assert.ok(Math.abs(perplexity(Math.log(10)) - 10) < 1e-9);
  assert.equal(perplexity(0), 1);
  const lab = buildOptimumLab();
  assert.ok(Math.abs(lab.reduction.tokenMean - 0.85) < 1e-12);
  assert.ok(Math.abs(lab.reduction.sequenceMean - 0.55) < 1e-12);
});
