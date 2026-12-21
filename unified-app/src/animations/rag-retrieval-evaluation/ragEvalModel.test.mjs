import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESETS,
  bootstrapDifference,
  citationMetrics,
  dcg,
  idealDcg,
  judgeAgreement,
  meanMetric,
  metricsForRanking,
  riskCoverage,
  simulateQueryScores,
  sweepK,
} from './ragEvalModel.js';

const close = (actual, expected, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tol, `${actual} !~= ${expected}`);

test('binary metrics on a hand-checked ranking', () => {
  // Relevant at ranks 1 and 3, corpus has 4 relevant documents.
  const r = metricsForRanking([1, 0, 1, 0, 0], [1, 1, 1, 1], 5);
  close(r.recall, 0.5);
  close(r.precision, 0.4);
  assert.equal(r.hit, 1);
  close(r.reciprocalRank, 1);
  // AP = (1/1 + 2/3) / 4, dividing by total relevant, not retrieved.
  close(r.averagePrecision, (1 + 2 / 3) / 4);
});

test('reciprocal rank uses the full list, recall@k does not', () => {
  const p = PRESETS.sparse;
  const r = metricsForRanking(p.systemB, p.corpusGrades, 5);
  close(r.recall, 0);
  close(r.reciprocalRank, 0.1);
});

test('nDCG is 1 for the ideal ordering and uses exponential gain', () => {
  close(metricsForRanking([3, 3, 2, 2, 1, 1, 0], [3, 3, 2, 2, 1, 1], 7).ndcg, 1);
  close(dcg([3], 1), 7);
  close(dcg([1], 1), 1);
  close(idealDcg([1, 3, 2], 3), 7 + 3 / Math.log2(3) + 1 / 2);
  // Swapping a grade-3 below a grade-1 must cost more than the reverse swap
  // of adjacent low grades: exponential gain is not linear.
  const highSwap = dcg([3, 1], 2) - dcg([1, 3], 2);
  const lowSwap = dcg([1, 0], 2) - dcg([0, 1], 2);
  assert.ok(highSwap > lowSwap);
});

test('metrics are undefined, not zero, when nothing is relevant', () => {
  const r = metricsForRanking([0, 0, 0], [], 3);
  assert.equal(r.recall, null);
  assert.equal(r.averagePrecision, null);
  assert.equal(r.ndcg, null);
  close(r.precision, 0);
  const mean = meanMetric([0.5, null, 1]);
  close(mean.mean, 0.75);
  assert.equal(mean.excluded, 1);
});

test('metric disagreement preset: MRR crowns A, everything else crowns B', () => {
  const p = PRESETS.disagreement;
  const a = metricsForRanking(p.systemA, p.corpusGrades, 5);
  const b = metricsForRanking(p.systemB, p.corpusGrades, 5);
  close(a.reciprocalRank, 1);
  close(b.reciprocalRank, 0.5);
  assert.ok(b.recall > a.recall);
  assert.ok(b.averagePrecision > a.averagePrecision);
  assert.ok(b.ndcg > a.ndcg);
  assert.equal(a.hit, b.hit);
});

test('k sweep: recall is non-decreasing, precision can fall', () => {
  const p = PRESETS.graded;
  const rows = sweepK(p.systemA, p.corpusGrades, 10);
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].recall >= rows[i - 1].recall);
  }
  close(rows[9].recall, 6 / 8);
  assert.ok(rows[9].precision < rows[0].precision);
});

test('bootstrap is deterministic and paired beats unpaired under shared difficulty', () => {
  const { a, b } = simulateQueryScores({ nQueries: 100, effect: 0.03, difficultySd: 0.18, noiseSd: 0.08 });
  const paired1 = bootstrapDifference(a, b, { paired: true });
  const paired2 = bootstrapDifference(a, b, { paired: true });
  assert.deepEqual(paired1, paired2);
  const unpaired = bootstrapDifference(a, b, { paired: false });
  assert.ok(paired1.ciHigh - paired1.ciLow < unpaired.ciHigh - unpaired.ciLow);
  assert.ok(paired1.probNonPositive < unpaired.probNonPositive);
});

test('more queries narrow the paired CI around the true effect', () => {
  const small = simulateQueryScores({ nQueries: 30, effect: 0.03, difficultySd: 0.18, noiseSd: 0.08 });
  const large = simulateQueryScores({ nQueries: 300, effect: 0.03, difficultySd: 0.18, noiseSd: 0.08 });
  const ciSmall = bootstrapDifference(small.a, small.b, { paired: true });
  const ciLarge = bootstrapDifference(large.a, large.b, { paired: true });
  assert.ok(ciLarge.ciHigh - ciLarge.ciLow < ciSmall.ciHigh - ciSmall.ciLow);
  assert.ok(ciLarge.ciLow > 0);
  assert.ok(ciSmall.ciLow < 0);
});

test('judge agreement: kappa paradox at extreme prevalence', () => {
  const balanced = judgeAgreement({ prevalence: 0.5, sensitivity: 0.9, specificity: 0.8 });
  const skewed = judgeAgreement({ prevalence: 0.98, sensitivity: 0.9, specificity: 0.8 });
  close(balanced.accuracy, 0.85);
  close(balanced.kappa, 0.7);
  assert.ok(skewed.accuracy > balanced.accuracy);
  assert.ok(skewed.kappa < balanced.kappa);
  // A lenient judge inflates the observed pass rate above the truth.
  const lenient = judgeAgreement({ prevalence: 0.7, sensitivity: 0.98, specificity: 0.4 });
  assert.ok(lenient.judgePassRate > lenient.truePassRate);
  close(lenient.tp + lenient.fn + lenient.tn + lenient.fp, 1);
});

test('citation metrics separate faithfulness from citation quality', () => {
  const claims = [
    { supported: true, cited: true },
    { supported: true, cited: true },
    { supported: true, cited: false },
    { supported: false, cited: true },
    { supported: false, cited: false },
  ];
  const r = citationMetrics(claims);
  close(r.faithfulness, 3 / 5);
  close(r.citationPrecision, 2 / 3);
  close(r.citationRecall, 2 / 3);
  assert.equal(citationMetrics([{ supported: true, cited: false }]).citationPrecision, null);
});

test('risk-coverage: abstaining on low confidence raises answered accuracy', () => {
  const items = [
    { confidence: 0.95, correct: true },
    { confidence: 0.9, correct: true },
    { confidence: 0.8, correct: true },
    { confidence: 0.6, correct: false },
    { confidence: 0.55, correct: false },
  ];
  const rows = riskCoverage(items);
  close(rows[rows.length - 1].accuracy, 0.6);
  close(rows[2].accuracy, 1);
  close(rows[2].coverage, 0.6);
});

test('invalid inputs throw', () => {
  assert.throws(() => metricsForRanking([1], [1], 0), RangeError);
  assert.throws(() => simulateQueryScores({ nQueries: 1, effect: 0, difficultySd: 0.1, noiseSd: 0.1 }), RangeError);
  assert.throws(() => judgeAgreement({ prevalence: 1.2, sensitivity: 0.9, specificity: 0.8 }), RangeError);
  assert.throws(() => bootstrapDifference([0.5], [0.5, 0.6]), RangeError);
});
