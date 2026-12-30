// Exact t-SNE and a disclosed UMAP-style embedding on planted data.
//
// t-SNE is the real algorithm: per-point Gaussian affinities whose bandwidth
// sigma_i is calibrated by binary search so the Shannon entropy of each
// conditional distribution equals log(perplexity), symmetrised joint P,
// Student-t low-dimensional Q, KL gradient, early exaggeration and momentum.
// UMAP-style is a simplification, disclosed wherever it is shown: the fuzzy
// kNN graph uses UMAP's rho/sigma local scaling, but the cross-entropy is
// optimised with the exact all-pairs gradient (no negative sampling, no SGD
// sampling schedule), which is only feasible because n is small.
// Ground truth is planted: cluster labels, sizes, densities and centroid
// distances are known, and the noise set is a single Gaussian by construction.

export const TSNE_DIM = 10;
export const TSNE_DEFAULT_PERPLEXITY = 15;
export const TSNE_DEFAULT_ITERATIONS = 500;
// Planted clusters: unequal sizes and densities, unequal centroid gaps.
export const CLUSTER_SPECS = [
  { size: 50, sd: 0.35, centre: [0, 0] },
  { size: 40, sd: 1.0, centre: [6, 0] },
  { size: 35, sd: 0.5, centre: [6, 10] },
  { size: 25, sd: 0.7, centre: [-8, 8] },
];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function gauss(rand) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

export function makeDataset(name = 'clusters', seed = 7) {
  const rand = rng(seed * 7919 + 13);
  const points = [];
  const labels = [];
  if (name === 'clusters') {
    CLUSTER_SPECS.forEach((spec, label) => {
      for (let i = 0; i < spec.size; i += 1) {
        const p = Array.from({ length: TSNE_DIM }, () => spec.sd * gauss(rand));
        p[0] += spec.centre[0];
        p[1] += spec.centre[1];
        points.push(p);
        labels.push(label);
      }
    });
  } else if (name === 'moons') {
    // Two moons in 2-D, lifted into 10-D by a fixed mixing so distances are
    // genuinely high-dimensional; small isotropic noise on top.
    const mix = Array.from({ length: TSNE_DIM }, (_, d) => [
      Math.cos(d * 1.7) * (d === 0 ? 1 : 0.55),
      Math.sin(d * 2.3) * (d === 1 ? 1 : 0.55),
    ]);
    for (let i = 0; i < 150; i += 1) {
      const label = i < 75 ? 0 : 1;
      const t = Math.PI * rand();
      const base = label === 0
        ? [3 * Math.cos(t), 3 * Math.sin(t)]
        : [3 - 3 * Math.cos(t), 1.2 - 3 * Math.sin(t)];
      const p = mix.map(([a, b]) => a * base[0] + b * base[1] + 0.12 * gauss(rand));
      points.push(p);
      labels.push(label);
    }
  } else if (name === 'noise') {
    for (let i = 0; i < 150; i += 1) {
      points.push(Array.from({ length: TSNE_DIM }, () => gauss(rand)));
      labels.push(0);
    }
  } else {
    throw new Error(`unknown dataset: ${name}`);
  }
  return { name, points, labels, n: points.length };
}

export function pairwiseSqDistances(points) {
  const n = points.length;
  const d2 = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      let s = 0;
      for (let d = 0; d < points[i].length; d += 1) {
        const diff = points[i][d] - points[j][d];
        s += diff * diff;
      }
      d2[i][j] = s;
      d2[j][i] = s;
    }
  }
  return d2;
}

// Conditional affinities p(j|i) with entropy calibrated to log(perplexity).
// Binary search on beta = 1 / (2 sigma^2): entropy falls as beta grows.
export function conditionalAffinities(d2, perplexity) {
  const n = d2.length;
  if (!(perplexity > 1 && perplexity < n)) throw new Error('perplexity must be in (1, n)');
  const target = Math.log(perplexity);
  const rows = [];
  const sigmas = [];
  const entropies = [];
  for (let i = 0; i < n; i += 1) {
    let beta = 1;
    let lo = -Infinity;
    let hi = Infinity;
    let row = null;
    let entropy = 0;
    for (let iter = 0; iter < 80; iter += 1) {
      row = new Float64Array(n);
      let sum = 0;
      for (let j = 0; j < n; j += 1) {
        if (j === i) continue;
        row[j] = Math.exp(-beta * d2[i][j]);
        sum += row[j];
      }
      let weighted = 0;
      for (let j = 0; j < n; j += 1) {
        row[j] /= sum;
        if (row[j] > 0) weighted += row[j] * d2[i][j];
      }
      // H = log(sum exp(-beta d2)) + beta * E[d2] under the row.
      entropy = Math.log(sum) + beta * weighted;
      const diff = entropy - target;
      if (Math.abs(diff) < 1e-7) break;
      if (diff > 0) {
        lo = beta;
        beta = hi === Infinity ? beta * 2 : (beta + hi) / 2;
      } else {
        hi = beta;
        beta = lo === -Infinity ? beta / 2 : (beta + lo) / 2;
      }
    }
    rows.push(row);
    sigmas.push(Math.sqrt(1 / (2 * beta)));
    entropies.push(entropy);
  }
  return { rows, sigmas, entropies };
}

export function symmetriseAffinities(rows) {
  const n = rows.length;
  const P = Array.from({ length: n }, () => new Float64Array(n));
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      P[i][j] = Math.max((rows[i][j] + rows[j][i]) / (2 * n), 1e-12);
      total += P[i][j];
    }
  }
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) P[i][j] /= total;
  return P;
}

// KL(P || Q) and its gradient. kernel 't' is t-SNE's Student-t Q;
// kernel 'gaussian' is the original SNE choice, kept to price crowding.
export function tsneObjectiveGradient(Y, P, kernel = 't', exaggerationFactor = 1, computeLoss = true) {
  const n = Y.length;
  const w = new Float64Array(n * n);
  let z = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const dx = Y[i][0] - Y[j][0];
      const dy = Y[i][1] - Y[j][1];
      const r = dx * dx + dy * dy;
      const wij = kernel === 't' ? 1 / (1 + r) : Math.exp(-r);
      w[i * n + j] = wij;
      w[j * n + i] = wij;
      z += 2 * wij;
    }
  }
  let kl = 0;
  const grad = Array.from({ length: n }, () => [0, 0]);
  for (let i = 0; i < n; i += 1) {
    let gx = 0;
    let gy = 0;
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const wij = w[i * n + j];
      const q = wij / z;
      const pij = P[i][j];
      if (computeLoss && pij > 0) kl += pij * Math.log(pij / q);
      const coeff = kernel === 't'
        ? 4 * (exaggerationFactor * pij - q) * wij
        : 4 * (exaggerationFactor * pij - q);
      gx += coeff * (Y[i][0] - Y[j][0]);
      gy += coeff * (Y[i][1] - Y[j][1]);
    }
    grad[i][0] = gx;
    grad[i][1] = gy;
  }
  return { loss: kl, grad };
}

// PCA initialisation: power iteration on the covariance, deterministic sign.
export function pcaProjection(points) {
  const n = points.length;
  const dim = points[0].length;
  const mean = Array.from({ length: dim }, (_, d) => points.reduce((a, p) => a + p[d], 0) / n);
  const centred = points.map((p) => p.map((v, d) => v - mean[d]));
  const cov = Array.from({ length: dim }, (_, a) => Array.from({ length: dim }, (_, b) => (
    centred.reduce((s, p) => s + p[a] * p[b], 0) / n
  )));
  const topVector = (matrix, seedVec) => {
    let v = [...seedVec];
    for (let iter = 0; iter < 200; iter += 1) {
      const next = matrix.map((row) => row.reduce((s, c, d) => s + c * v[d], 0));
      const norm = Math.hypot(...next) || 1;
      v = next.map((x) => x / norm);
    }
    const pivot = v.indexOf(v.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0));
    return v[pivot] < 0 ? v.map((x) => -x) : v;
  };
  const v1 = topVector(cov, Array.from({ length: dim }, (_, d) => 1 / (d + 1)));
  const lambda1 = v1.reduce((s, _, a) => s + v1[a] * cov[a].reduce((t, c, b) => t + c * v1[b], 0), 0);
  const deflated = cov.map((row, a) => row.map((c, b) => c - lambda1 * v1[a] * v1[b]));
  const v2 = topVector(deflated, Array.from({ length: dim }, (_, d) => (d % 2 ? -1 : 1) / (d + 1)));
  return centred.map((p) => [
    p.reduce((s, v, d) => s + v * v1[d], 0),
    p.reduce((s, v, d) => s + v * v2[d], 0),
  ]);
}

function initialEmbedding(points, init, seed) {
  if (init === 'pca') {
    const proj = pcaProjection(points);
    const sd = Math.sqrt(proj.flat().reduce((a, v) => a + v * v, 0) / proj.flat().length) || 1;
    // Scale to a small start, as implementations do, so exaggeration shapes it.
    return proj.map(([x, y]) => [x / sd * 0.1, y / sd * 0.1]);
  }
  if (init === 'random') {
    const rand = rng(seed * 104729 + 7);
    return points.map(() => [0.1 * gauss(rand), 0.1 * gauss(rand)]);
  }
  throw new Error(`unknown init: ${init}`);
}

export function runTsne({
  points, perplexity = TSNE_DEFAULT_PERPLEXITY, iterations = TSNE_DEFAULT_ITERATIONS,
  seed = 7, init = 'pca', kernel = 't', exaggeration = 4, exaggerationIters = 100, learningRate = null,
} = {}) {
  const d2 = pairwiseSqDistances(points);
  const { rows, sigmas, entropies } = conditionalAffinities(d2, perplexity);
  const P = symmetriseAffinities(rows);
  const n = points.length;
  const initY = initialEmbedding(points, init, seed);
  const Y = new Float64Array(n * 2);
  initY.forEach((p, i) => { Y[i * 2] = p[0]; Y[i * 2 + 1] = p[1]; });
  const Pf = new Float64Array(n * n);
  P.forEach((row, i) => Pf.set(row, i * n));
  const w = new Float64Array(n * n);
  const grad = new Float64Array(n * 2);
  const velocity = new Float64Array(n * 2);
  const eta = learningRate ?? Math.max(n / 12, 50) * 4;
  const toPairs = () => Array.from({ length: n }, (_, i) => [Y[i * 2], Y[i * 2 + 1]]);
  const snapshots = [{ iteration: 0, Y: toPairs() }];
  for (let iter = 1; iter <= iterations; iter += 1) {
    let z = 0;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const dx = Y[i * 2] - Y[j * 2];
        const dy = Y[i * 2 + 1] - Y[j * 2 + 1];
        const r = dx * dx + dy * dy;
        const wij = kernel === 't' ? 1 / (1 + r) : Math.exp(-r);
        w[i * n + j] = wij;
        w[j * n + i] = wij;
        z += 2 * wij;
      }
    }
    const factor = iter <= exaggerationIters ? exaggeration : 1;
    grad.fill(0);
    for (let i = 0; i < n; i += 1) {
      let gx = 0;
      let gy = 0;
      const xi = Y[i * 2];
      const yi = Y[i * 2 + 1];
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        const wij = w[i * n + j];
        const coeff = kernel === 't'
          ? 4 * (factor * Pf[i * n + j] - wij / z) * wij
          : 4 * (factor * Pf[i * n + j] - wij / z);
        gx += coeff * (xi - Y[j * 2]);
        gy += coeff * (yi - Y[j * 2 + 1]);
      }
      grad[i * 2] = gx;
      grad[i * 2 + 1] = gy;
    }
    const momentum = iter <= exaggerationIters ? 0.5 : 0.8;
    for (let i = 0; i < n * 2; i += 1) {
      velocity[i] = momentum * velocity[i] - eta * grad[i];
      Y[i] += velocity[i];
    }
    if (iter % 25 === 0 || iter === iterations) {
      snapshots.push({ iteration: iter, Y: toPairs() });
    }
  }
  const pairs = toPairs();
  const loss = tsneObjectiveGradient(pairs, P, kernel).loss;
  return { Y: pairs, initY, snapshots, loss, P, sigmas, entropies, method: 'tsne', perplexity, iterations };
}

// --- UMAP-style -------------------------------------------------------------
// Fuzzy kNN graph with UMAP's local scaling: rho_i is the distance to the
// nearest neighbour, sigma_i solves sum exp(-max(0, d - rho)/sigma) = log2(k).
export function umapGraph(d2, nNeighbors) {
  const n = d2.length;
  const k = Math.max(2, Math.min(n - 1, Math.round(nNeighbors)));
  const directed = Array.from({ length: n }, () => new Float64Array(n));
  const rho = [];
  const sigma = [];
  for (let i = 0; i < n; i += 1) {
    const order = Array.from({ length: n }, (_, j) => j)
      .filter((j) => j !== i)
      .sort((a, b) => d2[i][a] - d2[i][b]);
    const neighbours = order.slice(0, k);
    const dists = neighbours.map((j) => Math.sqrt(d2[i][j]));
    const rhoI = dists.find((d) => d > 0) ?? 0;
    let lo = 1e-10;
    let hi = 1e4;
    let sigmaI = 1;
    for (let iter = 0; iter < 80; iter += 1) {
      sigmaI = (lo + hi) / 2;
      const sum = dists.reduce((s, d) => s + Math.exp(-Math.max(0, d - rhoI) / sigmaI), 0);
      if (Math.abs(sum - Math.log2(k)) < 1e-6) break;
      if (sum > Math.log2(k)) hi = sigmaI;
      else lo = sigmaI;
    }
    rho.push(rhoI);
    sigma.push(sigmaI);
    neighbours.forEach((j, idx) => {
      directed[i][j] = Math.exp(-Math.max(0, dists[idx] - rhoI) / sigmaI);
    });
  }
  // Fuzzy union symmetrisation.
  const W = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      W[i][j] = directed[i][j] + directed[j][i] - directed[i][j] * directed[j][i];
    }
  }
  return { W, rho, sigma, k };
}

// Low-dimensional similarity q = 1 / (1 + a * r^b), r = squared distance,
// a and b the standard fit for min_dist 0.1, spread 1.
export const UMAP_A = 1.577;
export const UMAP_B = 0.895;

export function umapObjectiveGradient(Y, W, computeLoss = true) {
  const n = Y.length;
  let ce = 0;
  const grad = Array.from({ length: n }, () => [0, 0]);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const dx = Y[i][0] - Y[j][0];
      const dy = Y[i][1] - Y[j][1];
      const r = Math.max(dx * dx + dy * dy, 1e-8);
      const q = 1 / (1 + UMAP_A * r ** UMAP_B);
      const wij = W[i][j];
      if (computeLoss) {
        ce += wij * Math.log(Math.max(wij, 1e-12) / q)
          + (1 - wij) * Math.log(Math.max(1 - wij, 1e-12) / (1 - q));
      }
      // dCE/dy_i = coeff * (y_i - y_j); attractive when w is large.
      let coeff = 2 * UMAP_B * q * (UMAP_A * wij * r ** (UMAP_B - 1) - (1 - wij) / r);
      coeff = Math.max(-50, Math.min(50, coeff));
      grad[i][0] += coeff * dx;
      grad[i][1] += coeff * dy;
      grad[j][0] -= coeff * dx;
      grad[j][1] -= coeff * dy;
    }
  }
  return { loss: ce, grad };
}

export function runUmap({
  points, perplexity = TSNE_DEFAULT_PERPLEXITY, iterations = TSNE_DEFAULT_ITERATIONS,
  seed = 7, init = 'pca',
} = {}) {
  const d2 = pairwiseSqDistances(points);
  // The shared control is perplexity; UMAP reads it as n_neighbors (disclosed).
  const { W, rho, sigma, k } = umapGraph(d2, perplexity);
  const n = points.length;
  const initY = initialEmbedding(points, init, seed).map(([x, y]) => [x * 10, y * 10]);
  const Y = new Float64Array(n * 2);
  initY.forEach((p, i) => { Y[i * 2] = p[0]; Y[i * 2 + 1] = p[1]; });
  const Wf = new Float64Array(n * n);
  W.forEach((row, i) => Wf.set(row, i * n));
  const grad = new Float64Array(n * 2);
  // Exact all-pairs gradient with Adam; real UMAP uses SGD + negative sampling.
  const m = new Float64Array(n * 2);
  const v = new Float64Array(n * 2);
  const toPairs = () => Array.from({ length: n }, (_, i) => [Y[i * 2], Y[i * 2 + 1]]);
  const snapshots = [{ iteration: 0, Y: toPairs() }];
  for (let iter = 1; iter <= iterations; iter += 1) {
    grad.fill(0);
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const dx = Y[i * 2] - Y[j * 2];
        const dy = Y[i * 2 + 1] - Y[j * 2 + 1];
        const r = Math.max(dx * dx + dy * dy, 1e-8);
        const q = 1 / (1 + UMAP_A * r ** UMAP_B);
        const wij = Wf[i * n + j];
        let coeff = 2 * UMAP_B * q * (UMAP_A * wij * r ** (UMAP_B - 1) - (1 - wij) / r);
        coeff = Math.max(-50, Math.min(50, coeff));
        grad[i * 2] += coeff * dx;
        grad[i * 2 + 1] += coeff * dy;
        grad[j * 2] -= coeff * dx;
        grad[j * 2 + 1] -= coeff * dy;
      }
    }
    const lr = 0.15 * (1 - iter / (iterations + 1)) + 0.01;
    const bc1 = 1 - 0.9 ** iter;
    const bc2 = 1 - 0.999 ** iter;
    for (let i = 0; i < n * 2; i += 1) {
      m[i] = 0.9 * m[i] + 0.1 * grad[i];
      v[i] = 0.999 * v[i] + 0.001 * grad[i] ** 2;
      Y[i] -= lr * (m[i] / bc1) / (Math.sqrt(v[i] / bc2) + 1e-8);
    }
    if (iter % 25 === 0 || iter === iterations) {
      snapshots.push({ iteration: iter, Y: toPairs() });
    }
  }
  const pairs = toPairs();
  const loss = umapObjectiveGradient(pairs, W).loss;
  return { Y: pairs, initY, snapshots, loss, W, rho, sigma, nNeighbors: k, method: 'umap', perplexity, iterations };
}

// --- Metrics against planted truth ------------------------------------------
function neighbourRanks(d2) {
  const n = d2.length;
  return Array.from({ length: n }, (_, i) => {
    const order = Array.from({ length: n }, (_, j) => j)
      .filter((j) => j !== i)
      .sort((a, b) => d2[i][a] - d2[i][b]);
    const rank = new Array(n).fill(0);
    order.forEach((j, idx) => { rank[j] = idx + 1; });
    return { order, rank };
  });
}

// Trustworthiness: penalises embedding neighbours that were far in the
// original space, weighted by their original rank. Continuity swaps roles.
export function trustworthiness(points, Y, k = 5) {
  const n = points.length;
  const orig = neighbourRanks(pairwiseSqDistances(points));
  const emb = neighbourRanks(pairwiseSqDistances(Y));
  let penalty = 0;
  for (let i = 0; i < n; i += 1) {
    const origK = new Set(orig[i].order.slice(0, k));
    for (const j of emb[i].order.slice(0, k)) {
      if (!origK.has(j)) penalty += orig[i].rank[j] - k;
    }
  }
  return 1 - (2 / (n * k * (2 * n - 3 * k - 1))) * penalty;
}
export function continuity(points, Y, k = 5) {
  return trustworthiness(Y, points, k);
}

export function labelPurity(labels, Y, k = 5) {
  const emb = neighbourRanks(pairwiseSqDistances(Y));
  let same = 0;
  let total = 0;
  labels.forEach((label, i) => {
    for (const j of emb[i].order.slice(0, k)) {
      total += 1;
      if (labels[j] === label) same += 1;
    }
  });
  return same / total;
}

export function silhouette(labels, Y) {
  const d2 = pairwiseSqDistances(Y);
  const groups = [...new Set(labels)];
  if (groups.length < 2) return 0;
  const members = groups.map((g) => labels.map((l, i) => (l === g ? i : -1)).filter((i) => i >= 0));
  let sum = 0;
  labels.forEach((label, i) => {
    const own = members[groups.indexOf(label)].filter((j) => j !== i);
    const a = own.reduce((s, j) => s + Math.sqrt(d2[i][j]), 0) / own.length;
    const b = Math.min(...members
      .filter((_, gi) => groups[gi] !== label)
      .map((mem) => mem.reduce((s, j) => s + Math.sqrt(d2[i][j]), 0) / mem.length));
    sum += (b - a) / Math.max(a, b);
  });
  return sum / labels.length;
}

export function clusterStats(labels, Y) {
  const groups = [...new Set(labels)].sort((a, b) => a - b);
  return groups.map((g) => {
    const idx = labels.map((l, i) => (l === g ? i : -1)).filter((i) => i >= 0);
    const centre = [0, 1].map((d) => idx.reduce((s, i) => s + Y[i][d], 0) / idx.length);
    const rmsRadius = Math.sqrt(idx.reduce((s, i) => (
      s + (Y[i][0] - centre[0]) ** 2 + (Y[i][1] - centre[1]) ** 2
    ), 0) / idx.length);
    return { label: g, size: idx.length, centre, rmsRadius };
  });
}

export function pearson(xs, ys) {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
  const den = Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0)
    * ys.reduce((s, y) => s + (y - my) ** 2, 0));
  return den === 0 ? 0 : num / den;
}

// Correlation between true centroid gaps and embedding centroid gaps.
export function interClusterGapCorrelation(labels, Y) {
  const stats = clusterStats(labels, Y);
  const trueGaps = [];
  const embGaps = [];
  for (let a = 0; a < stats.length; a += 1) {
    for (let b = a + 1; b < stats.length; b += 1) {
      const ca = CLUSTER_SPECS[stats[a].label].centre;
      const cb = CLUSTER_SPECS[stats[b].label].centre;
      trueGaps.push(Math.hypot(ca[0] - cb[0], ca[1] - cb[1]));
      embGaps.push(Math.hypot(
        stats[a].centre[0] - stats[b].centre[0],
        stats[a].centre[1] - stats[b].centre[1],
      ));
    }
  }
  return { correlation: pearson(trueGaps, embGaps), trueGaps, embGaps };
}

// Coefficient of variation of distance to the k-th neighbour: clumpy
// embeddings have a few very tight neighbourhoods and some sparse ones.
export function densityCv(Y, k = 5) {
  const emb = neighbourRanks(pairwiseSqDistances(Y));
  const d2 = pairwiseSqDistances(Y);
  const dists = Y.map((_, i) => Math.sqrt(d2[i][emb[i].order[k - 1]]));
  const mean = dists.reduce((a, b) => a + b, 0) / dists.length;
  const sd = Math.sqrt(dists.reduce((s, d) => s + (d - mean) ** 2, 0) / dists.length);
  return { cv: sd / mean, mean, min: Math.min(...dists), median: [...dists].sort((a, b) => a - b)[Math.floor(dists.length / 2)] };
}

// RMS displacement after optimal similarity alignment (centre, scale,
// rotation/reflection), relative to RMS radius. 0 means same picture.
export function procrustesDisplacement(A, B) {
  const align = (Y) => {
    const centre = [0, 1].map((d) => Y.reduce((s, p) => s + p[d], 0) / Y.length);
    const centred = Y.map((p) => [p[0] - centre[0], p[1] - centre[1]]);
    const rms = Math.sqrt(centred.reduce((s, p) => s + p[0] ** 2 + p[1] ** 2, 0) / Y.length) || 1;
    return centred.map((p) => [p[0] / rms, p[1] / rms]);
  };
  const X = align(A);
  const Y = align(B);
  // M = X^T Y (2x2); optimal orthogonal factor via SVD of a 2x2 matrix.
  const m00 = X.reduce((s, p, i) => s + p[0] * Y[i][0], 0);
  const m01 = X.reduce((s, p, i) => s + p[0] * Y[i][1], 0);
  const m10 = X.reduce((s, p, i) => s + p[1] * Y[i][0], 0);
  const m11 = X.reduce((s, p, i) => s + p[1] * Y[i][1], 0);
  // For 2x2, max over orthogonal R of trace(R^T M) has closed forms:
  // rotation: hypot(m00+m11, m10-m01); reflection: hypot(m00-m11, m10+m01).
  const best = Math.max(Math.hypot(m00 + m11, m10 - m01), Math.hypot(m00 - m11, m10 + m01));
  const meanSq = 2 - 2 * best / X.length;
  return Math.sqrt(Math.max(0, meanSq));
}

// Silhouette of a deterministic k-means (farthest-point init) run on the
// embedding itself: how cluster-like the picture looks to a clustering
// algorithm that never saw the planted truth.
export function kmeansSilhouette(Y, k = 6) {
  const n = Y.length;
  const centres = [[...Y[0]]];
  while (centres.length < k) {
    let best = null;
    let bestDist = -1;
    for (const p of Y) {
      const d = Math.min(...centres.map((c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2));
      if (d > bestDist) { bestDist = d; best = p; }
    }
    centres.push([...best]);
  }
  let labels = new Array(n).fill(0);
  for (let iter = 0; iter < 100; iter += 1) {
    const next = Y.map((p) => {
      let bi = 0;
      let bd = Infinity;
      centres.forEach((c, ci) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
        if (d < bd) { bd = d; bi = ci; }
      });
      return bi;
    });
    if (next.every((l, i) => l === labels[i]) && iter > 0) { labels = next; break; }
    labels = next;
    centres.forEach((c, ci) => {
      const mem = Y.filter((_, i) => labels[i] === ci);
      if (mem.length) {
        c[0] = mem.reduce((sum, p) => sum + p[0], 0) / mem.length;
        c[1] = mem.reduce((sum, p) => sum + p[1], 0) / mem.length;
      }
    });
  }
  return silhouette(labels, Y);
}

function summariseRun(data, run) {
  return {
    ...run,
    trustworthiness: trustworthiness(data.points, run.Y, 5),
    continuity: continuity(data.points, run.Y, 5),
    purity: labelPurity(data.labels, run.Y, 5),
    silhouette: silhouette(data.labels, run.Y),
  };
}

let findingsCache = null;
export function tsneFindings() {
  if (findingsCache) return findingsCache;
  const clusters = makeDataset('clusters', 7);
  const sweep = [2, TSNE_DEFAULT_PERPLEXITY, 60].map((perplexity) => {
    const run = summariseRun(clusters, runTsne({ points: clusters.points, perplexity }));
    return {
      perplexity, trustworthiness: run.trustworthiness, continuity: run.continuity,
      purity: run.purity, silhouette: run.silhouette, loss: run.loss, Y: run.Y,
    };
  });
  const def = sweep[1];
  const gaps = interClusterGapCorrelation(clusters.labels, def.Y);
  const stats = clusterStats(clusters.labels, def.Y);
  const umapRun = summariseRun(clusters, runUmap({ points: clusters.points }));
  const moons = makeDataset('moons', 7);
  const moonsRun = summariseRun(moons, runTsne({ points: moons.points }));
  const noise = makeDataset('noise', 7);
  const noiseRun = summariseRun(noise, runTsne({ points: noise.points }));
  const moonsHigh = summariseRun(moons, runTsne({ points: moons.points, perplexity: 60 }));
  const noiseDensity = densityCv(noiseRun.Y);
  const noisePcaDensity = densityCv(pcaProjection(noise.points));
  const seedA = runTsne({ points: clusters.points, init: 'random', seed: 1 });
  const seedB = runTsne({ points: clusters.points, init: 'random', seed: 2 });
  const gaussianRun = runTsne({ points: clusters.points, kernel: 'gaussian' });
  const centreShare = (Y) => {
    const centre = [0, 1].map((d) => Y.reduce((s, p) => s + p[d], 0) / Y.length);
    const radii = Y.map((p) => Math.hypot(p[0] - centre[0], p[1] - centre[1]));
    const rms = Math.sqrt(radii.reduce((s, r) => s + r * r, 0) / radii.length);
    return radii.filter((r) => r < 0.5 * rms).length / radii.length;
  };
  findingsCache = {
    sweep,
    gaps,
    gapCompression: (Math.max(...gaps.trueGaps) / Math.min(...gaps.trueGaps))
      / (gaps.embGaps[gaps.trueGaps.indexOf(Math.max(...gaps.trueGaps))]
        / gaps.embGaps[gaps.trueGaps.indexOf(Math.min(...gaps.trueGaps))]),
    stats,
    trueSdRatio: CLUSTER_SPECS[1].sd / CLUSTER_SPECS[0].sd,
    embRadiusRatio: stats[1].rmsRadius / stats[0].rmsRadius,
    umap: {
      trustworthiness: umapRun.trustworthiness, continuity: umapRun.continuity,
      purity: umapRun.purity, silhouette: umapRun.silhouette, loss: umapRun.loss,
      gaps: interClusterGapCorrelation(clusters.labels, umapRun.Y),
    },
    moons: {
      trustworthiness: moonsRun.trustworthiness, purity: moonsRun.purity,
      silhouette: moonsRun.silhouette,
      highPerplexitySilhouette: moonsHigh.silhouette,
      highPerplexityTrustworthiness: moonsHigh.trustworthiness,
    },
    noise: {
      trustworthiness: noiseRun.trustworthiness, continuity: noiseRun.continuity,
      density: noiseDensity, pcaDensity: noisePcaDensity, loss: noiseRun.loss,
      clumpSilhouette: kmeansSilhouette(noiseRun.Y),
      pcaClumpSilhouette: kmeansSilhouette(pcaProjection(noise.points)),
    },
    seedDisplacement: procrustesDisplacement(seedA.Y, seedB.Y),
    pcaVsRandomDisplacement: procrustesDisplacement(def.Y, seedA.Y),
    crowding: {
      tCentreShare: centreShare(def.Y),
      gaussianCentreShare: centreShare(gaussianRun.Y),
      gaussianTrustworthiness: trustworthiness(clusters.points, gaussianRun.Y, 5),
      tTrustworthiness: def.trustworthiness,
    },
  };
  return findingsCache;
}

export function buildTsneLab({
  dataset = 'clusters', method = 'tsne', perplexity = TSNE_DEFAULT_PERPLEXITY,
  seed = 7, init = 'pca', iterations = TSNE_DEFAULT_ITERATIONS,
} = {}) {
  if (!['tsne', 'umap'].includes(method)) throw new Error(`unknown method: ${method}`);
  const data = makeDataset(dataset, 7);
  const run = method === 'tsne'
    ? runTsne({ points: data.points, perplexity, iterations, seed, init })
    : runUmap({ points: data.points, perplexity, iterations, seed, init });
  const main = summariseRun(data, run);
  return { data, main, findings: tsneFindings() };
}
