// Recommender training on a planted world.
//
// Ground truth: user and item latent factors (dim 3), true preference is
// their dot product. Item popularity is an independent planted trait that
// drives exposure only: an item is seen with probability growing in its
// popularity, and clicked, if seen, with probability sigmoid(true score).
// A click therefore mixes preference with exposure, and everything not
// clicked mixes "seen and rejected" with "never seen". Every trainer below
// sees only the logged clicks/exposures; evaluation alone may look at the
// planted preference. This is a toy: matrix factorization and the
// two-tower model both collapse to embedding dot products here, because
// there are no user/item features for towers to encode. What does not
// collapse is the training signal: negative sampling, in-batch negatives
// with logQ correction, exposure bias, ALS vs SGD, and cold start.

export const PLANTED = Object.freeze({
  users: 120,
  items: 60,
  dim: 3,
  seed: 11,
  exposureAlpha: 1.4,
  baseExposure: 0.25,
  factorScale: 0.9,
  clickShift: 0.2,
});

export function createRandom(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  const gaussian = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u = 0; let v = 0; let s = 0;
    do { u = next() * 2 - 1; v = next() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const mul = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * mul;
    return u * mul;
  };
  return { next, gaussian };
}

export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

export function generateWorld({
  seed = PLANTED.seed,
  exposureAlpha = PLANTED.exposureAlpha,
  users = PLANTED.users,
  items = PLANTED.items,
  dim = PLANTED.dim,
} = {}) {
  const rng = createRandom(seed);
  const trueUser = Array.from({ length: users }, () => (
    Array.from({ length: dim }, () => rng.gaussian() * PLANTED.factorScale)
  ));
  const trueItem = Array.from({ length: items }, () => (
    Array.from({ length: dim }, () => rng.gaussian() * PLANTED.factorScale)
  ));
  // Popularity is planted independent of preference: it moves exposure only.
  const popularity = Array.from({ length: items }, () => rng.gaussian());
  const exposurePropensity = popularity.map((z) => Math.min(0.95, Math.max(
    0.01,
    PLANTED.baseExposure * Math.exp(exposureAlpha * z - (exposureAlpha ** 2) / 2),
  )));
  const trueScore = trueUser.map((u) => trueItem.map((v) => dot(u, v)));
  // The same uniforms are drawn whatever alpha is, so an alpha sweep is
  // paired: same factors, same popularity, same luck, different exposure.
  const exposed = [];
  const clicked = [];
  const positives = [];
  const exposedNonClicks = [];
  for (let u = 0; u < users; u += 1) {
    exposed.push([]);
    clicked.push([]);
    for (let i = 0; i < items; i += 1) {
      const seen = rng.next() < exposurePropensity[i];
      const clickDraw = rng.next();
      const isClick = seen && clickDraw < sigmoid(trueScore[u][i] - PLANTED.clickShift);
      exposed[u].push(seen);
      clicked[u].push(isClick);
      if (isClick) positives.push([u, i]);
      else if (seen) exposedNonClicks.push([u, i]);
    }
  }
  const positiveCounts = new Array(items).fill(0);
  positives.forEach(([, i]) => { positiveCounts[i] += 1; });
  return {
    seed, exposureAlpha, users, items, dim,
    trueUser, trueItem, popularity, exposurePropensity, trueScore,
    exposed, clicked, positives, exposedNonClicks, positiveCounts,
  };
}

function initFactors(users, items, dim, seed) {
  const rng = createRandom(seed);
  const userFactors = Array.from({ length: users }, () => (
    Array.from({ length: dim }, () => rng.gaussian() * 0.1)
  ));
  const itemFactors = Array.from({ length: items }, () => (
    Array.from({ length: dim }, () => rng.gaussian() * 0.1)
  ));
  return { userFactors, itemFactors, itemBias: new Array(items).fill(0) };
}

export function scoreMatrix(model) {
  return model.userFactors.map((u) => model.itemFactors.map(
    (v, i) => dot(u, v) + (model.itemBias ? model.itemBias[i] : 0),
  ));
}

function dcg(gains) {
  return gains.reduce((sum, g, rank) => sum + g / Math.log2(rank + 2), 0);
}

// Evaluation is the only place planted preference is read. Gain is the
// true click probability if exposed; clicked items are excluded, as a
// serving system would exclude already-consumed items.
export function evaluateScores(scores, world, { k = 10 } = {}) {
  const popularSet = new Set(
    world.popularity.map((z, i) => [z, i]).sort((a, b) => b[0] - a[0])
      .slice(0, Math.floor(world.items / 4)).map(([, i]) => i),
  );
  let ndcgSum = 0;
  let popularSlots = 0;
  let slots = 0;
  for (let u = 0; u < world.users; u += 1) {
    const candidates = [];
    for (let i = 0; i < world.items; i += 1) {
      if (!world.clicked[u][i]) candidates.push(i);
    }
    const gain = (i) => sigmoid(world.trueScore[u][i] - PLANTED.clickShift);
    const ranked = [...candidates].sort((a, b) => scores[u][b] - scores[u][a]).slice(0, k);
    const ideal = [...candidates].sort((a, b) => gain(b) - gain(a)).slice(0, k);
    ndcgSum += dcg(ranked.map(gain)) / dcg(ideal.map(gain));
    ranked.forEach((i) => { if (popularSet.has(i)) popularSlots += 1; slots += 1; });
  }
  // Correlation of scores with true preference, and of mean item score
  // with planted popularity (the exposure leak into the ranking).
  let n = 0; let sx = 0; let sy = 0; let sxx = 0; let syy = 0; let sxy = 0;
  for (let u = 0; u < world.users; u += 1) {
    for (let i = 0; i < world.items; i += 1) {
      const x = scores[u][i]; const y = world.trueScore[u][i];
      n += 1; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    }
  }
  const corr = (n * sxy - sx * sy)
    / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  let wn = 0; let wx = 0; let wy = 0; let wxx = 0; let wyy = 0; let wxy = 0;
  for (let u = 0; u < world.users; u += 1) {
    const ms = scores[u].reduce((a, b) => a + b, 0) / world.items;
    const mt = world.trueScore[u].reduce((a, b) => a + b, 0) / world.items;
    for (let i = 0; i < world.items; i += 1) {
      const x = scores[u][i] - ms; const y = world.trueScore[u][i] - mt;
      wn += 1; wx += x; wy += y; wxx += x * x; wyy += y * y; wxy += x * y;
    }
  }
  const withinCorr = (wn * wxy - wx * wy)
    / Math.sqrt((wn * wxx - wx * wx) * (wn * wyy - wy * wy));
  const meanItemScore = world.popularity.map((_, i) => (
    scores.reduce((sum, row) => sum + row[i], 0) / world.users
  ));
  const mz = world.popularity.reduce((a, b) => a + b, 0) / world.items;
  const ms = meanItemScore.reduce((a, b) => a + b, 0) / world.items;
  let cov = 0; let varZ = 0;
  world.popularity.forEach((z, i) => { cov += (z - mz) * (meanItemScore[i] - ms); varZ += (z - mz) ** 2; });
  return {
    ndcg: ndcgSum / world.users,
    popularShare: popularSlots / slots,
    corr,
    withinCorr,
    popularitySlope: cov / varZ,
  };
}

export function evaluateModel(model, world) {
  return evaluateScores(scoreMatrix(model), world);
}

function shuffled(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Logistic matrix factorization by SGD. `negatives` decides what a
// negative example is, which is the whole lesson:
//  - 'unobserved': sampled uniformly from everything not clicked, so most
//    negatives were never exposed (implicit feedback as usually logged).
//  - 'exposed': sampled from exposed non-clicks only, real rejections.
//  - 'popularity': unobserved, but sampled proportional to
//    (positive count + 1)^0.75, the word2vec-style popularity distribution.
// Same positives, same initialisation, same number of updates in all modes.
export function trainLogisticMF(world, {
  negatives = 'unobserved',
  epochs = 60,
  lr = 0.05,
  reg = 0.002,
  seed = 101,
} = {}) {
  const model = initFactors(world.users, world.items, world.dim, seed);
  const rng = createRandom(seed + 1);
  const clickedSet = new Set(world.positives.map(([u, i]) => u * world.items + i));
  const exposedByUser = Array.from({ length: world.users }, () => []);
  world.exposedNonClicks.forEach(([u, i]) => exposedByUser[u].push(i));
  const popWeights = world.positiveCounts.map((c) => (c + 1) ** 0.75);
  const popTotal = popWeights.reduce((a, b) => a + b, 0);
  const samplePopularityItem = () => {
    let draw = rng.next() * popTotal;
    for (let i = 0; i < world.items; i += 1) {
      draw -= popWeights[i];
      if (draw <= 0) return i;
    }
    return world.items - 1;
  };
  const sampleNegative = (u) => {
    if (negatives === 'exposed') {
      const pool = exposedByUser[u];
      if (pool.length === 0) return null;
      return pool[Math.floor(rng.next() * pool.length)];
    }
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const i = negatives === 'popularity'
        ? samplePopularityItem()
        : Math.floor(rng.next() * world.items);
      if (!clickedSet.has(u * world.items + i)) return i;
    }
    return null;
  };
  const update = (u, i, label) => {
    const uf = model.userFactors[u];
    const vf = model.itemFactors[i];
    const score = dot(uf, vf) + model.itemBias[i];
    const grad = sigmoid(score) - label;
    for (let d = 0; d < world.dim; d += 1) {
      const uOld = uf[d];
      uf[d] -= lr * (grad * vf[d] + reg * uf[d]);
      vf[d] -= lr * (grad * uOld + reg * vf[d]);
    }
    model.itemBias[i] -= lr * (grad + reg * model.itemBias[i]);
  };
  let updates = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (const [u, i] of shuffled(world.positives, rng)) {
      update(u, i, 1);
      updates += 1;
      const neg = sampleNegative(u);
      if (neg !== null) { update(u, neg, 0); updates += 1; }
    }
  }
  return { ...model, updates, negatives };
}

// In-batch negatives (sampled softmax): each positive's negatives are the
// other positives' items in the batch. Those items arrive with probability
// q(i) proportional to their positive frequency, so popular items are
// pushed down far more often than rare ones. Subtracting log q from each
// candidate logit (the logQ correction) removes exactly that sampling
// bias. q is estimated from logged positive counts, never from truth.
export function trainInBatch(world, {
  correction = false,
  epochs = 80,
  batchSize = 32,
  lr = 0.6,
  reg = 0.0002,
  seed = 101,
} = {}) {
  const model = initFactors(world.users, world.items, world.dim, seed);
  // Item bias is kept: without correction it is where -log q lands.
  const rng = createRandom(seed + 1);
  const total = world.positives.length;
  const logQ = world.positiveCounts.map((c) => Math.log((c + 1) / (total + world.items)));
  const { dim } = world;
  const userGrad = new Float64Array(world.users * dim);
  const itemGrad = new Float64Array(world.items * dim);
  const biasGrad = new Float64Array(world.items);
  let updates = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const order = shuffled(world.positives, rng);
    for (let start = 0; start < order.length; start += batchSize) {
      const batch = order.slice(start, start + batchSize);
      const candidates = [...new Set(batch.map(([, i]) => i))];
      userGrad.fill(0); itemGrad.fill(0); biasGrad.fill(0);
      const touchedUsers = new Set();
      for (const [u, pos] of batch) {
        touchedUsers.add(u);
        const uf = model.userFactors[u];
        const logits = candidates.map((i) => (
          dot(uf, model.itemFactors[i]) + model.itemBias[i] - (correction ? logQ[i] : 0)
        ));
        const maxLogit = Math.max(...logits);
        let denom = 0;
        const exps = logits.map((l) => { const e = Math.exp(l - maxLogit); denom += e; return e; });
        candidates.forEach((i, idx) => {
          const coeff = exps[idx] / denom - (i === pos ? 1 : 0);
          const vf = model.itemFactors[i];
          for (let d = 0; d < dim; d += 1) {
            userGrad[u * dim + d] += coeff * vf[d];
            itemGrad[i * dim + d] += coeff * uf[d];
          }
          biasGrad[i] += coeff;
        });
        updates += 1;
      }
      const scale = lr / batch.length;
      touchedUsers.forEach((u) => {
        for (let d = 0; d < dim; d += 1) {
          model.userFactors[u][d] -= scale * (userGrad[u * dim + d] + reg * batch.length * model.userFactors[u][d]);
        }
      });
      candidates.forEach((i) => {
        for (let d = 0; d < dim; d += 1) {
          model.itemFactors[i][d] -= scale * (itemGrad[i * dim + d] + reg * batch.length * model.itemFactors[i][d]);
        }
        model.itemBias[i] -= scale * (biasGrad[i] + reg * batch.length * model.itemBias[i]);
      });
    }
  }
  return { ...model, updates, correction, logQ };
}

export function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, r) => [...row, b[r]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) throw new Error('singular system in ridge solve');
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col] / M[col][col];
      for (let c = col; c <= n; c += 1) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row, r) => row[n] / row[r]);
}

// Implicit-feedback objective shared by ALS and SGD: preference p is 1 for
// a click and 0 otherwise, confidence c is 1 + alpha for clicks and 1 for
// everything else. Both optimise exactly this; only the optimiser differs.
export function implicitObjective(model, world, { alpha = 5, reg = 0.1 } = {}) {
  let loss = 0;
  for (let u = 0; u < world.users; u += 1) {
    for (let i = 0; i < world.items; i += 1) {
      const p = world.clicked[u][i] ? 1 : 0;
      const c = p ? 1 + alpha : 1;
      loss += c * (p - dot(model.userFactors[u], model.itemFactors[i])) ** 2;
    }
  }
  const norm = [...model.userFactors, ...model.itemFactors]
    .reduce((sum, f) => sum + dot(f, f), 0);
  return loss + reg * norm;
}

export function trainALS(world, {
  sweeps = 12, alpha = 5, reg = 0.1, seed = 101,
} = {}) {
  const model = initFactors(world.users, world.items, world.dim, seed);
  model.itemBias = null;
  const solveSide = (fixed, rows, cols, isUserSide) => {
    // rows: entities to solve; each sees all `cols` fixed factors.
    const gram = Array.from({ length: world.dim }, () => new Array(world.dim).fill(0));
    fixed.forEach((f) => {
      for (let a = 0; a < world.dim; a += 1) {
        for (let b = 0; b < world.dim; b += 1) gram[a][b] += f[a] * f[b];
      }
    });
    return rows.map((entity) => {
      const A = gram.map((row) => [...row]);
      const rhs = new Array(world.dim).fill(0);
      for (let other = 0; other < cols; other += 1) {
        const u = isUserSide ? entity : other;
        const i = isUserSide ? other : entity;
        if (!world.clicked[u][i]) continue;
        const f = fixed[other];
        for (let a = 0; a < world.dim; a += 1) {
          rhs[a] += (1 + alpha) * f[a];
          for (let b = 0; b < world.dim; b += 1) A[a][b] += alpha * f[a] * f[b];
        }
      }
      for (let a = 0; a < world.dim; a += 1) A[a][a] += reg;
      return solveLinear(A, rhs);
    });
  };
  const objectives = [implicitObjective(model, world, { alpha, reg })];
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    model.userFactors = solveSide(
      model.itemFactors,
      Array.from({ length: world.users }, (_, u) => u),
      world.items, true,
    );
    model.itemFactors = solveSide(
      model.userFactors,
      Array.from({ length: world.items }, (_, i) => i),
      world.users, false,
    );
    objectives.push(implicitObjective(model, world, { alpha, reg }));
  }
  return { ...model, objectives, sweeps };
}

export function trainSGDImplicit(world, {
  epochs = 24, alpha = 5, reg = 0.1, lr = 0.005, seed = 101,
} = {}) {
  const model = initFactors(world.users, world.items, world.dim, seed);
  model.itemBias = null;
  const rng = createRandom(seed + 1);
  const pairs = [];
  for (let u = 0; u < world.users; u += 1) {
    for (let i = 0; i < world.items; i += 1) pairs.push([u, i]);
  }
  const objectives = [implicitObjective(model, world, { alpha, reg })];
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (const [u, i] of shuffled(pairs, rng)) {
      const p = world.clicked[u][i] ? 1 : 0;
      const c = p ? 1 + alpha : 1;
      const uf = model.userFactors[u];
      const vf = model.itemFactors[i];
      const err = dot(uf, vf) - p;
      for (let d = 0; d < world.dim; d += 1) {
        const uOld = uf[d];
        uf[d] -= lr * (2 * c * err * vf[d] + (2 * reg / world.items) * uf[d]);
        vf[d] -= lr * (2 * c * err * uOld + (2 * reg / world.users) * vf[d]);
      }
    }
    objectives.push(implicitObjective(model, world, { alpha, reg }));
  }
  return { ...model, objectives, epochs };
}

// Cold start: brand-new users whose true factors are planted but who have
// no logged history. With k clicked history items (drawn through the same
// exposure process) we either fold in a factor by ridge regression against
// the trained item factors, or mean-pool the clicked item embeddings, the
// history-tower stand-in. At k = 0 both reduce to the item-bias ranking:
// popularity, with no personalisation at all.
export function coldStartStudy(world, model, {
  newUsers = 40, ks = [0, 1, 3, 5, 10, 20], seed = 777, foldReg = 1, poolScale = 1,
} = {}) {
  const rng = createRandom(seed);
  const results = ks.map((k) => ({ k, foldIn: 0, meanPool: 0, counted: 0 }));
  for (let n = 0; n < newUsers; n += 1) {
    const trueFactor = Array.from(
      { length: world.dim }, () => rng.gaussian() * PLANTED.factorScale,
    );
    const trueScores = world.trueItem.map((v) => dot(trueFactor, v));
    // Simulate exposure until max(k) clicks are collected, keeping the
    // exposed non-clicks seen along the way as fold-in negatives.
    const clicks = [];
    const rejects = [];
    const seenItems = new Set();
    let guard = 0;
    while (clicks.length < Math.max(...ks) && guard < 20000) {
      guard += 1;
      const i = Math.floor(rng.next() * world.items);
      if (seenItems.has(i)) continue;
      if (rng.next() >= world.exposurePropensity[i]) continue;
      seenItems.add(i);
      if (rng.next() < sigmoid(trueScores[i] - PLANTED.clickShift)) clicks.push(i);
      else rejects.push(i);
    }
    const gain = (i) => sigmoid(trueScores[i] - PLANTED.clickShift);
    ks.forEach((k, idx) => {
      const history = clicks.slice(0, k);
      const historySet = new Set(history);
      const candidates = world.trueItem.map((_, i) => i).filter((i) => !historySet.has(i));
      const ideal = dcg([...candidates].sort((a, b) => gain(b) - gain(a)).slice(0, 10).map(gain));
      const ndcgOf = (scoreOf) => dcg(
        [...candidates].sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, 10).map(gain),
      ) / ideal;
      // Fold-in ridge: targets 1 for clicks, 0 for exposed rejects so far.
      const A = Array.from({ length: world.dim }, (_, a) => (
        Array.from({ length: world.dim }, (_, b) => (a === b ? foldReg : 0))
      ));
      const rhs = new Array(world.dim).fill(0);
      const addExample = (i, target) => {
        const f = model.itemFactors[i];
        for (let a = 0; a < world.dim; a += 1) {
          rhs[a] += f[a] * (target - model.itemBias[i]);
          for (let b = 0; b < world.dim; b += 1) A[a][b] += f[a] * f[b];
        }
      };
      history.forEach((i) => addExample(i, 1));
      rejects.slice(0, k * 2).forEach((i) => addExample(i, 0));
      const folded = k === 0 ? new Array(world.dim).fill(0) : solveLinear(A, rhs);
      results[idx].foldIn += ndcgOf((i) => dot(folded, model.itemFactors[i]) + model.itemBias[i]);
      const pooled = new Array(world.dim).fill(0);
      history.forEach((i) => model.itemFactors[i].forEach((v, d) => { pooled[d] += v / Math.max(1, k); }));
      results[idx].meanPool += ndcgOf((i) => poolScale * dot(pooled, model.itemFactors[i]) + model.itemBias[i]);
      results[idx].counted += 1;
    });
  }
  return results.map((r) => ({
    k: r.k, foldIn: r.foldIn / r.counted, meanPool: r.meanPool / r.counted,
  }));
}

export function regressionSlope(xs, ys) {
  const mx = mean(xs); const my = mean(ys);
  let cov = 0; let varX = 0;
  xs.forEach((x, i) => { cov += (x - mx) * (ys[i] - my); varX += (x - mx) ** 2; });
  return cov / varX;
}

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const meanEval = (evals) => ({
  ndcg: mean(evals.map((e) => e.ndcg)),
  popularShare: mean(evals.map((e) => e.popularShare)),
  corr: mean(evals.map((e) => e.corr)),
  withinCorr: mean(evals.map((e) => e.withinCorr)),
  popularitySlope: mean(evals.map((e) => e.popularitySlope)),
});

// Paired replicate study: every method trains on the same world, from the
// same initialisation seed, with the same update budget where budgets are
// comparable. Differences are method, not luck.
export function buildRecommenderLab({ replicates = 8 } = {}) {
  const seeds = Array.from({ length: replicates }, (_, r) => PLANTED.seed + r * 17);
  const unobserved = [];
  const exposed = [];
  const popularityNeg = [];
  const inBatchRaw = [];
  const inBatchLogQ = [];
  const als = [];
  const sgd = [];
  const alsObjective = [];
  const sgdObjective = [];
  const coldCurves = [];
  let clickRate = 0;
  let exposureRate = 0;
  let popularClickShare = 0;
  for (const seed of seeds) {
    const world = generateWorld({ seed });
    clickRate += world.positives.length / (world.users * world.items);
    exposureRate += (world.positives.length + world.exposedNonClicks.length)
      / (world.users * world.items);
    const popularSet = new Set(
      world.popularity.map((z, i) => [z, i]).sort((a, b) => b[0] - a[0])
        .slice(0, world.items / 4).map(([, i]) => i),
    );
    popularClickShare += world.positives.filter(([, i]) => popularSet.has(i)).length
      / world.positives.length;
    const exposedModel = trainLogisticMF(world, { negatives: 'exposed' });
    unobserved.push(evaluateModel(trainLogisticMF(world, { negatives: 'unobserved' }), world));
    exposed.push(evaluateModel(exposedModel, world));
    popularityNeg.push(evaluateModel(trainLogisticMF(world, { negatives: 'popularity' }), world));
    const rawModel = trainInBatch(world, { correction: false });
    const logQModel = trainInBatch(world, { correction: true });
    inBatchRaw.push({
      ...evaluateModel(rawModel, world),
      biasLogQSlope: regressionSlope(rawModel.logQ, rawModel.itemBias),
    });
    inBatchLogQ.push({
      ...evaluateModel(logQModel, world),
      biasLogQSlope: regressionSlope(logQModel.logQ, logQModel.itemBias),
    });
    const alsModel = trainALS(world, {});
    // ALS sweep touches every pair twice (user step, item step); SGD gets
    // twice as many epochs for the same number of passes over the matrix.
    const sgdModel = trainSGDImplicit(world, { epochs: alsModel.sweeps * 2 });
    als.push(evaluateModel(alsModel, world));
    sgd.push(evaluateModel(sgdModel, world));
    alsObjective.push(alsModel.objectives[alsModel.objectives.length - 1]);
    sgdObjective.push(sgdModel.objectives[sgdModel.objectives.length - 1]);
    coldCurves.push(coldStartStudy(world, exposedModel, { seed: seed + 5000 }));
  }
  const cold = coldCurves[0].map((row, idx) => ({
    k: row.k,
    foldIn: mean(coldCurves.map((c) => c[idx].foldIn)),
    meanPool: mean(coldCurves.map((c) => c[idx].meanPool)),
  }));
  // Exposure sweep, paired by seed: same latent world, stronger exposure bias.
  const exposureSweep = [0, 0.7, 1.4, 2.1].map((exposureAlpha) => {
    const evals = seeds.slice(0, 6).map((seed) => {
      const world = generateWorld({ seed, exposureAlpha });
      return evaluateModel(trainLogisticMF(world, { negatives: 'unobserved' }), world);
    });
    return { exposureAlpha, ...meanEval(evals) };
  });
  return {
    replicates,
    clickRate: clickRate / replicates,
    exposureRate: exposureRate / replicates,
    popularClickShare: popularClickShare / replicates,
    unobserved: meanEval(unobserved),
    exposed: meanEval(exposed),
    popularityNeg: meanEval(popularityNeg),
    inBatchRaw: { ...meanEval(inBatchRaw), biasLogQSlope: mean(inBatchRaw.map((e) => e.biasLogQSlope)) },
    inBatchLogQ: { ...meanEval(inBatchLogQ), biasLogQSlope: mean(inBatchLogQ.map((e) => e.biasLogQSlope)) },
    als: { ...meanEval(als), objective: mean(alsObjective) },
    sgd: { ...meanEval(sgd), objective: mean(sgdObjective) },
    cold,
    exposureSweep,
  };
}
