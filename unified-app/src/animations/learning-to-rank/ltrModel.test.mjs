import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildLtrLab, dcg, deltaNdcgSwap, estimatorMoments, examination,
  gain, ndcgOfRanking, rankNetLoss, sigmoid,
} from './ltrModel.js';

const lab = buildLtrLab();

test('DCG uses exponential gain and log discount, NDCG normalises by ideal', () => {
  assert.equal(gain(3), 7);
  assert.ok(Math.abs(dcg([3, 0, 1], 3) - (7 + 1 / Math.log2(4))) < 1e-12);
  assert.equal(ndcgOfRanking([3, 2, 1, 0], 4), 1);
  assert.ok(ndcgOfRanking([0, 1, 2, 3], 4) < ndcgOfRanking([3, 1, 2, 0], 4));
  assert.equal(ndcgOfRanking([0, 0, 0], 3), 0);
});

test('delta NDCG prices top swaps far above tail swaps and ignores beyond k', () => {
  const ideal = dcg([3, 2, 1, 0, 0, 0, 0, 0, 0, 0], 10);
  const top = deltaNdcgSwap(3, 0, 1, 2, ideal, 10);
  const tail = deltaNdcgSwap(1, 0, 9, 10, ideal, 10);
  assert.ok(top > 20 * tail, `${top} vs ${tail}`);
  assert.equal(deltaNdcgSwap(3, 0, 11, 12, ideal, 10), 0);
  assert.equal(deltaNdcgSwap(2, 2, 1, 5, ideal, 10), 0);
});

test('RankNet loss is logistic in the score gap', () => {
  assert.ok(Math.abs(rankNetLoss(0) - Math.log(2)) < 1e-12);
  assert.ok(rankNetLoss(2) < rankNetLoss(0));
  assert.ok(Math.abs(sigmoid(0) - 0.5) < 1e-12);
});

test('seeded graded queries: grade mix and pair counts are as disclosed', () => {
  assert.equal(lab.train.length, TOY.trainQueries);
  assert.equal(lab.test.length, TOY.testQueries);
  assert.ok(lab.gradeCounts[0] > lab.gradeCounts[3]);
  assert.ok(lab.meanPairsPerQuery > 40 && lab.meanPairsPerQuery < 55);
});

test('objectives: LambdaRank wins NDCG, pointwise wins grade MSE, popularity sign flips', () => {
  const { pointwise, pairwise, lambdarank } = lab.objectives;
  assert.ok(lambdarank.test.ndcg5 > pairwise.test.ndcg5);
  assert.ok(pairwise.test.ndcg5 > pointwise.test.ndcg5);
  assert.ok(lambdarank.test.ndcg10 > pointwise.test.ndcg10);
  assert.ok(pointwise.test.gradeMse < lambdarank.test.gradeMse);
  // Popularity is planted correlated with grade 1, anti-correlated with
  // grade 3: pointwise buys it, LambdaRank sells it.
  assert.ok(pointwise.w[3] > 0);
  assert.ok(lambdarank.w[3] < -0.05);
});

test('query weighting: traffic weighting flips freshness and trades macro for traffic NDCG', () => {
  const { query, raw, traffic } = lab.weighting;
  assert.ok(query.w[2] < 0 && traffic.w[2] > 0);
  assert.ok(traffic.test.trafficNdcg5 > query.test.trafficNdcg5 + 0.03);
  assert.ok(traffic.test.ndcg5 < query.test.ndcg5 - 0.01);
  assert.ok(traffic.test.newsNdcg5 > query.test.newsNdcg5);
  assert.ok(traffic.test.evergreenNdcg5 < query.test.evergreenNdcg5);
  // Raw pair counts let pair-rich queries dominate: traffic NDCG rises
  // over per-query normalisation without anyone choosing that.
  assert.ok(raw.test.trafficNdcg5 > query.test.trafficNdcg5);
});

test('position bias: IPS is unbiased with exploding variance, clipping reintroduces bias', () => {
  assert.equal(examination(1), 1);
  const top = estimatorMoments(0.42, 1);
  const deep = estimatorMoments(0.42, 10);
  assert.ok(Math.abs(deep.ipsMean - 0.42) < 1e-12);
  assert.ok(deep.naiveMean < 0.07);
  assert.ok(deep.ipsSd > 3 * top.ipsSd);
  assert.ok(deep.clippedMean < deep.ipsMean && deep.clippedSd < deep.ipsSd);
});

test('click training: naive clicks collapse, IPS recovers near oracle, clipping lags', () => {
  const { naive, ips, clipped, oracle } = lab.clicks;
  assert.ok(naive.test.ndcg5 < 0.75);
  assert.ok(ips.test.ndcg5 > naive.test.ndcg5 + 0.15);
  assert.ok(Math.abs(ips.test.ndcg5 - oracle.test.ndcg5) < 0.01);
  assert.ok(clipped.test.ndcg5 < ips.test.ndcg5);
  // Naive training pays for popularity, which has zero true weight.
  assert.ok(naive.w[3] > 0.02);
  assert.ok(Math.abs(ips.w[3]) < Math.abs(naive.w[3]) / 3);
});

test('hero query: logging policy list is far from ideal', () => {
  assert.ok(lab.heroLists.logging.ndcg5 < 0.5);
  assert.equal(lab.heroLists.ideal.ndcg5, 1);
  assert.ok(lab.heroLists.lambdarank.ndcg5 > lab.heroLists.logging.ndcg5);
});
