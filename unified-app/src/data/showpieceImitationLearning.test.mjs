import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { buildImitationLab, runDagger } from '../animations/imitation-learning/imitationModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['imitation-learning'].controls.map((c) => [c.id, c.value]),
);
const lab = buildImitationLab();

test('showpiece claim: shipped 6 DAgger rounds cut cost 21.74 to 2.17', () => {
  assert.equal(controls.daggerRounds, 6);
  const history = runDagger({ rounds: controls.daggerRounds });
  const last = history[history.length - 1];
  assert.equal(last.queries, 3000);
  assert.ok(Math.abs(history[0].cost - 21.74) < 0.1);
  assert.ok(Math.abs(last.cost - 2.17) < 0.1);
  assert.ok(last.bcExtraCost > 20); // same labels as demos barely help
});

test('showpiece contrast: zero rounds is plain BC with 15.5% off-support', () => {
  const history = runDagger({ rounds: 0 });
  assert.equal(history.length, 1);
  assert.ok(Math.abs(history[0].offSupport - 0.155) < 0.01);
  assert.ok(lab.dagger[lab.dagger.length - 1].offSupport < 0.04);
});
