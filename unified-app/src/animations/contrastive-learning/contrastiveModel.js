// Contrastive / self-supervised learning on planted clusters.
// Exact InfoNCE training of a linear projector (10 -> 4, unit-normalised
// outputs) with analytic gradients. Items are a class centre plus an
// instance vector; an augmented view keeps the centre, fades the instance
// component out as strength rises to 1, then fades the centre itself out
// by strength 2. Labels are never used in training except in the disclosed
// oracle-mask mode. Probe accuracy is nearest-centroid on held-out items.

export const DIM_IN = 10;
export const DIM_OUT = 4;
export const CLASSES = 6;
const N_ITEMS = 240;
const CENTER_NORM = 1.9;
const NOISE_SD = 0.6;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r) {
  let u = 0; let v = 0;
  while (!u) u = r();
  while (!v) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const norm = (v) => {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

export function makeData(seed = 11) {
  const r = rng(seed);
  const centers = Array.from({ length: CLASSES }, () => {
    const c = Array.from({ length: DIM_IN }, () => gauss(r));
    const n = Math.hypot(...c);
    return c.map((x) => (x * CENTER_NORM) / n);
  });
  const items = [];
  for (let i = 0; i < N_ITEMS; i += 1) {
    const y = i % CLASSES;
    items.push({ y, center: centers[y], inst: Array.from({ length: DIM_IN }, () => gauss(r) * NOISE_SD) });
  }
  return { centers, items };
}

export function augmentedView(item, r, strength) {
  const keepInst = Math.max(0, 1 - strength);
  const keepCenter = strength <= 1 ? 1 : Math.max(0, 2 - strength);
  const noiseScale = Math.min(strength, 1) * NOISE_SD;
  return item.center.map((c, i) => keepCenter * c + keepInst * item.inst[i] + noiseScale * gauss(r));
}

// InfoNCE for one anchor: positive similarity plus negative similarities.
export function infoNce(posSim, negSims, tau) {
  const logits = [posSim / tau, ...negSims.map((s) => s / tau)];
  const mx = Math.max(...logits);
  const sum = logits.reduce((s, l) => s + Math.exp(l - mx), 0);
  return mx + Math.log(sum) - logits[0];
}

// Softmax weights over candidates: how gradient mass is shared.
export function candidateWeights(sims, tau) {
  const logits = sims.map((s) => s / tau);
  const mx = Math.max(...logits);
  const ex = logits.map((l) => Math.exp(l - mx));
  const sum = ex.reduce((a, b) => a + b, 0);
  return ex.map((e) => e / sum);
}

// If f of the K negatives are actually the same class and match the
// positive similarity, the positive probability is capped.
export function falseNegativeFloor(batch, classes = CLASSES) {
  const expectedSameClass = (batch - 1) / classes;
  return { expectedSameClass, lossFloor: Math.log(1 + expectedSameClass) };
}

export function alignment(z, zPos) {
  return z.reduce((s, row, i) => s + row.reduce((t, v, k) => t + (v - zPos[i][k]) ** 2, 0), 0) / z.length;
}

export function uniformity(z) {
  let sum = 0; let count = 0;
  for (let i = 0; i < z.length; i += 1) {
    for (let j = i + 1; j < z.length; j += 1) {
      const d2 = z[i].reduce((s, v, k) => s + (v - z[j][k]) ** 2, 0);
      sum += Math.exp(-2 * d2); count += 1;
    }
  }
  return Math.log(sum / count);
}

function jacobiEigen(matrix) {
  const dim = matrix.length;
  const A = matrix.map((row) => [...row]);
  const V = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (i === j ? 1 : 0)));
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
          const ak = A[a][k]; const bk = A[b][k];
          A[a][k] = c * ak - s * bk; A[b][k] = s * ak + c * bk;
        }
        for (let k = 0; k < dim; k += 1) {
          const ka = A[k][a]; const kb = A[k][b];
          A[k][a] = c * ka - s * kb; A[k][b] = s * ka + c * kb;
          const va = V[k][a]; const vb = V[k][b];
          V[k][a] = c * va - s * vb; V[k][b] = s * va + c * vb;
        }
      }
    }
  }
  const pairs = A.map((row, i) => ({ value: Math.max(row[i], 0), vector: V.map((r) => r[i]) }));
  pairs.sort((x, y) => y.value - x.value);
  return pairs;
}

export function effectiveRank(z) {
  const dim = z[0].length;
  const cov = Array.from({ length: dim }, () => new Array(dim).fill(0));
  z.forEach((row) => {
    for (let a = 0; a < dim; a += 1) for (let b = 0; b < dim; b += 1) cov[a][b] += (row[a] * row[b]) / z.length;
  });
  const values = jacobiEigen(cov).map((p) => p.value);
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return 1;
  let entropy = 0;
  values.forEach((v) => { const p = v / total; if (p > 0) entropy -= p * Math.log(p); });
  return Math.exp(entropy);
}

// 2-D PCA projection of embeddings, for display only.
export function project2d(z) {
  const dim = z[0].length;
  const mean = Array(dim).fill(0);
  z.forEach((row) => row.forEach((v, k) => { mean[k] += v / z.length; }));
  const cov = Array.from({ length: dim }, () => new Array(dim).fill(0));
  z.forEach((row) => {
    for (let a = 0; a < dim; a += 1) {
      for (let b = 0; b < dim; b += 1) cov[a][b] += ((row[a] - mean[a]) * (row[b] - mean[b])) / z.length;
    }
  });
  const [first, second] = jacobiEigen(cov);
  return z.map((row) => [
    dot(row.map((v, k) => v - mean[k]), first.vector),
    dot(row.map((v, k) => v - mean[k]), second.vector),
  ]);
}

export function trainContrastive({
  tau = 0.2, batch = 64, strength = 1, mode = 'infonce', steps = 300, lr = 0.5, seed = 7,
} = {}) {
  if (!(tau > 0)) throw new Error('temperature must be positive');
  if (!Number.isInteger(batch) || batch < 2 || batch > N_ITEMS) throw new Error('batch out of range');
  if (strength < 0 || strength > 2) throw new Error('strength out of range');
  if (!['infonce', 'mask', 'align'].includes(mode)) throw new Error(`unknown mode ${mode}`);

  const { centers, items } = makeData(11);
  const r = rng(seed);
  let W = Array.from({ length: DIM_OUT }, () => Array.from({ length: DIM_IN }, () => gauss(r) * 0.3));
  const project = (x, weights = W) => norm(weights.map((row) => dot(row, x)));
  const snapshots = [];
  const snapshotAt = new Set([0, 10, 30, 80, 160, steps]);
  let loss = 0;

  const evalEmbeddings = (weights, seed2, n = 240) => {
    const r2 = rng(seed2);
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const y = i % CLASSES;
      const x = centers[y].map((c) => c + gauss(r2) * NOISE_SD);
      out.push({ y, z: project(x, weights) });
    }
    return out;
  };
  const takeSnapshot = (step) => {
    const evalSet = evalEmbeddings(W, 202, 180);
    snapshots.push({ step, points: project2d(evalSet.map((e) => e.z)), labels: evalSet.map((e) => e.y) });
  };

  for (let step = 0; step <= steps; step += 1) {
    if (snapshotAt.has(step)) takeSnapshot(step);
    if (step === steps) break;
    const idx = [];
    const used = new Set();
    while (idx.length < batch) {
      const i = Math.floor(r() * N_ITEMS);
      if (!used.has(i)) { used.add(i); idx.push(i); }
    }
    const xs = idx.map((i) => augmentedView(items[i], r, strength));
    const xs2 = idx.map((i) => augmentedView(items[i], r, strength));
    const Z = xs.map((x) => project(x));
    const Z2 = xs2.map((x) => project(x));
    const gZ = Z.map(() => Array(DIM_OUT).fill(0));
    const gZ2 = Z2.map(() => Array(DIM_OUT).fill(0));
    loss = 0;
    if (mode === 'align') {
      // No negatives, no stop-gradient, no predictor: alignment only.
      for (let i = 0; i < batch; i += 1) {
        for (let k = 0; k < DIM_OUT; k += 1) {
          const d = Z[i][k] - Z2[i][k];
          loss += (d * d) / batch;
          gZ[i][k] += (2 * d) / batch;
          gZ2[i][k] -= (2 * d) / batch;
        }
      }
    } else {
      for (let i = 0; i < batch; i += 1) {
        const sims = Z2.map((z) => dot(z, Z[i]));
        let weights = candidateWeights(sims, tau);
        if (mode === 'mask') {
          // Oracle: labels remove same-class negatives. Disclosed upper bound.
          const masked = sims.map((s, j) => (j !== i && items[idx[j]].y === items[idx[i]].y ? -Infinity : s));
          weights = candidateWeights(masked.map((s) => (s === -Infinity ? -1e9 : s)), tau);
          weights = weights.map((w, j) => (masked[j] === -Infinity ? 0 : w));
          const total = weights.reduce((a, b) => a + b, 0);
          weights = weights.map((w) => w / total);
        }
        loss += -Math.log(weights[i] + 1e-12) / batch;
        for (let j = 0; j < batch; j += 1) {
          const coeff = (weights[j] - (j === i ? 1 : 0)) / (batch * tau);
          for (let k = 0; k < DIM_OUT; k += 1) {
            gZ[i][k] += coeff * Z2[j][k];
            gZ2[j][k] += coeff * Z[i][k];
          }
        }
      }
    }
    const gW = W.map((row) => row.map(() => 0));
    const accum = (X, Zs, gZs) => {
      X.forEach((x, i) => {
        const pre = W.map((row) => dot(row, x));
        const n = Math.hypot(...pre) || 1;
        const d = dot(gZs[i], Zs[i]);
        const gpre = gZs[i].map((g, k) => (g - d * Zs[i][k]) / n);
        for (let k = 0; k < DIM_OUT; k += 1) {
          for (let j = 0; j < DIM_IN; j += 1) gW[k][j] += gpre[k] * x[j];
        }
      });
    };
    accum(xs, Z, gZ);
    accum(xs2, Z2, gZ2);
    W = W.map((row, k) => row.map((w, j) => w - lr * gW[k][j]));
  }

  const trainEval = evalEmbeddings(W, 101);
  const testEval = evalEmbeddings(W, 202);
  const centroids = Array.from({ length: CLASSES }, (_, c) => {
    const members = trainEval.filter((e) => e.y === c);
    const mean = Array(DIM_OUT).fill(0);
    members.forEach((e) => e.z.forEach((v, k) => { mean[k] += v / members.length; }));
    return norm(mean);
  });
  let correct = 0;
  testEval.forEach((e) => {
    const sims = centroids.map((c) => dot(c, e.z));
    if (sims.indexOf(Math.max(...sims)) === e.y) correct += 1;
  });
  const r3 = rng(303);
  const alignZ = []; const alignZ2 = [];
  for (let i = 0; i < 120; i += 1) {
    alignZ.push(project(augmentedView(items[i], r3, strength)));
    alignZ2.push(project(augmentedView(items[i], r3, strength)));
  }
  const testZ = testEval.map((e) => e.z);
  return {
    loss,
    probeAccuracy: correct / testEval.length,
    alignment: alignment(alignZ, alignZ2),
    uniformity: uniformity(testZ),
    effectiveRank: effectiveRank(testZ),
    logBatch: Math.log(batch),
    ...falseNegativeFloor(batch),
    snapshots,
    points: project2d(testZ.slice(0, 180)),
    labels: testEval.slice(0, 180).map((e) => e.y),
  };
}

export function buildContrastiveLab(params = {}) {
  const main = trainContrastive(params);
  const weak = trainContrastive({ ...params, strength: 0 });
  const strong = trainContrastive({ ...params, strength: 1 });
  const destroyed = trainContrastive({ ...params, strength: 2 });
  const alignOnly = trainContrastive({ ...params, mode: 'align' });
  const masked = trainContrastive({ ...params, mode: 'mask' });
  return { main, weak, strong, destroyed, alignOnly, masked };
}
