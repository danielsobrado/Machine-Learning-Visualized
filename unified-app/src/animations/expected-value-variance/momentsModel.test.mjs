import test from 'node:test';
import assert from 'node:assert/strict';
import {
  affineDistribution,
  buildMomentsLab,
  exactMoments,
  independentAverageMoments,
  probabilityAtOrBelow,
  simulateMoments,
  correlatedAverageMoments,
  discreteMedian,
  estimatorLab,
  heavyTailSample,
  jensenLab,
  lawOfTotalVariance,
  paretoMoments,
  tailLab,
} from './momentsModel.js';
import { DISTRIBUTION_PRESETS } from './momentsConfig.js';

const close = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const preset = (id) => DISTRIBUTION_PRESETS.find((item) => item.id === id);

test('fair die has the standard mean and variance', () => {
  const die = preset('fair-die');
  const moments = exactMoments(die.outcomes, die.probabilities);
  close(moments.mean, 3.5);
  close(moments.variance, 35 / 12);
});

test('affine transformation obeys expectation and variance identities', () => {
  const die = preset('fair-die');
  const transformed = affineDistribution(die.outcomes, -2, 3);
  const moments = exactMoments(transformed, die.probabilities);
  const base = exactMoments(die.outcomes, die.probabilities);
  close(moments.mean, -2 * base.mean + 3);
  close(moments.variance, 4 * base.variance);
});

test('same expected value can hide radically different variance', () => {
  const stable = exactMoments(preset('stable-five').outcomes, preset('stable-five').probabilities);
  const risky = exactMoments(preset('risky-five').outcomes, preset('risky-five').probabilities);
  close(stable.mean, risky.mean);
  assert.ok(risky.variance > stable.variance * 100);
});

test('rare jackpot has zero expected value but substantial variance', () => {
  const jackpot = exactMoments(preset('rare-jackpot').outcomes, preset('rare-jackpot').probabilities);
  close(jackpot.mean, 0);
  assert.ok(jackpot.variance > 90);
});

test('averaging independent copies preserves the mean and divides variance by n', () => {
  const moments = { mean: 5, variance: 25, standardDeviation: 5 };
  const average = independentAverageMoments(moments, 4);
  close(average.mean, 5);
  close(average.variance, 6.25);
  close(average.standardDeviation, 2.5);
});

test('downside probability is computed from probability mass, not distance from the mean', () => {
  const risky = preset('risky-five');
  close(probabilityAtOrBelow(risky.outcomes, risky.probabilities, 0), 0.5);
});

test('simulation is deterministic and converges toward expectation', () => {
  const die = preset('fair-die');
  const a = simulateMoments(die.outcomes, die.probabilities, 3000, 77);
  const b = simulateMoments(die.outcomes, die.probabilities, 3000, 77);
  assert.deepEqual(a.values.slice(0, 30), b.values.slice(0, 30));
  close(a.mean, 3.5, 0.08);
});

test('build lab identifies when expectation is not an observable outcome', () => {
  const lab = buildMomentsLab({
    preset: preset('fair-die'),
    scale: 1,
    shift: 0,
    independentCopies: 4,
    lossThreshold: 0,
    sampleSize: 500,
    seed: 1,
  });
  assert.equal(lab.meanIsPossibleOutcome, false);
});

test('correlated averaging: rho=1 buys nothing, rho=0 is 1/n, effective copies cap', () => {
  const moments = { mean: 0, variance: 4, standardDeviation: 2 };
  close(correlatedAverageMoments(moments, 20, 1).variance, 4);
  close(correlatedAverageMoments(moments, 20, 0).variance, 0.2);
  const half = correlatedAverageMoments(moments, 20, 0.5);
  close(half.variance, 4 * 10.5 / 20);
  assert.ok(half.effectiveCopies < 2);
  assert.throws(() => correlatedAverageMoments(moments, 4, 2), RangeError);
});

test('Jensen gap sign follows convexity; square gap equals variance', () => {
  const die = preset('fair-die');
  const sq = jensenLab(die.outcomes, die.probabilities, 'square');
  close(sq.gap, exactMoments(die.outcomes, die.probabilities).variance);
  assert.ok(jensenLab([-20, 30], [0.5, 0.5], 'log').gap < 0);
  assert.ok(jensenLab([-20, 30], [0.5, 0.5], 'abs').gap > 0);
});

test('law of total variance decomposes within plus between', () => {
  const ltv = lawOfTotalVariance([{ weight: 0.5, mean: 0, variance: 1 }, { weight: 0.5, mean: 10, variance: 1 }]);
  close(ltv.within, 1); close(ltv.between, 25); close(ltv.total, 26);
});

test('Bessel: divide-by-n estimator is biased low by (n-1)/n, n-1 is unbiased', () => {
  const die = preset('fair-die');
  const lab = estimatorLab(die.outcomes, die.probabilities, 5, 4000, 7);
  close(lab.biasedExpectation, lab.trueVariance * 4 / 5);
  assert.ok(Math.abs(lab.unbiasedAverage - lab.trueVariance) < Math.abs(lab.biasedAverage - lab.trueVariance));
  close(lab.sampleMeanVariance, lab.trueVariance / 5);
});

test('Chebyshev bound dominates exact and Gaussian tails; median differs from mean under skew', () => {
  const jackpot = preset('rare-jackpot');
  const tails = tailLab(jackpot.outcomes, jackpot.probabilities, 3);
  assert.ok(tails.chebyshev >= tails.exact);
  close(tails.exact, 0.01);
  close(discreteMedian(jackpot.outcomes, jackpot.probabilities), -1);
  close(exactMoments(jackpot.outcomes, jackpot.probabilities).mean, 0);
});

test('Pareto moments exist only past alpha thresholds; Cauchy sample mean is dominated by extremes', () => {
  assert.equal(paretoMoments(0.8).mean, null);
  assert.equal(paretoMoments(1.5).variance, null);
  close(paretoMoments(3).mean, 1.5);
  close(paretoMoments(3).variance, 0.75);
  const cauchy = heavyTailSample('cauchy', 1.5, 5000, 42);
  const normal = heavyTailSample('normal', 1.5, 5000, 42);
  assert.ok(cauchy.maxShare > 0.05);
  assert.ok(normal.maxShare < 0.01);
  assert.ok(Math.abs(cauchy.sampleMedian) < 0.1);
  const again = heavyTailSample('cauchy', 1.5, 5000, 42);
  close(again.finalMean, cauchy.finalMean);
});
