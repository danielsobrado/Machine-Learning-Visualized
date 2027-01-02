import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHIPPED, bernoulliFacts, bernoulliScore, buildFisherLab, expectedLogLik,
  familyFacts, fisherFacts, klCurvature, naturalGradient, observedVsExpected,
  quadraticApprox, reparametrisationFacts, sufficiencyFacts, uniformFacts,
} from './fisherModel.js';

const close = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;

test('shipped Bernoulli: score mean zero, variance equals Fisher information', () => {
  const f = bernoulliFacts();
  assert.equal(SHIPPED.p, 0.3);
  assert.ok(close(f.score1, 10 / 3));
  assert.ok(close(f.score0, -10 / 7));
  assert.ok(close(f.scoreMean, 0));
  assert.ok(close(f.infoPerObs, 100 / 21));
  assert.ok(close(f.scoreVariance, f.infoPerObs));
  assert.ok(close(f.infoTotal, 10000 / 21));
  assert.ok(close(f.crlbVariance, 0.0021));
  assert.ok(close(f.crlbSd, Math.sqrt(0.0021)));
  assert.ok(close(f.mleVariance, f.crlbVariance), 'p-hat attains the bound');
});

test('information adds over independent draws and CRLB scales as 1/n', () => {
  const a = bernoulliFacts(0.3, 100);
  const b = bernoulliFacts(0.3, 400);
  assert.ok(close(b.infoTotal, 4 * a.infoTotal));
  assert.ok(close(b.crlbVariance, a.crlbVariance / 4));
  assert.ok(close(b.crlbSd, a.crlbSd / 2));
});

test('observed vs expected: equal at p-hat, not at the truth', () => {
  const o = observedVsExpected(40, 100, 0.3);
  assert.ok(close(o.pHat, 0.4));
  assert.ok(close(o.observed, 100 / 0.24));
  assert.ok(close(o.observed, o.expectedAtHat));
  assert.ok(close(o.expectedAtTrue, 10000 / 21));
  assert.ok(o.observed < o.expectedAtTrue);
  assert.ok(o.observedSe > o.expectedSe);
  assert.throws(() => observedVsExpected(0, 100, 0.3), RangeError);
  assert.throws(() => observedVsExpected(100, 100, 0.3), RangeError);
});

test('reparametrisation: logit information is p(1-p), delta method agrees', () => {
  const r = reparametrisationFacts();
  assert.ok(close(r.logitInfoPerObs, 0.21));
  assert.ok(close(r.logitCrlbVariance, 1 / 21));
  assert.ok(close(r.squareInfoPerObs, 100 / 21 / 0.36));
  assert.ok(close(r.squareCrlbVariance, 0.000756));
  assert.ok(close(r.squareCrlbVariance, r.squareDeltaVariance));
});

test('KL curvature: quadratic Fisher form is local and symmetric, KL is not', () => {
  const small = klCurvature(0.3, 0.01);
  const shipped = klCurvature(0.3, 0.05);
  const large = klCurvature(0.3, 0.1);
  assert.ok(Math.abs(small.ratio - 1) < 0.02, `small ratio ${small.ratio}`);
  assert.ok(close(shipped.exact, 0.005630376559427816, 1e-15));
  assert.ok(close(shipped.approx, 0.005952380952380954, 1e-15));
  assert.ok(shipped.exact < shipped.approx);
  assert.ok(Math.abs(large.ratio - 1) > Math.abs(small.ratio - 1));
  assert.ok(!close(shipped.exact, shipped.reverse, 1e-6), 'KL asymmetric');
  assert.throws(() => klCurvature(0.3, 0.8), RangeError);
  assert.throws(() => klCurvature(0.3, 0), RangeError);
});

test('expected log-likelihood peaks at truth with Fisher curvature', () => {
  assert.ok(expectedLogLik(0.3, 0.3) > expectedLogLik(0.3, 0.35));
  assert.ok(expectedLogLik(0.3, 0.3) > expectedLogLik(0.3, 0.25));
  // KL(p||q) = E_p[log f_p] - E_p[log f_q]
  const kl = klCurvature(0.3, 0.05);
  assert.ok(close(expectedLogLik(0.3, 0.3) - expectedLogLik(0.3, 0.35), kl.exact));
  assert.ok(close(quadraticApprox(0.3, 0.35), expectedLogLik(0.3, 0.3) - kl.approx));
});

test('natural gradient rescales by p(1-p) and vanishes at the boundary', () => {
  assert.ok(close(naturalGradient(0.3, 10), 2.1));
  assert.ok(close(naturalGradient(0.5, 10), 2.5));
  assert.ok(naturalGradient(0.01, 10) < 0.1);
  assert.throws(() => naturalGradient(0, 1), RangeError);
});

test('families and median efficiency', () => {
  const f = familyFacts();
  assert.ok(close(f.normalMean.crlbVariance, 0.16));
  assert.ok(close(f.poisson.crlbVariance, 0.04));
  assert.ok(close(f.medianEfficiency, 2 / Math.PI));
  assert.ok(f.medianEfficiency < 1, 'median pays for robustness on normal data');
});

test('uniform counterexample beats the naive CRLB by exactly n + 2', () => {
  const u = uniformFacts(2, 10);
  assert.ok(close(u.maxMean, 20 / 11));
  assert.ok(close(u.unbiasedVariance, 4 / 120));
  assert.ok(close(u.naiveCrlb, 0.4));
  assert.ok(close(u.beatFactor, 12));
  assert.ok(u.unbiasedVariance < u.naiveCrlb / 10);
  const big = uniformFacts(2, 100);
  assert.ok(close(big.beatFactor, 102));
  // variance falls like 1/n^2: 10x data, ~100x smaller variance
  assert.ok(u.unbiasedVariance / big.unbiasedVariance > 80);
  assert.throws(() => uniformFacts(0, 10), RangeError);
  assert.throws(() => uniformFacts(2, 0), RangeError);
});

test('sufficiency: sequences collapse onto the count', () => {
  const s = sufficiencyFacts(10, 3);
  assert.equal(s.sequences, 120);
  assert.equal(s.totalSequences, 1024);
  assert.throws(() => sufficiencyFacts(10, 11), RangeError);
});

test('invalid inputs throw instead of clamping', () => {
  assert.throws(() => bernoulliFacts(0, 100), RangeError);
  assert.throws(() => bernoulliFacts(1, 100), RangeError);
  assert.throws(() => bernoulliFacts(0.3, 0), RangeError);
  assert.throws(() => bernoulliFacts(0.3, 2.5), RangeError);
  assert.throws(() => bernoulliScore(2, 0.3), RangeError);
  assert.throws(() => fisherFacts({ p: 1.5 }), RangeError);
});

test('lab bundle is internally consistent', () => {
  const lab = buildFisherLab();
  assert.ok(close(lab.shipped.bernoulli.crlbVariance, 0.0021));
  assert.ok(close(lab.observed.observed, 100 / 0.24));
  assert.ok(lab.klSmall.ratio > lab.klLarge.ratio || lab.klSmall.ratio < 1);
  assert.ok(close(lab.uniformLarge.beatFactor, 102));
});
