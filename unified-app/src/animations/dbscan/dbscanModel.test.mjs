import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustedRand, buildDbscanLab, dbscan, kDistances } from './dbscanModel.js';

test('core, border and noise roles on a hand-built set', () => {
  // Four mutually close points, one border point near a single core point,
  // one far noise point. minPts counts the point itself.
  const points = [[0, 0], [0.05, 0], [0, 0.05], [0.05, 0.05], [0.14, 0], [2, 2]];
  const { labels, roles, clusters } = dbscan(points, 0.1, 4);
  assert.equal(clusters, 1);
  assert.deepEqual(roles.slice(0, 4), ['core', 'core', 'core', 'core']);
  assert.equal(roles[4], 'border');
  assert.equal(roles[5], 'noise');
  assert.equal(labels[5], -1);
});

test('density-reachability chains through core points', () => {
  const points = Array.from({ length: 12 }, (_, i) => [i * 0.08, 0]);
  const { clusters, labels } = dbscan(points, 0.1, 3);
  assert.equal(clusters, 1);
  assert.ok(labels.every((label) => label === 0));
});

test('moons are recovered at shipped defaults, fragmented when eps shrinks', () => {
  const good = buildDbscanLab({ dataset: 'moons', eps: 0.14, minPts: 6 });
  assert.equal(good.clusters, 2);
  assert.ok(good.ari > 0.9, `ARI ${good.ari}`);
  const fragmented = buildDbscanLab({ dataset: 'moons', eps: 0.06, minPts: 6 });
  assert.ok(fragmented.clusters > 2 || fragmented.noiseFraction > good.noiseFraction);
  assert.ok(fragmented.ari < good.ari);
});

test('varying density defeats every single eps in the sweep', () => {
  const sweep = [0.08, 0.12, 0.16, 0.2, 0.26, 0.34].map((eps) => buildDbscanLab({ dataset: 'varying', eps, minPts: 6 }));
  const moons = buildDbscanLab({ dataset: 'moons', eps: 0.14, minPts: 6 });
  assert.ok(Math.max(...sweep.map((a) => a.ari)) < moons.ari - 0.05);
});

test('ARI is 1 for identical labelings and near 0 for a merged one', () => {
  assert.equal(adjustedRand([0, 0, 1, 1, -1], [5, 5, 9, 9, -1]), 1);
  assert.ok(Math.abs(adjustedRand([0, 0, 1, 1], [0, 0, 0, 0])) < 0.01);
});

test('k-distances are sorted and grow for isolated points', () => {
  const points = [[0, 0], [0.01, 0], [0.02, 0], [5, 5]];
  const distances = kDistances(points, 2);
  assert.deepEqual(distances, [...distances].sort((a, b) => a - b));
  assert.ok(distances[3] > 4);
});
