import assert from 'node:assert/strict';
import test from 'node:test';
import {
  gaussianBias,
  logisticSeparation,
  misspecifiedGaussian,
  neymanScott,
  uniformMax,
} from './mleAuditModel.js';

const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
};

test('Gaussian variance MLE is biased down by (n-1)/n, sd by more', () => {
  const at6 = gaussianBias(6);
  close(at6.varianceRatio, 5 / 6);
  close(at6.sdRatio, 0.8686266878, 1e-8);
  // Invariance does not rescue unbiasedness: sqrt(s^2) is still low.
  close(at6.sqrtUnbiasedRatio, 0.9515328619, 1e-8);
  assert.ok(at6.sqrtUnbiasedRatio < 1);
  close(gaussianBias(100).varianceRatio, 0.99);
});

test('biased variance MLE beats the unbiased CRLB variance', () => {
  // Var(sigma2_MLE) / CRLB = (n-1)/n < 1: the bound is for unbiased estimators.
  close(gaussianBias(6).varianceOfVarianceRatioToCrlb, 5 / 6);
  assert.ok(gaussianBias(6).varianceOfVarianceRatioToCrlb < 1);
});

test('profile log-likelihood drop at one SE approaches 0.5 from below', () => {
  close(gaussianBias(6).profileDropOneSe, 0.4624520395, 1e-8);
  assert.ok(gaussianBias(100).profileDropOneSe < 0.5);
  assert.ok(gaussianBias(100).profileDropOneSe > gaussianBias(6).profileDropOneSe);
});

test('uniform maximum underestimates theta and loses MSE to the unbiased fix', () => {
  const at10 = uniformMax(10);
  close(at10.expectation, 10 / 11);
  close(at10.mseMle, 2 / (11 * 12));
  close(at10.mseUnbiased, 1 / (10 * 12));
  close(at10.mseRatio, 20 / 11);
});

test('Neyman-Scott MLE stays at half the variance however many strata', () => {
  for (const strata of [5, 50, 500]) {
    assert.equal(neymanScott(strata).expectation, 0.5);
  }
  close(neymanScott(500).sd, Math.sqrt(1 / 1000));
  assert.ok(neymanScott(500).sd < neymanScott(5).sd / 9);
});

test('separable logistic likelihood climbs toward zero with no finite MLE', () => {
  const at1 = logisticSeparation(1);
  const at4 = logisticSeparation(4);
  const at8 = logisticSeparation(8);
  close(at1.logLikelihood, -0.8803793971, 1e-8);
  close(at4.logLikelihood, -0.0369706686, 1e-8);
  assert.ok(at8.logLikelihood > at4.logLikelihood);
  assert.ok(at8.gradient > 0 && at8.gradient < at4.gradient);
  assert.equal(at8.finiteMleExists, false);
});

test('Gaussian fit to exponential truth matches moments, misses support and tail', () => {
  const fit = misspecifiedGaussian();
  assert.equal(fit.pseudoTrueMu, 1);
  assert.equal(fit.pseudoTrueSigma, 1);
  close(fit.negativeMass, 0.1586552539, 1e-6);
  close(fit.tailRatio, 13.5681647499, 1e-4);
});
