import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { panelMeans } from '../animations/difference-in-differences/didModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['difference-in-differences'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: parallel trends, DiD equals the planted ATT', () => {
  assert.equal(controls.trendViolation, 0);
  assert.equal(controls.anticipation, 0);
  const panel = panelMeans(controls);
  assert.ok(Math.abs(panel.did - controls.att) < 1e-9);
  assert.ok(Math.abs(panel.totalBias) < 1e-9);
});

test('showpiece failure mode: trend violation inflates the credited gap', () => {
  const panel = panelMeans({ ...controls, trendViolation: 0.1 });
  assert.ok(Math.abs(panel.bias.trend - 0.4) < 1e-9);
  assert.ok(panel.did > controls.att + 0.39);
  const anticipated = panelMeans({ ...controls, anticipation: 0.5 });
  assert.ok(anticipated.did < controls.att, 'anticipation shrinks the estimate');
});
