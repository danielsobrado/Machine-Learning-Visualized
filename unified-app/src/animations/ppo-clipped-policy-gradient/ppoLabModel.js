// Exact toy labs for PPO: shared-parameter training, KL estimators, GAE.
// Toy: 4 contexts, Bernoulli action, policy logit = base[s] + theta (one
// shared parameter). Rewards known, so exact objective J(theta), exact KL and
// exact advantages are all computable. Batch is seeded from the old policy.

import { sigmoid, bernoulliKl, clippedSurrogate } from './ppoModel.js';

export const CONTEXTS = [
  { base: -1.2, reward: [1.8, 0.2] },
  { base: -0.4, reward: [0.4, 1.6] },
  { base: 0.4, reward: [0.5, 1.4] },
  { base: 1.2, reward: [0.3, 1.7] },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function exactObjective(theta) {
  return CONTEXTS.reduce((sum, c) => {
    const p = sigmoid(c.base + theta);
    return sum + p * c.reward[1] + (1 - p) * c.reward[0];
  }, 0) / CONTEXTS.length;
}

export function exactMeanKl(thetaOld, theta) {
  return CONTEXTS.reduce((sum, c) => sum + bernoulliKl(c.base + thetaOld, c.base + theta), 0) / CONTEXTS.length;
}

export function exactAdvantage(context, action, thetaOld) {
  const c = CONTEXTS[context];
  const p = sigmoid(c.base + thetaOld);
  const v = p * c.reward[1] + (1 - p) * c.reward[0];
  return c.reward[action] - v;
}

export function collectBatch({ batchSize = 256, thetaOld = 0, seed = 7 } = {}) {
  const rng = mulberry32(seed);
  const batch = [];
  for (let i = 0; i < batchSize; i += 1) {
    const context = Math.floor(rng() * CONTEXTS.length);
    const p = sigmoid(CONTEXTS[context].base + thetaOld);
    const action = rng() < p ? 1 : 0;
    batch.push({ context, action, advantage: exactAdvantage(context, action, thetaOld) });
  }
  return batch;
}

// Gradient of mean surrogate wrt shared theta. mode: 'unclipped'|'clipped'|'kl'
export function surrogateGradient(batch, theta, { thetaOld = 0, epsilon = 0.2, mode = 'clipped', beta = 1 } = {}) {
  let grad = 0;
  let active = 0;
  let clippedCount = 0;
  let objective = 0;
  for (const s of batch) {
    const oldLogit = CONTEXTS[s.context].base + thetaOld;
    const newLogit = CONTEXTS[s.context].base + theta;
    const pOld = sigmoid(oldLogit);
    const pNew = sigmoid(newLogit);
    const piOld = s.action === 1 ? pOld : 1 - pOld;
    const piNew = s.action === 1 ? pNew : 1 - pNew;
    const ratio = piNew / piOld;
    // d piNew(a)/d theta
    const dpi = (s.action === 1 ? 1 : -1) * pNew * (1 - pNew);
    const sur = clippedSurrogate({ ratio, advantage: s.advantage, epsilon });
    if (sur.clippingActive) clippedCount += 1;
    if (mode === 'clipped') {
      objective += sur.objective;
      if (!sur.clippingActive) { grad += s.advantage * dpi / piOld; active += 1; }
    } else {
      objective += ratio * s.advantage;
      grad += s.advantage * dpi / piOld;
      active += 1;
    }
    if (mode === 'kl') {
      // exact per-context KL(old||new); d/dtheta = -(pOld - pNew)? derive:
      // KL = p log(p/q)+(1-p)log((1-p)/(1-q)), dq/dtheta=q(1-q)
      // dKL/dtheta = -p(1-q) + (1-p)q = q - p
      objective -= beta * bernoulliKl(oldLogit, newLogit);
      grad -= beta * (pNew - pOld);
    }
  }
  const n = batch.length;
  return {
    gradient: grad / n,
    objective: objective / n,
    activeFraction: active / n,
    clipFraction: clippedCount / n,
  };
}

export function trainVariant(batch, { thetaOld = 0, epsilon = 0.2, epochs = 10, learningRate = 0.5, mode = 'clipped', beta = 1 } = {}) {
  let theta = thetaOld;
  const rows = [];
  for (let epoch = 0; epoch <= epochs; epoch += 1) {
    const stats = surrogateGradient(batch, theta, { thetaOld, epsilon, mode, beta });
    // ratio range over batch
    let maxRatio = 0; let minRatio = Infinity;
    for (const s of batch) {
      const pOld = sigmoid(CONTEXTS[s.context].base + thetaOld);
      const pNew = sigmoid(CONTEXTS[s.context].base + theta);
      const r = (s.action === 1 ? pNew : 1 - pNew) / (s.action === 1 ? pOld : 1 - pOld);
      maxRatio = Math.max(maxRatio, r); minRatio = Math.min(minRatio, r);
    }
    rows.push({
      epoch, theta,
      exactJ: exactObjective(theta),
      exactKl: exactMeanKl(thetaOld, theta),
      ...stats, maxRatio, minRatio,
    });
    if (epoch === epochs) break;
    theta += learningRate * stats.gradient;
  }
  return { mode, rows, final: rows.at(-1) };
}

export function compareVariants({ epsilon = 0.2, epochs = 10, learningRate = 0.5, batchSize = 256, beta = 1 } = {}) {
  const batch = collectBatch({ batchSize });
  return {
    batch,
    startJ: exactObjective(0),
    variants: ['unclipped', 'clipped', 'kl'].map((mode) => trainVariant(batch, { epsilon, epochs, learningRate, mode, beta })),
  };
}

// KL estimators on the batch at a given theta. r = pi_new/pi_old, a ~ pi_old.
// k1 = -log r (can be negative), k3 = (r-1) - log r (>=0). Both unbiased for KL(old||new).
export function klEstimators(batch, theta, thetaOld = 0) {
  let k1 = 0; let k3 = 0; let minK1 = Infinity;
  for (const s of batch) {
    const pOld = sigmoid(CONTEXTS[s.context].base + thetaOld);
    const pNew = sigmoid(CONTEXTS[s.context].base + theta);
    const r = (s.action === 1 ? pNew : 1 - pNew) / (s.action === 1 ? pOld : 1 - pOld);
    const a = -Math.log(r);
    k1 += a; minK1 = Math.min(minK1, a);
    k3 += (r - 1) - Math.log(r);
  }
  return { k1: k1 / batch.length, k3: k3 / batch.length, minK1, exact: exactMeanKl(thetaOld, theta) };
}

// GAE on a fixed trajectory. values length T+1 (bootstrap last), rewards T.
export function gae(rewards, values, { gamma = 0.99, lambda = 0.95 } = {}) {
  const T = rewards.length;
  const deltas = rewards.map((r, t) => r + gamma * values[t + 1] - values[t]);
  const advantages = new Array(T).fill(0);
  let acc = 0;
  for (let t = T - 1; t >= 0; t -= 1) {
    acc = deltas[t] + gamma * lambda * acc;
    advantages[t] = acc;
  }
  return { deltas, advantages };
}

// Seeded GAE bias/variance: horizon H, true value known, critic biased by b,
// reward noise sigma. True advantage at t=0 is 0 by construction (rewards are
// pure noise around the value increments), so MSE = bias^2 + variance.
export function gaeMse({ lambda = 0.95, gamma = 0.99, horizon = 20, criticScale = 0.5, noise = 1, trials = 4000, seed = 11 } = {}) {
  const rng = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rng(), 1e-12); const v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  // True values V_t = 2*0.92^t; reward mean V_t - gamma V_{t+1}; critic = criticScale * V_t (underfit).
  const trueV = Array.from({ length: horizon + 1 }, (_, t) => 2 * 0.92 ** t);
  let sum = 0; let sumSq = 0;
  for (let i = 0; i < trials; i += 1) {
    const rewards = Array.from({ length: horizon }, (_, t) => trueV[t] - gamma * trueV[t + 1] + noise * gauss());
    const values = trueV.map((v) => criticScale * v);
    const { advantages } = gae(rewards, values, { gamma, lambda });
    // Estimand: Q(s0) = trueV[0]. Estimator A_lambda + V_critic(s0): lambda=1 is the
    // Monte Carlo return (unbiased), lambda=0 bootstraps the biased critic.
    const err = advantages[0] + values[0] - trueV[0];
    sum += err; sumSq += err ** 2;
  }
  const mean = sum / trials;
  return { mean, mse: sumSq / trials, variance: sumSq / trials - mean ** 2 };
}

export function valueClipLoss({ oldValue, newValue, target, clip = 0.2 }) {
  const unclipped = (newValue - target) ** 2;
  const clippedValue = Math.min(Math.max(newValue, oldValue - clip), oldValue + clip);
  const clipped = (clippedValue - target) ** 2;
  return { unclipped, clipped, loss: Math.max(unclipped, clipped), clippedValue };
}

export function normalizeAdvantages(advantages) {
  const mean = advantages.reduce((a, b) => a + b, 0) / advantages.length;
  const sd = Math.sqrt(advantages.reduce((a, b) => a + (b - mean) ** 2, 0) / advantages.length);
  if (sd < 1e-12) return { normalized: advantages.map(() => 0), mean, sd, degenerate: true };
  return { normalized: advantages.map((a) => (a - mean) / sd), mean, sd, degenerate: false };
}

// d(objective)/dr regions
export function surrogateSlope(ratio, advantage, epsilon) {
  const sur = clippedSurrogate({ ratio, advantage, epsilon });
  return sur.clippingActive ? 0 : advantage;
}
