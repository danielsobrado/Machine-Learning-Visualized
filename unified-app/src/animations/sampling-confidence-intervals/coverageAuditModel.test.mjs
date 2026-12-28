import assert from 'node:assert/strict';
import test from 'node:test';
import {
  betaQuantile,
  binomialPmf,
  bootstrapPercentileInterval,
  clopperPearsonInterval,
  conditionalWidthCoverage,
  exactCoverage,
  minimumCoverage,
  regularizedIncompleteBeta,
  studentTCritical,
  zWithEstimatedSigmaCoverage,
} from './coverageAuditModel.js';

const near = (actual, expected, tolerance = 0.002) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
};

test('binomial pmf sums to one', () => {
  let total = 0;
  for (let k = 0; k <= 40; k += 1) total += binomialPmf(k, 40, 0.05);
  near(total, 1, 1e-9);
});

test('incomplete beta and its inverse agree', () => {
  near(regularizedIncompleteBeta(betaQuantile(0.975, 3, 38), 3, 38), 0.975, 1e-6);
  near(betaQuantile(0.5, 1, 1), 0.5, 1e-9);
});

test('exact coverage at n=40, p=5%: Wald and bootstrap fail, Wilson holds, CP over-covers', () => {
  near(exactCoverage('wald', 0.05, 40).coverage, 0.868);
  near(exactCoverage('bootstrap', 0.05, 40).coverage, 0.868);
  near(exactCoverage('wilson', 0.05, 40).coverage, 0.952);
  near(exactCoverage('clopper-pearson', 0.05, 40).coverage, 0.986);
});

test('Wald under-covers even at p=50% for n=40', () => {
  near(exactCoverage('wald', 0.5, 40).coverage, 0.919);
  near(exactCoverage('wilson', 0.5, 40).coverage, 0.962);
});

test('Clopper-Pearson never dips below nominal; Wald collapses toward zero', () => {
  assert.ok(minimumCoverage('clopper-pearson', 40).coverage >= 0.95);
  assert.ok(minimumCoverage('clopper-pearson', 10).coverage >= 0.95);
  assert.ok(minimumCoverage('wald', 40).coverage < 0.05);
  near(minimumCoverage('wilson', 40).coverage, 0.852);
});

test('boundary collapse: Wald and bootstrap report zero width at zero events', () => {
  assert.equal(bootstrapPercentileInterval(0, 40).width, 0);
  near(exactCoverage('wald', 0.05, 40).collapsedProbability, 0.129);
  assert.ok(clopperPearsonInterval(0, 40).high > 0.08);
});

test('narrow Wald intervals cover worse than wide ones', () => {
  const conditional = conditionalWidthCoverage('wald', 0.5, 40);
  near(conditional.narrow, 0.849);
  near(conditional.wide, 1.0);
});

test('z with estimated sigma under-covers at small n; t critical is larger', () => {
  near(zWithEstimatedSigmaCoverage(5), 0.878);
  near(zWithEstimatedSigmaCoverage(10), 0.918);
  near(studentTCritical(5), 2.776, 0.001);
  assert.ok(zWithEstimatedSigmaCoverage(200) > 0.945);
});
