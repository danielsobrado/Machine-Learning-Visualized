import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SCENARIO } from './cupedConfig.js';
import { applyCuped, buildCupedLab, generateExperiment } from './cupedModel.js';

test('experiment generation is deterministic and balanced', () => {
  const first = generateExperiment(DEFAULT_SCENARIO, 42);
  const second = generateExperiment(DEFAULT_SCENARIO, 42);
  assert.deepEqual(first, second);
  assert.equal(first.filter((row) => row.treatment === 0).length, DEFAULT_SCENARIO.samplePerArm);
  assert.equal(first.filter((row) => row.treatment === 1).length, DEFAULT_SCENARIO.samplePerArm);
});

test('CUPED computes one pooled theta and finite adjusted outcomes', () => {
  const rows = generateExperiment(DEFAULT_SCENARIO);
  const adjusted = applyCuped(rows, 'pre');
  assert.ok(Number.isFinite(adjusted[0].theta));
  assert.ok(adjusted.every((row) => Number.isFinite(row.adjustedOutcome)));
  assert.ok(adjusted.every((row) => row.theta === adjusted[0].theta));
});

test('a strong pre-treatment covariate reduces standard error', () => {
  const weak = buildCupedLab({ ...DEFAULT_SCENARIO, preCorrelation: 0.05, covariateMode: 'pre' });
  const strong = buildCupedLab({ ...DEFAULT_SCENARIO, preCorrelation: 0.85, covariateMode: 'pre' });
  assert.ok(strong.adjusted.standardError < strong.raw.standardError * 0.65);
  assert.ok(strong.metrics.varianceReduction > weak.metrics.varianceReduction);
});

test('valid pre-treatment adjustment is unbiased across repeated randomizations', () => {
  const estimates = Array.from({ length: 80 }, (_, index) =>
    buildCupedLab(
      { ...DEFAULT_SCENARIO, samplePerArm: 600, preCorrelation: 0.75, covariateMode: 'pre' },
      1000 + index * 97,
    ).adjusted.estimate,
  );
  const average = estimates.reduce((sum, value) => sum + value, 0) / estimates.length;
  assert.ok(Math.abs(average - DEFAULT_SCENARIO.effect) < 0.025);
});

test('adjusting for a treatment-affected covariate can bias away the treatment effect', () => {
  const valid = buildCupedLab({ ...DEFAULT_SCENARIO, samplePerArm: 1800, covariateMode: 'pre' });
  const invalid = buildCupedLab({ ...DEFAULT_SCENARIO, samplePerArm: 1800, covariateMode: 'post', postTreatmentShift: 1.2 });
  assert.ok(Math.abs(invalid.metrics.biasFromTruthAdjusted) > Math.abs(valid.metrics.biasFromTruthAdjusted) + 0.08);
});

import { AUDIT_DEFAULTS, buildCupedAuditLab } from './cupedModel.js';

test('audit: stale theta can be worse than no adjustment', () => {
  const drifted = buildCupedAuditLab({ ...AUDIT_DEFAULTS, rho: 0.3, staleTheta: 0.8 });
  assert.ok(Math.abs(drifted.stale.factor - 1.16) < 1e-12);
  assert.equal(drifted.stale.worseThanRaw, true);
  assert.ok(Math.abs(drifted.stale.breakEvenRho - 0.4) < 1e-12);
  const fresh = buildCupedAuditLab({ ...AUDIT_DEFAULTS, rho: 0.8, staleTheta: 0.8 });
  assert.ok(Math.abs(fresh.stale.factor - fresh.stale.optimalFactor) < 1e-12);
});

test('audit: post-treatment adjustment flips the sign exactly', () => {
  const lab = buildCupedAuditLab({ ...AUDIT_DEFAULTS, rho: 0.7, postShift: 0.9, effect: 0.25 });
  assert.ok(Math.abs(lab.post.theta - 0.846) < 0.001);
  assert.ok(Math.abs(lab.post.estimand - -0.511) < 0.001);
  const safe = buildCupedAuditLab({ ...AUDIT_DEFAULTS, postShift: 0 });
  assert.ok(Math.abs(safe.post.estimand - 0.25) < 1e-12);
});

test('audit: missing history dilutes the gain linearly', () => {
  const lab = buildCupedAuditLab({ ...AUDIT_DEFAULTS, rho: 0.8, historyShare: 0.5 });
  assert.ok(Math.abs(lab.missing.reduction - 0.32) < 1e-12);
  const none = buildCupedAuditLab({ ...AUDIT_DEFAULTS, historyShare: 0 });
  assert.equal(none.missing.reduction, 0);
  assert.equal(none.missing.sampleMultiplier, 1);
});

test('audit: mean of ratios is a different estimand from the aggregate ratio', () => {
  const { ratio } = buildCupedAuditLab();
  assert.ok(Math.abs(ratio.aggregateRate - 0.26 / 2.8) < 1e-12);
  assert.ok(Math.abs(ratio.meanOfRatios - 0.17) < 1e-12);
  assert.ok(ratio.meanOfRatiosEffect > 1.8 * ratio.aggregateEffect);
});

test('audit: pooled theta leaves interaction variance arm-specific theta removes', () => {
  const lab = buildCupedAuditLab({ ...AUDIT_DEFAULTS, interaction: 0.9 });
  assert.ok(Math.abs(lab.heterogeneity.pooledResidual - 1.2025) < 1e-12);
  assert.equal(lab.heterogeneity.armSpecificResidual, 1);
  const homogeneous = buildCupedAuditLab({ ...AUDIT_DEFAULTS, interaction: 0 });
  assert.equal(homogeneous.heterogeneity.seRatio, 1);
});
