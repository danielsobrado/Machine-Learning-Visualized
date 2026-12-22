import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SCENARIO } from './confoundingConfig.js';
import { buildConfoundingLab, buildStratifiedCounts } from './confoundingModel.js';

test('stratified cell counts sum to the requested population', () => {
  const cells = buildStratifiedCounts(DEFAULT_SCENARIO);
  assert.equal(cells.reduce((sum, cell) => sum + cell.n, 0), DEFAULT_SCENARIO.sampleSize);
  assert.ok(cells.every((cell) => cell.successes + cell.failures === cell.n));
});

test('default scenario creates a Simpson reversal', () => {
  const lab = buildConfoundingLab(DEFAULT_SCENARIO);
  assert.equal(lab.metrics.reversal, true);
  assert.ok(lab.metrics.naiveEffect < 0);
  assert.ok(lab.metrics.adjustedEffect > 0);
  assert.ok(lab.strata.high.effect > 0 && lab.strata.low.effect > 0);
});

test('standardization recovers the within-stratum effect', () => {
  const lab = buildConfoundingLab(DEFAULT_SCENARIO);
  assert.ok(Math.abs(lab.metrics.adjustedEffect - DEFAULT_SCENARIO.withinLift) < 0.01);
});

test('randomized assignment removes the population-mix bias', () => {
  const lab = buildConfoundingLab({ ...DEFAULT_SCENARIO, assignmentBias: 0 });
  assert.ok(Math.abs(lab.metrics.mixGap) < 0.01);
  assert.ok(Math.abs(lab.metrics.naiveEffect - lab.metrics.adjustedEffect) < 0.01);
});

test('without an outcome gap, assignment imbalance alone cannot create confounding bias', () => {
  const lab = buildConfoundingLab({ ...DEFAULT_SCENARIO, baselineGap: 0 });
  assert.ok(Math.abs(lab.metrics.confoundingBias) < 0.01);
});

test('exact decomposition separates target effect from composition bias', () => {
  const lab = buildConfoundingLab({
    ...DEFAULT_SCENARIO,
    highRiskShare: 0.7,
    targetHighShare: 0.25,
    effectGap: 0.1,
    withinLift: 0.04,
  });
  assert.ok(Math.abs(lab.metrics.decompositionResidual) < 1e-12);
  assert.ok(Math.abs(
    lab.metrics.naiveEffect - lab.metrics.adjustedEffect - lab.metrics.compositionBias,
  ) < 1e-12);
  assert.ok(Math.abs(lab.strata.high.effect - 0.09) < 1e-12);
  assert.ok(Math.abs(lab.strata.low.effect - (-0.01)) < 1e-12);
});

test('heterogeneous effects make the standardization target part of the estimand', () => {
  const base = { ...DEFAULT_SCENARIO, withinLift: 0.04, effectGap: 0.1 };
  const lowTarget = buildConfoundingLab({ ...base, targetHighShare: 0 });
  const highTarget = buildConfoundingLab({ ...base, targetHighShare: 1 });
  assert.ok(Math.abs(lowTarget.metrics.adjustedEffect - (-0.01)) < 1e-12);
  assert.ok(Math.abs(highTarget.metrics.adjustedEffect - 0.09) < 1e-12);
  assert.ok(Math.abs(lowTarget.metrics.populationEffect - 0.04) < 1e-12);
});
