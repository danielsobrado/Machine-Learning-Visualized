import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  radiusOfConvergence, remainderBound, taylorError,
} from '../animations/taylor-series/taylorModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['taylor-series'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped sin polynomial hugs, bound covers error', () => {
  assert.equal(controls.fn, 'sin');
  assert.equal(controls.degree, 5);
  assert.equal(controls.probe, 1.5);
  const error = taylorError(controls.fn, controls.probe, 0, controls.degree);
  const bound = remainderBound(controls.fn, controls.probe, 0, controls.degree);
  assert.ok(Math.abs(error - 0.003286) < 0.000001, `error ${error}`);
  assert.ok(Math.abs(bound - 0.0158203125) < 1e-12, `bound ${bound}`);
  assert.ok(bound >= error);
  assert.equal(radiusOfConvergence(controls.fn, 0), Infinity);
});

test('showpiece contrast: past the radius, degree 12 is far worse', () => {
  // The caption's divergence claim for log(1+x) at x=2 (radius 1).
  assert.equal(radiusOfConvergence('log1p', 0), 1);
  const error12 = taylorError('log1p', 2, 0, 12);
  const error1 = taylorError('log1p', 2, 0, 1);
  assert.ok(error12 > 200, `degree-12 error ${error12}`);
  assert.ok(error12 > 100 * error1);
  // And inside the radius the same degree is excellent.
  assert.ok(taylorError('log1p', 0.5, 0, 12) < 1e-5);
});
