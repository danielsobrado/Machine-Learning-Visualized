import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { runStrategy } from '../animations/active-learning/activeLearningModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['active-learning'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: margin hugs the boundary and reaches 95% cheaply', () => {
  assert.equal(controls.strategy, 'margin');
  assert.equal(controls.outlierPct, 8);
  const run = runStrategy(controls.strategy, {
    outlierShare: controls.outlierPct / 100, init: 10, budget: 80,
  });
  assert.ok(run.labelsTo(0.95) <= 30, `labels ${run.labelsTo(0.95)}`);
  assert.ok(run.outlierShareQueried < 0.2);
  assert.ok(run.final > 0.97);
});

test('showpiece failure mode: BALD at the same settings chases outliers', () => {
  const run = runStrategy('bald', {
    outlierShare: controls.outlierPct / 100, init: 10, budget: 80,
  });
  assert.ok(run.outlierShareQueried > 0.5, `share ${run.outlierShareQueried}`);
  assert.ok(run.final < 0.95);
});
