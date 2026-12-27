import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AB_TEST_DEFAULTS,
  OPTIONAL_STOPPING_SIMULATION,
  SIGNIFICANCE_ALPHA,
} from './abTestingConstants.js';
import {
  planningMetrics,
  simulateOptionalStopping,
  twoSidedPValue,
} from './abTestingModel.js';

test('balanced allocation gives better precision than an extreme split', () => {
  const balanced = planningMetrics(AB_TEST_DEFAULTS);
  const uneven = planningMetrics({ ...AB_TEST_DEFAULTS, treatmentShare: 90 });

  assert.ok(balanced.se < uneven.se);
  assert.equal(balanced.allocationRisk, false);
  assert.equal(uneven.allocationRisk, true);
  assert.equal(balanced.controlN + balanced.treatmentN, AB_TEST_DEFAULTS.sampleSize);
});

test('larger planned samples reduce expected standard error', () => {
  const small = planningMetrics({ ...AB_TEST_DEFAULTS, sampleSize: 4000 });
  const large = planningMetrics({ ...AB_TEST_DEFAULTS, sampleSize: 40000 });

  assert.ok(large.se < small.se);
  assert.ok(Math.abs(large.z) > Math.abs(small.z));
});

test('a single fixed-horizon null test stays near alpha while naive peeking inflates false positives', () => {
  const result = simulateOptionalStopping(OPTIONAL_STOPPING_SIMULATION);

  assert.ok(result.fixedHorizonRate > 0.035 && result.fixedHorizonRate < 0.065);
  assert.ok(result.naivePeekingRate > result.fixedHorizonRate * 2);
  assert.ok(result.naivePeekingRate > 0.1);
  assert.ok(result.adjustedMonitoringRate < result.naivePeekingRate);
});

test('the optional-stopping example crosses significance before finishing non-significant', () => {
  const result = simulateOptionalStopping(OPTIONAL_STOPPING_SIMULATION);

  assert.equal(result.examplePath.length, OPTIONAL_STOPPING_SIMULATION.looks);
  assert.ok(result.examplePath.some(({ pValue }) => pValue < SIGNIFICANCE_ALPHA));
  assert.ok(result.examplePath.at(-1).pValue >= SIGNIFICANCE_ALPHA);
});

test('cumulative false-positive risk from peeking cannot decrease as more looks are added', () => {
  const result = simulateOptionalStopping(OPTIONAL_STOPPING_SIMULATION);

  for (let index = 1; index < result.falsePositiveByLook.length; index += 1) {
    assert.ok(result.falsePositiveByLook[index].rate >= result.falsePositiveByLook[index - 1].rate);
  }
  assert.equal(result.falsePositiveByLook.at(-1).rate, result.naivePeekingRate);
});

test('p-values and simulation inputs are validated', () => {
  assert.ok(twoSidedPValue(0) > 0.999999);
  assert.ok(twoSidedPValue(3) < 0.01);
  assert.throws(() => simulateOptionalStopping({ looks: 1, simulations: 1000, seed: 1 }), RangeError);
  assert.throws(() => simulateOptionalStopping({ looks: 5, simulations: 50, seed: 1 }), RangeError);
  assert.throws(() => simulateOptionalStopping({ looks: 5, simulations: 1000, seed: 1, alpha: 1 }), RangeError);
});

import {
  cupedVariance,
  interference,
  ratioMetricDelta,
  segmentFishing,
  transientEffect,
} from './abTestingModel.js';

test('interference: the contrast hides spillover and rollout can flip sign', () => {
  const cannibal = interference({ spill: -4 });
  assert.equal(cannibal.difference, 2);
  assert.equal(cannibal.rolloutEffect, -2);
  const network = interference({ spill: 4 });
  assert.equal(network.difference, 2);
  assert.equal(network.rolloutEffect, 6);
  assert.equal(interference({ spill: 0 }).bias, 0);
  assert.throws(() => interference({ spill: 1, treatedShare: 1 }), RangeError);
});

test('novelty inflates week one and primacy can bury a steady gain', () => {
  const week = transientEffect({ amplitude: 5, days: 7 });
  const month = transientEffect({ amplitude: 5, days: 28 });
  assert.ok(Math.abs(week.averageEffect - 2.935) < 0.001);
  assert.ok(Math.abs(month.averageEffect - 1.536) < 0.001);
  assert.ok(transientEffect({ amplitude: -5, days: 7 }).averageEffect < 0);
  assert.equal(transientEffect({ amplitude: 0, days: 7 }).averageEffect, 1);
});

test('ratio delta SE crosses the naive SE as correlation grows', () => {
  assert.ok(ratioMetricDelta({ correlation: 0 }).seRatio > 1.06);
  assert.ok(Math.abs(ratioMetricDelta({ correlation: 0.8 }).seRatio - 0.735) < 0.001);
  assert.equal(ratioMetricDelta({ correlation: 0.5 }).ratio, 0.1);
  assert.throws(() => ratioMetricDelta({ correlation: 2 }), RangeError);
});

test('segment fishing: multiplicity and the non-interaction', () => {
  const fishing = segmentFishing({ segments: 20 });
  assert.ok(Math.abs(fishing.familyWiseError - 0.642) < 0.001);
  assert.equal(fishing.expectedFalsePositives, 1);
  assert.ok(fishing.pA < 0.05 && fishing.pB > 0.05);
  assert.ok(fishing.interactionP > 0.25);
});

test('CUPED variance factor is 1 - rho squared', () => {
  assert.ok(Math.abs(cupedVariance({ correlation: 0.7 }).varianceFactor - 0.51) < 1e-12);
  assert.ok(Math.abs(cupedVariance({ correlation: 0.9 }).sampleEquivalent - 5.263) < 0.001);
  assert.equal(cupedVariance({ correlation: 0 }).sampleEquivalent, 1);
});
