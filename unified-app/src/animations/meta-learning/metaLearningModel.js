// Meta-learning on exact seeded task distributions.
//
// Planted worlds, disclosed. Regression tasks are the classic MAML
// sinusoid family: y = A sin(x + phase), A in [0.1, 5], phase in
// [0, pi], x in [-5, 5], support/query targets with Gaussian noise
// sigma = 0.3. The model is linear in a six-function basis
// [sin x, cos x, sin 2x, cos 2x, x/5, 1], so every task's true
// parameter vector is known exactly ([A cos phase, A sin phase, 0, 0,
// 0, 0]) and the inner-loop Hessian is exact: second-order MAML here is
// the real (I - alpha H_support) factor, not an autograd approximation
// of a network. That linearity is the disclosed simplification: it makes
// the meta-gradient auditable, and it means adaptation is partly
// "the basis already spans the task family", which the page says out
// loud. Classification episodes are 5-way Gaussian clusters in the
// plane plus four pure-nuisance dimensions (same distribution for every
// class, larger variance). Identity embedding is the baseline; the
// embedding-learning half of ProtoNets is shrunk to a learned diagonal
// metric trained episodically, exact gradient, disclosed.
//
// A Meta-SGD-style variant also meta-learns per-coordinate inner
// learning rates with exact gradients; it is the one method here that
// can learn *how* to adapt, not just where to start, and the measured
// gap between it and the scalar-rate methods is the headline.
//
// Comparisons are paired: MAML, FOMAML, Reptile and pooled joint
// training consume the identical stream of meta-training task batches
// from the same zero initialisation, and every method is evaluated on
// the identical held-out tasks, supports and queries. Query error is
// reported two ways: against the noisy query targets (what a
// practitioner sees) and against the true function on a fixed grid
// (ground truth only the toy can see). The gap between those two under
// support/query leakage is one of the measured findings.

export const TOY = {
  seed: 20261231,
  heldOutSeed: 20261231 + 777,
  shiftSeed: 20261231 + 1313,
  episodeSeed: 20261231 + 4242,
  amplitude: [0.1, 5],
  phase: [0, Math.PI],
  shiftedPhase: [Math.PI, 2 * Math.PI],
  xRange: 5,
  noise: 0.3,
  supportSize: 10,
  querySize: 50,
  metaIterations: 800,
  metaBatch: 16,
  innerLr: 0.25,
  alphaLr: 0.01,
  outerLr: 0.05,
  reptileLr: 0.2,
  pooledLr: 0.05,
  evalTasks: 200,
  ways: 5,
  episodes: 300,
  clusterRadius: 2.2,
  shiftedRadius: 1.15,
  clusterSigma: 0.55,
  nuisanceDims: 4,
  nuisanceSigma: 1.5,
  metricEpisodes: 400,
  metricLr: 0.05,
  queriesPerClass: 15,
};

export const BASIS_NAMES = ['sin x', 'cos x', 'sin 2x', 'cos 2x', 'x/5', '1'];
export const DIM = BASIS_NAMES.length;

export function createRandom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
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

export function basis(x) {
  return [Math.sin(x), Math.cos(x), Math.sin(2 * x), Math.cos(2 * x), x / 5, 1];
}

export function predict(theta, x) {
  const phi = basis(x);
  return theta.reduce((sum, t, j) => sum + t * phi[j], 0);
}

export function trueTheta(amplitude, phase) {
  return [amplitude * Math.cos(phase), amplitude * Math.sin(phase), 0, 0, 0, 0];
}

export function sampleTask(rng, { shifted = false } = {}) {
  const amplitude = TOY.amplitude[0] + rng.next() * (TOY.amplitude[1] - TOY.amplitude[0]);
  const [lo, hi] = shifted ? TOY.shiftedPhase : TOY.phase;
  const phase = lo + rng.next() * (hi - lo);
  const draw = (n) => Array.from({ length: n }, () => {
    const x = (rng.next() * 2 - 1) * TOY.xRange;
    return { x, phi: basis(x), y: amplitude * Math.sin(x + phase) + rng.gaussian() * TOY.noise };
  });
  return {
    amplitude,
    phase,
    theta: trueTheta(amplitude, phase),
    support: draw(TOY.supportSize),
    query: draw(TOY.querySize),
  };
}

export function mseOn(theta, points) {
  return points.reduce((sum, p) => sum + (predict(theta, p.x) - p.y) ** 2, 0) / points.length;
}

// Exact MSE against the true task function on a fixed grid: the ground
// truth a real meta-learner never gets to see.
export function trueMse(theta, task) {
  let sum = 0;
  const n = 201;
  for (let i = 0; i < n; i += 1) {
    const x = -TOY.xRange + (2 * TOY.xRange * i) / (n - 1);
    sum += (predict(theta, x) - task.amplitude * Math.sin(x + task.phase)) ** 2;
  }
  return sum / n;
}

export function gradient(theta, points) {
  const grad = new Array(DIM).fill(0);
  for (const p of points) {
    const phi = p.phi ?? basis(p.x);
    const err = phi.reduce((sum, f, j) => sum + theta[j] * f, 0) - p.y;
    for (let j = 0; j < DIM; j += 1) grad[j] += (2 / points.length) * phi[j] * err;
  }
  return grad;
}

export function hessian(points) {
  const h = Array.from({ length: DIM }, () => new Array(DIM).fill(0));
  for (const p of points) {
    const phi = p.phi ?? basis(p.x);
    for (let i = 0; i < DIM; i += 1) {
      for (let j = 0; j < DIM; j += 1) h[i][j] += (2 / points.length) * phi[i] * phi[j];
    }
  }
  return h;
}

// One inner-loop gradient step. Exact: theta - alpha * grad_support.
export function innerStep(theta, support, alpha = TOY.innerLr) {
  const grad = gradient(theta, support);
  return theta.map((t, j) => t - alpha * grad[j]);
}

export function adapt(theta, support, steps, alpha = TOY.innerLr) {
  let current = [...theta];
  for (let s = 0; s < steps; s += 1) current = innerStep(current, support, alpha);
  return current;
}

// Exact MAML meta-gradient for one task and `steps` inner steps on a
// fixed support set: (I - alpha H_support)^steps applied to the query
// gradient at the adapted parameters. FOMAML drops the Jacobian factor
// and uses the query gradient as-is.
export function metaGradient(theta, task, { steps = 1, secondOrder = true, alpha = TOY.innerLr } = {}) {
  const adapted = adapt(theta, task.support, steps, alpha);
  let grad = gradient(adapted, task.query);
  if (!secondOrder || steps === 0) return grad;
  const h = hessian(task.support);
  for (let s = 0; s < steps; s += 1) {
    grad = grad.map((g, i) => g - alpha * h[i].reduce((sum, hij, j) => sum + hij * grad[j], 0));
  }
  return grad;
}

// Reptile: move the initialisation toward the adapted parameters. No
// query set, no second derivatives; the support set is the whole task
// signal.
export function reptileUpdate(theta, task, { steps = 1, beta = TOY.reptileLr, alpha = TOY.innerLr } = {}) {
  const adapted = adapt(theta, task.support, steps, alpha);
  return theta.map((t, j) => t + beta * (adapted[j] - t));
}

// Meta-SGD style: MAML that also meta-learns a per-coordinate inner
// learning-rate vector. Exact gradients for one inner step:
// theta' = theta - alpha (.) grad_support(theta), so
// dL/dtheta = (I - diag(alpha) H_support) grad_query(theta') and
// dL/dalpha_j = -grad_support_j * grad_query_j.
export function adaptWithRates(theta, support, steps, rates) {
  let current = [...theta];
  for (let s = 0; s < steps; s += 1) {
    const grad = gradient(current, support);
    current = current.map((t, j) => t - rates[j] * grad[j]);
  }
  return current;
}

function metaTrainRates(batches) {
  let theta = new Array(DIM).fill(0);
  let rates = new Array(DIM).fill(TOY.innerLr);
  for (const batch of batches) {
    const gradTheta = new Array(DIM).fill(0);
    const gradRates = new Array(DIM).fill(0);
    for (const task of batch) {
      const supportGrad = gradient(theta, task.support);
      const adapted = theta.map((t, j) => t - rates[j] * supportGrad[j]);
      const queryGrad = gradient(adapted, task.query);
      const h = hessian(task.support);
      for (let i = 0; i < DIM; i += 1) {
        const jac = h[i].reduce((sum, hij, j) => sum + hij * queryGrad[j], 0);
        gradTheta[i] += (queryGrad[i] - rates[i] * jac) / batch.length;
        gradRates[i] += (-supportGrad[i] * queryGrad[i]) / batch.length;
      }
    }
    theta = theta.map((t, j) => t - TOY.outerLr * gradTheta[j]);
    rates = rates.map((r, j) => Math.max(0, r - TOY.alphaLr * gradRates[j]));
  }
  return { theta, rates };
}

function metaTrain(batches, method) {
  let theta = new Array(DIM).fill(0);
  for (const batch of batches) {
    if (method === 'reptile') {
      // Sequential per-task moves, as in the paper; order is the shared
      // batch order every method sees.
      for (const task of batch) {
        theta = reptileUpdate(theta, task, { beta: TOY.reptileLr / batch.length });
      }
    } else if (method === 'pooled') {
      const pooled = batch.flatMap((task) => task.support);
      const grad = gradient(theta, pooled);
      theta = theta.map((t, j) => t - TOY.pooledLr * grad[j]);
    } else {
      const grad = new Array(DIM).fill(0);
      for (const task of batch) {
        const g = metaGradient(theta, task, { secondOrder: method === 'maml' });
        for (let j = 0; j < DIM; j += 1) grad[j] += g[j] / batch.length;
      }
      theta = theta.map((t, j) => t - TOY.outerLr * grad[j]);
    }
  }
  return theta;
}

function evaluate(theta, tasks, stepsList = [0, 1, 5], rates = null) {
  const bySteps = {};
  for (const steps of stepsList) {
    let query = 0;
    let truth = 0;
    for (const task of tasks) {
      const adapted = rates ? adaptWithRates(theta, task.support, steps, rates) : adapt(theta, task.support, steps);
      query += mseOn(adapted, task.query) / tasks.length;
      truth += trueMse(adapted, task) / tasks.length;
    }
    bySteps[steps] = { queryMse: query, trueMse: truth };
  }
  return bySteps;
}

// --- Prototypical episodes -------------------------------------------

export function sampleEpisode(rng, { shots = 5, radius = TOY.clusterRadius } = {}) {
  const rotation = rng.next() * 2 * Math.PI;
  const centers = Array.from({ length: TOY.ways }, (_, c) => {
    const angle = rotation + (2 * Math.PI * c) / TOY.ways + rng.gaussian() * 0.15;
    const r = radius * (1 + rng.gaussian() * 0.1);
    return [r * Math.cos(angle), r * Math.sin(angle)];
  });
  const draw = (c, n) => Array.from({ length: n }, () => ({
    label: c,
    point: [
      centers[c][0] + rng.gaussian() * TOY.clusterSigma,
      centers[c][1] + rng.gaussian() * TOY.clusterSigma,
      ...Array.from({ length: TOY.nuisanceDims }, () => rng.gaussian() * TOY.nuisanceSigma),
    ],
  }));
  const support = centers.flatMap((_, c) => draw(c, shots));
  const query = centers.flatMap((_, c) => draw(c, TOY.queriesPerClass));
  return { centers, support, query };
}

export function prototypes(support, ways = TOY.ways) {
  return Array.from({ length: ways }, (_, c) => {
    const members = support.filter((s) => s.label === c);
    if (members.length === 0) return null;
    return members[0].point.map(
      (_, d) => members.reduce((sum, s) => sum + s.point[d], 0) / members.length,
    );
  });
}

export function weightedDistance(point, proto, weights = null) {
  return point.reduce(
    (sum, v, d) => sum + (weights ? weights[d] : 1) * (v - proto[d]) ** 2,
    0,
  );
}

export function nearestPrototype(point, protos, weights = null) {
  let best = -1;
  let bestDist = Infinity;
  protos.forEach((proto, c) => {
    if (!proto) return;
    const d = weightedDistance(point, proto, weights);
    if (d < bestDist) { bestDist = d; best = c; }
  });
  return best;
}

// Episodic training of a diagonal metric for the prototype classifier:
// softmax over negative weighted squared distances to class means,
// cross-entropy on query labels. This is the representation-learning
// half of prototypical networks, shrunk to six weights so the gradient
// is exact and auditable: dL/dw_d = sum over queries and classes of
// (p_c - 1[c = y]) * (-(q_d - proto_cd)^2), averaged.
export function metricGradient(weights, episodes) {
  const grad = new Array(weights.length).fill(0);
  let count = 0;
  for (const episode of episodes) {
    const protos = prototypes(episode.support);
    for (const q of episode.query) {
      const logits = protos.map((proto) => -weightedDistance(q.point, proto, weights));
      const max = Math.max(...logits);
      const exps = logits.map((l) => Math.exp(l - max));
      const total = exps.reduce((a, b) => a + b, 0);
      protos.forEach((proto, c) => {
        const coeff = exps[c] / total - (c === q.label ? 1 : 0);
        for (let d = 0; d < weights.length; d += 1) {
          grad[d] += coeff * (-((q.point[d] - proto[d]) ** 2));
        }
      });
      count += 1;
    }
  }
  return grad.map((g) => g / count);
}

export function trainMetric(episodes, dims = 2 + TOY.nuisanceDims) {
  let weights = new Array(dims).fill(1);
  for (let i = 0; i < TOY.metricEpisodes; i += 1) {
    const batch = episodes.slice((i * 10) % episodes.length, ((i * 10) % episodes.length) + 10);
    const grad = metricGradient(weights, batch.length ? batch : episodes.slice(0, 10));
    weights = weights.map((w, d) => Math.max(0.001, w - TOY.metricLr * grad[d]));
  }
  return weights;
}

function episodeAccuracy(episodes, mode, weights = null) {
  let correct = 0;
  let total = 0;
  for (const episode of episodes) {
    if (mode === 'one-nn') {
      for (const q of episode.query) {
        let best = null;
        let bestDist = Infinity;
        for (const s of episode.support) {
          const d = weightedDistance(q.point, s.point, weights);
          if (d < bestDist) { bestDist = d; best = s.label; }
        }
        if (best === q.label) correct += 1;
        total += 1;
      }
    } else {
      // 'proto' is honest; 'leaked' folds the query points themselves
      // into the class means before classifying them.
      const pool = mode === 'leaked' ? [...episode.support, ...episode.query] : episode.support;
      const protos = prototypes(pool);
      for (const q of episode.query) {
        if (nearestPrototype(q.point, protos, weights) === q.label) correct += 1;
        total += 1;
      }
    }
  }
  return correct / total;
}

export function buildMetaLab() {
  // One shared stream of meta-training batches for every method.
  const trainRng = createRandom(TOY.seed);
  const batches = Array.from({ length: TOY.metaIterations }, () => (
    Array.from({ length: TOY.metaBatch }, () => sampleTask(trainRng))
  ));

  const heldOutRng = createRandom(TOY.heldOutSeed);
  const heldOut = Array.from({ length: TOY.evalTasks }, () => sampleTask(heldOutRng));
  const shiftRng = createRandom(TOY.shiftSeed);
  const shifted = Array.from({ length: TOY.evalTasks }, () => sampleTask(shiftRng, { shifted: true }));

  const inits = {
    zero: new Array(DIM).fill(0),
    pooled: metaTrain(batches, 'pooled'),
    maml: metaTrain(batches, 'maml'),
    fomaml: metaTrain(batches, 'fomaml'),
    reptile: metaTrain(batches, 'reptile'),
  };

  const methods = {};
  for (const [name, theta] of Object.entries(inits)) {
    methods[name] = {
      theta,
      heldOut: evaluate(theta, heldOut),
      shifted: evaluate(theta, shifted),
    };
  }
  const ratesRun = metaTrainRates(batches);
  inits.mamlRates = ratesRun.theta;
  methods.mamlRates = {
    theta: ratesRun.theta,
    rates: ratesRun.rates,
    heldOut: evaluate(ratesRun.theta, heldOut, [0, 1, 5], ratesRun.rates),
    shifted: evaluate(ratesRun.theta, shifted, [0, 1, 5], ratesRun.rates),
  };
  // Oracle: adapt from the task's own true parameters (unreachable).
  const oracle = {};
  for (const steps of [0, 1, 5]) {
    let query = 0;
    let truth = 0;
    for (const task of heldOut) {
      const adapted = adapt(task.theta, task.support, steps);
      query += mseOn(adapted, task.query) / heldOut.length;
      truth += trueMse(adapted, task) / heldOut.length;
    }
    oracle[steps] = { queryMse: query, trueMse: truth };
  }

  // Support/query leakage on the regression side: adapt the MAML init
  // on the query set itself (5 steps) and report error on that same
  // set, against the honest protocol and against ground truth.
  const leakage = (() => {
    let honestQuery = 0;
    let honestTrue = 0;
    let leakedQuery = 0;
    let leakedTrue = 0;
    for (const task of heldOut) {
      const honest = adapt(inits.maml, task.support, 5);
      const leaked = adapt(inits.maml, task.query, 5);
      honestQuery += mseOn(honest, task.query) / heldOut.length;
      honestTrue += trueMse(honest, task) / heldOut.length;
      leakedQuery += mseOn(leaked, task.query) / heldOut.length;
      leakedTrue += trueMse(leaked, task) / heldOut.length;
    }
    return { honestQuery, honestTrue, leakedQuery, leakedTrue };
  })();

  // Second-order price tag: mean relative difference between the exact
  // MAML meta-gradient and the FOMAML one, at the trained MAML init on
  // held-out tasks, and the cosine between them.
  const gradientGap = (() => {
    let relDiff = 0;
    let cosine = 0;
    for (const task of heldOut) {
      const exact = metaGradient(inits.maml, task, { secondOrder: true });
      const approx = metaGradient(inits.maml, task, { secondOrder: false });
      const norm = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
      const diff = norm(exact.map((g, j) => g - approx[j]));
      relDiff += (diff / norm(approx)) / heldOut.length;
      cosine += (exact.reduce((s, g, j) => s + g * approx[j], 0)
        / (norm(exact) * norm(approx))) / heldOut.length;
    }
    return { relDiff, cosine };
  })();

  // Prototypical episodes: shots sweep, 1-NN comparison, leakage, and
  // task shift (clusters pulled toward each other).
  const episodeRng = createRandom(TOY.episodeSeed);
  const metricTrainEpisodes = Array.from(
    { length: 200 },
    () => sampleEpisode(episodeRng, { shots: 5 }),
  );
  const metricWeights = trainMetric(metricTrainEpisodes);
  const proto = { metricWeights };
  for (const shots of [1, 5]) {
    const episodes = Array.from({ length: TOY.episodes }, () => sampleEpisode(episodeRng, { shots }));
    proto[shots] = {
      proto: episodeAccuracy(episodes, 'proto'),
      learned: episodeAccuracy(episodes, 'proto', metricWeights),
      oneNn: episodeAccuracy(episodes, 'one-nn'),
      leaked: episodeAccuracy(episodes, 'leaked'),
    };
  }
  const shiftedEpisodes = Array.from(
    { length: TOY.episodes },
    () => sampleEpisode(episodeRng, { shots: 5, radius: TOY.shiftedRadius }),
  );
  proto.shifted = {
    proto: episodeAccuracy(shiftedEpisodes, 'proto'),
    learned: episodeAccuracy(shiftedEpisodes, 'proto', metricWeights),
    oneNn: episodeAccuracy(shiftedEpisodes, 'one-nn'),
    leaked: episodeAccuracy(shiftedEpisodes, 'leaked'),
  };

  // Hero task for the plate/showpiece: first held-out task with a
  // large amplitude, so adaptation is visible.
  const hero = heldOut.find((task) => task.amplitude > 3.5) ?? heldOut[0];
  const heroCurves = {
    zero: [0, 1, 5].map((steps) => adapt(inits.zero, hero.support, steps)),
    pooled: [0, 1, 5].map((steps) => adapt(inits.pooled, hero.support, steps)),
    maml: [0, 1, 5].map((steps) => adapt(inits.maml, hero.support, steps)),
    reptile: [0, 1, 5].map((steps) => adapt(inits.reptile, hero.support, steps)),
  };

  return { inits, methods, oracle, leakage, gradientGap, proto, hero, heroCurves };
}
