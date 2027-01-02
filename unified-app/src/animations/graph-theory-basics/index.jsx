import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  N, SHIPPED, algebraicConnectivity, bfs, buildGraphLab, components,
  dijkstra, kruskal, mainEdges, walkCounts, weightedEdges,
} from './graphModel.js';

const fmt = (v, d = 3) => (v === Infinity ? 'unreachable' : v.toFixed(d));
const POS = [[150, 90], [90, 210], [230, 210], [430, 210], [570, 210], [510, 90]];

export default function GraphTheoryBasics() {
  const lab = useMemo(buildGraphLab, []);
  const [k, setK] = useState(SHIPPED.walkLength);
  const [bridge, setBridge] = useState(SHIPPED.bridge);
  const [shortcut, setShortcut] = useState(SHIPPED.shortcutWeight);
  const [showAnswer, setShowAnswer] = useState(false);

  const edges = mainEdges(bridge);
  const walks = walkCounts(N, edges, k);
  const fromZero = walks[0];
  const spec = algebraicConnectivity(N, edges);
  const dist = bfs(N, edges, 0).dist;
  const wEdges = weightedEdges(shortcut);
  const dij = dijkstra(N, wEdges, 0);
  const mst = kruskal(N, wEdges);
  const mstKeys = new Set(mst.tree.map(([u, v]) => `${Math.min(u, v)}-${Math.max(u, v)}`));

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Graph theory basics: adjacency matrix and degree, walks counted by matrix powers, BFS and Dijkstra shortest paths, minimum spanning trees and the cut property, bipartite and Euler conditions, trees, and Laplacian spectral connectivity on exact planted graphs"
        title="The adjacency matrix counts walks, the Laplacian counts components"
        note="Exact toy, nothing simulated: two triangles joined by one bridge (vertices 0-5, edges 0-1, 1-2, 2-0, 2-3, 3-4, 4-5, 5-3), a weighted version with two cross edges, a 6-cycle, and a directed negative-edge counterexample. Undirected simple graphs unless stated: no self-loops, no duplicate edges, and the model throws on both rather than guessing a convention. Eigenvalues come from a Jacobi solver pinned against closed forms in the tests; brute-force spanning-tree enumeration there is labelled evaluation. Neighbours: graph-neural-networks (message passing is walks with learned weights), pagerank (walks with damping), spectral-clustering (the Laplacian eigenvectors priced here)."
      >
        <Steps items={[
          { title: 'Adjacency and degree: the graph as a matrix', body: `Write A[i][j] = 1 when i-j is an edge, else 0. The shipped graph has degrees (${lab.degrees.join(', ')}), summing to 14 = 2m for m = 7 edges: every edge contributes 2 to the degree sum (the handshaking lemma), so the number of odd-degree vertices is always even -- here exactly two, vertices 2 and 3, which decides the Euler question below. Row i of A is the neighbour list of i as a vector, and A times a signal sums each vertex's neighbours: that one operation, dressed with normalisation and learned weights, is a graph neural network layer, and iterated with damping it is PageRank. Representation is a real choice, priced at the end: the matrix stores n^2 numbers whether or not edges exist.`, pass: true },
          { title: 'A^k counts walks, and walks are not paths', body: `Matrix multiplication sums over intermediate vertices, so (A^k)[i][j] counts walks of length k from i to j, revisits allowed. Measured: A^2 diagonal is exactly the degree sequence (go to a neighbour and back), A^3 diagonal is 2 at every vertex (each sits on one triangle, traversable two ways), and there are ${lab.totalWalks3} walks of length 3 in total. Vertex 0 to vertex 2 is a single edge, yet (A^3)[0][2] = 4: walks wander. A path forbids repeats, which is why shortest-path algorithms search instead of exponentiating -- and why counting simple paths is hard while counting walks is one matrix power. Diffusion, random walks and message passing all live on the walk side of this line.`, pass: true },
          { title: 'BFS for hops, Dijkstra for weights, neither for negative edges', body: `Breadth-first search from 0 gives hop distances (${lab.bfsFrom0.dist.join(', ')}): first time BFS reaches a vertex is along a shortest (fewest-edge) path, O(n + m). Weights break hop-counting: on the weighted graph the 3-hop route 0-2-3-5 costs 4 + 3 + 4 = 11, while Dijkstra finds cost ${lab.dijkstra.dist[5]} over 5 hops (0-1-2-3-4-5, or 0-1-4-5 at the same 9). Dijkstra settles vertices in distance order and never revisits -- valid only when edge weights are nonnegative. The directed counterexample proves it: 0->1 costs 2, 0->2 costs 3, 2->1 costs -2, so the true distance to 1 is 1, but Dijkstra settles 1 at ${lab.negative.dijkstra.dist[1]} before the cheaper route is visible. Bellman-Ford, relaxing every edge n-1 times, returns (${lab.negative.trueDist.join(', ')}) and throws on a reachable negative cycle instead of reporting -Infinity as a number.`, pass: true },
          { title: 'Trees and spanning trees: n-1 edges, unique paths, cut property', body: `A tree on n vertices has exactly n-1 edges, is connected, and has a unique simple path between any two vertices; adding any edge creates exactly one cycle, removing any edge disconnects it. A minimum spanning tree keeps connectivity at least total weight: here Kruskal (cheapest edge that closes no cycle) and Prim (cheapest edge crossing the cut the growing tree defines) both reach weight ${lab.mstKruskal.weight} on 5 edges, brute-force verified over all edge subsets in the tests. The engine is the cut property: for any partition, the cheapest crossing edge is in some MST. Across the two triangles the crossing edges cost 3 (the bridge), 6 and 10, so the bridge is forced. MST weight is unique even when the tree is not: a square of four unit edges has MST weight 3 with several optimal trees, and tie-breaking, not mathematics, picks which one your library returns.`, pass: true },
          { title: 'Bipartite and Euler: two parity conditions', body: `A graph is bipartite (vertices two-colourable, every edge crossing) iff it has no odd cycle. The shipped graph fails -- each triangle is an odd cycle, and the colouring conflict names it. The 6-cycle passes, and its adjacency spectrum (${lab.cycleSpectrum.map((v) => fmt(v, 1)).join(', ')}) is symmetric about 0, which is equivalent to bipartiteness; the shipped spectrum runs from ${fmt(lab.adjacencySpectrum[0], 2)} to ${fmt(lab.adjacencySpectrum[5], 2)}, visibly asymmetric. Euler trails are the other parity test: a trail using every edge exists iff the edges lie in one component and 0 or 2 vertices have odd degree. Shipped: odd vertices {2, 3}, so a trail exists but no circuit. Remove the bridge and every vertex is even, yet no single trail covers both triangles -- the connectivity clause is load-bearing, and parity alone would have lied.`, pass: true },
          { title: 'The Laplacian: L = D - A, and lambda2 measures connectivity', body: `The combinatorial Laplacian L = D - A has row sums zero and quadratic form x^T L x = sum over edges (x_u - x_v)^2: it prices disagreement across edges, so smooth signals are cheap. The constant vector always has eigenvalue 0, and the multiplicity of 0 counts connected components exactly. The second-smallest eigenvalue, algebraic connectivity lambda2, is ${fmt(lab.spectrum.lambda2)} with the bridge and ${fmt(lab.spectrumNoBridge.lambda2)} without it: one edge is the difference between connected and not, and lambda2 prices how barely. A path on 6 vertices has lambda2 = 0.268, the complete graph K6 has lambda2 = 6. The normalised Laplacian I - D^{-1/2} A D^{-1/2} rescales by degree (edge 2-3 contributes -1/3); it is undefined at an isolated vertex, and the model throws there instead of silently zeroing the row. Cheeger ties spectrum to cuts: the bridge cut has conductance h = 1/7 = ${fmt(lab.bridgeCut.h)}, and normalised lambda2 = ${fmt(lab.normalizedSpectrum[1])} sits inside [h^2/2, 2h] = [0.010, 0.286]. Spectral clustering is this paragraph with k-means on the Fiedler vector.`, pass: true },
          { title: 'Representation is a design decision: matrix vs edge list vs CSR', body: `At n = 100,000 vertices and m = 300,000 edges (average degree 6, typical of real graphs), the adjacency matrix stores ${lab.sparseCosts.adjacencyMatrix.toLocaleString('en-US')} numbers, the edge list ${lab.sparseCosts.edgeList.toLocaleString('en-US')}, and CSR ${lab.sparseCosts.csr.toLocaleString('en-US')} (n+1 row pointers plus 2m column indices) -- over 14,000x less than dense, while still scanning a vertex's neighbours in O(degree). The matrix wins back when the graph is dense or when you need O(1) edge lookup and dense linear algebra (A^k, spectral methods) on a graph small enough to hold. Edge lists win for streaming and Kruskal-style edge sorting; CSR wins for traversal and sparse matvec, which is why GNN libraries store graphs that way. Choosing by density and access pattern, not habit, is the whole skill.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 320" className="w-full" role="img"
          aria-label={`Two triangles joined by bridge 2-3${bridge ? '' : ' (bridge removed)'}. Node labels show walks of length ${k} from vertex 0: ${fromZero.join(', ')}. Gold edges are the minimum spanning tree of the weighted graph, weight ${mst.weight}. Lambda2 is ${fmt(spec.lambda2)}.`}>
          {edges.map(([u, v]) => {
            const inMst = mstKeys.has(`${Math.min(u, v)}-${Math.max(u, v)}`);
            return (
              <line key={`${u}-${v}`} x1={POS[u][0]} y1={POS[u][1]} x2={POS[v][0]} y2={POS[v][1]}
                stroke={inMst ? '#b45309' : '#93c5fd'} strokeWidth={inMst ? 3 : 1.6} />
            );
          })}
          {!bridge && (
            <line x1={POS[2][0]} y1={POS[2][1]} x2={POS[3][0]} y2={POS[3][1]}
              stroke="#dc2626" strokeWidth="1.6" strokeDasharray="5 5" />
          )}
          {POS.map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={16 + Math.min(14, fromZero[i])} fill={i === 0 ? '#b45309' : '#334155'} />
              <text x={x} y={y + 4} fontSize="12" fill="#fff" textAnchor="middle">{i}</text>
              <text x={x} y={y + 44} fontSize="11.5" fill="#334155" textAnchor="middle">
                walks {fromZero[i]}, hops {fmt(dist[i], 0)}
              </text>
            </g>
          ))}
          <text x="48" y="24" fontSize="12.5" fill="#334155">
            Walks of length {k} from vertex 0 (node size and label), BFS hops, MST edges in gold
          </text>
          <text x="48" y="306" fontSize="11.5" fill="#64748b">
            {bridge
              ? `Bridge present: one component, lambda2 = ${fmt(spec.lambda2)}. Remove it and lambda2 hits 0.`
              : 'Bridge removed (red dash): two components, far hops unreachable, lambda2 = 0.'}
          </text>
        </svg>

        <ControlBench label="Graph bench">
          <Slider label="Walk length k" value={k} min={0} max={6} step={1}
            onChange={setK} format={(v) => fmt(v, 0)}
            help="Row 0 of A^k: walks from vertex 0, revisits allowed. k = 3 gives (2, 3, 4, 1, 1, 1) with the bridge." />
          <Slider label="Bridge 2-3 present (1) or removed (0)" value={bridge} min={0} max={1} step={1}
            onChange={setBridge} format={(v) => (v ? 'present' : 'removed')}
            help="One edge decides connectivity: components 1 vs 2, lambda2 positive vs exactly 0." />
          <Slider label="Shortcut edge 0-5 weight" value={shortcut} min={2} max={14} step={1}
            onChange={setShortcut} format={(v) => fmt(v, 0)}
            help="Weighted graph only: below 9 the direct edge wins Dijkstra and enters the MST; at 10 it does neither." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Walks and hops from 0 at k = ${k}, bridge ${bridge ? 'present' : 'removed'}`,
            value: `A^${k} row 0 = (${fromZero.join(', ')}); BFS hops = (${dist.map((v) => fmt(v, 0)).join(', ')}); components = ${components(N, edges).length}`,
            detail: 'Walks revisit vertices, so counts grow while hop distances stay put; unreachable is reported as unreachable, never a large finite number.',
          },
          {
            label: 'Spectral connectivity',
            value: `lambda2 = ${fmt(spec.lambda2, 4)}, zero multiplicity ${spec.zeroMultiplicity} = component count; spectrum (${spec.spectrum.map((v) => fmt(v, 2)).join(', ')})`,
            detail: `Reference: bridge cut conductance h = 1/7, normalised lambda2 = ${fmt(lab.normalizedSpectrum[1])} inside Cheeger's [h^2/2, 2h]. K6 lambda2 = 6, path lambda2 = 0.268.`,
          },
          {
            label: `Weighted routes at shortcut weight ${shortcut}`,
            value: `Dijkstra 0->5 cost ${dij.dist[5]}; MST weight ${mst.weight} on edges ${mst.tree.map(([u, v, w]) => `${u}-${v}(${w})`).join(', ')}`,
            detail: 'Fewest hops is not cheapest: the 3-hop route costs 11 against the 5-hop optimum 9 at shipped weights. Negative edges void Dijkstra entirely (settles 2, truth 1).',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Parity verdicts (exact)',
            value: `Bipartite: shipped no (triangles), C6 yes with symmetric spectrum (-2, -1, -1, 1, 1, 2). Euler: shipped trail yes (odd {2, 3}), circuit no; bridge removed, all even yet no trail`,
            detail: 'Odd cycle kills bipartiteness; odd degree plus disconnected edges kills Euler. Both are parity plus connectivity, never parity alone.',
          },
          {
            label: 'Numbers to remember',
            value: 'Degrees (2,2,3,3,2,2) sum 14 = 2m; 82 walks of length 3; Dijkstra 9 vs BFS-route 11; MST weight 9; lambda2 0.438 with bridge, 0 without',
            detail: 'Each headline claim of the lesson with its measured number attached.',
          },
          {
            label: 'Diagnosis checklist',
            value: 'Walks or paths? Hops or weights? Negative edges? Connected, or parity only? lambda2 zero or merely small? Dense or sparse storage?',
            detail: 'Most graph bugs are one of these six confusions wearing an algorithm costume.',
          },
        ]}
        />
        <Formula lines={[
          `Adjacency/degree: A[i][j] in {0, 1}, deg(i) = row sum, sum deg = 2m = 14 shipped`,
          `Walks: (A^k)[i][j] = walks of length k, revisits allowed; A^2 diag = degrees, A^3 diag = 2 x triangles per vertex`,
          `BFS O(n + m) for hops; Dijkstra needs w >= 0 (negative counterexample settles 2, truth 1); Bellman-Ford O(n m)`,
          `Tree: n - 1 edges, connected, unique paths; MST by cut property, weight unique (9) even when tree is not`,
          `Bipartite iff no odd cycle iff adjacency spectrum symmetric; Euler trail iff one edge-component and 0/2 odd vertices`,
          `Laplacian L = D - A, x^T L x = sum_edges (x_u - x_v)^2; multiplicity of eigenvalue 0 = components; lambda2 = 0.438 shipped`,
          `Normalised L_sym = I - D^{-1/2} A D^{-1/2} (undefined at isolated vertices); Cheeger h^2/2 <= lambda2(L_sym) <= 2h, h = 1/7 shipped`,
        ]}
        />
        <Note tone="accent" label="Check" title="A colleague removes the bridge, sees every vertex has even degree, and claims an Euler circuit exists. They also read (A^3)[0][2] = 4 as four distinct paths. What is wrong, twice?">
          <p>{showAnswer
            ? 'Even degree is only half the Euler condition: the edges must also lie in one component. Without the bridge there are two triangles, each with its own circuit, and no single trail uses every edge -- lambda2 = 0 and zero multiplicity 2 say the same thing spectrally. And A^k counts walks, not paths: the 4 walks of length 3 from 0 to 2 revisit vertices (0-1-0-2 and friends), while the shortest path is the single edge 0-2. Walks are what matrix powers, diffusion and message passing compute; paths are what BFS and Dijkstra search for.'
            : 'Check the connectivity clause of the Euler condition, and what matrix multiplication actually sums over.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../graph-neural-networks">graph neural networks</a>{' '}
          (message passing as walks with normalisation and learned weights),{' '}
          <a href="../pagerank">PageRank</a>{' '}
          (damped walks on a directed graph), and{' '}
          <a href="../spectral-clustering">spectral clustering</a>{' '}
          (Laplacian eigenvectors and the Fiedler cut in practice).
        </p>
      </Plate>
    </div>
  );
}
