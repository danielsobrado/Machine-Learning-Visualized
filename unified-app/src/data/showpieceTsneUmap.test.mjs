import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  labelPurity, makeDataset, runTsne, runUmap, trustworthiness,
} from '../animations/tsne-umap/tsneModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['tsne-umap'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: neighbours preserved, labels separated', () => {
  const data = makeDataset(controls.dataset, 7);
  const run = controls.method === 'umap'
    ? runUmap({ points: data.points, perplexity: controls.perplexity })
    : runTsne({ points: data.points, perplexity: controls.perplexity });
  assert.ok(trustworthiness(data.points, run.Y, 5) > 0.95);
  assert.ok(labelPurity(data.labels, run.Y, 5) > 0.99);
  assert.ok(Number.isFinite(run.loss) && run.loss > 0);
});

test('showpiece extremes: noise clumps, low perplexity fragments', () => {
  const noise = makeDataset('noise', 7);
  const noiseRun = runTsne({ points: noise.points, perplexity: controls.perplexity });
  assert.ok(trustworthiness(noise.points, noiseRun.Y, 5) > 0.8,
    'pure noise still embeds with respectable trustworthiness');
  const clusters = makeDataset('clusters', 7);
  const low = runTsne({ points: clusters.points, perplexity: 2 });
  const def = runTsne({ points: clusters.points, perplexity: controls.perplexity });
  assert.ok(labelPurity(clusters.labels, low.Y, 5) > 0.99,
    'fragmentation keeps labels pure; it is the silhouette that collapses');
  assert.ok(def.loss < low.loss);
});
