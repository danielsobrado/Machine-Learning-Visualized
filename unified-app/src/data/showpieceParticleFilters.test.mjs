import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  runParticleFilter, simulateTruth,
} from '../animations/particle-filters/particleModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['particle-filters'].controls.map((c) => [c.id, c.value]),
);
const { observations } = simulateTruth();

test('showpiece claim: shipped 50 particles lose the right well entirely', () => {
  assert.equal(controls.particles, 50);
  const run = runParticleFilter({ observations, particles: controls.particles, seed: 39 });
  assert.equal(run.modeLost, true);
  assert.equal(run.rightShare, 0); // extinct in the wrong well; truth is right
});

test('showpiece contrast: 1000 particles keep both wells near 50/50', () => {
  const run = runParticleFilter({ observations, particles: 1000, seed: 39 });
  assert.equal(run.modeLost, false);
  assert.ok(run.rightShare > 0.35 && run.rightShare < 0.65);
  assert.ok(run.meanEss > 300);
});
