import assert from 'node:assert/strict';
import test from 'node:test';

import {
  analyzeAdjustment,
  analyzeFrontDoor,
  analyzeMBias,
  analyzePreset,
  isPathActive,
  adjustmentBias,
  cancellationAudit,
  frontDoorNumeric,
  instrumentAudit,
  markovEquivalence,
} from './causalGraphModel.js';

test('unadjusted confounding backdoor stays open', () => {
  const result = analyzeAdjustment([]);
  assert.equal(result.openBackdoors.length, 1);
  assert.equal(result.validForTotalEffect, false);
});

test('adjusting the true confounder closes the backdoor without blocking causal paths', () => {
  const result = analyzeAdjustment(['C']);
  assert.equal(result.openBackdoors.length, 0);
  assert.equal(result.openedColliders.length, 0);
  assert.equal(result.blockedCausalPaths.length, 0);
  assert.equal(result.validForTotalEffect, true);
});

test('conditioning on the mediator blocks part of the total causal effect', () => {
  const result = analyzeAdjustment(['C', 'M']);
  assert.deepEqual(result.blockedCausalPaths.map((path) => path.id), ['mediated']);
  assert.equal(result.totalEffectPreserved, false);
  assert.equal(result.validForTotalEffect, false);
});

test('conditioning on the collider opens a previously blocked non-causal path', () => {
  const result = analyzeAdjustment(['C', 'S']);
  assert.deepEqual(result.openedColliders.map((path) => path.id), ['collider']);
  assert.equal(result.validForTotalEffect, false);
});

test('collider path is blocked when the collider is not conditioned on', () => {
  assert.equal(isPathActive(['T', 'S', 'U', 'Y'], []), false);
});

test('M-bias path is created by conditioning on its collider', () => {
  assert.equal(analyzeMBias(false).active, false);
  assert.equal(analyzeMBias(true).active, true);
});

test('front-door criteria all pass only in the valid graph', () => {
  const valid = analyzeFrontDoor('valid');
  assert.equal(valid.identified, true);
  assert.ok(valid.criteria.every((criterion) => criterion.pass));

  for (const scenarioId of ['directBypass', 'treatmentMediatorConfounding', 'mediatorOutcomeConfounding']) {
    const result = analyzeFrontDoor(scenarioId);
    assert.equal(result.identified, false);
    assert.ok(result.criteria.some((criterion) => !criterion.pass));
  }
});

test('adjusting only the mediator neither closes confounding nor preserves the total effect', () => {
  const result = analyzePreset('mediator');
  assert.equal(result.openBackdoors.length, 1);
  assert.equal(result.blockedCausalPaths.length, 1);
});

test('invalid adjustment nodes and front-door scenarios fail explicitly', () => {
  assert.throws(() => analyzeAdjustment(['Y']), RangeError);
  assert.throws(() => analyzePreset('magic'), RangeError);
  assert.throws(() => analyzeFrontDoor('magic'), RangeError);
  assert.throws(() => isPathActive(['T'], []), TypeError);
});

test('exact SEM: only adjusting C recovers the total effect', () => {
  const { estimates, trueEffect } = adjustmentBias({ gamma: 0.7 });
  const by = Object.fromEntries(estimates.map((e) => [e.label, e.estimate]));
  assert.ok(Math.abs(by['adjust C'] - trueEffect) < 1e-9);
  assert.ok(Math.abs(by['adjust C + M'] - 0.3) < 1e-9); // direct effect only
  assert.ok(Math.abs(by['adjust C + S'] - 0.28) < 1e-9); // collider bias -0.5
  assert.ok(by['adjust nothing'] > 1.1);
});

test('collider descendant partially opens the path, monotone in its noise', () => {
  const est = (tau) => adjustmentBias({ descendantNoise: tau }).estimates.at(-1).estimate;
  assert.ok(Math.abs(est(0.1) - 0.2825) < 1e-3);
  assert.ok(est(0.1) < est(1) && est(1) < est(3) && est(3) < 0.78);
});

test('25 DAGs on three nodes collapse to 11 Markov equivalence classes', () => {
  const r = markovEquivalence();
  assert.equal(r.dagCount, 25);
  assert.equal(r.classCount, 11);
  assert.equal(r.largestClass, 6);
});

test('weak instrument amplifies exclusion violation as delta/pi', () => {
  assert.ok(Math.abs(instrumentAudit({ firstStage: 0.1 }).wald - 2) < 1e-9);
  assert.ok(Math.abs(instrumentAudit({ firstStage: 1 }).violationBias - 0.1) < 1e-9);
  assert.ok(instrumentAudit({ firstStage: 0.1 }).naiveOls > 1.99);
});

test('front-door product recovers the effect naive mediator regression misses', () => {
  const r = frontDoorNumeric();
  assert.ok(Math.abs(r.frontDoor - r.trueEffect) < 1e-9);
  assert.ok(r.naiveMediator > 0.95);
});

test('cancelling paths give exact independence despite d-connection', () => {
  const r = cancellationAudit();
  assert.equal(r.totalCovariance, 0);
  assert.equal(r.dConnected, true);
});
