import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGnnLab, dirichletEnergy, effectiveRank, homophily, propagate,
  propagationMatrix, sensitivity, wlComparison, DATASETS,
} from './gnnModel.js';

test('planted graphs have the homophily they claim', () => {
  const communities = buildGnnLab({ dataset: 'communities' });
  const hetero = buildGnnLab({ dataset: 'heterophily' });
  assert.ok(communities.homophily > 0.75, `homophily ${communities.homophily}`);
  assert.equal(hetero.homophily, 0);
});

test('oversmoothing: energy and effective rank collapse with depth, accuracy follows', () => {
  const a = buildGnnLab({ dataset: 'communities' });
  assert.ok(a.series[16].energy < a.series[0].energy / 100, `energy ${a.series[16].energy}`);
  assert.ok(a.series[16].rank < 1.1, `rank ${a.series[16].rank}`);
  assert.ok(a.series[1].accuracy > 0.95);
  assert.ok(a.series[16].accuracy < 0.65, `accuracy ${a.series[16].accuracy}`);
  // Energy never rises under row-stochastic averaging on this graph.
  for (let layer = 1; layer <= 16; layer += 1) {
    assert.ok(a.series[layer].energy <= a.series[layer - 1].energy + 1e-12);
  }
});

test('residual teleport preserves identity at depth 16', () => {
  const plain = buildGnnLab({ dataset: 'communities' });
  const residual = buildGnnLab({ dataset: 'communities', residual: 0.2 });
  assert.ok(residual.series[16].accuracy > 0.95);
  assert.ok(residual.series[16].energy > plain.series[16].energy * 50);
  assert.ok(residual.series[16].rank > 1.5);
});

test('heterophily: one GCN layer inverts, two hops recover, attention prices neighbours', () => {
  const a = buildGnnLab({});
  assert.ok(a.hetero.accuracyByLayer[0] > 0.9);
  assert.ok(a.hetero.accuracyByLayer[1] < 0.35, `layer1 ${a.hetero.accuracyByLayer[1]}`);
  assert.ok(a.hetero.accuracyByLayer[2] > 0.85, `layer2 ${a.hetero.accuracyByLayer[2]}`);
  assert.ok(a.hetero.gatAccuracy1 > a.hetero.accuracyByLayer[1] + 0.3,
    `gat ${a.hetero.gatAccuracy1} vs gcn ${a.hetero.accuracyByLayer[1]}`);
});

test('oversquashing: cross-bridge sensitivity is orders below within-clique', () => {
  const a = buildGnnLab({});
  assert.equal(a.squash.across > 0, true);
  assert.ok(a.squash.within / a.squash.acrossDeep > 100,
    `ratio ${a.squash.within / a.squash.acrossDeep}`);
  // Before the receptive field reaches across the bridge, sensitivity is
  // exactly zero — depth is a hard reach limit, not a soft one.
  const barbell = DATASETS.barbell.build(5);
  const P = propagationMatrix(barbell, 'gcn');
  assert.equal(sensitivity(P, 4, barbell.n - 1, 2), 0);
});

test('permutation equivariance is exact', () => {
  const graph = DATASETS.communities.build(5);
  const P = propagationMatrix(graph, 'gcn');
  const H = propagate(P, graph.features);
  const perm = graph.labels.map((_, i) => (i * 13 + 7) % graph.n);
  const permuted = {
    ...graph,
    neighbours: perm.map((old) => graph.neighbours[old].map((j) => perm.indexOf(j)).sort((x, y) => x - y)),
    features: perm.map((old) => graph.features[old]),
  };
  const H2 = propagate(propagationMatrix(permuted, 'gcn'), permuted.features);
  perm.forEach((old, i) => {
    H2[i].forEach((v, d) => assert.ok(Math.abs(v - H[old][d]) < 1e-12));
  });
});

test('WL limit: 6-cycle and two triangles are indistinguishable, triangles differ', () => {
  const wl = wlComparison();
  assert.deepEqual(wl.cycleHistograms, wl.triangleHistograms);
  assert.equal(wl.cycleTriangles, 0);
  assert.equal(wl.triangleTriangles, 2);
});

test('effective rank is 1 for identical embeddings and energy is 0', () => {
  const graph = DATASETS.communities.build(5);
  const flat = graph.labels.map(() => [0.5, 0.5, 0.1, 0.1]);
  assert.ok(Math.abs(effectiveRank(flat) - 1) < 1e-9);
  assert.equal(dirichletEnergy(graph, flat), 0);
  assert.ok(homophily(graph) > 0);
});

test('GraphSAGE sampling has measurable seed variance; unknown inputs throw', () => {
  const a = buildGnnLab({});
  assert.ok(a.sageSd > 0.02, `sd ${a.sageSd}`);
  assert.throws(() => buildGnnLab({ dataset: 'nope' }));
  assert.throws(() => propagationMatrix(a.graph, 'nope'));
});
