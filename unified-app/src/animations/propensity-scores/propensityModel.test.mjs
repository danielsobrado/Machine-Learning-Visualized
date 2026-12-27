import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SCENARIO } from './propensityConfig.js';
import { applyPropensityWeights, buildEstimandAudit, buildPropensityLab, generateObservationalRows } from './propensityModel.js';
import { buildDoublyRobustLab } from './doublyRobustModel.js';

test('observational simulation is deterministic', () => {
  assert.deepEqual(buildPropensityLab(DEFAULT_SCENARIO), buildPropensityLab(DEFAULT_SCENARIO));
});

test('estimated propensity scores and weights stay finite', () => {
  const rows = applyPropensityWeights(generateObservationalRows(DEFAULT_SCENARIO), DEFAULT_SCENARIO.weightCap);
  rows.forEach((row) => {
    assert.ok(row.estimatedPropensity > 0 && row.estimatedPropensity < 1);
    assert.ok(Number.isFinite(row.rawWeight) && row.rawWeight > 0);
    assert.ok(Number.isFinite(row.weight) && row.weight > 0);
  });
});

test('IPW strongly reduces observed covariate imbalance', () => {
  const lab = buildPropensityLab({ ...DEFAULT_SCENARIO, observedSelection: 1.6, hiddenConfounding: 0, weightCap: 30 });
  assert.ok(Math.abs(lab.metrics.afterObservedSmd) < Math.abs(lab.metrics.beforeObservedSmd) * 0.35);
});

test('with measured confounding and overlap IPW recovers the treatment effect', () => {
  const lab = buildPropensityLab({ ...DEFAULT_SCENARIO, populationSize: 3000, observedSelection: 0.9, hiddenConfounding: 0, weightCap: 20 });
  assert.ok(Math.abs(lab.metrics.weightedEstimate - lab.metrics.trueAte) < 0.8);
  assert.ok(Math.abs(lab.metrics.weightedBias) < Math.abs(lab.metrics.naiveBias));
});

test('poor overlap reduces effective sample size and creates larger weights', () => {
  const good = buildPropensityLab({ ...DEFAULT_SCENARIO, observedSelection: 0.6, hiddenConfounding: 0, weightCap: 30 });
  const poor = buildPropensityLab({ ...DEFAULT_SCENARIO, observedSelection: 2.6, hiddenConfounding: 0, weightCap: 30 });
  assert.ok(poor.metrics.overlapRate < good.metrics.overlapRate);
  assert.ok(poor.metrics.effectiveSampleSize < good.metrics.effectiveSampleSize);
  assert.ok(poor.metrics.maxRawWeight > good.metrics.maxRawWeight);
});

test('unobserved confounding can survive excellent observed balance', () => {
  const measured = buildPropensityLab({ ...DEFAULT_SCENARIO, populationSize: 3000, hiddenConfounding: 0, weightCap: 20 });
  const hidden = buildPropensityLab({ ...DEFAULT_SCENARIO, populationSize: 3000, hiddenConfounding: 1.4, weightCap: 20 });
  assert.ok(Math.abs(hidden.metrics.afterObservedSmd) < 0.1);
  assert.ok(Math.abs(hidden.metrics.afterHiddenSmd) > 0.25);
  assert.ok(Math.abs(hidden.metrics.weightedBias) > Math.abs(measured.metrics.weightedBias) + 1);
});


test('estimand audit: trimming and overlap weighting answer different questions', () => {
  const lab = buildEstimandAudit();
  assert.ok(Math.abs(lab.ate - 5.6) < 1e-9);
  assert.ok(Math.abs(lab.trimmedEffect - 4) < 1e-9);
  assert.ok(Math.abs(lab.retainedShare - 0.9) < 1e-9);
  assert.ok(lab.att > lab.ate && lab.ate > lab.ato && lab.ato > lab.trimmedEffect);
});

test('estimand audit: weak arm ESS collapses while treated ESS looks fine', () => {
  const lab = buildEstimandAudit();
  assert.ok(lab.controlEssRatio < 0.2);
  assert.ok(lab.treatedEssRatio > 0.95);
  assert.ok(Math.abs(lab.maxWeight - 100) < 1e-6);
  assert.ok(lab.varianceInflation > 3);
  const worse = buildEstimandAudit({ extremeShare: 0.1, extremePropensity: 0.999, weightCap: 10 });
  assert.ok(worse.controlEssRatio < lab.controlEssRatio);
});

test('estimand audit: weight truncation biases, uncapped IPW is exact', () => {
  const lab = buildEstimandAudit();
  assert.ok(Math.abs(lab.uncappedEstimate - lab.ate) < 1e-9);
  assert.ok(lab.cappedEstimate > lab.ate + 2);
  const loose = buildEstimandAudit({ extremeShare: 0.1, extremePropensity: 0.99, weightCap: 50 });
  assert.ok(Math.abs(loose.cappedEstimate - loose.ate) < Math.abs(lab.cappedEstimate - lab.ate));
});

test('estimand audit: raw caliper is six times wider on the logit scale in the tail', () => {
  const lab = buildEstimandAudit();
  assert.ok(lab.caliperLogitTail > 6 * lab.caliperLogitCentre);
});

test('doubly robust: one wrong model is exact, both wrong biases by the product', () => {
  const base = { highRiskShare: 0.4 };
  const oneWrong = buildDoublyRobustLab({ ...base, propensityMisspecification: 1, outcomeMisspecification: 0 });
  const otherWrong = buildDoublyRobustLab({ ...base, propensityMisspecification: 0, outcomeMisspecification: 1 });
  const bothWrong = buildDoublyRobustLab({ ...base, propensityMisspecification: 1, outcomeMisspecification: 1 });
  assert.ok(Math.abs(oneWrong.metrics.aipwBias) < 1e-9);
  assert.ok(Math.abs(otherWrong.metrics.aipwBias) < 1e-9);
  assert.ok(Math.abs(bothWrong.metrics.aipwBias - 0.96) < 1e-9);
});
