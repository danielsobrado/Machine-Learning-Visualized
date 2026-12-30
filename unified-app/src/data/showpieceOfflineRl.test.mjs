import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  fitOffline, generateDataset, optimalQ,
} from '../animations/offline-rl/offlineRlModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['offline-rl'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: naive fitted Q inflates the unseen leap and falls', () => {
  assert.equal(controls.alpha, 0);
  const { data } = generateDataset({ episodes: 200, seed: 7, quality: 'medium' });
  const fit = fitOffline(data, { alpha: controls.alpha });
  assert.ok(fit.Q[6][2] > 0.9, `leap Q ${fit.Q[6][2]}`);
  assert.ok(optimalQ().Q[6][2] < -1.3);
  assert.ok(fit.inflation > 2.2, `inflation ${fit.inflation}`);
  assert.equal(fit.oodChosen, 7);
  assert.ok(fit.value < -2, `value ${fit.value}`);
});

test('showpiece remedy: alpha 0.05 sinks leap and recovers the optimum', () => {
  const { data } = generateDataset({ episodes: 200, seed: 7, quality: 'medium' });
  const fit = fitOffline(data, { alpha: 0.05 });
  assert.ok(fit.Q[6][2] < 0, `leap Q ${fit.Q[6][2]}`);
  assert.ok(fit.inflation < 0.05, `inflation ${fit.inflation}`);
  assert.equal(fit.oodChosen, 0);
  assert.ok(Math.abs(fit.value - optimalQ().startValue) < 1e-9);
});
