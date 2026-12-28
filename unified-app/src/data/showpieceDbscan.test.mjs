import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDbscanLab } from '../animations/dbscan/dbscanModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: moons, eps 0.14, minPts 6, noise 4%, seed 5).
test('showpiece defaults recover the moons and label noise', () => {
  const a = buildDbscanLab({ dataset: 'moons', eps: 0.14, minPts: 6, noiseShare: 0.04, seed: 5 });
  assert.equal(a.clusters, 2);
  assert.ok(a.ari > 0.9, `ARI ${a.ari}`);
  assert.ok(a.noiseFraction > 0.01 && a.noiseFraction < 0.08);
  assert.ok(a.counts.core > a.counts.border);
});

test('showpiece varying-density choice cannot match the moons score', () => {
  const moons = buildDbscanLab({ dataset: 'moons', eps: 0.14, minPts: 6, noiseShare: 0.04, seed: 5 });
  for (const eps of [0.1, 0.14, 0.18, 0.24]) {
    const varying = buildDbscanLab({ dataset: 'varying', eps, minPts: 6, noiseShare: 0.04, seed: 5 });
    assert.ok(varying.ari < moons.ari - 0.05, `eps ${eps} ARI ${varying.ari}`);
  }
});
