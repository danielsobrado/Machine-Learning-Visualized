import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { trainGan } from '../animations/gans/ganModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config.gans.controls.map((c) => [c.id, c.value]),
);

test('showpiece failure mode: shipped discriminator-heavy regime collapses', () => {
  assert.equal(controls.regime, 'collapsed');
  const run = trainGan(controls.regime);
  assert.equal(run.covered, 4);
  assert.ok(run.nearFrac > 0.8, `precision ${run.nearFrac}`);
  assert.ok(run.shares.filter((s) => s < 0.02).length === 4);
});

test('showpiece recovery: WGAN-GP and balanced cover all eight modes', () => {
  const wgan = trainGan('wgan-gp');
  assert.equal(wgan.covered, 8);
  assert.ok(wgan.nearFrac < trainGan('collapsed').nearFrac);
  const balanced = trainGan('balanced');
  assert.equal(balanced.covered, 8);
  assert.ok(balanced.modeJs < 0.01);
});
