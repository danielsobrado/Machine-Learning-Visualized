import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coldStartShrinkage,
  feedbackConcentration,
  implicitNegativePosterior,
  ipsPricing,
  offlineSupport,
  rankingMetricDivergence,
  retrievalCeiling,
} from './recommenderAuditModel.js';

const close = (actual, expected, tol = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tol, `${actual} != ${expected}`,
);

test('retrieval caps recall and precision before ranking', () => {
  const ceiling = retrievalCeiling({ totalRelevant: 20, retrievedRelevant: 12, k: 10 });
  close(ceiling.recallCeiling, 0.6);
  close(ceiling.recallAtKCeiling, 0.5);
  close(ceiling.precisionAtKCeiling, 1);
  assert.equal(ceiling.unreachable, 8);
  const thin = retrievalCeiling({ totalRelevant: 20, retrievedRelevant: 4, k: 10 });
  close(thin.precisionAtKCeiling, 0.4);
  assert.throws(
    () => retrievalCeiling({ totalRelevant: 20, retrievedRelevant: 21, k: 10 }),
    RangeError,
  );
});

test('NDCG prefers one excellent item, AP prefers finding all relevant', () => {
  const excellent = rankingMetricDivergence({
    grades: [3, 0, 0, 0], idealGrades: [3, 1, 1, 1], totalRelevant: 4,
  });
  const broad = rankingMetricDivergence({
    grades: [1, 1, 1, 1], idealGrades: [3, 1, 1, 1], totalRelevant: 4,
  });
  assert.ok(excellent.ndcg > broad.ndcg);
  close(excellent.averagePrecision, 0.25);
  close(broad.averagePrecision, 1);
  close(excellent.mrr, 1);
  const none = rankingMetricDivergence({
    grades: [0, 0], idealGrades: [0, 0], totalRelevant: 2,
  });
  assert.equal(none.ndcg, null);
  close(none.mrr, 0);
});

test('IPS correction is unbiased with variance priced by examination', () => {
  const top = ipsPricing({ theta: 0.3, examination: 1 });
  close(top.expectation, 0.3);
  close(top.variance, 0.21);
  const low = ipsPricing({ theta: 0.3, examination: 0.05, clip: 0.2 });
  close(low.expectation, 0.3);
  close(low.variance, 5.91);
  close(low.clippedExpectation, 0.075);
  const noSupport = ipsPricing({ theta: 0.3, examination: 0 });
  assert.equal(noSupport.expectation, null);
  assert.equal(noSupport.variance, null);
});

test('unclicked impressions still contain relevant items', () => {
  close(
    implicitNegativePosterior({ priorRelevant: 0.2, examination: 0.5, clickGivenRelevant: 0.8 }),
    0.12 / 0.92,
  );
  close(
    implicitNegativePosterior({ priorRelevant: 0.2, examination: 0.1, clickGivenRelevant: 0.8 }),
    0.184 / 0.984,
  );
  // Never examined: a non-click teaches nothing, posterior equals prior.
  close(
    implicitNegativePosterior({ priorRelevant: 0.2, examination: 0, clickGivenRelevant: 0.8 }),
    0.2,
  );
});

test('cold-start shrinkage replaces raw rates, 0/0 stays undefined', () => {
  const fresh = coldStartShrinkage({ clicks: 1, impressions: 1, alpha: 2, beta: 8 });
  close(fresh.rawRate, 1);
  close(fresh.posteriorMean, 3 / 11);
  const unseen = coldStartShrinkage({ clicks: 0, impressions: 0, alpha: 2, beta: 8 });
  assert.equal(unseen.rawRate, null);
  close(unseen.posteriorMean, 0.2);
  const established = coldStartShrinkage({ clicks: 80, impressions: 100, alpha: 2, beta: 8 });
  close(established.posteriorMean, 82 / 110);
});

test('exposure advantage compounds in odds', () => {
  close(
    feedbackConcentration({ initialShare: 0.5, advantagePerRound: 1.2, rounds: 10 }),
    1.2 ** 10 / (1 + 1.2 ** 10),
  );
  close(feedbackConcentration({ initialShare: 0.5, advantagePerRound: 1, rounds: 10 }), 0.5);
  close(feedbackConcentration({ initialShare: 0, advantagePerRound: 2, rounds: 5 }), 0);
});

test('zero logging propensity has no offline estimate', () => {
  assert.deepEqual(offlineSupport({ loggingPropensity: 0 }), { estimable: false, ipsWeight: null });
  close(offlineSupport({ loggingPropensity: 0.05 }).ipsWeight, 20);
});
