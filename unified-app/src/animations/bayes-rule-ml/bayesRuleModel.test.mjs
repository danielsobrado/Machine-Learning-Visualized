import assert from 'node:assert/strict';
import test from 'node:test';

import {
  betaPosterior,
  betaQuantile,
  computeBayes,
  costOptimalThreshold,
  gaussianGenerative,
  gaussianScorePolicy,
  logit,
  maxFalsePositiveForPosterior,
  naiveCalibration,
  normalCdf,
  populationCounts,
  posteriorAcrossPriors,
  qdaBoundary,
  regularizedIncompleteBeta,
  sequentialEvidence,
  sigmoid,
} from './bayesRuleModel.js';

function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('Bayes posterior matches the direct numerator-over-evidence calculation', () => {
  const result = computeBayes({ prior: 0.08, sensitivity: 0.86, falsePositive: 0.12 });
  close(result.posterior, (0.86 * 0.08) / ((0.86 * 0.08) + (0.12 * 0.92)));
});

test('posterior odds equal prior odds times the positive likelihood ratio', () => {
  const result = computeBayes({ prior: 0.2, sensitivity: 0.9, falsePositive: 0.1 });
  close(result.posteriorOdds, result.priorOdds * result.likelihoodRatioPositive);
});

test('exact false-positive boundary lands on the requested posterior threshold', () => {
  const threshold = 0.7;
  const falsePositive = maxFalsePositiveForPosterior({ prior: 0.08, sensitivity: 0.86, threshold });
  const result = computeBayes({ prior: 0.08, sensitivity: 0.86, falsePositive });
  close(result.posterior, threshold);
});

test('rates below the exact boundary meet the action threshold and rates above fail it', () => {
  const threshold = 0.7;
  const boundary = maxFalsePositiveForPosterior({ prior: 0.08, sensitivity: 0.86, threshold });
  assert.ok(computeBayes({ prior: 0.08, sensitivity: 0.86, falsePositive: boundary * 0.9 }).posterior > threshold);
  assert.ok(computeBayes({ prior: 0.08, sensitivity: 0.86, falsePositive: boundary * 1.1 }).posterior < threshold);
});

test('same test evidence produces different posteriors under prevalence shift', () => {
  const results = posteriorAcrossPriors({ priors: [0.01, 0.1, 0.5], sensitivity: 0.9, falsePositive: 0.1 });
  assert.ok(results[0].posterior < results[1].posterior);
  assert.ok(results[1].posterior < results[2].posterior);
  close(results[1].likelihoodRatioPositive, results[2].likelihoodRatioPositive);
});

test('population counts agree with probability-space posterior', () => {
  const result = populationCounts({ prior: 0.08, sensitivity: 0.86, falsePositive: 0.12, population: 1000 });
  close(result.posterior, result.truePositive / result.positiveTotal);
});

test('boundary caps at one only when the formula allows every false-positive rate', () => {
  close(maxFalsePositiveForPosterior({ prior: 0.4, sensitivity: 0.8, threshold: 0.3 }), 1);
});

test('a threshold below the prior can still constrain FPR when the signal is weak', () => {
  const boundary = maxFalsePositiveForPosterior({ prior: 0.4, sensitivity: 0.1, threshold: 0.3 });
  assert.ok(boundary < 1);
  close(computeBayes({ prior: 0.4, sensitivity: 0.1, falsePositive: boundary }).posterior, 0.3);
});

test('invalid probabilities fail explicitly', () => {
  assert.throws(() => computeBayes({ prior: -0.1, sensitivity: 0.8, falsePositive: 0.1 }), RangeError);
  assert.throws(() => maxFalsePositiveForPosterior({ prior: 0.1, sensitivity: 0.8, threshold: 0 }), RangeError);
  assert.throws(() => populationCounts({ prior: 0.1, sensitivity: 0.8, falsePositive: 0.1, population: 0 }), RangeError);
});

test('conditioning on an impossible signal is undefined, not zero', () => {
  const result = computeBayes({ prior: 0.5, sensitivity: 0, falsePositive: 0 });
  assert.equal(result.posterior, null);
  assert.equal(result.posteriorOdds, null);
  assert.equal(result.likelihoodRatioPositive, null);
  close(result.posteriorNegative, 0.5);
});

test('log-odds evidence adds: sequential positives and negatives match direct Bayes', () => {
  const seq = sequentialEvidence({ prior: 0.08, sensitivity: 0.86, falsePositive: 0.12, positives: 2, negatives: 1 });
  const direct = (0.86 ** 2 * 0.14 * 0.08)
    / ((0.86 ** 2 * 0.14 * 0.08) + (0.12 ** 2 * 0.88 * 0.92));
  close(seq.posterior, direct, 1e-12);
  close(seq.logOdds, logit(0.08) + 2 * seq.logLrPositive + seq.logLrNegative, 1e-12);
  assert.ok(seq.logLrPositive > 0 && seq.logLrNegative < 0);
  close(sigmoid(logit(0.3)), 0.3, 1e-12);
});

test('cost-optimal threshold is 0.5 only for equal costs', () => {
  close(costOptimalThreshold({ costFalsePositive: 1, costFalseNegative: 1 }), 0.5);
  close(costOptimalThreshold({ costFalsePositive: 1, costFalseNegative: 20 }), 1 / 21);
  const policy = gaussianScorePolicy({ prior: 0.08, separation: 2, costRatio: 20 });
  assert.ok(policy.atOptimal.expectedCost < policy.atHalf.expectedCost);
  assert.ok(policy.atOptimal.errorRate > policy.atHalf.errorRate);
  assert.ok(policy.atOptimal.falseNegativeRate < policy.atHalf.falseNegativeRate);
});

test('Gaussian generative Bayes error matches the Mahalanobis formula', () => {
  const g = gaussianGenerative({ prior: 0.5, separation: 1, correlation: 0 });
  close(g.delta, Math.SQRT2, 1e-12);
  close(g.bayesError, normalCdf(-Math.SQRT2 / 2), 1e-9);
  const correlated = gaussianGenerative({ prior: 0.5, separation: 1, correlation: 0.9 });
  close(correlated.naiveInflation, 1.9, 1e-12);
  assert.ok(correlated.bayesError > g.bayesError);
});

test('naive Bayes keeps accuracy but loses calibration as correlation grows', () => {
  const independent = naiveCalibration({ prior: 0.5, separation: 1, correlation: 0 });
  close(independent.trueLogLoss, independent.naiveLogLoss, 1e-12);
  const correlated = naiveCalibration({ prior: 0.5, separation: 1, correlation: 0.9 });
  assert.ok(correlated.naiveLogLoss > correlated.trueLogLoss + 0.03);
  assert.ok(correlated.naiveEce > independent.naiveEce + 0.05);
  close(correlated.trueAccuracy, correlated.naiveAccuracy, 1e-12);
  const again = naiveCalibration({ prior: 0.5, separation: 1, correlation: 0.9 });
  close(again.naiveLogLoss, correlated.naiveLogLoss, 0);
});

test('QDA boundary is quadratic with two roots and beats the linear cut on its own data', () => {
  const qda = qdaBoundary({ prior: 0.5, separation: 2, sd0: 1, sd1: 2 });
  assert.equal(qda.roots.length, 2);
  assert.ok(qda.bayesError < qda.linearCutError);
  for (const root of qda.roots) close(qda.logOddsAt(root), 0, 1e-9);
  const lda = qdaBoundary({ prior: 0.5, separation: 2, sd0: 1, sd1: 1 });
  assert.equal(lda.roots.length, 1);
  close(lda.roots[0], 0, 1e-12);
  close(lda.bayesError, normalCdf(-1), 1e-9);
});

test('Beta posterior shrinks toward the prior as strength grows', () => {
  const weak = betaPosterior({ priorMean: 0.08, strength: 2, successes: 30, trials: 100 });
  const strong = betaPosterior({ priorMean: 0.08, strength: 200, successes: 30, trials: 100 });
  assert.ok(weak.posteriorMean > strong.posteriorMean);
  assert.ok(strong.posteriorMean > 0.08);
  close(weak.posteriorPredictive, weak.posteriorMean, 0);
  assert.ok(weak.credible90[0] < weak.posteriorMean && weak.posteriorMean < weak.credible90[1]);
  close(regularizedIncompleteBeta(0.3, 2, 5), 0.579825, 1e-6);
  close(regularizedIncompleteBeta(betaQuantile(0.9, 3, 7), 3, 7), 0.9, 1e-9);
});

test('new model inputs fail explicitly', () => {
  assert.throws(() => sequentialEvidence({ prior: 0.1, sensitivity: 0.8, falsePositive: 0.1, positives: -1, negatives: 0 }), RangeError);
  assert.throws(() => gaussianGenerative({ prior: 0.5, separation: 1, correlation: 1 }), RangeError);
  assert.throws(() => betaPosterior({ priorMean: 0.1, strength: 0, successes: 1, trials: 2 }), RangeError);
  assert.throws(() => costOptimalThreshold({ costFalsePositive: 0, costFalseNegative: 1 }), RangeError);
});
