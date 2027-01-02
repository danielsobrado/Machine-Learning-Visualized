// Exact graph-theory toy. Everything is integer or closed-form arithmetic
// on planted small graphs; eigenvalues come from a Jacobi rotation solver
// for symmetric matrices (capped, and the cap throws instead of returning
// a plausible-looking spectrum). No simulation, no hidden ground truth:
// the planted graphs ARE the problem statement, and brute-force checks
// (all spanning trees, all simple paths) live in the tests as labelled
// evaluation.
//
// Main graph: two triangles joined by one bridge, 2-3.
//   edges 0-1, 1-2, 2-0, 2-3, 3-4, 4-5, 5-3   (n = 6, m = 7)
//   degrees (2, 2, 3, 3, 2, 2), degree sum 14 = 2m.
// Removing the bridge disconnects it into two triangles: that one edge is
// the whole connectivity story, and lambda2 of the Laplacian says so.

export const SHIPPED = Object.freeze({ walkLength: 3, bridge: 1, shortcutWeight: 10 });
export const N = 6;
export const MAIN_EDGES = Object.freeze([
  [0, 1], [1, 2], [2, 0], [2, 3], [3, 4], [4, 5], [5, 3],
]);
// Weighted version of the same skeleton plus two cross edges. The cheap
// route 0 -> 5 is 5 hops costing 9; the 3-hop BFS route costs 11.
export const WEIGHTED_EDGES = Object.freeze([
  [0, 1, 1], [1, 2, 2], [2, 0, 4], [2, 3, 3], [3, 4, 1], [4, 5, 2],
  [5, 3, 4], [0, 5, 10], [1, 4, 6],
]);
export const CYCLE6_EDGES = Object.freeze(
  Array.from({ length: 6 }, (_, i) => [i, (i + 1) % 6]),
);
// Directed counterexample for Dijkstra: settling in distance order locks
// in a = 2 before the cheaper 0 -> b -> a route (3 - 2 = 1) is seen.
export const NEGATIVE_EDGES = Object.freeze([[0, 1, 2], [0, 2, 3], [2, 1, -2]]);

const MAX_WALK = 12;
const MAX_NODES = 64;

function checkNode(n, v, what = 'node') {
  if (!Number.isInteger(v) || v < 0 || v >= n) {
    throw new RangeError(`${what} ${v} outside 0..${n - 1}`);
  }
}

export function validateGraph(n, edges) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_NODES) {
    throw new RangeError(`node count ${n} outside 1..${MAX_NODES}`);
  }
  const seen = new Set();
  for (const [u, v] of edges) {
    checkNode(n, u, 'edge endpoint');
    checkNode(n, v, 'edge endpoint');
    if (u === v) throw new RangeError(`self-loop at ${u}: simple graph assumed`);
    const key = u < v ? `${u}-${v}` : `${v}-${u}`;
    if (seen.has(key)) throw new RangeError(`duplicate edge ${key}`);
    seen.add(key);
  }
  return true;
}

export function adjacencyMatrix(n, edges) {
  validateGraph(n, edges);
  const a = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const [u, v] of edges) { a[u][v] = 1; a[v][u] = 1; }
  return a;
}

export function degrees(n, edges) {
  validateGraph(n, edges);
  const d = new Array(n).fill(0);
  for (const [u, v] of edges) { d[u] += 1; d[v] += 1; }
  return d;
}

export function adjacencyList(n, edges) {
  validateGraph(n, edges);
  const list = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) { list[u].push(v); list[v].push(u); }
  for (const row of list) row.sort((x, y) => x - y);
  return list;
}

export function matMul(a, b) {
  const n = a.length;
  if (!n || b.length !== n || a.some((r) => r.length !== n) || b.some((r) => r.length !== n)) {
    throw new RangeError('matMul needs two square matrices of equal size');
  }
  return a.map((row, i) => b[0].map((_, j) => row.reduce((s, _, k) => s + a[i][k] * b[k][j], 0)));
}

// (A^k)[i][j] counts walks of length k from i to j: vertices may repeat.
// That is the point -- walks are not paths.
export function walkCounts(n, edges, k) {
  if (!Number.isInteger(k) || k < 0 || k > MAX_WALK) {
    throw new RangeError(`walk length ${k} outside 0..${MAX_WALK}`);
  }
  const a = adjacencyMatrix(n, edges);
  let power = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let step = 0; step < k; step += 1) power = matMul(power, a);
  return power;
}

export function laplacian(n, edges) {
  const a = adjacencyMatrix(n, edges);
  const d = degrees(n, edges);
  return a.map((row, i) => row.map((v, j) => (i === j ? d[i] : -v)));
}

// L_sym = I - D^{-1/2} A D^{-1/2}. An isolated vertex makes D^{-1/2}
// undefined; that throws rather than silently zeroing the row (some
// libraries zero it -- a convention, not a fact, so it is not hidden here).
export function normalizedLaplacian(n, edges) {
  const a = adjacencyMatrix(n, edges);
  const d = degrees(n, edges);
  if (d.some((v) => v === 0)) {
    throw new RangeError('normalized Laplacian undefined: isolated vertex has degree 0');
  }
  return a.map((row, i) => row.map((v, j) => (i === j ? 1 : -v / Math.sqrt(d[i] * d[j]))));
}

// x^T L x = sum over edges (x_u - x_v)^2: the Laplacian prices disagreement
// across edges, which is why its small eigenvectors are smooth cuts.
export function laplacianQuadraticForm(n, edges, x) {
  validateGraph(n, edges);
  if (x.length !== n) throw new RangeError(`signal length ${x.length} != ${n}`);
  return edges.reduce((s, [u, v]) => s + (x[u] - x[v]) ** 2, 0);
}

export function components(n, edges) {
  const list = adjacencyList(n, edges);
  const seen = new Array(n).fill(false);
  const groups = [];
  for (let s = 0; s < n; s += 1) {
    if (seen[s]) continue;
    const group = [];
    const queue = [s];
    seen[s] = true;
    while (queue.length) {
      const u = queue.shift();
      group.push(u);
      for (const v of list[u]) if (!seen[v]) { seen[v] = true; queue.push(v); }
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}

// BFS distances in hops; unreachable is Infinity, never a large finite lie.
export function bfs(n, edges, source) {
  checkNode(n, source, 'source');
  const list = adjacencyList(n, edges);
  const dist = new Array(n).fill(Infinity);
  const parent = new Array(n).fill(-1);
  dist[source] = 0;
  const queue = [source];
  while (queue.length) {
    const u = queue.shift();
    for (const v of list[u]) {
      if (dist[v] === Infinity) { dist[v] = dist[u] + 1; parent[v] = u; queue.push(v); }
    }
  }
  return { dist, parent };
}

export function reconstructPath(parent, target) {
  if (parent[target] === -1 && target !== 0 && !parent.includes(target)) return null;
  const path = [];
  let cur = target;
  while (cur !== -1) { path.push(cur); cur = parent[cur]; }
  return path.reverse();
}

function weightedAdjacency(n, edges, directed) {
  const list = Array.from({ length: n }, () => []);
  for (const [u, v, w] of edges) {
    checkNode(n, u, 'edge endpoint');
    checkNode(n, v, 'edge endpoint');
    if (!Number.isFinite(w)) throw new RangeError(`non-finite weight ${w}`);
    list[u].push([v, w]);
    if (!directed) list[v].push([u, w]);
  }
  return list;
}

// Dijkstra with the settled set made explicit. With a negative edge the
// settled order can lock in a wrong distance; that is returned, flagged
// via hasNegative, not hidden -- the precondition is the lesson.
export function dijkstra(n, edges, source, { directed = false } = {}) {
  checkNode(n, source, 'source');
  const list = weightedAdjacency(n, edges, directed);
  const dist = new Array(n).fill(Infinity);
  const parent = new Array(n).fill(-1);
  const settled = new Array(n).fill(false);
  const settledOrder = [];
  dist[source] = 0;
  for (let iter = 0; iter < n; iter += 1) {
    let u = -1;
    for (let i = 0; i < n; i += 1) {
      if (!settled[i] && (u === -1 || dist[i] < dist[u])) u = i;
    }
    if (u === -1 || dist[u] === Infinity) break;
    settled[u] = true;
    settledOrder.push(u);
    for (const [v, w] of list[u]) {
      if (!settled[v] && dist[u] + w < dist[v]) { dist[v] = dist[u] + w; parent[v] = u; }
    }
  }
  return {
    dist, parent, settledOrder,
    hasNegative: edges.some(([, , w]) => w < 0),
  };
}

// Bellman-Ford: correct with negative edges, and a reachable negative
// cycle throws instead of returning ever-decreasing distances.
export function bellmanFord(n, edges, source, { directed = false } = {}) {
  checkNode(n, source, 'source');
  weightedAdjacency(n, edges, directed); // validation
  const arcs = directed ? edges : edges.flatMap(([u, v, w]) => [[u, v, w], [v, u, w]]);
  const dist = new Array(n).fill(Infinity);
  dist[source] = 0;
  for (let iter = 0; iter < n - 1; iter += 1) {
    let changed = false;
    for (const [u, v, w] of arcs) {
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; changed = true; }
    }
    if (!changed) break;
  }
  for (const [u, v, w] of arcs) {
    if (dist[u] + w < dist[v]) throw new RangeError('reachable negative cycle: distances are -Infinity');
  }
  return dist;
}

class UnionFind {
  constructor(n) { this.parent = Array.from({ length: n }, (_, i) => i); }

  find(x) {
    while (this.parent[x] !== x) { this.parent[x] = this.parent[this.parent[x]]; x = this.parent[x]; }
    return x;
  }

  union(a, b) {
    const ra = this.find(a); const rb = this.find(b);
    if (ra === rb) return false;
    this.parent[ra] = rb;
    return true;
  }
}

// Kruskal: cheapest edge that does not close a cycle, ties broken by
// endpoints so the result is deterministic. The MST weight is unique
// even when the tree is not.
export function kruskal(n, edges) {
  weightedAdjacency(n, edges, false);
  const sorted = [...edges].sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
  const uf = new UnionFind(n);
  const tree = [];
  for (const [u, v, w] of sorted) if (uf.union(u, v)) tree.push([u, v, w]);
  return {
    tree,
    weight: tree.reduce((s, e) => s + e[2], 0),
    connected: tree.length === n - 1,
  };
}

// Prim from a start vertex: grow one tree by the cheapest crossing edge
// (the cut property, applied to the cut the tree currently defines).
export function prim(n, edges, start = 0) {
  checkNode(n, start, 'start');
  const list = weightedAdjacency(n, edges, false);
  const inTree = new Array(n).fill(false);
  inTree[start] = true;
  const tree = [];
  for (let iter = 0; iter < n - 1; iter += 1) {
    let best = null;
    for (let u = 0; u < n; u += 1) {
      if (!inTree[u]) continue;
      for (const [v, w] of list[u]) {
        if (!inTree[v] && (best === null || w < best[2]
          || (w === best[2] && (u < best[0] || (u === best[0] && v < best[1]))))) {
          best = [u, v, w];
        }
      }
    }
    if (best === null) break; // disconnected: forest, reported via connected
    tree.push(best);
    inTree[best[1]] = true;
  }
  return {
    tree,
    weight: tree.reduce((s, e) => s + e[2], 0),
    connected: tree.length === n - 1,
  };
}

// Two-colouring by BFS. On failure returns the conflicting edge: its
// endpoints share a colour, which closes an odd cycle.
export function bipartite(n, edges) {
  const list = adjacencyList(n, edges);
  const color = new Array(n).fill(-1);
  for (let s = 0; s < n; s += 1) {
    if (color[s] !== -1) continue;
    color[s] = 0;
    const queue = [s];
    while (queue.length) {
      const u = queue.shift();
      for (const v of list[u]) {
        if (color[v] === -1) { color[v] = 1 - color[u]; queue.push(v); }
        else if (color[v] === color[u]) return { ok: false, color, conflict: [u, v] };
      }
    }
  }
  return { ok: true, color, conflict: null };
}

// Euler: a trail using every edge exists iff the edges lie in one
// component (ignoring isolated vertices) and 0 or 2 vertices are odd.
export function eulerStatus(n, edges) {
  const d = degrees(n, edges);
  const odd = d.map((v, i) => (v % 2 ? i : -1)).filter((i) => i >= 0);
  const withEdges = components(n, edges).filter((g) => g.some((v) => d[v] > 0));
  const onePiece = withEdges.length <= 1;
  return {
    odd,
    componentsWithEdges: withEdges.length,
    circuit: onePiece && odd.length === 0 && edges.length > 0,
    trail: onePiece && (odd.length === 0 || odd.length === 2) && edges.length > 0,
  };
}

export function isTree(n, edges) {
  validateGraph(n, edges);
  return edges.length === n - 1 && components(n, edges).length === 1;
}

// Jacobi eigenvalue solver for a symmetric matrix. Sweeps are capped;
// failing to converge throws rather than returning a near-spectrum.
export function eigenvaluesSymmetric(matrix, { tol = 1e-12, maxSweeps = 100 } = {}) {
  const n = matrix.length;
  if (!n || matrix.some((r) => r.length !== n)) throw new RangeError('need a square matrix');
  const a = matrix.map((row) => [...row]);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (Math.abs(a[i][j] - a[j][i]) > 1e-9) throw new RangeError('matrix is not symmetric');
    }
  }
  for (let sweep = 0; sweep < maxSweeps; sweep += 1) {
    let off = 0;
    for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) off += a[i][j] ** 2;
    if (Math.sqrt(off) < tol) return a.map((row, i) => row[i]).sort((x, y) => x - y);
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
        const c = Math.cos(theta); const s = Math.sin(theta);
        for (let k = 0; k < n; k += 1) {
          const akp = a[k][p]; const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const apk = a[p][k]; const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
      }
    }
  }
  throw new RangeError(`Jacobi eigensolver did not converge in ${maxSweeps} sweeps`);
}

export function laplacianSpectrum(n, edges) {
  return eigenvaluesSymmetric(laplacian(n, edges));
}

// Algebraic connectivity: second-smallest Laplacian eigenvalue. Zero iff
// disconnected; the multiplicity of 0 counts the components.
export function algebraicConnectivity(n, edges) {
  const spectrum = laplacianSpectrum(n, edges);
  return {
    spectrum,
    lambda2: n > 1 ? spectrum[1] : 0,
    zeroMultiplicity: spectrum.filter((v) => Math.abs(v) < 1e-9).length,
  };
}

// Conductance of a vertex set: cut edges over the smaller volume.
// Cheeger: h^2/2 <= lambda2(L_sym) <= 2h for the best cut.
export function conductance(n, edges, set) {
  const d = degrees(n, edges);
  const inside = new Set(set);
  if (!inside.size || inside.size === n) throw new RangeError('cut set must be a proper nonempty subset');
  for (const v of inside) checkNode(n, v, 'cut vertex');
  const cut = edges.filter(([u, v]) => inside.has(u) !== inside.has(v)).length;
  const volIn = [...inside].reduce((s, v) => s + d[v], 0);
  const volOut = d.reduce((s, v) => s + v, 0) - volIn;
  return { cut, volIn, volOut, h: cut / Math.min(volIn, volOut) };
}

// Representation costs in stored numbers (ints/floats), the design trade:
// dense matrix pays n^2 always; edge list and CSR pay per edge, CSR also
// pays n+1 row pointers and buys O(degree) neighbour scans.
export function representationCosts(n, m) {
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(m) || m < 0) {
    throw new RangeError(`bad sizes n=${n} m=${m}`);
  }
  return {
    adjacencyMatrix: n * n,
    edgeList: 2 * m,
    csr: (n + 1) + 2 * m,
    csrWeighted: (n + 1) + 4 * m,
    density: (2 * m) / (n * n),
  };
}

export function mainEdges(bridge = SHIPPED.bridge) {
  return bridge ? MAIN_EDGES : MAIN_EDGES.filter(([u, v]) => !(u === 2 && v === 3));
}

export function weightedEdges(shortcutWeight = SHIPPED.shortcutWeight) {
  return WEIGHTED_EDGES.map(([u, v, w]) => (u === 0 && v === 5 ? [u, v, shortcutWeight] : [u, v, w]));
}

export function buildGraphLab() {
  const edges = MAIN_EDGES;
  const noBridge = mainEdges(0);
  const walks2 = walkCounts(N, edges, 2);
  const walks3 = walkCounts(N, edges, 3);
  const dij = dijkstra(N, WEIGHTED_EDGES, 0);
  const negDij = dijkstra(3, NEGATIVE_EDGES, 0, { directed: true });
  const negTrue = bellmanFord(3, NEGATIVE_EDGES, 0, { directed: true });
  const square = [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 0, 1], [0, 2, 2]];
  return {
    degrees: degrees(N, edges),
    walks2, walks3,
    totalWalks3: walks3.flat().reduce((s, v) => s + v, 0),
    bfsFrom0: bfs(N, edges, 0),
    bfsNoBridge: bfs(N, noBridge, 0),
    componentsNoBridge: components(N, noBridge),
    spectrum: algebraicConnectivity(N, edges),
    spectrumNoBridge: algebraicConnectivity(N, noBridge),
    normalizedSpectrum: eigenvaluesSymmetric(normalizedLaplacian(N, edges)),
    adjacencySpectrum: eigenvaluesSymmetric(adjacencyMatrix(N, edges)),
    cycleSpectrum: eigenvaluesSymmetric(adjacencyMatrix(N, CYCLE6_EDGES)),
    cycleBipartite: bipartite(N, CYCLE6_EDGES),
    mainBipartite: bipartite(N, edges),
    euler: eulerStatus(N, edges),
    eulerNoBridge: eulerStatus(N, noBridge),
    dijkstra: dij,
    dijkstraPath: reconstructPath(dij.parent, 5),
    negative: { dijkstra: negDij, trueDist: negTrue },
    mstKruskal: kruskal(N, WEIGHTED_EDGES),
    mstPrim: prim(N, WEIGHTED_EDGES, 0),
    squareMst: kruskal(4, square),
    bridgeCut: conductance(N, edges, [0, 1, 2]),
    indicatorEnergy: laplacianQuadraticForm(N, edges, [1, 1, 1, 0, 0, 0]),
    sparseCosts: representationCosts(100000, 300000),
  };
}
