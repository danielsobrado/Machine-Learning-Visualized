import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CYCLE6_EDGES, MAIN_EDGES, N, NEGATIVE_EDGES, WEIGHTED_EDGES,
  adjacencyMatrix, algebraicConnectivity, bellmanFord, bfs, bipartite,
  buildGraphLab, components, conductance, degrees, dijkstra, eigenvaluesSymmetric,
  eulerStatus, isTree, kruskal, laplacian, laplacianQuadraticForm, mainEdges,
  normalizedLaplacian, prim, representationCosts, walkCounts,
} from './graphModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('handshaking: degrees (2,2,3,3,2,2) sum to 2m = 14, adjacency symmetric, zero diagonal', () => {
  assert.deepEqual(degrees(N, MAIN_EDGES), [2, 2, 3, 3, 2, 2]);
  assert.equal(degrees(N, MAIN_EDGES).reduce((s, v) => s + v, 0), 2 * MAIN_EDGES.length);
  const a = adjacencyMatrix(N, MAIN_EDGES);
  for (let i = 0; i < N; i += 1) {
    assert.equal(a[i][i], 0);
    assert.equal(a[i].reduce((s, v) => s + v, 0), degrees(N, MAIN_EDGES)[i]);
    for (let j = 0; j < N; j += 1) assert.equal(a[i][j], a[j][i]);
  }
});

test('walks are not paths: A^2 diagonal is degree, A^3 diagonal counts triangles twice', () => {
  const a2 = walkCounts(N, MAIN_EDGES, 2);
  assert.deepEqual(a2.map((row, i) => row[i]), [2, 2, 3, 3, 2, 2]);
  const a3 = walkCounts(N, MAIN_EDGES, 3);
  // Each vertex sits on exactly one triangle: 2 closed walks of length 3.
  assert.deepEqual(a3.map((row, i) => row[i]), [2, 2, 2, 2, 2, 2]);
  // 0 -> 2 is one edge, yet there are 4 walks of length 3 (revisits allowed).
  assert.equal(a3[0][2], 4);
  assert.equal(bfs(N, MAIN_EDGES, 0).dist[2], 1);
  assert.equal(a3.flat().reduce((s, v) => s + v, 0), 82);
  assert.deepEqual(walkCounts(N, MAIN_EDGES, 0).map((r, i) => r[i]), [1, 1, 1, 1, 1, 1]);
});

test('BFS hops from 0 are (0,1,1,2,3,3); without the bridge the far triangle is Infinity', () => {
  assert.deepEqual(bfs(N, MAIN_EDGES, 0).dist, [0, 1, 1, 2, 3, 3]);
  const cut = bfs(N, mainEdges(0), 0);
  assert.deepEqual(cut.dist.slice(0, 3), [0, 1, 1]);
  assert.ok(cut.dist.slice(3).every((v) => v === Infinity));
  assert.deepEqual(components(N, mainEdges(0)), [[0, 1, 2], [3, 4, 5]]);
});

test('Laplacian: rows sum to zero, quadratic form prices edge disagreement', () => {
  const l = laplacian(N, MAIN_EDGES);
  for (const row of l) assert.equal(row.reduce((s, v) => s + v, 0), 0);
  // Indicator of the left triangle disagrees only across the bridge.
  assert.equal(laplacianQuadraticForm(N, MAIN_EDGES, [1, 1, 1, 0, 0, 0]), 1);
  assert.equal(laplacianQuadraticForm(N, MAIN_EDGES, [1, 1, 1, 1, 1, 1]), 0);
  const ln = normalizedLaplacian(N, MAIN_EDGES);
  assert.ok(close(ln[2][3], -1 / 3, 1e-12)); // -1/sqrt(3*3)
  assert.ok(close(ln[0][1], -1 / 2, 1e-12)); // -1/sqrt(2*2)
  assert.throws(() => normalizedLaplacian(3, [[0, 1]]), RangeError); // isolated 2
});

test('spectral connectivity: lambda2 = 0.438 with bridge, 0 without; zero multiplicity counts components', () => {
  const withBridge = algebraicConnectivity(N, MAIN_EDGES);
  assert.ok(close(withBridge.lambda2, 0.438447187, 1e-9), `${withBridge.lambda2}`);
  assert.equal(withBridge.zeroMultiplicity, 1);
  const without = algebraicConnectivity(N, mainEdges(0));
  assert.ok(close(without.lambda2, 0, 1e-9));
  assert.equal(without.zeroMultiplicity, 2);
  // Complete graph K6: lambda2 = 6, the connected extreme.
  const k6 = [];
  for (let i = 0; i < 6; i += 1) for (let j = i + 1; j < 6; j += 1) k6.push([i, j]);
  assert.ok(close(algebraicConnectivity(6, k6).lambda2, 6, 1e-9));
});

test('Cheeger: bridge conductance 1/7 brackets normalized lambda2', () => {
  const lab = buildGraphLab();
  assert.equal(lab.bridgeCut.cut, 1);
  assert.ok(close(lab.bridgeCut.h, 1 / 7, 1e-12));
  const lambda2n = lab.normalizedSpectrum[1];
  assert.ok(close(lambda2n, 0.204666355, 1e-9), `${lambda2n}`);
  assert.ok((1 / 7) ** 2 / 2 <= lambda2n && lambda2n <= 2 / 7);
});

test('Dijkstra: cheapest 0->5 costs 9 over 5 hops; the 3-hop BFS route costs 11', () => {
  const d = dijkstra(N, WEIGHTED_EDGES, 0);
  assert.equal(d.dist[5], 9);
  assert.equal(d.hasNegative, false);
  // BFS route 0-2-3-5 weights 4 + 3 + 4.
  assert.equal(4 + 3 + 4, 11);
  assert.ok(d.dist[5] < 11);
});

test('Dijkstra fails on a negative edge; Bellman-Ford does not', () => {
  const d = dijkstra(3, NEGATIVE_EDGES, 0, { directed: true });
  assert.equal(d.hasNegative, true);
  assert.equal(d.dist[1], 2); // settled before 0->2->1 = 1 was visible
  assert.deepEqual(bellmanFord(3, NEGATIVE_EDGES, 0, { directed: true }), [0, 1, 3]);
  assert.throws(
    () => bellmanFord(2, [[0, 1, 1], [1, 0, -3]], 0, { directed: true }),
    RangeError,
  );
});

test('MST: Kruskal and Prim agree on weight 9 (brute-force checked); equal weights, non-unique tree', () => {
  const k = kruskal(N, WEIGHTED_EDGES);
  const p = prim(N, WEIGHTED_EDGES, 0);
  assert.equal(k.weight, 9);
  assert.equal(p.weight, 9);
  assert.equal(k.tree.length, N - 1);
  // Labelled evaluation: enumerate every 5-edge subset, keep spanning trees.
  let best = Infinity;
  const idx = WEIGHTED_EDGES.map((_, i) => i);
  const choose = (start, picked) => {
    if (picked.length === N - 1) {
      const edges = picked.map((i) => WEIGHTED_EDGES[i]);
      if (components(N, edges.map(([u, v]) => [u, v])).length === 1) {
        best = Math.min(best, edges.reduce((s, e) => s + e[2], 0));
      }
      return;
    }
    for (let i = start; i < idx.length; i += 1) choose(i + 1, [...picked, i]);
  };
  choose(0, []);
  assert.equal(best, 9);
  // Cut property: cheapest edge across the triangle cut is the bridge (3).
  const crossing = WEIGHTED_EDGES.filter(([u, v]) => (u < 3) !== (v < 3));
  assert.equal(Math.min(...crossing.map((e) => e[2])), 3);
  assert.ok(k.tree.some(([u, v]) => u === 2 && v === 3));
  // Square of unit edges: MST weight 3 is unique, the tree is not.
  const square = [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 0, 1], [0, 2, 2]];
  assert.equal(kruskal(4, square).weight, 3);
  assert.equal(prim(4, square, 0).weight, 3);
  assert.notDeepEqual(
    kruskal(4, square).tree.map(([u, v]) => `${u}-${v}`).sort(),
    prim(4, square, 2).tree.map(([u, v]) => `${Math.min(u, v)}-${Math.max(u, v)}`).sort(),
  );
});

test('bipartite iff no odd cycle; adjacency spectrum symmetric exactly then', () => {
  assert.equal(bipartite(N, MAIN_EDGES).ok, false); // triangles
  assert.equal(bipartite(N, CYCLE6_EDGES).ok, true);
  const cyc = eigenvaluesSymmetric(adjacencyMatrix(N, CYCLE6_EDGES));
  [-2, -1, -1, 1, 1, 2].forEach((v, i) => assert.ok(close(cyc[i], v, 1e-9)));
  const main = eigenvaluesSymmetric(adjacencyMatrix(N, MAIN_EDGES));
  assert.ok(close(main[5], 2.41421356, 1e-8));
  assert.ok(close(main[0], -1.73205081, 1e-8)); // not symmetric: not bipartite
});

test('trees: n-1 edges and connected; Euler trail needs 0/2 odd vertices in one piece', () => {
  const mstEdges = kruskal(N, WEIGHTED_EDGES).tree.map(([u, v]) => [u, v]);
  assert.equal(isTree(N, mstEdges), true);
  assert.equal(isTree(N, MAIN_EDGES), false); // 7 edges, cycles
  assert.equal(isTree(N, mainEdges(0)), false); // 6 edges but disconnected
  const e = eulerStatus(N, MAIN_EDGES);
  assert.deepEqual(e.odd, [2, 3]);
  assert.equal(e.trail, true);
  assert.equal(e.circuit, false);
  // Without the bridge every vertex is even, yet no single trail covers
  // both triangles: the connectivity clause is load-bearing.
  const cut = eulerStatus(N, mainEdges(0));
  assert.deepEqual(cut.odd, []);
  assert.equal(cut.trail, false);
  assert.equal(cut.componentsWithEdges, 2);
});

test('representation costs: sparse graph punishes the dense matrix', () => {
  const c = representationCosts(100000, 300000);
  assert.equal(c.adjacencyMatrix, 1e10);
  assert.equal(c.edgeList, 600000);
  assert.equal(c.csr, 700001);
  assert.ok(c.adjacencyMatrix / c.csr > 14000);
});

test('caps and invalid input throw RangeError, never a silent fallback', () => {
  assert.throws(() => walkCounts(N, MAIN_EDGES, 13), RangeError);
  assert.throws(() => walkCounts(N, MAIN_EDGES, -1), RangeError);
  assert.throws(() => adjacencyMatrix(3, [[0, 0]]), RangeError); // self-loop
  assert.throws(() => adjacencyMatrix(3, [[0, 1], [1, 0]]), RangeError); // duplicate
  assert.throws(() => adjacencyMatrix(3, [[0, 3]]), RangeError); // out of range
  assert.throws(() => bfs(N, MAIN_EDGES, 6), RangeError);
  assert.throws(() => conductance(N, MAIN_EDGES, [0, 1, 2, 3, 4, 5]), RangeError);
  assert.throws(() => eigenvaluesSymmetric([[1, 2], [0, 1]]), RangeError); // asymmetric
  assert.throws(() => representationCosts(0, 0), RangeError);
});
