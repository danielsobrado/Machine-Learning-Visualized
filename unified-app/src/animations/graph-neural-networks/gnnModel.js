// Exact message passing on planted graphs with known labels.
//
// The propagation is linear (SGC-style: no learned weight matrix, no
// nonlinearity) on purpose. A learned W rotates and rescales features; it
// cannot un-mix neighbours, so every smoothing, squashing and expressivity
// effect measured here is a property of the aggregation itself, not of
// training. Features are class prototypes plus seeded noise, and accuracy
// is nearest-prototype against the planted labels, so ground truth is known
// at every layer.

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const PROTOTYPES = [
  [1, 0, 0.2, 0],
  [0, 1, 0, 0.2],
];

function featuresFor(labels, seed, noise = 0.35) {
  const random = createRandom(seed);
  return labels.map((label) => PROTOTYPES[label].map((v) => v + noise * gaussian(random)));
}

function graphFromEdges(n, edges, labels, positions, seed) {
  const adjacency = Array.from({ length: n }, () => new Set());
  for (const [a, b] of edges) {
    if (a === b) continue;
    adjacency[a].add(b);
    adjacency[b].add(a);
  }
  const cleanEdges = [];
  adjacency.forEach((set, a) => set.forEach((b) => { if (a < b) cleanEdges.push([a, b]); }));
  return {
    n,
    edges: cleanEdges,
    neighbours: adjacency.map((set) => [...set].sort((a, b) => a - b)),
    labels,
    positions,
    features: featuresFor(labels, seed),
  };
}

// Two stochastic blocks: neighbours mostly share the label (homophily).
function communitiesGraph(seed = 5) {
  const random = createRandom(seed * 31 + 7);
  const perBlock = 18;
  const n = perBlock * 2;
  const labels = Array.from({ length: n }, (_, i) => (i < perBlock ? 0 : 1));
  const edges = [];
  for (let a = 0; a < n; a += 1) {
    for (let b = a + 1; b < n; b += 1) {
      const p = labels[a] === labels[b] ? 0.32 : 0.05;
      if (random() < p) edges.push([a, b]);
    }
  }
  const positions = labels.map((label, i) => {
    const within = i % perBlock;
    const angle = (within / perBlock) * Math.PI * 2;
    const ring = within % 2 === 0 ? 0.55 : 0.95;
    return [(label === 0 ? -1.35 : 1.35) + ring * Math.cos(angle), ring * Math.sin(angle) * 0.92];
  });
  return graphFromEdges(n, edges, labels, positions, seed);
}

// Bipartite between labels: every neighbour has the opposite label.
function heterophilyGraph(seed = 5) {
  const random = createRandom(seed * 17 + 3);
  const perSide = 18;
  const n = perSide * 2;
  const labels = Array.from({ length: n }, (_, i) => i % 2);
  const edges = [];
  for (let a = 0; a < n; a += 1) {
    for (let b = a + 1; b < n; b += 1) {
      if (labels[a] !== labels[b] && random() < 0.16) edges.push([a, b]);
    }
  }
  const positions = labels.map((label, i) => {
    const within = Math.floor(i / 2);
    const angle = (within / perSide) * Math.PI * 2;
    const ring = within % 2 === 0 ? 0.6 : 1.05;
    return [ring * Math.cos(angle) * 1.55, ring * Math.sin(angle)];
  });
  return graphFromEdges(n, edges, labels, positions, seed + 1);
}

// Two cliques joined by a path: everything cross-community must squeeze
// through the bridge nodes.
function barbellGraph(seed = 5) {
  const clique = 9;
  const bridge = 3;
  const n = clique * 2 + bridge;
  const labels = Array.from({ length: n }, (_, i) => (i < clique + Math.ceil(bridge / 2) ? 0 : 1));
  const edges = [];
  for (let a = 0; a < clique; a += 1) {
    for (let b = a + 1; b < clique; b += 1) edges.push([a, b]);
    for (let b = a + 1; b < clique; b += 1) edges.push([clique + bridge + a, clique + bridge + b]);
  }
  edges.push([0, clique]);
  for (let i = 0; i < bridge - 1; i += 1) edges.push([clique + i, clique + i + 1]);
  edges.push([clique + bridge - 1, clique + bridge]);
  const positions = Array.from({ length: n }, (_, i) => {
    if (i < clique) {
      const angle = (i / clique) * Math.PI * 2;
      return [-1.75 + 0.72 * Math.cos(angle), 0.72 * Math.sin(angle)];
    }
    if (i >= clique + bridge) {
      const angle = ((i - clique - bridge) / clique) * Math.PI * 2;
      return [1.75 + 0.72 * Math.cos(angle), 0.72 * Math.sin(angle)];
    }
    const t = (i - clique + 1) / (bridge + 1);
    return [-1.03 + t * 2.06, 0];
  });
  return graphFromEdges(n, edges, labels, positions, seed + 2);
}

export const DATASETS = {
  communities: { label: 'Communities (homophilic)', build: communitiesGraph },
  heterophily: { label: 'Heterophilic (neighbours differ)', build: heterophilyGraph },
  barbell: { label: 'Barbell (bridge bottleneck)', build: barbellGraph },
};

export function homophily(graph) {
  if (!graph.edges.length) return null;
  const same = graph.edges.filter(([a, b]) => graph.labels[a] === graph.labels[b]).length;
  return same / graph.edges.length;
}

// Row-stochastic propagation matrices, one per aggregation rule. Self is
// always included (the +I in GCN, the self term in SAGE/GAT here).
export function propagationMatrix(graph, method = 'gcn', { seed = 11, sampleSize = 3, features = graph.features } = {}) {
  const { n, neighbours } = graph;
  const degree = neighbours.map((list) => list.length + 1);
  const P = Array.from({ length: n }, () => new Array(n).fill(0));
  const random = createRandom(seed);
  for (let i = 0; i < n; i += 1) {
    const hood = [i, ...neighbours[i]];
    if (method === 'gcn') {
      for (const j of hood) P[i][j] = 1 / Math.sqrt(degree[i] * degree[j]);
      // Symmetric normalisation is not row-stochastic; renormalise rows so
      // feature scale is preserved and layers are comparable. The relative
      // down-weighting of high-degree neighbours is the GCN effect kept.
      const sum = P[i].reduce((a, b) => a + b, 0);
      for (let j = 0; j < n; j += 1) P[i][j] /= sum;
    } else if (method === 'mean') {
      for (const j of hood) P[i][j] = 1 / hood.length;
    } else if (method === 'gat') {
      // Attention from feature agreement: a fixed scoring vector on the
      // concatenated pair, softmax over the neighbourhood. Similar
      // neighbours earn weight; dissimilar ones are priced down.
      const scores = hood.map((j) => {
        let dot = 0;
        for (let d = 0; d < features[i].length; d += 1) dot += features[i][d] * features[j][d];
        return 2.2 * dot;
      });
      const max = Math.max(...scores);
      const weights = scores.map((s) => Math.exp(s - max));
      const total = weights.reduce((a, b) => a + b, 0);
      hood.forEach((j, t) => { P[i][j] = weights[t] / total; });
    } else if (method === 'sage') {
      const pool = [...neighbours[i]];
      const sampled = [];
      while (pool.length && sampled.length < sampleSize) {
        sampled.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
      }
      // Self keeps half the weight; the sampled neighbours share the rest,
      // GraphSAGE's separate self/neighbour treatment in miniature.
      P[i][i] = 0.5;
      if (sampled.length) {
        for (const j of sampled) P[i][j] += 0.5 / sampled.length;
      } else {
        P[i][i] = 1;
      }
    } else {
      throw new Error(`unknown method ${method}`);
    }
  }
  return P;
}

export function propagate(P, H, { residual = 0, teleport = null } = {}) {
  const n = H.length;
  const dim = H[0].length;
  const out = Array.from({ length: n }, () => new Array(dim).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (P[i][j] === 0) continue;
      for (let d = 0; d < dim; d += 1) out[i][d] += P[i][j] * H[j][d];
    }
    if (residual > 0 && teleport) {
      for (let d = 0; d < dim; d += 1) out[i][d] = (1 - residual) * out[i][d] + residual * teleport[i][d];
    }
  }
  return out;
}

export function dirichletEnergy(graph, H) {
  if (!graph.edges.length) return 0;
  let total = 0;
  for (const [a, b] of graph.edges) {
    for (let d = 0; d < H[a].length; d += 1) total += (H[a][d] - H[b][d]) ** 2;
  }
  return total / graph.edges.length;
}

// Effective rank from the singular spectrum of the embeddings themselves
// (uncentred second moment): exp(entropy of normalised squared singular
// values). 1 means every node holds the same vector — the rank-1
// oversmoothed limit. Centring would divide by the vanishing variance and
// report the shape of numerical residue instead.
export function effectiveRank(H) {
  const n = H.length;
  const dim = H[0].length;
  const cov = Array.from({ length: dim }, () => new Array(dim).fill(0));
  H.forEach((row) => {
    for (let a = 0; a < dim; a += 1) {
      for (let b = 0; b < dim; b += 1) cov[a][b] += (row[a] * row[b]) / n;
    }
  });
  const A = cov.map((row) => [...row]);
  for (let sweep = 0; sweep < 60; sweep += 1) {
    let off = 0;
    for (let a = 0; a < dim; a += 1) for (let b = a + 1; b < dim; b += 1) off += A[a][b] ** 2;
    if (off < 1e-18) break;
    for (let a = 0; a < dim; a += 1) {
      for (let b = a + 1; b < dim; b += 1) {
        if (Math.abs(A[a][b]) < 1e-15) continue;
        const tau = (A[b][b] - A[a][a]) / (2 * A[a][b]);
        const t = Math.sign(tau || 1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;
        for (let k = 0; k < dim; k += 1) {
          const ak = A[a][k];
          const bk = A[b][k];
          A[a][k] = c * ak - s * bk;
          A[b][k] = s * ak + c * bk;
        }
        for (let k = 0; k < dim; k += 1) {
          const ka = A[k][a];
          const kb = A[k][b];
          A[k][a] = c * ka - s * kb;
          A[k][b] = s * ka + c * kb;
        }
      }
    }
  }
  const eigenvalues = A.map((row, i) => Math.max(row[i], 0));
  const total = eigenvalues.reduce((a, b) => a + b, 0);
  if (total <= 0) return 1;
  let entropy = 0;
  for (const value of eigenvalues) {
    const p = value / total;
    if (p > 0) entropy -= p * Math.log(p);
  }
  return Math.exp(entropy);
}

export function nearestPrototypeAccuracy(H, labels) {
  let correct = 0;
  H.forEach((row, i) => {
    const distances = PROTOTYPES.map((proto) => proto.reduce((a, v, d) => a + (row[d] - v) ** 2, 0));
    if (distances.indexOf(Math.min(...distances)) === labels[i]) correct += 1;
  });
  return correct / labels.length;
}

export function receptiveFieldSizes(graph, maxDepth) {
  let frontier = graph.neighbours.map((_, i) => new Set([i]));
  const sizes = [1];
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    frontier = frontier.map((set) => {
      const next = new Set(set);
      set.forEach((node) => graph.neighbours[node].forEach((nb) => next.add(nb)));
      return next;
    });
    sizes.push(frontier.reduce((a, set) => a + set.size, 0) / graph.n);
  }
  return sizes;
}

// Sensitivity of a target embedding to a source feature after L layers is
// exactly (P^L)[target][source] for linear propagation.
export function sensitivity(P, layers, target, source) {
  let vector = P.map((_, i) => (i === source ? 1 : 0));
  for (let layer = 0; layer < layers; layer += 1) {
    const next = new Array(P.length).fill(0);
    for (let i = 0; i < P.length; i += 1) {
      for (let j = 0; j < P.length; j += 1) next[i] += P[i][j] * vector[j];
    }
    vector = next;
  }
  return vector[target];
}

// Weisfeiler–Leman colour refinement histogram. Two 2-regular graphs on six
// nodes — a 6-cycle and two triangles — are non-isomorphic (triangle count
// differs) yet WL, and therefore any message-passing GNN with constant
// features, sees identical colour multisets at every iteration.
export function wlComparison(iterations = 4) {
  const cycle = { n: 6, neighbours: [[1, 5], [0, 2], [1, 3], [2, 4], [3, 5], [4, 0]] };
  const triangles = { n: 6, neighbours: [[1, 2], [0, 2], [0, 1], [4, 5], [3, 5], [3, 4]] };
  const histogram = (graph) => {
    let colours = new Array(graph.n).fill('0');
    const rounds = [];
    for (let round = 0; round <= iterations; round += 1) {
      const counts = {};
      colours.forEach((c) => { counts[c] = (counts[c] || 0) + 1; });
      rounds.push(Object.values(counts).sort((a, b) => b - a));
      colours = colours.map((c, i) => `${c}|${graph.neighbours[i].map((j) => colours[j]).sort().join(',')}`);
    }
    return rounds;
  };
  const triangleCount = (graph) => {
    let count = 0;
    for (let a = 0; a < graph.n; a += 1) {
      for (const b of graph.neighbours[a]) {
        if (b <= a) continue;
        for (const c of graph.neighbours[b]) {
          if (c > b && graph.neighbours[a].includes(c)) count += 1;
        }
      }
    }
    return count;
  };
  return {
    cycleHistograms: histogram(cycle),
    triangleHistograms: histogram(triangles),
    cycleTriangles: triangleCount(cycle),
    triangleTriangles: triangleCount(triangles),
  };
}

export function buildGnnLab({ dataset = 'communities', method = 'gcn', depth = 2, residual = 0, seed = 5 } = {}) {
  if (!DATASETS[dataset]) throw new Error(`unknown dataset ${dataset}`);
  const graph = DATASETS[dataset].build(seed);
  const P = propagationMatrix(graph, method, { seed: 11 });
  const maxDepth = 16;
  const layers = [graph.features];
  for (let layer = 1; layer <= maxDepth; layer += 1) {
    layers.push(propagate(P, layers[layer - 1], { residual, teleport: graph.features }));
  }
  const series = layers.map((H, layer) => ({
    layer,
    energy: dirichletEnergy(graph, H),
    rank: effectiveRank(H),
    accuracy: nearestPrototypeAccuracy(H, graph.labels),
  }));
  const shownDepth = Math.max(0, Math.min(maxDepth, Math.round(depth)));
  const best = series.reduce((a, s) => (s.accuracy > a.accuracy ? s : a), series[0]);

  // Fixed cross-checks, computed on their own planted graphs so the page can
  // price each failure mode whatever the controls say.
  const hetero = heterophilyGraph(seed);
  const heteroLayers = [hetero.features];
  const heteroP = propagationMatrix(hetero, 'gcn');
  const heteroGatP = propagationMatrix(hetero, 'gat');
  for (let layer = 1; layer <= 4; layer += 1) heteroLayers.push(propagate(heteroP, heteroLayers[layer - 1]));
  const heteroGat1 = propagate(heteroGatP, hetero.features);

  const barbell = barbellGraph(seed);
  const barbellP = propagationMatrix(barbell, 'gcn');
  const farTarget = barbell.n - 1;
  const nearTarget = 1;
  const squash = {
    within: sensitivity(barbellP, 8, nearTarget, 2),
    across: sensitivity(barbellP, 6, farTarget, 2),
    acrossDeep: sensitivity(barbellP, 8, farTarget, 2),
  };

  // GraphSAGE sampling variance across seeds versus the full neighbourhood.
  const sageOutputs = [];
  for (let s = 0; s < 24; s += 1) {
    const sampledP = propagationMatrix(graph, 'sage', { seed: 100 + s, sampleSize: 3 });
    sageOutputs.push(propagate(sampledP, graph.features)[0][0]);
  }
  const sageMean = sageOutputs.reduce((a, b) => a + b, 0) / sageOutputs.length;
  const sageSd = Math.sqrt(sageOutputs.reduce((a, v) => a + (v - sageMean) ** 2, 0) / sageOutputs.length);

  return {
    graph,
    P,
    layers,
    series,
    shownDepth,
    shown: layers[shownDepth],
    best,
    homophily: homophily(graph),
    receptive: receptiveFieldSizes(graph, 6),
    hetero: {
      homophily: homophily(hetero),
      accuracyByLayer: heteroLayers.map((H) => nearestPrototypeAccuracy(H, hetero.labels)),
      gatAccuracy1: nearestPrototypeAccuracy(heteroGat1, hetero.labels),
    },
    squash,
    sageSd,
    wl: wlComparison(),
  };
}
