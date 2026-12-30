import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTsneLab, conditionalAffinities, continuity, interClusterGapCorrelation,
  labelPurity, makeDataset, pairwiseSqDistances, procrustesDisplacement,
  runTsne, runUmap, symmetriseAffinities, tsneFindings, tsneObjectiveGradient,
  trustworthiness, umapGraph, umapObjectiveGradient,
} from './tsneModel.js';

test('perplexity calibration: every row entropy equals log perplexity', () => {
  const data = makeDataset('clusters', 7);
  const d2 = pairwiseSqDistances(data.points);
  for (const perplexity of [2, 15, 60]) {
    const { rows, entropies, sigmas } = conditionalAffinities(d2, perplexity);
    entropies.forEach((h) => assert.ok(Math.abs(h - Math.log(perplexity)) < 1e-5, `H ${h}`));
    rows.forEach((row, i) => {
      assert.equal(row[i], 0);
      assert.ok(Math.abs([...row].reduce((a, b) => a + b, 0) - 1) < 1e-12);
    });
    // Dense-cluster points get smaller bandwidths than diffuse-cluster points.
    if (perplexity === 15) {
      const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
      assert.ok(mean(sigmas.slice(0, 50)) < mean(sigmas.slice(50, 90)));
    }
  }
  assert.throws(() => conditionalAffinities(d2, 1));
  assert.throws(() => conditionalAffinities(d2, 150));
});

test('symmetrised P sums to one and is symmetric', () => {
  const data = makeDataset('moons', 7);
  const { rows } = conditionalAffinities(pairwiseSqDistances(data.points), 15);
  const P = symmetriseAffinities(rows);
  let total = 0;
  P.forEach((row, i) => row.forEach((v, j) => {
    total += v;
    assert.ok(Math.abs(v - P[j][i]) < 1e-15);
    if (i === j) assert.equal(v, 0);
  }));
  assert.ok(Math.abs(total - 1) < 1e-12);
});

test('t-SNE and UMAP-style gradients match finite differences', () => {
  const data = makeDataset('clusters', 7);
  const pts = data.points.slice(0, 12);
  const d2 = pairwiseSqDistances(pts);
  const P = symmetriseAffinities(conditionalAffinities(d2, 5).rows);
  const { W } = umapGraph(d2, 5);
  const Y = pts.map((_, i) => [Math.sin(i * 2.1), Math.cos(i * 1.3)]);
  const check = (objective) => {
    const { grad } = objective(Y);
    let maxErr = 0;
    for (let i = 0; i < Y.length; i += 1) {
      for (let d = 0; d < 2; d += 1) {
        const e = 1e-6;
        const plus = Y.map((p) => [...p]); plus[i][d] += e;
        const minus = Y.map((p) => [...p]); minus[i][d] -= e;
        const fd = (objective(plus).loss - objective(minus).loss) / (2 * e);
        maxErr = Math.max(maxErr, Math.abs(fd - grad[i][d]));
      }
    }
    return maxErr;
  };
  assert.ok(check((y) => tsneObjectiveGradient(y, P, 't')) < 1e-8);
  assert.ok(check((y) => tsneObjectiveGradient(y, P, 'gaussian')) < 1e-8);
  assert.ok(check((y) => umapObjectiveGradient(y, W)) < 1e-7);
});

test('trustworthiness and continuity are one for the identity embedding', () => {
  const points = Array.from({ length: 30 }, (_, i) => [Math.sin(i * 1.7) * 3, i * 0.37]);
  assert.equal(trustworthiness(points, points, 5), 1);
  assert.equal(continuity(points, points, 5), 1);
  const shuffled = [...points].reverse();
  assert.ok(trustworthiness(points, shuffled, 5) < 0.9);
  assert.ok(procrustesDisplacement(points, points.map(([x, y]) => [-y + 5, x - 2])) < 1e-6);
});

test('default t-SNE preserves neighbours but distorts gaps and areas', () => {
  const f = tsneFindings();
  const def = f.sweep[1];
  assert.ok(def.trustworthiness > 0.95, `tw ${def.trustworthiness}`);
  assert.ok(def.purity > 0.99);
  assert.ok(f.gaps.correlation < 0.75, `gap correlation ${f.gaps.correlation}`);
  assert.ok(f.gapCompression > 1.5, `compression ${f.gapCompression}`);
  assert.ok(f.trueSdRatio > 2.5 && f.embRadiusRatio < 1.1,
    `sd ratio ${f.trueSdRatio} vs radius ratio ${f.embRadiusRatio}`);
});

test('perplexity extremes fragment and merge', () => {
  const f = tsneFindings();
  assert.ok(f.sweep[0].silhouette < f.sweep[1].silhouette - 0.2,
    `low-perplexity fragmentation ${f.sweep[0].silhouette} vs ${f.sweep[1].silhouette}`);
  assert.ok(f.sweep[2].trustworthiness < f.sweep[1].trustworthiness - 0.02);
  assert.ok(f.moons.highPerplexitySilhouette < f.moons.silhouette - 0.15,
    `moons merge ${f.moons.highPerplexitySilhouette} vs ${f.moons.silhouette}`);
  assert.ok(f.moons.trustworthiness > 0.99 && f.moons.purity > 0.99);
});

test('pure noise clumps and still scores trustworthiness', () => {
  const f = tsneFindings();
  assert.ok(f.noise.trustworthiness > 0.8, `noise tw ${f.noise.trustworthiness}`);
  assert.ok(f.noise.clumpSilhouette > 0.3, `noise clump silhouette ${f.noise.clumpSilhouette}`);
  assert.ok(f.noise.clumpSilhouette < f.sweep[1].silhouette - 0.4);
});

test('seed variance is large; crowding prices the Gaussian kernel', () => {
  const f = tsneFindings();
  assert.ok(f.seedDisplacement > 0.5, `seed displacement ${f.seedDisplacement}`);
  assert.ok(f.crowding.gaussianTrustworthiness < f.crowding.tTrustworthiness - 0.2);
  assert.ok(f.umap.trustworthiness > 0.94 && f.umap.purity > 0.99);
});

test('lab runs both methods and rejects unknown inputs', () => {
  const tsne = buildTsneLab({});
  assert.equal(tsne.main.Y.length, 150);
  assert.ok(tsne.main.snapshots.length > 10);
  assert.equal(tsne.main.snapshots[0].iteration, 0);
  const umap = buildTsneLab({ method: 'umap', dataset: 'moons' });
  assert.ok(umap.main.trustworthiness > 0.9);
  const gaps = interClusterGapCorrelation(tsne.data.labels, tsne.main.Y);
  assert.equal(gaps.trueGaps.length, 6);
  assert.ok(labelPurity(tsne.data.labels, tsne.main.Y, 5) > 0.99);
  assert.throws(() => buildTsneLab({ method: 'isomap' }));
  assert.throws(() => makeDataset('spirals'));
  assert.throws(() => runTsne({ points: tsne.data.points, init: 'spectral' }));
  const small = runUmap({ points: tsne.data.points.slice(0, 30), iterations: 50 });
  assert.equal(small.nNeighbors, 15);
});
