import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { TOY, buildConsistencyLab } from '../animations/consistency-models/consistencyModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['consistency-models'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped one-step jump beats one teacher step', () => {
  assert.equal(controls.sampler, 'one-step');
  assert.equal(controls.rounds, TOY.rounds);
  const lab = buildConsistencyLab();
  const one = lab.sweep.find((r) => r.nfe === 1);
  assert.ok(one.consistency.onModeFraction > 0.65);
  assert.ok(one.consistency.shareL1 < 0.06);
  assert.ok(one.teacher.onModeFraction < 0.01);
  assert.ok(one.teacher.shareL1 > 0.5);
});

test('showpiece caption: teacher leads by 8, renoise drains the rare mode', () => {
  const lab = buildConsistencyLab();
  const byNfe = Object.fromEntries(lab.sweep.map((r) => [r.nfe, r]));
  assert.ok(byNfe[8].teacher.onModeFraction > byNfe[8].consistency.onModeFraction);
  assert.ok(byNfe[8].consistency.onModeFraction > byNfe[1].consistency.onModeFraction);
  assert.ok(byNfe[8].consistency.shares[3] < byNfe[1].consistency.shares[3] - 0.03);
  assert.ok(byNfe[18].teacher.onModeFraction > 0.95);
});
