import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { buildSecondOrderLab } from '../animations/second-order-optimization/secondOrderModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['second-order-optimization'].controls.map((c) => [c.id, c.value]),
);
const lab = buildSecondOrderLab();

test('showpiece claim: shipped valley view, Newton one step, Adam orbits', () => {
  assert.equal(controls.view, 'valley');
  assert.ok(lab.quadratic.newton.finalValue < 1e-20);
  assert.ok(Math.abs(lab.quadratic.gd.finalValue - 29.73) < 0.01);
  assert.ok(Math.abs(lab.quadratic.diagonal.finalValue - 13.64) < 0.01);
  assert.ok(Math.abs(lab.quadratic.adam.finalValue - 0.061) < 0.001);
  assert.equal(lab.stepsToTolerance.gd, 376);
  assert.equal(lab.stepsToTolerance.adam, 378);
});

test('showpiece caption: diagonal blind at 45 degrees, Newton seeks saddle', () => {
  const blind = lab.angleSweep.find((a) => a.angleDeg === 45);
  assert.ok(Math.abs(blind.condition.diagonal - 100) < 1e-6);
  assert.ok(Math.abs(blind.diagonalFinal - blind.gdFinal) < 0.01);
  assert.equal(lab.saddle.newton.escapedAt, null);
  assert.equal(lab.saddle.gd.escapedAt, 22);
  assert.equal(lab.saddle.damped.escapedAt, 6);
  assert.equal(lab.saddle.negativeCurvature.escapedAt, 8);
});
