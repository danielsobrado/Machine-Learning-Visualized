import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  ablationLab, copyingAccuracy, forward, CLEAN,
} from '../animations/mech-interp-circuits/circuitsModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['mech-interp-circuits'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped intact mode, primary 93%, backup 44%, copying 100%', () => {
  assert.equal(controls.mode, 'intact');
  const run = forward(CLEAN);
  assert.ok(Math.abs(run.heads.primary.attention[4][2] - 0.932) < 0.005);
  assert.ok(Math.abs(run.heads.backup.attention[4][2] - 0.439) < 0.005);
  assert.ok(Math.abs(run.logitDiff - 1.99) < 0.02);
  assert.equal(copyingAccuracy().accuracy, 1);
});

test('showpiece switch: ablating primary recruits backup, ablating both collapses', () => {
  const { rows } = ablationLab();
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.ok(Math.abs(byId['no-primary'].backupAttentionToSource - 0.932) < 0.005);
  assert.ok(Math.abs(byId['no-primary'].backupContribution - 1.97) < 0.02);
  assert.equal(byId['no-primary'].accuracy, 1);
  assert.equal(byId['no-both'].accuracy, 0);
});
