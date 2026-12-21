import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRANSITION, V, averagingWeights, ceGradient, clmEntropyFloor, clmExamples,
  crossEntropy, entropy, evaluateLoss, labelSmoothingOptimum, maskingStats,
  mlmEntropyFloor, mlmExamples, perplexity, sampleCorpus, sftTokenShares,
  softmax, stationaryDistribution, tokenizerPerplexity, trainSoftmaxTable,
} from './trainingObjectivesModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('transition rows and stationary distribution are distributions', () => {
  for (const row of TRANSITION) assert.ok(close(row.reduce((s, x) => s + x, 0), 1));
  const pi = stationaryDistribution();
  assert.ok(close(pi.reduce((s, x) => s + x, 0), 1, 1e-9));
  // pi P = pi
  for (let j = 0; j < V; j += 1) {
    const lhs = pi.reduce((s, w, i) => s + w * TRANSITION[i][j], 0);
    assert.ok(close(lhs, pi[j], 1e-9));
  }
});

test('MLM floor is below CLM floor: bidirectional context is easier', () => {
  assert.ok(close(clmEntropyFloor(), 1.355, 1e-3));
  assert.ok(close(mlmEntropyFloor(), 1.0522, 1e-3));
  assert.ok(mlmEntropyFloor() < clmEntropyFloor());
  assert.ok(close(perplexity(clmEntropyFloor()), Math.exp(clmEntropyFloor())));
});

test('CE of the true distribution equals its entropy; gradient is q - y', () => {
  const p = TRANSITION[0];
  assert.ok(close(-p.reduce((s, x, i) => s + x * Math.log(p[i]), 0), entropy(p)));
  const q = softmax([1, 0, -1, 0.5, 0, 2]);
  const g = ceGradient(q, 5, 0);
  assert.ok(close(g.reduce((s, x) => s + x, 0), 0, 1e-12));
  assert.ok(close(g[5], q[5] - 1));
  const gs = ceGradient(q, 5, 0.1);
  assert.ok(close(gs[5], q[5] - (0.9 + 0.1 / V)));
  assert.ok(close(crossEntropy(q, 5, 0), -Math.log(q[5])));
});

test('target counts: CLM gets n-1, MLM gets about rate*(n-2)', () => {
  const seq = sampleCorpus(4000, 7);
  assert.equal(clmExamples(seq).length, 3999);
  const { examples, corruption } = mlmExamples(seq, 0.15, 11);
  assert.ok(Math.abs(examples.length - 0.15 * 3998) < 80);
  assert.equal(corruption.mask + corruption.random + corruption.keep, examples.length);
  assert.ok(corruption.mask > corruption.random && corruption.mask > corruption.keep);
  assert.equal(mlmExamples(seq, 0, 11).examples.length, 0);
  assert.equal(mlmExamples(seq, 1, 11).examples.length, 3998);
});

test('trained CLM approaches its floor on held-out data', () => {
  const seq = sampleCorpus(4000, 7);
  const testSeq = sampleCorpus(20000, 99);
  const r = trainSoftmaxTable(clmExamples(seq), V, { steps: 300, lr: 2 });
  const held = evaluateLoss(r.probs, clmExamples(testSeq));
  assert.ok(r.history[0] > r.finalLoss);
  assert.ok(held > clmEntropyFloor() - 0.01 && held < clmEntropyFloor() + 0.02);
});

test('low mask rate: MLM train loss beats the floor, held-out does not', () => {
  const seq = sampleCorpus(4000, 7);
  const testSeq = sampleCorpus(20000, 99);
  const heldExamples = mlmExamples(testSeq, 1, 5).examples;
  const low = trainSoftmaxTable(mlmExamples(seq, 0.05, 11).examples, V * V, { steps: 300, lr: 2 });
  const high = trainSoftmaxTable(mlmExamples(seq, 0.5, 11).examples, V * V, { steps: 300, lr: 2 });
  assert.ok(low.finalLoss < mlmEntropyFloor()); // overfit: 36 contexts, ~190 targets
  assert.ok(evaluateLoss(low.probs, heldExamples) > evaluateLoss(high.probs, heldExamples));
  assert.ok(evaluateLoss(high.probs, heldExamples) > mlmEntropyFloor());
});

test('label smoothing optimum caps confidence and raises true CE', () => {
  const p = TRANSITION[0];
  const plain = labelSmoothingOptimum(p, 0);
  assert.ok(close(plain.ce, plain.entropy));
  const smoothed = labelSmoothingOptimum(p, 0.1);
  assert.ok(smoothed.ce > smoothed.entropy);
  assert.ok(smoothed.maxConfidence < plain.maxConfidence);
  assert.ok(close(smoothed.q.reduce((s, x) => s + x, 0), 1));
});

test('masking stats edges: rate 0 gives no signal, rate 1 masks everything', () => {
  assert.equal(maskingStats(128, 0).expectedTargets, 0);
  assert.equal(maskingStats(128, 0).probNoTarget, 1);
  assert.equal(maskingStats(128, 1).probNoTarget, 0);
  assert.ok(close(maskingStats(128, 0.15).expectedTargets, 18.9));
  assert.equal(maskingStats(128, 0.15).clmTargets, 127);
});

test('SFT prompt masking moves all loss weight to the answer', () => {
  const masked = sftTokenShares(90, 10, true);
  assert.equal(masked.promptShare, 0);
  assert.equal(masked.answerShare, 1);
  const unmasked = sftTokenShares(90, 10, false);
  assert.ok(close(unmasked.promptShare, 0.9));
});

test('token-mean averaging weights long examples more than sequence-mean', () => {
  const [short, long] = averagingWeights([10, 100]);
  assert.ok(close(short.tokenMeanWeight, 10 / 110));
  assert.ok(close(long.tokenMeanWeight, 100 / 110));
  assert.equal(short.sequenceMeanWeight, 0.5);
  assert.equal(long.sequenceMeanWeight, 0.5);
});

test('perplexity depends on tokenizer, bits-per-byte does not', () => {
  const a = tokenizerPerplexity(20, 10, 40);
  const b = tokenizerPerplexity(20, 5, 40);
  assert.ok(close(a.perplexity, Math.E ** 2));
  assert.ok(close(b.perplexity, Math.E ** 4));
  assert.ok(close(a.bitsPerByte, b.bitsPerByte));
});

test('invalid inputs throw', () => {
  assert.throws(() => mlmExamples([1, 2, 3], 1.5), RangeError);
  assert.throws(() => maskingStats(2, 0.5), RangeError);
  assert.throws(() => sftTokenShares(10, 0, true), RangeError);
  assert.throws(() => tokenizerPerplexity(20, 0, 40), RangeError);
  assert.throws(() => labelSmoothingOptimum(TRANSITION[0], 1), RangeError);
});
