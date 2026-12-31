import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adjustedRandIndex, affinity, buildSpectralLab, countComponents, eigengap,
  jacobiEigen, knnSweep, laplacian, makeDataset, normalizedComparison,
  sigmaSweep, spectralCluster,
} from './spectralModel.js';

test('Jacobi eigensolver: known matrix, orthonormal vectors, small residuals', () => {
  const A = [[2, 1, 0], [1, 2, 1], [0, 1, 2]].map((r) => Float64Array.from(r));
  const { values, vectors } = jacobiEigen(A);
  const expected = [2 - Math.SQRT2, 2, 2 + Math.SQRT2];
  values.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-10, `${v}`));
  vectors.forEach((v, m) => {
    const norm = Math.hypot(...v);
    assert.ok(Math.abs(norm - 1) < 1e-10);
    v.forEach((_, i) => {
      const Av = A[i].reduce((s, aij, j) => s + aij * v[j], 0);
      assert.ok(Math.abs(Av - values[m] * v[i]) < 1e-10, 'residual');
    });
    vectors.forEach((w, q) => {
      if (q > m) {
        const dot = v.reduce((s, x, i) => s + x * w[i], 0);
        assert.ok(Math.abs(dot) < 1e-10, 'orthogonality');
      }
    });
  });
});

test('disconnected graph: zero eigenvalue multiplicity equals components', () => {
  const W = [[0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 2], [0, 0, 2, 0]]
    .map((r) => Float64Array.from(r));
  assert.equal(countComponents(W), 2);
  const norm = jacobiEigen(laplacian(W, { normalized: true }));
  assert.deepEqual(norm.values.map((v) => Math.round(v * 1e9) / 1e9), [0, 0, 2, 2]);
  const unnorm = jacobiEigen(laplacian(W, { normalized: false }));
  assert.deepEqual(unnorm.values.map((v) => Math.round(v * 1e9) / 1e9), [0, 0, 2, 4]);
  // Three components, one isolated vertex.
  const W3 = [[0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
    .map((r) => Float64Array.from(r));
  assert.equal(countComponents(W3), 3);
  const e3 = jacobiEigen(laplacian(W3, { normalized: true }));
  assert.equal(e3.values.filter((v) => Math.abs(v) < 1e-9).length, 3);
});

test('affinity and Laplacian identities', () => {
  const { points } = makeDataset('moons');
  const W = affinity(points, { sigma: 0.15 });
  for (let i = 0; i < points.length; i += 1) {
    assert.equal(W[i][i], 0);
    assert.ok(Math.abs(W[i][(i + 1) % points.length] - W[(i + 1) % points.length][i]) < 1e-15);
  }
  const L = laplacian(W, { normalized: false });
  L.forEach((row) => {
    // Unnormalized Laplacian rows sum to zero: L * 1 = 0.
    assert.ok(Math.abs(row.reduce((s, v) => s + v, 0)) < 1e-9);
  });
  const run = spectralCluster(points, { k: 2, sigma: 0.15 });
  assert.ok(Math.abs(run.values[0]) < 1e-9, 'smallest eigenvalue is zero');
  assert.ok(run.values.every((v, i) => i === 0 || v >= run.values[i - 1] - 1e-12), 'sorted');
  assert.ok(run.values[run.values.length - 1] <= 2 + 1e-9, 'normalized spectrum in [0, 2]');
  run.embedding.forEach((row) => {
    assert.ok(Math.abs(Math.hypot(...row) - 1) < 1e-9, 'NJW rows on unit sphere');
  });
});

test('ARI: identity is 1, independent labellings near 0', () => {
  assert.equal(adjustedRandIndex([0, 0, 1, 1], [1, 1, 0, 0]), 1);
  const ari = adjustedRandIndex([0, 0, 1, 1, 0, 1], [0, 1, 0, 1, 1, 0]);
  assert.ok(Math.abs(ari) < 0.35, `${ari}`);
});

test('shipped settings: spectral beats k-means on moons and rings, ties on blobs', () => {
  const moons = buildSpectralLab({ dataset: 'moons' });
  assert.ok(moons.main.ari > 0.99, `moons spectral ${moons.main.ari}`);
  assert.ok(moons.kmeans.ari > 0.3 && moons.kmeans.ari < 0.45, `moons kmeans ${moons.kmeans.ari}`);
  assert.ok(moons.dbscan.ari > 0.99, 'DBSCAN also solves moons at tuned eps');
  const rings = buildSpectralLab({ dataset: 'rings' });
  assert.ok(rings.main.ari > 0.99, `rings spectral ${rings.main.ari}`);
  assert.ok(Math.abs(rings.kmeans.ari) < 0.05, `rings kmeans ${rings.kmeans.ari}`);
  assert.ok(rings.dbscan.ari > 0.6 && rings.dbscan.ari < 0.85, `rings dbscan ${rings.dbscan.ari}`);
  const blobs = buildSpectralLab({ dataset: 'blobs' });
  assert.ok(blobs.main.ari > 0.95 && blobs.kmeans.ari > 0.95, 'blobs are easy for both');
});

test('sigma failure modes are reachable: fragmentation and merging', () => {
  const rings = sigmaSweep('rings');
  const tiny = rings.find((r) => r.sigma === 0.04);
  assert.ok(tiny.components >= 8, `fragmented into ${tiny.components}`);
  assert.ok(tiny.ari < 0.5, `tiny sigma ARI ${tiny.ari}`);
  const merged = rings.find((r) => r.sigma === 1);
  assert.ok(merged.ari < 0.1, `merged ARI ${merged.ari}`);
  const moons = sigmaSweep('moons');
  assert.ok(moons.find((r) => r.sigma === 0.15).ari > 0.99);
  assert.ok(moons.find((r) => r.sigma === 2).ari < 0.45, 'large sigma merges moons to k-means level');
  assert.ok(moons.find((r) => r.sigma === 0.04).components >= 3, 'small sigma fragments moons');
});

test('kNN graph: too few neighbours fragment, enough recover the moons', () => {
  const sweep = knnSweep('moons');
  assert.ok(sweep.find((r) => r.knn === 2).components >= 10);
  assert.ok(sweep.find((r) => r.knn === 2).ari < 0.1);
  assert.ok(sweep.find((r) => r.knn === 5).ari > 0.9);
  const rings = knnSweep('rings');
  assert.ok(rings.find((r) => r.knn === 5).ari > 0.99);
  assert.ok(rings.find((r) => r.knn === 15).ari < 0.4, 'too many neighbours bridge the rings');
});

test('relative eigengap picks the planted k at shipped settings, fails when fragmented', () => {
  assert.equal(buildSpectralLab({ dataset: 'moons' }).main.eigengap.suggestedK, 2);
  assert.equal(buildSpectralLab({ dataset: 'rings' }).main.eigengap.suggestedK, 2);
  assert.equal(buildSpectralLab({ dataset: 'blobs' }).main.eigengap.suggestedK, 3);
  const fragmented = sigmaSweep('rings').find((r) => r.sigma === 0.04);
  assert.notEqual(fragmented.suggestedK, 2);
  const { gaps } = eigengap([0, 0.001, 0.03, 0.04, 0.09, 0.15, 0.3]);
  assert.ok(gaps[1].ratio > 20, 'gap after k=2 dominates by ratio');
});

test('normalized NJW rescues fragmented graphs where unnormalized collapses', () => {
  const moons = normalizedComparison('moons', 0.03);
  assert.ok(moons.normalizedAri > 0.99, `norm ${moons.normalizedAri}`);
  assert.ok(moons.unnormalizedAri < 0.1, `unnorm ${moons.unnormalizedAri}`);
  const rings = normalizedComparison('rings', 0.03);
  assert.ok(rings.normalizedAri > 0.99);
  assert.ok(rings.unnormalizedAri < 0.1);
});
