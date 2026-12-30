// In-context learning on two exact toys. Neither is an LLM.
//
// Toy 1 (mechanism): one linear-attention head with constructed weights
// implements exactly one gradient-descent step on least squares, in the
// style of von Oswald et al. (2023). Token i carries [x_i, y_i, yhat_i]
// where yhat_i = w.x_i is the current prediction (computed by an earlier
// layer / the residual stream -- that is an assumption of the
// construction, stated on the page). The head uses key = x_i, query =
// eta * x_q, value = y_i - yhat_i, no softmax, and the output is added
// to the query token's prediction slot:
//   yhat_q + eta * sum_i (x_q.x_i)(y_i - w.x_i) = x_q . w'
// where w' = w + eta * sum_i (y_i - w.x_i) x_i is one GD step on
// (1/2) sum_i (w.x_i - y_i)^2. With a decay factor (1 - eta*lambda) on
// the prediction slot the same head implements GD on the ridge objective,
// so stacking heads/layers iterates GD toward the ridge solution.
// Assumptions: linear attention (no softmax, no 1/sqrt(d) unless folded
// into eta), exact arithmetic, prediction errors available in tokens,
// no LayerNorm/MLP interference. A trained transformer is not claimed
// to contain these exact weights.
//
// Toy 2 (statistics): exact Bayesian inference over 16 planted linear
// tasks. Task k has input centre mu_k and weight vector w_k in R^3;
// demonstrations are x ~ N(mu_k, I), y = w_k.x + N(0, 1.4^2). The
// posterior over tasks is enumerated exactly; prediction is the
// posterior mixture mean. Test MSE against the noiseless truth w_true.x
// is computed in closed form over the input distribution, so the only
// randomness is which demonstrations were drawn (seeded). Because the
// input distribution depends on the task, inputs alone carry task
// information -- that channel is planted by construction and disclosed;
// it is the toy analogue of format/input-distribution cues, not evidence
// about real LLMs.

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0; let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

// --- Toy 1: linear attention = one GD step -------------------------------

// One gradient-descent step on (1/2) sum (w.x_i - y_i)^2 + (lambda/2)|w|^2.
export function gdStep(w, examples, eta, lambda = 0) {
  const grad = w.map((wj) => lambda * wj);
  for (const { x, y } of examples) {
    const resid = dot(w, x) - y;
    x.forEach((xj, j) => { grad[j] += resid * xj; });
  }
  return w.map((wj, j) => wj - eta * grad[j]);
}

// The constructed linear-attention head, written as attention: tokens
// [x_i, y_i, yhat_i], key projection picks x_i, query projection picks
// eta * x_q, value projection picks the residual y_i - yhat_i. Scores
// are unnormalised (linear attention); the weighted sum of values is
// added to the decayed query prediction slot.
export function linearAttentionPredict(w, examples, xq, eta, lambda = 0) {
  const tokens = examples.map(({ x, y }) => [...x, y, dot(w, x)]);
  const d = xq.length;
  const keys = tokens.map((t) => t.slice(0, d));
  const query = xq.map((v) => eta * v);
  const values = tokens.map((t) => t[d] - t[d + 1]);
  const scores = keys.map((k) => dot(k, query));
  const attended = scores.reduce((s, score, i) => s + score * values[i], 0);
  return (1 - eta * lambda) * dot(w, xq) + attended;
}

// Closed-form ridge solution of min (1/2)sum(w.x_i-y_i)^2 + (lambda/2)|w|^2
// by Gaussian elimination on the normal equations.
export function ridgeSolution(examples, lambda) {
  const d = examples[0].x.length;
  const A = Array.from({ length: d }, (_, i) => Array.from(
    { length: d }, (_, j) => (i === j ? lambda : 0),
  ));
  const b = Array(d).fill(0);
  for (const { x, y } of examples) {
    x.forEach((xi, i) => {
      b[i] += xi * y;
      x.forEach((xj, j) => { A[i][j] += xi * xj; });
    });
  }
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < d; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < d; row += 1) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const div = M[col][col];
    for (let j = col; j <= d; j += 1) M[col][j] /= div;
    for (let row = 0; row < d; row += 1) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= d; j += 1) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[d]);
}

// Max |attention - GD| prediction gap over seeded random problems, and
// the gap between iterated attention/GD and the ridge closed form.
export function equivalenceCheck({ trials = 200, steps = 300, eta = 0.05, lambda = 0.5, seed = 11 } = {}) {
  const random = createRandom(seed);
  let maxStepGap = 0;
  for (let t = 0; t < trials; t += 1) {
    const d = 4;
    const w = Array.from({ length: d }, () => gaussian(random));
    const examples = Array.from({ length: 9 }, () => {
      const x = Array.from({ length: d }, () => gaussian(random) * 0.7);
      return { x, y: gaussian(random) };
    });
    const xq = Array.from({ length: d }, () => gaussian(random));
    const viaAttention = linearAttentionPredict(w, examples, xq, eta, lambda);
    const viaGd = dot(gdStep(w, examples, eta, lambda), xq);
    maxStepGap = Math.max(maxStepGap, Math.abs(viaAttention - viaGd));
  }
  // Iterated: attention predictions track GD iterates; GD converges to ridge.
  const d = 3;
  const trueW = [0.8, -0.5, 1.1];
  const examples = Array.from({ length: 14 }, () => {
    const x = Array.from({ length: d }, () => gaussian(random));
    return { x, y: dot(trueW, x) + 0.3 * gaussian(random) };
  });
  const xq = [0.4, -0.9, 0.6];
  let w = Array(d).fill(0);
  let iteratedGap = 0;
  for (let s = 0; s < steps; s += 1) {
    const viaAttention = linearAttentionPredict(w, examples, xq, eta, lambda);
    w = gdStep(w, examples, eta, lambda);
    iteratedGap = Math.max(iteratedGap, Math.abs(viaAttention - dot(w, xq)));
  }
  const ridge = ridgeSolution(examples, lambda);
  const ridgeGap = Math.max(...w.map((wj, j) => Math.abs(wj - ridge[j])));
  return { maxStepGap, iteratedGap, ridgeGap, ridge, gdFinal: w };
}

// --- Toy 2: exact Bayesian task posterior --------------------------------

export const DIM = 3;
export const TASK_COUNT = 16;
export const INPUT_SD = 1.0;
export const LABEL_SD = 1.4;

export const TASKS = (() => {
  const random = createRandom(42);
  return Array.from({ length: TASK_COUNT }, () => ({
    mu: Array.from({ length: DIM }, () => gaussian(random) * 0.7),
    w: Array.from({ length: DIM }, () => gaussian(random) * 0.6),
  }));
})();

// Exact posterior over planted tasks. Options switch the input channel
// or label channel off (ablations), or weight demonstrations by recency
// (weights[i] multiplies demo i's log-likelihood; exact Bayes is all
// weights 1 and therefore order-invariant).
export function taskPosterior(demos, { useInputs = true, useLabels = true, weights = null } = {}) {
  const logp = TASKS.map(() => Math.log(1 / TASK_COUNT));
  demos.forEach((demo, i) => {
    const weight = weights ? weights[i] : 1;
    TASKS.forEach((task, k) => {
      let ll = 0;
      if (useInputs) {
        const dist2 = demo.x.reduce((s, v, j) => s + (v - task.mu[j]) ** 2, 0);
        ll += -dist2 / (2 * INPUT_SD * INPUT_SD);
      }
      if (useLabels) {
        const resid = demo.y - dot(task.w, demo.x);
        ll += -(resid * resid) / (2 * LABEL_SD * LABEL_SD);
      }
      logp[k] += weight * ll;
    });
  });
  const max = Math.max(...logp);
  const exp = logp.map((v) => Math.exp(v - max));
  const total = exp.reduce((a, b) => a + b, 0);
  return exp.map((v) => v / total);
}

export function posteriorMeanW(posterior) {
  const mean = Array(DIM).fill(0);
  TASKS.forEach((task, k) => task.w.forEach((v, j) => { mean[j] += posterior[k] * v; }));
  return mean;
}

export const predictMixture = (posterior, x) => dot(posteriorMeanW(posterior), x);

// Exact test MSE of the mixture prediction against noiseless truth
// w_true.x, over x ~ N(mu_true, INPUT_SD^2 I):
// E[((wbar - w_true).x)^2] = INPUT_SD^2 |diff|^2 + (diff.mu_true)^2.
export function exactMse(posterior, trueTask) {
  const mean = posteriorMeanW(posterior);
  const diff = mean.map((v, j) => v - TASKS[trueTask].w[j]);
  return INPUT_SD * INPUT_SD * dot(diff, diff) + dot(diff, TASKS[trueTask].mu) ** 2;
}

export function generateDemos(trueTask, n, random, {
  flipShare = 0, randomLabels = false, centredInputs = false,
} = {}) {
  const demos = [];
  for (let i = 0; i < n; i += 1) {
    const centre = centredInputs ? Array(DIM).fill(0) : TASKS[trueTask].mu;
    const x = centre.map((c) => c + INPUT_SD * gaussian(random));
    let y = dot(TASKS[trueTask].w, x) + LABEL_SD * gaussian(random);
    if (randomLabels) y = 1.4 * gaussian(random);
    else if (random() < flipShare) y = -y;
    demos.push({ x, y });
  }
  return demos;
}

// Mean exact MSE and mean posterior mass on the true task over seeded
// demonstration sets, cycling the true task so no single task dominates.
export function measure({ shots = 16, trials = 400, seedBase = 1000, demoOpts = {}, postOpts = {} } = {}) {
  let mse = 0;
  let postTrue = 0;
  for (let t = 0; t < trials; t += 1) {
    const random = createRandom(seedBase + t * 31 + shots * 7);
    const trueTask = t % TASK_COUNT;
    const demos = generateDemos(trueTask, shots, random, demoOpts);
    const posterior = taskPosterior(demos, postOpts);
    mse += exactMse(posterior, trueTask);
    postTrue += posterior[trueTask];
  }
  return { mse: mse / trials, postTrue: postTrue / trials };
}

// Order experiment: exact Bayes is invariant to demo order; a
// recency-weighted variant (weight rho^(age)) is not, and a flipped demo
// hurts far more at the end than at the start under recency weighting.
export function orderExperiment({ shots = 12, rho = 0.7, trials = 400 } = {}) {
  const weights = Array.from({ length: shots }, (_, i) => rho ** (shots - 1 - i));
  let exactOrderGap = 0;
  let recencyOrderGap = 0;
  let exactClean = 0;
  let recencyClean = 0;
  let exactOneFlip = 0;
  let recencyFlipEnd = 0;
  let recencyFlipStart = 0;
  for (let t = 0; t < trials; t += 1) {
    const random = createRandom(7000 + t * 13);
    const trueTask = t % TASK_COUNT;
    const demos = generateDemos(trueTask, shots, random);
    const reversed = [...demos].reverse();
    const post = taskPosterior(demos);
    const postRev = taskPosterior(reversed);
    exactOrderGap = Math.max(exactOrderGap, ...post.map((v, k) => Math.abs(v - postRev[k])));
    const rec = taskPosterior(demos, { weights });
    const recRev = taskPosterior(reversed, { weights });
    recencyOrderGap += Math.max(...rec.map((v, k) => Math.abs(v - recRev[k])));
    exactClean += exactMse(post, trueTask);
    recencyClean += exactMse(rec, trueTask);
    const flipped = (demo) => ({ x: demo.x, y: -demo.y });
    const flipEnd = [...demos.slice(0, shots - 1), flipped(demos[shots - 1])];
    const flipStart = [flipped(demos[0]), ...demos.slice(1)];
    exactOneFlip += exactMse(taskPosterior(flipEnd), trueTask);
    recencyFlipEnd += exactMse(taskPosterior(flipEnd, { weights }), trueTask);
    recencyFlipStart += exactMse(taskPosterior(flipStart, { weights }), trueTask);
  }
  return {
    exactOrderGap,
    recencyOrderGap: recencyOrderGap / trials,
    exactClean: exactClean / trials,
    recencyClean: recencyClean / trials,
    exactOneFlip: exactOneFlip / trials,
    recencyFlipEnd: recencyFlipEnd / trials,
    recencyFlipStart: recencyFlipStart / trials,
  };
}

const evaluateCache = new Map();

// Everything the page shows, at the reader's settings. Shots curve and
// label-corruption curves share seeds per shot count across conditions
// where the comparison needs it.
export function evaluate({ shots = 16, flipShare = 0.25, rho = 0.7 } = {}) {
  const key = JSON.stringify({ shots, flipShare, rho });
  if (evaluateCache.has(key)) return evaluateCache.get(key);

  const curveShots = [0, 1, 2, 4, 8, 16, 32];
  const shotsCurve = curveShots.map((n) => ({ shots: n, ...measure({ shots: n }) }));
  const atShots = {
    clean: measure({ shots }),
    flipped: measure({ shots, demoOpts: { flipShare } }),
    halfFlipped: measure({ shots, demoOpts: { flipShare: 0.5 } }),
    allFlipped: measure({ shots, demoOpts: { flipShare: 1 } }),
    randomLabels: measure({ shots, demoOpts: { randomLabels: true } }),
    randomLabelsCentred: measure({ shots, demoOpts: { randomLabels: true, centredInputs: true } }),
    inputsOnly: measure({ shots, postOpts: { useLabels: false } }),
    labelsOnly: measure({ shots, postOpts: { useInputs: false } }),
    zeroShot: measure({ shots: 0 }),
  };
  const order = orderExperiment({ rho });
  const equivalence = equivalenceCheck();
  const result = { shotsCurve, atShots, order, equivalence, shots, flipShare, rho };
  evaluateCache.set(key, result);
  return result;
}

// One seeded demonstration sequence for the showpiece: posterior after
// each prefix of demos, for a fixed true task.
export function demoSequence({ seed = 7, shots = 24, flipShare = 0 } = {}) {
  const random = createRandom(seed * 101 + 3);
  const trueTask = seed % TASK_COUNT;
  const demos = generateDemos(trueTask, shots, random, { flipShare });
  const frames = [];
  for (let n = 0; n <= shots; n += 1) {
    const posterior = taskPosterior(demos.slice(0, n));
    frames.push({
      n,
      posterior,
      postTrue: posterior[trueTask],
      mse: exactMse(posterior, trueTask),
    });
  }
  return { demos, frames, trueTask };
}
