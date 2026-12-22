import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAdjustmentRoleLab,
  buildOverlapLab,
  buildSensitivityLab,
} from './causalAdjustmentModel.js';

const close = (actual, expected, tolerance = 1e-12) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
};

test('adjustment helps for a confounder but changes or creates the estimand for mediator and collider', () => {
  const { rows } = buildAdjustmentRoleLab({ effect: 0.08 });
  const [confounder, mediator, collider] = rows;
  assert.ok(confounder.crude < 0);
  close(confounder.adjusted, confounder.truth);
  close(mediator.crude, mediator.truth);
  close(mediator.adjusted, mediator.direct);
  close(mediator.truth, mediator.direct + mediator.indirect);
  close(collider.crude, 0);
  close(collider.adjusted, -0.4);
  close(collider.selectedControlMean, 0.9);
  close(collider.selectedTreatedMean, 0.5);
});

test('overlap accounting: randomized floor has unit ESS and weak overlap collapses it', () => {
  const randomized = buildOverlapLab({ overlapFloor: 0.5, repetitions: 20 });
  const weak = buildOverlapLab({ overlapFloor: 0.01, repetitions: 20 });
  close(randomized.effectiveSampleFraction, 1);
  close(randomized.maxWeight, 2);
  close(weak.effectiveSampleFraction, 0.0396);
  close(weak.maxWeight, 100);
  close(weak.expectedSmallestCell, 2);
});

test('seeded overlap simulation is deterministic and adjustment removes crude bias until overlap fails', () => {
  const first = buildOverlapLab({ overlapFloor: 0.18, repetitions: 200 });
  const second = buildOverlapLab({ overlapFloor: 0.18, repetitions: 200 });
  assert.deepEqual(first.estimators, second.estimators);
  assert.ok(first.estimators.crude.bias < -0.2);
  assert.ok(Math.abs(first.estimators.standardized.bias) < 0.01);
  assert.ok(Math.abs(first.estimators.ipw.bias) < 0.01);
  assert.ok(Math.abs(first.estimators.randomized.bias) < 0.01);
  assert.ok(first.estimators.standardized.rmse > first.estimators.randomized.rmse);

  const weak = buildOverlapLab({ overlapFloor: 0.01, repetitions: 200 });
  assert.ok(weak.emptyCellRate > 0.1);
  assert.ok(weak.estimators.ipw.rmse > 3 * weak.estimators.randomized.rmse);
});

test('unmeasured-confounding sensitivity has exact bias and tipping identities', () => {
  const lab = buildSensitivityLab({
    adjustedEffect: 0.08,
    prevalenceGap: 0.2,
    unmeasuredOutcomeEffect: 0.2,
  });
  close(lab.bias, 0.04);
  close(lab.correctedEffect, 0.04);
  close(lab.tippingOutcomeEffect, 0.4);
  close(lab.tippingPrevalenceGap, 0.4);
  assert.equal(lab.explainsAway, false);

  const explained = buildSensitivityLab({
    adjustedEffect: 0.08,
    prevalenceGap: 0.2,
    unmeasuredOutcomeEffect: 0.5,
  });
  assert.equal(explained.explainsAway, true);
  assert.ok(explained.correctedEffect < 0);
});

test('invalid overlap and sensitivity inputs are rejected', () => {
  assert.throws(() => buildOverlapLab({ overlapFloor: 0 }), RangeError);
  assert.throws(() => buildOverlapLab({ overlapFloor: 0.6 }), RangeError);
  assert.throws(() => buildSensitivityLab({ adjustedEffect: Number.NaN }), RangeError);
});
