// Active learning on a planted pool with known labels.
//
// Pool points are uniform on [-2, 2]^2 with deterministic labels from a
// sine boundary, plus an optional share of far outliers (radius 3-4.2)
// carrying random labels. The learner is ridge logistic regression on
// bounded features [1, sq(x), sq(y), sq(x)^2, sq(x)sq(y), sq(y)^2,
// sin(1.4x)] fitted by Newton iterations, so every strategy sees the
// same pool, same initial labels and same test set; only the choice of
// which pool point to label next differs. Accuracy is measured on a
// large clean test set whose labels come from the planted boundary.
//
// Strategies: random, margin (least |p - 1/2|; in binary problems this
// ranks identically to predictive entropy), BALD approximated by a
// bootstrap ensemble (mutual information between label and ensemble
// member -- an approximation to the Bayesian quantity, not a posterior
// sample), batch top-uncertain, and batch diverse (uncertainty plus a
// greedy distance bonus). BALD's epistemic score is largest far from
// labelled data, which is exactly where the outliers live.

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const boundaryY = (x) => 0.7 * Math.sin(1.4 * x);
const squash = (v) => v / (1 + Math.abs(v) / 2);

export function features(p) {
  const sx = squash(p.x); const sy = squash(p.y);
  return [1, sx, sy, sx * sx, sx * sy, sy * sy, Math.sin(1.4 * p.x)];
}

export function generatePool(n, seed, outlierShare = 0) {
  const r = createRandom(seed);
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const outlier = r() < outlierShare;
    let x; let y; let label;
    if (outlier) {
      const angle = r() * 2 * Math.PI;
      const radius = 3 + r() * 1.2;
      x = Math.cos(angle) * radius;
      y = Math.sin(angle) * radius;
      label = r() < 0.5 ? 1 : 0;
    } else {
      x = -2 + 4 * r();
      y = -2 + 4 * r();
      label = y > boundaryY(x) ? 1 : 0;
    }
    const p = { x, y, label, outlier };
    p.f = features(p);
    pts.push(p);
  }
  return pts;
}

const DIM = 7;
const LAMBDA = 0.02;

function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const d = M[col][col];
    for (let j = col; j <= n; j += 1) M[col][j] /= d;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = M[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

// Ridge logistic regression by damped Newton iterations (IRLS).
export function trainLogistic(data, iterations = 12) {
  let w = Array(DIM).fill(0);
  for (let it = 0; it < iterations; it += 1) {
    const grad = Array(DIM).fill(0);
    const hess = Array.from({ length: DIM }, () => Array(DIM).fill(0));
    for (const p of data) {
      const z = w.reduce((s, wj, j) => s + wj * p.f[j], 0);
      const prob = 1 / (1 + Math.exp(-z));
      const resid = (prob - p.label) / data.length;
      const weight = Math.max(prob * (1 - prob), 1e-6) / data.length;
      for (let j = 0; j < DIM; j += 1) {
        grad[j] += resid * p.f[j];
        for (let k = 0; k < DIM; k += 1) hess[j][k] += weight * p.f[j] * p.f[k];
      }
    }
    for (let j = 0; j < DIM; j += 1) {
      grad[j] += (j === 0 ? 0 : LAMBDA * w[j]);
      hess[j][j] += (j === 0 ? 1e-8 : LAMBDA);
    }
    const step = solveLinear(hess, grad);
    w = w.map((wj, j) => wj - step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return w;
}

export function predictProb(w, p) {
  const f = p.f ?? features(p);
  const z = w.reduce((s, wj, j) => s + wj * f[j], 0);
  return 1 / (1 + Math.exp(-z));
}

export function accuracy(w, data) {
  return data.filter((p) => (predictProb(w, p) > 0.5 ? 1 : 0) === p.label).length / data.length;
}

// Predictive entropy of a binary probability, in nats.
export function binaryEntropy(p) {
  const q = Math.min(Math.max(p, 1e-12), 1 - 1e-12);
  return -(q * Math.log(q) + (1 - q) * Math.log(1 - q));
}

// Margin score for a probability row: gap between the top two classes.
// Smaller means more uncertain. In binary rows this ranks exactly like
// entropy; with three or more classes the two can disagree.
export function marginGap(probs) {
  const sorted = [...probs].sort((a, b) => b - a);
  return sorted[0] - (sorted[1] ?? 0);
}

// BALD score from ensemble member probabilities for one point:
// entropy of the mean prediction minus mean member entropy.
export function baldScore(memberProbs) {
  const mean = memberProbs.reduce((a, b) => a + b, 0) / memberProbs.length;
  const meanEntropy = memberProbs.reduce((s, p) => s + binaryEntropy(p), 0) / memberProbs.length;
  return binaryEntropy(mean) - meanEntropy;
}

// Greedy diverse batch: repeatedly take the candidate maximising
// uncertainty score plus lambda times distance to the nearest point
// already chosen in this batch (distance capped, so far outliers do
// not win on distance alone).
export function diverseBatch(candidates, batchSize, lambda = 0.1) {
  const chosen = [];
  const pool = [...candidates];
  while (chosen.length < batchSize && pool.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    pool.forEach((c, i) => {
      const dmin = chosen.length
        ? Math.min(...chosen.map((o) => Math.hypot(c.x - o.x, c.y - o.y)))
        : 1.5;
      const score = c.score + lambda * Math.min(dmin, 1.5);
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    });
    chosen.push(pool.splice(bestIdx, 1)[0]);
  }
  return chosen;
}

const TEST_SET = generatePool(4000, 999, 0);
const BALD_MEMBERS = 10;

export function runStrategy(strategy, {
  seed = 7, outlierShare = 0, init = 10, budget = 80, batch = 1,
} = {}) {
  const pool = generatePool(800, seed, outlierShare);
  const r = createRandom(seed * 131 + 5);
  let labeled = pool.slice(0, init);
  let rest = pool.slice(init);
  const curve = [{ n: init, acc: accuracy(trainLogistic(labeled), TEST_SET) }];
  const queried = [];
  const batchSpacings = [];

  while (labeled.length < budget) {
    const w = trainLogistic(labeled);
    let picks;
    if (strategy === 'random') {
      picks = [rest[Math.floor(r() * rest.length)]];
    } else if (strategy === 'bald') {
      const models = [];
      for (let b = 0; b < BALD_MEMBERS; b += 1) {
        const sample = Array.from(
          { length: labeled.length },
          () => labeled[Math.floor(r() * labeled.length)],
        );
        models.push(trainLogistic(sample));
      }
      let best = null;
      let bestScore = -Infinity;
      for (const p of rest) {
        const score = baldScore(models.map((m) => predictProb(m, p)));
        if (score > bestScore) { bestScore = score; best = p; }
      }
      picks = [best];
    } else {
      const scored = rest
        .map((p) => ({ ...p, score: -Math.abs(predictProb(w, p) - 0.5), ref: p }))
        .sort((a, b) => b.score - a.score);
      if (batch <= 1) {
        picks = [scored[0].ref];
      } else if (strategy === 'batch-diverse') {
        picks = diverseBatch(scored.slice(0, 100), batch).map((c) => c.ref);
      } else {
        picks = scored.slice(0, batch).map((c) => c.ref);
      }
    }
    if (picks.length > 1) {
      const spacings = picks.map((p, i) => Math.min(
        ...picks.filter((_, j) => j !== i).map((o) => Math.hypot(p.x - o.x, p.y - o.y)),
      ));
      batchSpacings.push(spacings.reduce((a, b) => a + b, 0) / spacings.length);
    }
    queried.push(...picks);
    labeled = [...labeled, ...picks];
    const pickedSet = new Set(picks);
    rest = rest.filter((p) => !pickedSet.has(p));
    curve.push({ n: labeled.length, acc: accuracy(trainLogistic(labeled), TEST_SET) });
  }

  const finalW = trainLogistic(labeled);
  const at = (n) => curve.reduce((b, c) => (Math.abs(c.n - n) < Math.abs(b.n - n) ? c : b)).acc;
  const labelsTo = (target) => {
    const hit = curve.find((c) => c.acc >= target);
    return hit ? hit.n : null;
  };
  return {
    strategy,
    curve,
    queried,
    labeled,
    pool,
    final: curve[curve.length - 1].acc,
    at,
    labelsTo,
    outlierShareQueried: queried.length
      ? queried.filter((p) => p.outlier).length / queried.length
      : 0,
    // Accuracy on the points the strategy chose to label: a biased,
    // harder-than-pool sample, so this understates test accuracy.
    queriedAccuracy: queried.length ? accuracy(finalW, queried) : null,
    meanBatchSpacing: batchSpacings.length
      ? batchSpacings.reduce((a, b) => a + b, 0) / batchSpacings.length
      : null,
  };
}

const evaluateCache = new Map();

export function evaluate({
  budget = 80, outlierShare = 0.08, batch = 10, init = 10,
} = {}) {
  const key = JSON.stringify({ budget, outlierShare, batch, init });
  if (evaluateCache.has(key)) return evaluateCache.get(key);

  const clean = {
    random: runStrategy('random', { init, budget }),
    margin: runStrategy('margin', { init, budget }),
    bald: runStrategy('bald', { init, budget }),
  };
  const noisy = {
    random: runStrategy('random', { init, budget, outlierShare }),
    margin: runStrategy('margin', { init, budget, outlierShare }),
    bald: runStrategy('bald', { init, budget, outlierShare }),
  };
  const batches = {
    top: runStrategy('batch-top', { init, budget, batch }),
    diverse: runStrategy('batch-diverse', { init, budget, batch }),
  };
  // Cold start: same budget, different initial seed sizes, six seeds.
  const cold = {};
  for (const initSize of [4, 30]) {
    cold[initSize] = {};
    for (const strategy of ['random', 'margin']) {
      const finals = [1, 2, 3, 4, 5, 6].map(
        (seed) => runStrategy(strategy, { seed, init: initSize, budget: 40 }).final,
      );
      const mean = finals.reduce((a, b) => a + b, 0) / finals.length;
      const sd = Math.sqrt(finals.reduce((s, f) => s + (f - mean) ** 2, 0) / finals.length);
      cold[initSize][strategy] = { mean, sd, finals };
    }
  }

  const result = { clean, noisy, batches, cold, budget, outlierShare, batch, init };
  evaluateCache.set(key, result);
  return result;
}
