import test from 'node:test';
import assert from 'node:assert/strict';
import { binomialPoissonTv, buildDistributionAudit, paretoSummary } from './distributionAuditModel.js';

const close = (actual, expected, tolerance = 1e-4) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('binomial-Poisson total variation matches known values and respects the bound', () => {
  close(binomialPoissonTv(100, 0.01), 0.00278, 1e-4);
  close(binomialPoissonTv(100, 0.05), 0.0126, 1e-4);
  close(binomialPoissonTv(20, 0.3), 0.08698, 1e-4);
  for (const [n, p] of [[100, 0.01], [100, 0.05], [20, 0.3], [1000, 0.001]]) {
    assert.ok(binomialPoissonTv(n, p) <= (1 - Math.exp(-n * p)) * p + 1e-12);
  }
});

test('small total variation still allows a large relative tail error', () => {
  const audit = buildDistributionAudit({ trials: 100, probabilityPercent: 5, paretoAlpha: 1.5 });
  assert.equal(audit.threshold, 11);
  assert.ok(audit.tvDistance < 0.02);
  assert.ok(audit.poissonTailRatio > 1.1);
});

test('normal approximation needs the continuity correction in the tail', () => {
  const audit = buildDistributionAudit({ trials: 100, probabilityPercent: 50, paretoAlpha: 2.5 });
  assert.ok(Math.abs(audit.normalCorrectedTailRatio - 1) < Math.abs(audit.normalTailRatio - 1));
  assert.ok(audit.negativeMass < 1e-20);
  const skewed = buildDistributionAudit({ trials: 100, probabilityPercent: 5, paretoAlpha: 2.5 });
  assert.ok(skewed.negativeMass > 0.001);
});

test('rate versus scale and variance versus sd change every probability', () => {
  const { parameterization } = buildDistributionAudit({ trials: 100, probabilityPercent: 5, paretoAlpha: 1.5 });
  close(parameterization.exponentialRateTail, Math.exp(-2), 1e-12);
  close(parameterization.exponentialScaleTail, Math.exp(-0.5), 1e-12);
  close(parameterization.normalVarianceTail, 0.31731, 1e-4);
  close(parameterization.normalSdTail, 0.0455, 1e-4);
  assert.ok(parameterization.normalSdPeak > 1);
});

test('Pareto moments exist only past their thresholds', () => {
  assert.equal(paretoSummary(0.8).mean, Infinity);
  assert.equal(paretoSummary(1.5).variance, Infinity);
  close(paretoSummary(1.5).mean, 3, 1e-12);
  close(paretoSummary(2.5).variance, 2.2222, 1e-4);
  close(paretoSummary(1.5).tail10, 0.0316228, 1e-6);
  assert.ok(Number.isFinite(paretoSummary(0.5).median));
});

test('mixture variance is within plus between, mean sits in the valley', () => {
  const { mixture } = buildDistributionAudit({ trials: 100, probabilityPercent: 5, paretoAlpha: 1.5 });
  assert.equal(mixture.variance, 5);
  close(mixture.densityAtMean, 0.053991, 1e-5);
  assert.ok(mixture.densityAtMean < mixture.densityAtComponentMean / 3);
});
