import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  boundRows, dependenceFacts,
} from '../animations/concentration-inequalities/concentrationModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['concentration-inequalities'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped tail curves and looseness at the marker', () => {
  assert.equal(controls.n, 200);
  assert.equal(controls.p, 0.1);
  assert.equal(controls.eps, 0.05);
  assert.equal(config['concentration-inequalities'].sim.seed, 29);
  const { exact, rows } = boundRows(controls.n, controls.p, controls.eps);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.ok(Math.abs(exact - 0.01633) < 5e-5, `exact ${exact}`);
  assert.ok(Math.abs(byId.chernoff.value - 0.0866) < 5e-4, `chernoff ${byId.chernoff.value}`);
  assert.ok(Math.abs(byId.chernoff.ratio - 5.3) < 0.05, `chernoff ratio ${byId.chernoff.ratio}`);
  assert.ok(Math.abs(byId.hoeffding.value - 0.3679) < 5e-4, `hoeffding ${byId.hoeffding.value}`);
  assert.ok(Math.abs(byId.mcdiarmid.value - byId.hoeffding.value) < 1e-12);
  assert.ok(Math.abs(byId.markov.value - 2 / 3) < 1e-12);
  for (const row of rows) assert.ok(row.value >= exact, `${row.id} bounds exact`);
});

test('showpiece failure mode: dependence floor and perfect correlation', () => {
  const mixed = dependenceFacts(controls.n, controls.p, controls.eps, 0.1);
  assert.ok(Math.abs(mixed.floor - 0.01) < 1e-12, `floor ${mixed.floor}`);
  const perfect = dependenceFacts(100, 0.1, 0.2, 1);
  assert.equal(perfect.violated, true);
  assert.ok(Math.abs(perfect.correlatedTail - 0.1) < 1e-12);
  assert.ok(perfect.violationRatio > 290 && perfect.violationRatio < 310,
    `violation ${perfect.violationRatio}`);
});
