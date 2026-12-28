// DBSCAN exactly as defined: a point is core when at least minPts points
// (including itself, the scikit-learn convention) lie within eps. Clusters
// grow by density-reachability through core points; border points join the
// first cluster that reaches them, the rest is noise (-1).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeDataset(kind = 'moons', { seed = 5, count = 360, noiseShare = 0.04 } = {}) {
  const rand = mulberry32(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand());
  const points = [];
  const truth = [];
  const clustered = Math.round(count * (1 - noiseShare));
  for (let i = 0; i < clustered; i += 1) {
    let x; let y; let label;
    if (kind === 'blobs') {
      label = i % 3;
      const centres = [[-0.85, 0.45], [0.75, 0.55], [0.05, -0.65]];
      x = centres[label][0] + gauss() * 0.22;
      y = centres[label][1] + gauss() * 0.22;
    } else if (kind === 'varying') {
      // One dense cluster, one sparse: no single eps serves both.
      label = i % 2;
      if (label === 0) { x = -0.75 + gauss() * 0.13; y = 0.25 + gauss() * 0.13; }
      else { x = 0.65 + gauss() * 0.42; y = -0.05 + gauss() * 0.42; }
    } else { // moons
      label = i % 2;
      const angle = rand() * Math.PI;
      if (label === 0) { x = Math.cos(angle) * 0.85 - 0.35; y = Math.sin(angle) * 0.85 - 0.3; }
      else { x = 0.5 - Math.cos(angle) * 0.85; y = 0.15 - Math.sin(angle) * 0.85; }
      x += gauss() * 0.04;
      y += gauss() * 0.04;
    }
    points.push([x, y]);
    truth.push(label);
  }
  for (let i = clustered; i < count; i += 1) {
    points.push([rand() * 3 - 1.5, rand() * 2.2 - 1.1]);
    truth.push(-1);
  }
  return { points, truth };
}

export function neighboursOf(points, eps) {
  return points.map(([x, y]) => {
    const out = [];
    points.forEach(([px, py], j) => {
      if (Math.hypot(px - x, py - y) <= eps) out.push(j);
    });
    return out;
  });
}

export function dbscan(points, eps, minPts) {
  const neighbours = neighboursOf(points, eps);
  const core = neighbours.map((list) => list.length >= minPts);
  const labels = Array(points.length).fill(-1);
  const depth = Array(points.length).fill(-1);
  let cluster = 0;
  for (let i = 0; i < points.length; i += 1) {
    if (labels[i] !== -1 || !core[i]) continue;
    // Breadth-first density-reachability expansion from this core point.
    const queue = [i];
    labels[i] = cluster;
    depth[i] = 0;
    while (queue.length) {
      const current = queue.shift();
      for (const j of neighbours[current]) {
        if (labels[j] !== -1) continue;
        labels[j] = cluster;
        depth[j] = depth[current] + 1;
        if (core[j]) queue.push(j);
      }
    }
    cluster += 1;
  }
  const roles = points.map((_, i) => (labels[i] === -1 ? 'noise' : core[i] ? 'core' : 'border'));
  return { labels, core, roles, depth, clusters: cluster, neighbours };
}

// Adjusted Rand index against ground truth, noise treated as its own class.
export function adjustedRand(truth, labels) {
  const n = truth.length;
  const contingency = new Map();
  const truthCounts = new Map();
  const labelCounts = new Map();
  for (let i = 0; i < n; i += 1) {
    const key = `${truth[i]}|${labels[i]}`;
    contingency.set(key, (contingency.get(key) ?? 0) + 1);
    truthCounts.set(truth[i], (truthCounts.get(truth[i]) ?? 0) + 1);
    labelCounts.set(labels[i], (labelCounts.get(labels[i]) ?? 0) + 1);
  }
  const pairs = (c) => (c * (c - 1)) / 2;
  const sumPairs = [...contingency.values()].reduce((s, c) => s + pairs(c), 0);
  const truthPairs = [...truthCounts.values()].reduce((s, c) => s + pairs(c), 0);
  const labelPairs = [...labelCounts.values()].reduce((s, c) => s + pairs(c), 0);
  const total = pairs(n);
  const expected = (truthPairs * labelPairs) / total;
  const max = (truthPairs + labelPairs) / 2;
  return max === expected ? 1 : (sumPairs - expected) / (max - expected);
}

// Distance to the k-th nearest neighbour (excluding self), sorted: the
// k-distance curve whose knee suggests eps for minPts = k + 1.
export function kDistances(points, k) {
  return points.map(([x, y], i) => {
    const distances = points
      .map(([px, py], j) => (j === i ? Infinity : Math.hypot(px - x, py - y)))
      .sort((a, b) => a - b);
    return distances[k - 1];
  }).sort((a, b) => a - b);
}

export function buildDbscanLab({ dataset = 'moons', eps = 0.22, minPts = 6, noiseShare = 0.04, seed = 5 } = {}) {
  const { points, truth } = makeDataset(dataset, { seed, noiseShare });
  const result = dbscan(points, eps, minPts);
  const counts = { core: 0, border: 0, noise: 0 };
  result.roles.forEach((role) => { counts[role] += 1; });
  const kdist = kDistances(points, Math.max(1, minPts - 1));
  return {
    points,
    truth,
    ...result,
    counts,
    noiseFraction: counts.noise / points.length,
    ari: adjustedRand(truth, result.labels),
    kDistanceMedian: kdist[Math.floor(kdist.length / 2)],
    kDistance90: kdist[Math.floor(kdist.length * 0.9)],
  };
}
