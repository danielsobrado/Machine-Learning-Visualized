import assert from 'node:assert/strict';
import test from 'node:test';
import {
  binomialPmf, buildGeneratingLab, cfCauchy, chernoffBernoulli, cltCfError,
  convolve, directMoments, fibonacciBinet, fibonacciExact, geometricCoeff,
  invOnePlusXSquaredSeries, lognormalSeriesTerm, mgfBinomial, mgfCauchy,
  mgfLognormal, mgfPoisson, pgfAt, pgfMoments, poissonPmf, randomSumWald, tailProb,
} from './generatingFunctionsModel.js';

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('convolution is product: two dice and binomial sum', () => {
  const die = [0, 1/6,1/6,1/6,1/6,1/6,1/6];
  close(convolve(die, die)[7], 6/36);
  const sum = convolve(binomialPmf(4, 0.3), binomialPmf(6, 0.3));
  binomialPmf(10, 0.3).forEach((v, k) => close(sum[k], v, 1e-12));
});
test('pgf moments match direct and closed form', () => {
  const pmf = binomialPmf(10, 0.3); const m = pgfMoments(pmf); const d = directMoments(pmf);
  close(m.mean, 3); close(m.variance, 2.1); close(m.mean, d.mean); close(m.variance, d.variance);
  close(pgfAt(pmf, 1), 1); close(pgfAt(pmf, 0), 0.7 ** 10);
  close(poissonPmf(2, 6)[3], Math.exp(-2) * 8 / 6);
});
test('mgf closed forms and non-existence throws', () => {
  close(mgfBinomial(10, 0.3, 0), 1); close(mgfPoisson(2, 0), 1);
  close(mgfBinomial(1, 0.3, Math.log(2)), 1.3);
  assert.throws(() => mgfCauchy(0.5), RangeError);
  assert.throws(() => mgfLognormal(0.5), RangeError);
  close(cfCauchy(2), Math.exp(-2)); close(cfCauchy(0), 1);
  assert.ok(lognormalSeriesTerm(0.5, 8) > 1e6, 'terms grow: series diverges');
});
test('CLT via CF converges to Gaussian', () => {
  const errs = [1, 5, 20, 100, 400].map((n) => cltCfError(n).maxError);
  for (let i = 1; i < errs.length; i += 1) assert.ok(errs[i] < errs[i-1], `${errs}`);
  assert.ok(errs[0] > 0.37 && errs[4] < 0.02);
});
test('chernoff is MGF optimization, bound above exact tail', () => {
  const c = chernoffBernoulli(200, 0.1, 0.15);
  close(c.bound, 0.0865508747571574, 1e-12);
  const exact = tailProb(binomialPmf(200, 0.1), 30);
  close(exact, 0.01632656593176653, 1e-12);
  assert.ok(c.bound > exact && c.bound / exact > 5 && c.bound / exact < 5.4);
});
test('fibonacci exact vs Binet error growth', () => {
  assert.equal(fibonacciExact(20), 6765n);
  assert.equal(fibonacciExact(80).toString(), '23416728348467685');
  assert.ok(Math.abs(fibonacciBinet(50) - 12586269025) < 1e-3);
  assert.ok(Math.abs(fibonacciBinet(80) - Number(fibonacciExact(80))) > 10);
});
test('radius: series diverges outside though function fine', () => {
  close(invOnePlusXSquaredSeries(0.5, 20), 0.8, 1e-9);
  assert.equal(invOnePlusXSquaredSeries(2, 6), -819);
  assert.equal(geometricCoeff(2, 10), 1024);
});
test('wald random sum exact', () => {
  const w = randomSumWald(3); close(w.mean, 10.5); close(w.variance, 45.5);
});
test('invalid inputs throw RangeError, no silent fallback', () => {
  assert.throws(() => binomialPmf(10, 1.5), RangeError);
  assert.throws(() => binomialPmf(-1, 0.3), RangeError);
  assert.throws(() => convolve([0.5], [1]), RangeError);
  assert.throws(() => chernoffBernoulli(200, 0.1, 0.05), RangeError);
  assert.throws(() => cltCfError(0), RangeError);
  assert.throws(() => poissonPmf(0, 3), RangeError);
});
test('shipped lab numbers', () => {
  const lab = buildGeneratingLab();
  close(lab.pSeven, 1/6); close(lab.shippedMoments.mean, 6); close(lab.shippedMoments.variance, 4.2);
  assert.ok(lab.shippedTail > 0 && lab.shippedTail < 0.1);
});
