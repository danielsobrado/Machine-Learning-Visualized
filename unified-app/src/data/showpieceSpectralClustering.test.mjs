import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  adjustedRandIndex, makeDataset, spectralCluster,
} from '../animations/spectral-clustering/spectralModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['spectral-clustering'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: spectral ARI 1.00 on shipped moons', () => {
  assert.equal(controls.sigma, 0.15);
  assert.equal(controls.dataset, 'moons');
  const { points, labels } = makeDataset(controls.dataset, 7);
  const run = spectralCluster(points, { k: 2, sigma: controls.sigma });
  assert.ok(adjustedRandIndex(labels, run.labels) > 0.99);
  assert.equal(run.components, 1);
  assert.equal(run.eigengap.suggestedK, 2);
});

test('showpiece failure mode: large sigma merges the graph', () => {
  const { points, labels } = makeDataset('moons', 7);
  const merged = spectralCluster(points, { k: 2, sigma: 1 });
  assert.ok(adjustedRandIndex(labels, merged.labels) < 0.5);
  const rings = makeDataset('rings', 7);
  const ringRun = spectralCluster(rings.points, { k: 2, sigma: controls.sigma });
  assert.ok(adjustedRandIndex(rings.labels, ringRun.labels) > 0.99);
});
