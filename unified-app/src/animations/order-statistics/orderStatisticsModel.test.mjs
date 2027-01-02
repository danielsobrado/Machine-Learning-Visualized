import assert from 'node:assert/strict';
import test from 'node:test';
import {
  binomialPmf, buildOrderStatisticsLab, conformalRank, expMaxCdf, expMaxMean,
  expMaxVariance, expectedRecords, generalOrderCdf, generalOrderPdf, germanTank,
  germanTankEstimate, gumbelApproximationError, medianIntervalCoverage,
  minMaxCoverage, quantileApproximationError, quantileAsymptoticVariance,
  recordProbability, recordVariance, seededSortedSample, spacingCovariance,
  spacingMean, spacingVariance, uniformEndpoint, uniformOrderCdf,
  uniformOrderMean, uniformOrderPdf, uniformOrderVariance,
} from './orderStatisticsModel.js';

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('uniform order statistics are Beta(k, n+1-k): mean k/(n+1)', () => {
  close(uniformOrderMean(9, 5), 0.5);
  close(uniformOrderMean(9, 1), 0.1);
  close(uniformOrderMean(9, 9), 0.9);
  close(uniformOrderVariance(9, 5), 25 / 1100);
  close(Math.sqrt(uniformOrderVariance(9, 5)), 0.1507556722888818);
  close(uniformOrderPdf(9, 5, 0.5), 2.4609375);
  // Beta-binomial identity, and symmetry of the median.
  close(uniformOrderCdf(9, 5, 0.5), 0.5);
  close(uniformOrderCdf(9, 5, 0.6) - uniformOrderCdf(9, 5, 0.4), 0.46686464, 1e-10);
  close(uniformOrderCdf(9, 9, 0.9), 0.9 ** 9);
  close(1 - uniformOrderCdf(9, 1, 0.1), 0.9 ** 9);
  close(binomialPmf(20, 0.5, 10), 184756 / 1048576);
});
test('spacings are Dirichlet: exchangeable, mean 1/(n+1), negative covariance', () => {
  close(spacingMean(9), 0.1);
  close(spacingVariance(9), 9 / 1100);
  close(spacingCovariance(9), -1 / 1100);
  // Variance of the sum of all n+1 spacings is zero: it is identically 1.
  close(10 * spacingVariance(9) + 10 * 9 * spacingCovariance(9), 0);
  const { sorted, spacings } = seededSortedSample(9, 67);
  close(spacings.reduce((a, b) => a + b, 0), 1);
  assert.equal(spacings.length, 10);
  for (let i = 1; i < sorted.length; i += 1) assert.ok(sorted[i] >= sorted[i - 1]);
});
test('general law enters through F and f only', () => {
  // Uniform is the special case F(x)=x, f(x)=1.
  close(generalOrderPdf(9, 5, 0.5, 1), uniformOrderPdf(9, 5, 0.5));
  close(generalOrderCdf(9, 5, 0.6), uniformOrderCdf(9, 5, 0.6));
  // Doubling density at the point doubles the order-statistic density.
  close(generalOrderPdf(9, 5, 0.5, 2), 2 * 2.4609375);
});
test('quantile variance p(1-p)/(n f^2): density is the price', () => {
  close(quantileAsymptoticVariance(0.5, 100, 1), 0.0025);
  close(quantileAsymptoticVariance(0.5, 100, 0.5), 0.01);
  close(quantileAsymptoticVariance(0.5, 100, 1 / Math.sqrt(2 * Math.PI)), Math.PI / 200);
  close(quantileAsymptoticVariance(0.5, 100, 1 / Math.PI), Math.PI ** 2 / 400);
  const err = quantileApproximationError(99);
  close(err.exact, 0.25 / 101);
  close(err.approximate, 0.25 / 99);
  close(err.relativeError, 2 / 99, 1e-12);
  assert.throws(() => quantileAsymptoticVariance(0.5, 100, 0), RangeError);
});
test('German tank: max is biased low, (n+1)/n m - 1 is unbiased and cheaper', () => {
  const tank = germanTank(1000, 10);
  close(tank.expectedMax, 910);
  close(tank.biasNaive, -90);
  close(tank.varUnbiased, 8258.25);
  close(tank.rmseUnbiased, 90.87491403022068);
  close(tank.mseNaive, 14925);
  close(tank.rmseNaive, 122.16791722870616);
  assert.ok(tank.rmseUnbiased < tank.rmseNaive);
  close(germanTankEstimate(910, 10), 1000);
  const end = uniformEndpoint(100, 9);
  close(end.expectedMax, 90);
  close(end.varUnbiased, 10000 / 99);
  close(end.mseNaive, 81.81818181818181 + 100, 1e-10);
});
test('records: probability 1/k, expected count H_n, independent indicators', () => {
  close(recordProbability(1), 1);
  close(recordProbability(10), 0.1);
  close(expectedRecords(10), 2.9289682539682538);
  close(expectedRecords(100), 5.187377517639621);
  close(Math.sqrt(recordVariance(100)), 1.8847794612247684);
});
test('exponential max and Gumbel approximation with measured error', () => {
  close(expMaxCdf(100, Math.log(100)), 0.99 ** 100);
  close(expMaxMean(100), 5.187377517639621);
  close(Math.sqrt(expMaxVariance(100)), 1.2786648897130526);
  const g = gumbelApproximationError(100);
  close(g.cdfError, -0.0018470998982131337, 1e-12);
  close(g.meanError, 0.004991666749996071, 1e-12);
});
test('rank-only coverage: min-max, conformal rank, median interval', () => {
  close(minMaxCoverage(9), 0.8);
  const conf = conformalRank(99, 0.1);
  assert.equal(conf.rank, 90);
  close(conf.expectedCoverage, 0.9);
  assert.throws(() => conformalRank(9, 0.01), RangeError);
  close(medianIntervalCoverage(20, 6, 15), 0.9586105346679688);
});
test('seeded shipped sample is pinned and sorted', () => {
  const s = seededSortedSample(9, 67);
  close(s.sorted[4], 0.5158, 1e-3);
  close(s.sorted[0], 0.3204, 1e-3);
  close(s.sorted[8], 0.9820, 1e-3);
  assert.ok(s.largestSpacing > 3 * spacingMean(9), 'largest gap dwarfs the 0.1 mean gap');
  const again = seededSortedSample(9, 67);
  assert.deepEqual(again.sorted, s.sorted);
});
test('invalid inputs throw RangeError, no silent caps or fallbacks', () => {
  assert.throws(() => uniformOrderMean(9, 10), RangeError);
  assert.throws(() => uniformOrderMean(9, 0), RangeError);
  assert.throws(() => uniformOrderCdf(9, 5, 1.5), RangeError);
  assert.throws(() => germanTank(10, 11), RangeError);
  assert.throws(() => germanTankEstimate(5, 10), RangeError);
  assert.throws(() => recordProbability(0), RangeError);
  assert.throws(() => quantileAsymptoticVariance(1, 100, 1), RangeError);
  assert.throws(() => quantileApproximationError(100), RangeError);
  assert.throws(() => minMaxCoverage(1), RangeError);
  assert.throws(() => medianIntervalCoverage(20, 15, 6), RangeError);
});
test('shipped lab headline numbers', () => {
  const lab = buildOrderStatisticsLab();
  close(lab.shipped.mean, 0.5);
  close(lab.shipped.probMedianInBand, 0.46686464, 1e-10);
  close(lab.tank.expectedMax, 910);
  close(lab.densities[3].sd, Math.PI / 20);
  close(lab.medianInterval, 0.9586105346679688);
});
