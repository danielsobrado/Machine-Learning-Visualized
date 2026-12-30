import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { TRUE_Q, TRUE_R, evaluate, steadyState } from '../animations/kalman-filter/kalmanModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['kalman-filter'].controls.map((c) => [c.id, c.value]),
);
const seed = config['kalman-filter'].sim.seed;

test('showpiece defaults: assumed q 10x too small, band under-covers', () => {
  assert.equal(controls.qRatioExp, -1);
  assert.equal(controls.rRatioExp, 0);
  const metrics = evaluate({
    reps: 200,
    seed,
    qAssumed: TRUE_Q * 10 ** controls.qRatioExp,
    rAssumed: TRUE_R * 10 ** controls.rRatioExp,
  });
  assert.ok(metrics.coverageFilter < 0.82, `coverage ${metrics.coverageFilter}`);
  assert.ok(metrics.innovationAutocorr > 0.3, `autocorr ${metrics.innovationAutocorr}`);
  const steady = steadyState(TRUE_Q * 10 ** controls.qRatioExp, TRUE_R);
  assert.ok(steady.gain[0] < 0.35, `gain ${steady.gain[0]}`);
});

test('showpiece repair: correct ratio restores nominal coverage and whiteness', () => {
  const metrics = evaluate({ reps: 200, seed });
  assert.ok(Math.abs(metrics.coverageFilter - 0.95) < 0.03, `coverage ${metrics.coverageFilter}`);
  assert.ok(Math.abs(metrics.innovationAutocorr) < 0.06, `autocorr ${metrics.innovationAutocorr}`);
  assert.ok(metrics.rmseSmoother < 0.65 * metrics.rmseFilter);
});
