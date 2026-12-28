import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allocationVarianceRatio,
  attritionMultiplier,
  designEffect,
  dilutionMultiplier,
  lambdaForPower,
  observedPower,
  oneSidedSampleRatio,
  powerAtLambda,
  typeMTypeS,
} from './powerAuditModel.js';

test('lambda inverts the power function', () => {
  for (const power of [0.1, 0.2, 0.5, 0.8, 0.95]) {
    assert.ok(Math.abs(powerAtLambda(lambdaForPower(power)) - power) < 1e-6);
  }
  // 80% power at two-sided 5% needs effect/SE = 1.96 + 0.84.
  assert.ok(Math.abs(lambdaForPower(0.8) - 2.8016) < 0.001);
});

test('low power exaggerates significant estimates (Type M)', () => {
  assert.ok(Math.abs(typeMTypeS(0.1).typeM - 3.71) < 0.02);
  assert.ok(Math.abs(typeMTypeS(0.2).typeM - 2.26) < 0.02);
  assert.ok(Math.abs(typeMTypeS(0.5).typeM - 1.41) < 0.02);
  assert.ok(Math.abs(typeMTypeS(0.8).typeM - 1.12) < 0.02);
});

test('sign errors are material only at very low power (Type S)', () => {
  assert.ok(Math.abs(typeMTypeS(0.1).typeS - 0.045) < 0.002);
  assert.ok(typeMTypeS(0.2).typeS < 0.01);
  assert.ok(typeMTypeS(0.8).typeS < 0.0001);
});

test('observed power is a transform of the p-value, not new evidence', () => {
  assert.ok(Math.abs(observedPower(0.05) - 0.5) < 0.001);
  assert.ok(Math.abs(observedPower(0.2) - 0.249) < 0.002);
  assert.ok(Math.abs(observedPower(0.01) - 0.731) < 0.002);
  // Every non-significant result has observed power below 50% by construction.
  for (const p of [0.06, 0.1, 0.3, 0.9]) assert.ok(observedPower(p) < 0.5);
});

test('noncompliance dilutes the effect, so sample scales with 1/c^2', () => {
  assert.equal(dilutionMultiplier(1), 1);
  assert.equal(dilutionMultiplier(0.5), 4);
  assert.ok(Math.abs(dilutionMultiplier(0.7) - 2.041) < 0.001);
  assert.throws(() => dilutionMultiplier(0), RangeError);
});

test('attrition, clustering and allocation price headcount honestly', () => {
  assert.ok(Math.abs(attritionMultiplier(0.2) - 1.25) < 1e-9);
  assert.ok(Math.abs(designEffect(50, 0.05) - 3.45) < 1e-9);
  assert.equal(allocationVarianceRatio(0.5), 1);
  assert.ok(Math.abs(allocationVarianceRatio(0.8) - 1.5625) < 1e-9);
});

test('one-sided switch buys about a fifth of the sample, at double alpha if post hoc', () => {
  assert.ok(Math.abs(oneSidedSampleRatio() - 0.788) < 0.002);
});
