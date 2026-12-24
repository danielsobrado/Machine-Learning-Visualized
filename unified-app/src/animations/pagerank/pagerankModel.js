// PageRank as the stationary distribution of the Google matrix.
//
// Conventions (stated on the page, pinned in tests):
//   G = d * (P + a v^T) + (1 - d) * 1 v^T
// where P is the row-normalized link matrix (P[i][j] = 1/outdeg(i) if i -> j),
// a is the dangling indicator (a[i] = 1 when page i has no outlinks, so its
// row is replaced by the personalization vector v), and v is the teleport
// distribution. Ranks are a row vector pi with pi = pi G and sum(pi) = 1.
// Everything here is exact linear algebra except simulateSurfer, which is a
// seeded Monte Carlo walk on the same matrix G.

export const PRESETS = [
  {
    id: 'authority',
    label: 'Authority vs indegree',
    note: 'Popular collects four links from weak leaves; Target collects one link from the hub. Count links and you rank them one way; follow the rank and you rank them the other.',
    nodes: [
      { id: 'Hub', x: 90, y: 90 },
      { id: 'Target', x: 300, y: 70 },
      { id: 'Popular', x: 300, y: 250 },
      { id: 'Leaf1', x: 90, y: 210 },
      { id: 'Leaf2', x: 150, y: 290 },
      { id: 'Leaf3', x: 430, y: 180 },
      { id: 'Leaf4', x: 430, y: 300 },
      { id: 'Blog', x: 180, y: 150 },
    ],
    edges: [
      ['Blog', 'Hub'], ['Leaf1', 'Hub'], ['Leaf2', 'Hub'], ['Target', 'Hub'],
      ['Hub', 'Target'],
      ['Leaf1', 'Popular'], ['Leaf2', 'Popular'], ['Leaf3', 'Popular'], ['Leaf4', 'Popular'],
      ['Popular', 'Blog'],
    ],
  },
  {
    id: 'dangling',
    label: 'Dangling node',
    note: 'End has no outlinks. Without a dangling rule its rank leaks out of the system every iteration and the vector stops summing to one; the Google matrix replaces its row with the teleport distribution.',
    nodes: [
      { id: 'Home', x: 80, y: 160 },
      { id: 'Docs', x: 210, y: 80 },
      { id: 'Blog', x: 210, y: 250 },
      { id: 'End', x: 360, y: 160 },
      { id: 'About', x: 470, y: 160 },
    ],
    edges: [
      ['Home', 'Docs'], ['Home', 'Blog'], ['Docs', 'End'], ['Blog', 'End'],
      ['About', 'Home'], ['Docs', 'Home'],
    ],
  },
  {
    id: 'spider-trap',
    label: 'Spider trap',
    note: 'TrapA and TrapB link only to each other. At d = 1 every path ends there and the rest of the web gets exactly zero; teleportation is the only leak out.',
    nodes: [
      { id: 'News', x: 70, y: 80 },
      { id: 'Sport', x: 70, y: 250 },
      { id: 'Index', x: 210, y: 160 },
      { id: 'TrapA', x: 370, y: 100 },
      { id: 'TrapB', x: 470, y: 220 },
    ],
    edges: [
      ['News', 'Index'], ['Sport', 'Index'], ['Index', 'News'], ['Index', 'TrapA'],
      ['TrapA', 'TrapB'], ['TrapB', 'TrapA'],
    ],
  },
  {
    id: 'two-topics',
    label: 'Two topics, one bridge',
    note: 'A sports cluster and a cooking cluster joined by a single bridge link. Uniform teleport ranks the bridge highly; personalizing the teleport vector on one topic re-ranks the web around it.',
    nodes: [
      { id: 'Football', x: 80, y: 70 },
      { id: 'Tennis', x: 80, y: 200 },
      { id: 'Scores', x: 200, y: 130 },
      { id: 'Portal', x: 300, y: 160 },
      { id: 'Recipes', x: 410, y: 80 },
      { id: 'Baking', x: 410, y: 230 },
      { id: 'Kitchen', x: 500, y: 160 },
    ],
    edges: [
      ['Football', 'Scores'], ['Tennis', 'Scores'], ['Scores', 'Football'],
      ['Scores', 'Portal'], ['Portal', 'Recipes'], ['Portal', 'Scores'],
      ['Recipes', 'Kitchen'], ['Baking', 'Kitchen'], ['Kitchen', 'Recipes'],
      ['Kitchen', 'Baking'],
    ],
  },
  {
    id: 'periodic',
    label: 'Periodic pair',
    note: 'A and B swap all mass every step. At d = 1 power iteration oscillates forever and never converges, even though a stationary distribution exists; any d < 1 breaks the period.',
    nodes: [
      { id: 'A', x: 150, y: 160 },
      { id: 'B', x: 350, y: 160 },
      { id: 'C', x: 250, y: 60 },
    ],
    edges: [['A', 'B'], ['B', 'A'], ['C', 'A']],
  },
];

export function presetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

/** Teleport distribution: (1 - strength) uniform + strength on the focus node. */
export function personalizationVector(ids, focusId = null, strength = 0) {
  const n = ids.length;
  const v = ids.map(() => (1 - strength) / n);
  const idx = ids.indexOf(focusId);
  if (idx >= 0 && strength > 0) v[idx] += strength;
  const total = v.reduce((s, x) => s + x, 0);
  return v.map((x) => x / total);
}

export function outDegrees(ids, edges) {
  const deg = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const [from] of edges) if (from in deg) deg[from] += 1;
  return deg;
}

export function inDegrees(ids, edges) {
  const deg = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const [, to] of edges) if (to in deg) deg[to] += 1;
  return deg;
}

/** The Google matrix G, row-stochastic by construction. */
export function googleMatrix(ids, edges, damping, v) {
  const n = ids.length;
  const index = Object.fromEntries(ids.map((id, i) => [id, i]));
  const out = outDegrees(ids, edges);
  const G = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) G[i][j] = (1 - damping) * v[j];
    if (out[ids[i]] === 0) {
      for (let j = 0; j < n; j += 1) G[i][j] += damping * v[j];
    }
  }
  for (const [from, to] of edges) {
    const i = index[from];
    const j = index[to];
    if (i === undefined || j === undefined) continue;
    G[i][j] += damping / out[from];
  }
  return G;
}

function multiplyVectorMatrix(x, G) {
  const n = G.length;
  const y = new Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    if (x[i] === 0) continue;
    for (let j = 0; j < n; j += 1) y[j] += x[i] * G[i][j];
  }
  return y;
}

const l1 = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0);

/**
 * Power iteration from the teleport vector. Reports the L1 residual history
 * and whether it actually converged — at d = 1 on a periodic or trapped
 * graph it may not, and that is shown rather than hidden behind a cap.
 */
export function powerIteration(ids, edges, { damping = 0.85, v, tol = 1e-12, maxIter = 1000 } = {}) {
  const teleport = v || personalizationVector(ids);
  const G = googleMatrix(ids, edges, damping, teleport);
  let x = [...teleport];
  const residuals = [];
  let converged = false;
  for (let step = 0; step < maxIter; step += 1) {
    const next = multiplyVectorMatrix(x, G);
    const residual = l1(next, x);
    residuals.push(residual);
    x = next;
    if (residual < tol) { converged = true; break; }
  }
  return {
    ranks: x,
    iterations: residuals.length,
    residuals,
    converged,
    finalResidual: residuals[residuals.length - 1] ?? 0,
    stationaryResidual: l1(multiplyVectorMatrix(x, G), x),
  };
}

/**
 * Exact stationary distribution by solving (I - d * P')^T pi = (1 - d) v,
 * where P' is the link matrix with dangling rows replaced by v.
 * At d = 1 the system is singular (the stationary distribution may not be
 * unique), so this returns null instead of a plausible-looking vector.
 */
export function solveStationary(ids, edges, { damping = 0.85, v } = {}) {
  if (damping >= 1) return null;
  const teleport = v || personalizationVector(ids);
  const n = ids.length;
  const G = googleMatrix(ids, edges, damping, teleport);
  // Solve pi (I - G) = 0 with sum(pi) = 1 by replacing the last equation.
  const A = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0) - G[j][i]));
  const b = new Array(n).fill(0);
  A[n - 1] = new Array(n).fill(1);
  b[n - 1] = 1;
  // Gaussian elimination with partial pivoting.
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    if (Math.abs(A[pivot][col]) < 1e-14) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = A[row][col] / A[col][col];
      for (let k = col; k < n; k += 1) A[row][k] -= factor * A[col][k];
      b[row] -= factor * b[col];
    }
  }
  return b.map((value, i) => value / A[i][i]);
}

/** Where each node's rank comes from: teleport, dangling redistribution, links. */
export function rankBreakdown(ids, edges, ranks, { damping = 0.85, v } = {}) {
  const teleport = v || personalizationVector(ids);
  const out = outDegrees(ids, edges);
  const danglingMass = ids.reduce(
    (s, id, i) => s + (out[id] === 0 ? ranks[i] : 0), 0);
  return ids.map((id, j) => {
    let fromLinks = 0;
    for (const [from, to] of edges) {
      if (to !== id) continue;
      fromLinks += (damping * ranks[ids.indexOf(from)]) / out[from];
    }
    return {
      id,
      rank: ranks[j],
      fromTeleport: (1 - damping) * teleport[j],
      fromDangling: damping * danglingMass * teleport[j],
      fromLinks,
    };
  });
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded random surfer on G; empirical frequencies against the exact ranks. */
export function simulateSurfer(ids, edges, { damping = 0.85, v, steps = 20000, seed = 7 } = {}) {
  const teleport = v || personalizationVector(ids);
  const G = googleMatrix(ids, edges, damping, teleport);
  const rand = mulberry32(seed);
  const pick = (row) => {
    let r = rand();
    for (let j = 0; j < row.length; j += 1) {
      r -= row[j];
      if (r <= 0) return j;
    }
    return row.length - 1;
  };
  let current = pick(teleport);
  const counts = new Array(ids.length).fill(0);
  for (let step = 0; step < steps; step += 1) {
    current = pick(G[current]);
    counts[current] += 1;
  }
  return counts.map((c) => c / steps);
}

/** Iterations to a fixed tolerance as damping grows — the contraction is d. */
export function convergenceSweep(ids, edges, { v, tol = 1e-10 } = {}) {
  return [0, 0.5, 0.85, 0.95, 0.99, 0.999].map((damping) => {
    const result = powerIteration(ids, edges, { damping, v, tol, maxIter: 100000 });
    return { damping, iterations: result.iterations, converged: result.converged };
  });
}

/**
 * Link farm: a target page plus `farmSize` farm pages that link only to the
 * target, while the target links back to the farm to recycle rank.
 * Baseline is the same web with the farm pages present but linking to the
 * honest hub instead, so node count and teleport mass are held fixed.
 */
export function linkFarm({ farmSize = 4, damping = 0.85 } = {}) {
  const core = ['Hub', 'News', 'Blog', 'Target'];
  const farm = Array.from({ length: farmSize }, (_, i) => `Farm${i + 1}`);
  const ids = [...core, ...farm];
  const coreEdges = [
    ['Hub', 'News'], ['Hub', 'Blog'], ['News', 'Hub'], ['Blog', 'Hub'],
    ['News', 'Target'],
  ];
  const honestEdges = [
    ...coreEdges, ['Target', 'Hub'],
    ...farm.map((f) => [f, 'Hub']),
  ];
  const farmEdges = [
    ...coreEdges,
    ...farm.map((f) => [f, 'Target']),
    ...farm.map((f) => ['Target', f]),
  ];
  const honest = solveStationary(ids, honestEdges, { damping });
  const farmed = solveStationary(ids, farmEdges, { damping });
  const target = ids.indexOf('Target');
  return {
    ids,
    honestTarget: honest[target],
    farmedTarget: farmed[target],
    gain: farmed[target] / honest[target],
    farmShare: farm.reduce((s, f) => s + farmed[ids.indexOf(f)], 0),
    honest,
    farmed,
  };
}
