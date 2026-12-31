// Spectral clustering on planted 2-D toys with known labels: moons, rings
// and blobs. Everything is computed for real: RBF / kNN affinity graph,
// graph Laplacian (unnormalized D-W or symmetric normalized
// I - D^-1/2 W D^-1/2 with Ng-Jordan-Weiss row normalisation), smallest
// eigenvectors by a cyclic Jacobi eigensolver, then k-means in the
// embedding. k-means and DBSCAN baselines run on the same points and all
// three are scored by adjusted Rand index against the planted truth.
// Seeded throughout; no trained model, no invented numbers.

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand) {
  let u = 0; let v = 0;
  while (!u) u = rand();
  while (!v) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const DATASETS = {
  moons: { label: 'Two moons', trueK: 2, dbscanEps: 0.3 },
  rings: { label: 'Two rings', trueK: 2, dbscanEps: 0.3 },
  blobs: { label: 'Three blobs', trueK: 3, dbscanEps: 0.4 },
};

export function makeDataset(kind = 'moons', seed = 7) {
  const rand = createRandom(seed);
  const points = [];
  const labels = [];
  if (kind === 'rings') {
    for (let i = 0; i < 80; i += 1) {
      const t = 2 * Math.PI * rand();
      const r = 0.45 + gauss(rand) * 0.07;
      points.push([r * Math.cos(t), r * Math.sin(t)]); labels.push(0);
    }
    for (let i = 0; i < 80; i += 1) {
      const t = 2 * Math.PI * rand();
      const r = 1.15 + gauss(rand) * 0.07;
      points.push([r * Math.cos(t), r * Math.sin(t)]); labels.push(1);
    }
  } else if (kind === 'blobs') {
    const centres = [[-1, -0.6], [1, -0.6], [0, 0.9]];
    centres.forEach((c, ci) => {
      for (let i = 0; i < 55; i += 1) {
        points.push([c[0] + gauss(rand) * 0.32, c[1] + gauss(rand) * 0.32]);
        labels.push(ci);
      }
    });
  } else {
    for (let i = 0; i < 80; i += 1) {
      const t = Math.PI * rand();
      points.push([Math.cos(t) + gauss(rand) * 0.06, Math.sin(t) + gauss(rand) * 0.06]);
      labels.push(0);
    }
    for (let i = 0; i < 80; i += 1) {
      const t = Math.PI * rand();
      points.push([1 - Math.cos(t) + gauss(rand) * 0.06, 0.5 - Math.sin(t) + gauss(rand) * 0.06]);
      labels.push(1);
    }
  }
  return { points, labels, trueK: DATASETS[kind].trueK };
}

const dist2 = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);

// RBF affinity, zero diagonal. knn > 0 keeps only union-symmetrised
// k-nearest-neighbour edges (weights still RBF in sigma).
export function affinity(points, { sigma = 0.15, knn = 0 } = {}) {
  const n = points.length;
  const W = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const w = Math.exp(-dist2(points[i], points[j]) / (2 * sigma * sigma));
      W[i][j] = w; W[j][i] = w;
    }
  }
  if (knn > 0) {
    const keep = Array.from({ length: n }, () => new Set());
    for (let i = 0; i < n; i += 1) {
      const order = points
        .map((p, j) => [dist2(points[i], p), j])
        .filter(([, j]) => j !== i)
        .sort((a, b) => a[0] - b[0])
        .slice(0, knn);
      order.forEach(([, j]) => { keep[i].add(j); keep[j].add(i); });
    }
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) if (!keep[i].has(j)) W[i][j] = 0;
    }
  }
  return W;
}

export function degrees(W) {
  return W.map((row) => row.reduce((s, v) => s + v, 0));
}

// normalized: L_sym = I - D^-1/2 W D^-1/2 (isolated vertices get a zero
// row, so they still contribute a zero eigenvalue). Otherwise L = D - W.
export function laplacian(W, { normalized = true } = {}) {
  const n = W.length;
  const deg = degrees(W);
  const L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (normalized) {
        const s = deg[i] > 0 && deg[j] > 0 ? 1 / Math.sqrt(deg[i] * deg[j]) : 0;
        L[i][j] = (i === j && deg[i] > 0 ? 1 : 0) - W[i][j] * s;
      } else {
        L[i][j] = (i === j ? deg[i] : 0) - W[i][j];
      }
    }
  }
  return L;
}

// Cyclic Jacobi eigensolver for a symmetric matrix (flat Float64Array
// working copy). Returns eigenvalues ascending and eigenvectors as
// vectors[m][i] (m-th eigenvector, i-th component), orthonormal.
export function jacobiEigen(matrix) {
  const n = matrix.length;
  const A = new Float64Array(n * n);
  matrix.forEach((row, i) => row.forEach((v, j) => { A[i * n + j] = v; }));
  const V = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) V[i * n + i] = 1;
  for (let sweep = 0; sweep < 80; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) off += A[p * n + q] ** 2;
    }
    if (off < 1e-26) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const apq = A[p * n + q];
        if (Math.abs(apq) < 1e-15) continue;
        const theta = (A[q * n + q] - A[p * n + p]) / (2 * apq);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k += 1) {
          const akp = A[k * n + p]; const akq = A[k * n + q];
          A[k * n + p] = c * akp - s * akq;
          A[k * n + q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const apk = A[p * n + k]; const aqk = A[q * n + k];
          A[p * n + k] = c * apk - s * aqk;
          A[q * n + k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k += 1) {
          const vkp = V[k * n + p]; const vkq = V[k * n + q];
          V[k * n + p] = c * vkp - s * vkq;
          V[k * n + q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = [...Array(n).keys()].sort((a, b) => A[a * n + a] - A[b * n + b]);
  return {
    values: order.map((i) => A[i * n + i]),
    vectors: order.map((i) => Array.from({ length: n }, (_, k) => V[k * n + i])),
  };
}

export function countComponents(W, threshold = 1e-6) {
  const n = W.length;
  const seen = new Array(n).fill(false);
  let components = 0;
  for (let i = 0; i < n; i += 1) {
    if (seen[i]) continue;
    components += 1;
    const stack = [i];
    seen[i] = true;
    while (stack.length) {
      const u = stack.pop();
      for (let j = 0; j < n; j += 1) {
        if (!seen[j] && W[u][j] > threshold) { seen[j] = true; stack.push(j); }
      }
    }
  }
  return components;
}

// Seeded k-means++ with restarts, best inertia wins. Works in any dim.
export function kmeans(points, k, { seed = 3, restarts = 12 } = {}) {
  const rand = createRandom(seed);
  let best = null;
  for (let r = 0; r < restarts; r += 1) {
    const centres = [points[Math.floor(rand() * points.length)].slice()];
    while (centres.length < k) {
      const ds = points.map((p) => Math.min(...centres.map((c) => dist2(p, c))));
      const total = ds.reduce((s, v) => s + v, 0);
      let x = rand() * total;
      let idx = 0;
      while (idx < ds.length - 1 && x > ds[idx]) { x -= ds[idx]; idx += 1; }
      centres.push(points[idx].slice());
    }
    let labels = new Array(points.length).fill(-1);
    for (let iter = 0; iter < 100; iter += 1) {
      let changed = false;
      points.forEach((p, i) => {
        let bi = 0; let bd = Infinity;
        centres.forEach((c, ci) => {
          const d = dist2(p, c);
          if (d < bd) { bd = d; bi = ci; }
        });
        if (labels[i] !== bi) { labels[i] = bi; changed = true; }
      });
      for (let ci = 0; ci < k; ci += 1) {
        const members = points.filter((_, i) => labels[i] === ci);
        if (members.length) {
          centres[ci] = centres[ci].map(
            (_, d) => members.reduce((s, p) => s + p[d], 0) / members.length,
          );
        }
      }
      if (!changed) break;
    }
    const inertia = points.reduce((s, p, i) => s + dist2(p, centres[labels[i]]), 0);
    if (!best || inertia < best.inertia) best = { labels, centres, inertia };
  }
  return best;
}

export function dbscan(points, eps, minPts = 4) {
  const n = points.length;
  const labels = new Array(n).fill(-2);
  const neighbours = (i) => points
    .map((p, j) => j)
    .filter((j) => dist2(points[i], points[j]) <= eps * eps);
  let cluster = 0;
  for (let i = 0; i < n; i += 1) {
    if (labels[i] !== -2) continue;
    const nb = neighbours(i);
    if (nb.length < minPts) { labels[i] = -1; continue; }
    labels[i] = cluster;
    const queue = [...nb];
    while (queue.length) {
      const j = queue.pop();
      if (labels[j] === -1) labels[j] = cluster;
      if (labels[j] !== -2) continue;
      labels[j] = cluster;
      const nj = neighbours(j);
      if (nj.length >= minPts) queue.push(...nj);
    }
    cluster += 1;
  }
  return labels;
}

// Adjusted Rand index; -1 (DBSCAN noise) counts as one extra label.
export function adjustedRandIndex(a, b) {
  const n = a.length;
  const cont = new Map(); const ca = new Map(); const cb = new Map();
  for (let i = 0; i < n; i += 1) {
    const key = `${a[i]},${b[i]}`;
    cont.set(key, (cont.get(key) || 0) + 1);
    ca.set(a[i], (ca.get(a[i]) || 0) + 1);
    cb.set(b[i], (cb.get(b[i]) || 0) + 1);
  }
  const c2 = (x) => (x * (x - 1)) / 2;
  const sum = [...cont.values()].reduce((s, v) => s + c2(v), 0);
  const sa = [...ca.values()].reduce((s, v) => s + c2(v), 0);
  const sb = [...cb.values()].reduce((s, v) => s + c2(v), 0);
  const expected = (sa * sb) / c2(n);
  const max = (sa + sb) / 2;
  return max === expected ? 1 : (sum - expected) / (max - expected);
}

// Eigengap heuristic. Absolute gaps lambda_{k+1} - lambda_k grow along
// the spectrum here (later modes are simply larger), so the lesson uses
// the relative eigengap lambda_{k+1} / max(lambda_k, eps) for k >= 2 and
// reports both. Still a heuristic: at large sigma it collapses to k = 2
// or worse while the clustering itself is already wrong.
export function eigengap(values, maxK = 6) {
  const gaps = [];
  for (let k = 1; k <= maxK; k += 1) {
    gaps.push({
      k,
      gap: values[k] - values[k - 1],
      ratio: values[k] / Math.max(values[k - 1], 1e-12),
    });
  }
  const candidates = gaps.filter((g) => g.k >= 2);
  const suggested = candidates.reduce((best, g) => (g.ratio > best.ratio ? g : best), candidates[0]);
  return { gaps, suggestedK: suggested.k, suggestedGap: suggested.gap, suggestedRatio: suggested.ratio };
}

export function spectralCluster(points, {
  k = 2, sigma = 0.15, knn = 0, normalized = true, seed = 3,
} = {}) {
  const W = affinity(points, { sigma, knn });
  const L = laplacian(W, { normalized });
  const { values, vectors } = jacobiEigen(L);
  let embedding = points.map((_, i) => vectors.slice(0, k).map((v) => v[i]));
  if (normalized) {
    // Ng-Jordan-Weiss: project each row onto the unit sphere.
    embedding = embedding.map((row) => {
      const norm = Math.hypot(...row);
      return norm > 0 ? row.map((v) => v / norm) : row;
    });
  }
  const km = kmeans(embedding, k, { seed });
  return {
    labels: km.labels,
    embedding,
    values,
    vectors,
    components: countComponents(W),
    zeroMultiplicity: values.filter((v) => Math.abs(v) < 1e-8).length,
    eigengap: eigengap(values),
    W,
  };
}

export const SIGMA_SWEEP = [0.04, 0.08, 0.12, 0.15, 0.2, 0.3, 0.5, 1, 2];
export const KNN_SWEEP = [2, 3, 5, 8, 15];

// Full lab for one dataset at the chosen settings, plus the sweeps the
// readouts quote. Sweeps depend only on the dataset, so the page memoises
// them separately from the slider-driven main run.
export function buildSpectralLab({
  dataset = 'moons', sigma = 0.15, k = null, knn = 0, normalized = true, seed = 7,
} = {}) {
  const { points, labels, trueK } = makeDataset(dataset, seed);
  const useK = k ?? trueK;
  const main = spectralCluster(points, { k: useK, sigma, knn, normalized });
  const rawKmeans = kmeans(points, useK, { seed: 3 });
  const eps = DATASETS[dataset].dbscanEps;
  const dbLabels = dbscan(points, eps, 4);
  return {
    points,
    labels,
    trueK,
    k: useK,
    main: { ...main, ari: adjustedRandIndex(labels, main.labels) },
    kmeans: { labels: rawKmeans.labels, ari: adjustedRandIndex(labels, rawKmeans.labels) },
    dbscan: {
      labels: dbLabels,
      eps,
      ari: adjustedRandIndex(labels, dbLabels),
      clusters: new Set(dbLabels.filter((v) => v >= 0)).size,
      noise: dbLabels.filter((v) => v < 0).length,
    },
  };
}

export function sigmaSweep(dataset = 'moons', seed = 7) {
  const { points, labels, trueK } = makeDataset(dataset, seed);
  return SIGMA_SWEEP.map((sigma) => {
    const run = spectralCluster(points, { k: trueK, sigma });
    return {
      sigma,
      ari: adjustedRandIndex(labels, run.labels),
      components: run.components,
      suggestedK: run.eigengap.suggestedK,
    };
  });
}

export function knnSweep(dataset = 'moons', seed = 7) {
  const { points, labels, trueK } = makeDataset(dataset, seed);
  return KNN_SWEEP.map((knn) => {
    const run = spectralCluster(points, { k: trueK, sigma: 0.35, knn });
    return {
      knn,
      ari: adjustedRandIndex(labels, run.labels),
      components: run.components,
    };
  });
}

export function normalizedComparison(dataset = 'moons', sigma = 0.15, seed = 7) {
  const { points, labels, trueK } = makeDataset(dataset, seed);
  const norm = spectralCluster(points, { k: trueK, sigma, normalized: true });
  const unnorm = spectralCluster(points, { k: trueK, sigma, normalized: false });
  return {
    normalizedAri: adjustedRandIndex(labels, norm.labels),
    unnormalizedAri: adjustedRandIndex(labels, unnorm.labels),
    normalizedValues: norm.values.slice(0, 6),
    unnormalizedValues: unnorm.values.slice(0, 6),
  };
}
