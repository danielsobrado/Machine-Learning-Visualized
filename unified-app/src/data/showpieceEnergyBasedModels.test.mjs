import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { buildEbmLab } from '../animations/energy-based-models/energyBasedModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['energy-based-models'].controls.map((c) => [c.id, c.value]),
);
const lab = buildEbmLab();

test('showpiece claim: shipped trapped view, chains stay in mode 0', () => {
  assert.equal(controls.view, 'trapped');
  const shipped = lab.stepSweep.find((s) => s.eps === 0.05);
  assert.ok(shipped.fractions[0] > 0.9, `mode 0 fraction ${shipped.fractions[0]}`);
  assert.ok(Math.abs(lab.truth.modeMass[0] - 0.45) < 0.01);
  const heated = lab.temperatureSweep.find((s) => s.temperature === 4);
  assert.ok(heated.fractions[0] < shipped.fractions[0] - 0.3);
  const largeStep = lab.stepSweep.find((s) => s.eps === 0.4);
  assert.ok(largeStep.fractions[0] < 0.55);
});

test('showpiece caption: barrier, trapped negative phase, training collapse', () => {
  assert.ok(lab.barrier.height > 5.5 && lab.barrier.height < 6);
  assert.ok(lab.negativePhase.trapped5[0] > 0.98);
  assert.ok(lab.training.pcdTrapped5.weights[0] > 0.7);
  assert.ok(lab.training.exact.klToTrue < 0.01);
  assert.ok(lab.training.cd1.weights[2] > 0.28);
  const coarse = lab.stationary.find((s) => s.eps === 0.6);
  assert.ok(coarse.meanDist2 > 2.5 * lab.trueMeanDist2);
});
