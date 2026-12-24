/*
 * Speculative decoding on an exact toy distribution.
 *
 * Target p and draft q live on eight tokens. Draft logits interpolate
 * between a fixed distractor pattern and the target logits (alignment),
 * then both distributions take the same temperature. Everything else is
 * the real algorithm: rejection sampling with the residual distribution,
 * alpha = sum min(p, q), expected accepted prefix under the stated
 * same-alpha-at-every-position assumption, and a cost model in units of
 * one target forward pass. Alignment values are illustrative, not
 * measured EAGLE acceptance rates.
 */

export const TOKENS = ['the', 'cat', 'sat', 'near', 'on', 'a', 'mat', 'quietly'];
const TARGET_LOGITS = [2.4, 1.7, 1.2, 0.7, 0.35, 0.05, -0.35, -0.8];
const DISTRACTOR_LOGITS = [0.4, 1.9, 0.2, 1.5, -0.2, 0.9, -0.6, 0.1];

export function softmax(logits, temperature = 1) {
  const scaled = logits.map((v) => v / temperature);
  const max = Math.max(...scaled);
  const exps = scaled.map((v) => Math.exp(v - max));
  const total = exps.reduce((s, v) => s + v, 0);
  return exps.map((v) => v / total);
}

/** Target p and draft q at a given alignment (0..1) and temperature. */
export function distributions({ alignment = 0.82, temperature = 1 } = {}) {
  const draftLogits = TARGET_LOGITS.map(
    (v, i) => alignment * v + (1 - alignment) * DISTRACTOR_LOGITS[i],
  );
  return {
    p: softmax(TARGET_LOGITS, temperature),
    q: softmax(draftLogits, temperature),
  };
}

/** Per-token acceptance probability alpha = sum_x min(p_x, q_x) = 1 - TV(p,q). */
export const acceptanceAlpha = (p, q) => p.reduce((s, v, i) => s + Math.min(v, q[i]), 0);

export const totalVariation = (p, q) => 0.5 * p.reduce((s, v, i) => s + Math.abs(v - q[i]), 0);

/**
 * Exact output distribution of one rejection-sampling step:
 * accept draft x with prob min(1, p_x/q_x), else sample the residual
 * norm(max(0, p-q)). The result is p exactly, for any q.
 */
export function outputDistribution(p, q) {
  const alpha = acceptanceAlpha(p, q);
  return p.map((v, i) => Math.min(v, q[i])
    + (alpha < 1 ? Math.max(0, v - q[i]) : 0));
}

/** Residual distribution sampled after a rejection; null when alpha = 1. */
export function residualDistribution(p, q) {
  const alpha = acceptanceAlpha(p, q);
  if (alpha >= 1) return null;
  return p.map((v, i) => Math.max(0, v - q[i]) / (1 - alpha));
}

/** Expected accepted draft tokens, same alpha at each of gamma positions. */
export function expectedAccepted(alpha, gamma) {
  let total = 0;
  for (let i = 1; i <= gamma; i += 1) total += alpha ** i;
  return total;
}

/** Tokens per round: accepted prefix plus the target's replacement/bonus token. */
export const expectedTokens = (alpha, gamma) => 1 + expectedAccepted(alpha, gamma);

/**
 * Cost in target-pass units. Verifying gamma+1 positions costs
 * verifyBase (near 1 when memory-bound and idle, growing once the batch
 * saturates compute: verify positions multiply the effective batch).
 * Drafting costs draftCost per token.
 */
export function roundCost({ gamma, draftCost = 0.04, batch = 1, capacity = 64 }) {
  const verify = Math.max(1, (batch * (gamma + 1)) / capacity);
  return { verify, draft: gamma * draftCost, total: verify + gamma * draftCost };
}

export function baselineCost({ batch = 1, capacity = 64 } = {}) {
  return Math.max(1, batch / capacity);
}

/** Speedup vs vanilla decoding at the same batch, per sequence. */
export function speedup({ alpha, gamma, draftCost = 0.04, batch = 1, capacity = 64 }) {
  const tokens = expectedTokens(alpha, gamma);
  const cost = roundCost({ gamma, draftCost, batch, capacity }).total;
  return (tokens / cost) * baselineCost({ batch, capacity });
}

/** Gamma in [0, maxGamma] maximising speedup; ties take the smaller gamma. */
export function optimalGamma({ alpha, draftCost = 0.04, batch = 1, capacity = 64, maxGamma = 16 }) {
  let best = { gamma: 0, speedup: speedup({ alpha, gamma: 0, draftCost, batch, capacity }) };
  for (let gamma = 1; gamma <= maxGamma; gamma += 1) {
    const value = speedup({ alpha, gamma, draftCost, batch, capacity });
    if (value > best.speedup + 1e-12) best = { gamma, speedup: value };
  }
  return best;
}

/* ---------------- seeded simulation ---------------- */

export function createRandom(seed = 7) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sampleIndex(dist, random) {
  let r = random();
  for (let i = 0; i < dist.length; i += 1) {
    r -= dist[i];
    if (r <= 0) return i;
  }
  return dist.length - 1;
}

/**
 * Simulate rounds on the toy: each position drafts from q, accepts with
 * min(1, p_x/q_x), and on rejection emits a residual sample and stops.
 * Returns empirical first-token distribution (must match p), mean
 * accepted prefix, and mean tokens per round.
 */
export function simulate({ p, q, gamma, rounds = 20000, seed = 7 }) {
  const random = createRandom(seed);
  const residual = residualDistribution(p, q);
  const firstCounts = new Array(p.length).fill(0);
  let acceptedTotal = 0;
  for (let round = 0; round < rounds; round += 1) {
    let accepted = 0;
    let emitted = null;
    for (let i = 0; i < gamma; i += 1) {
      const draft = sampleIndex(q, random);
      const acceptProb = q[draft] > 0 ? Math.min(1, p[draft] / q[draft]) : 1;
      if (random() < acceptProb) {
        accepted += 1;
        if (i === 0) emitted = draft;
      } else {
        if (i === 0) emitted = sampleIndex(residual, random);
        break;
      }
    }
    if (emitted === null) emitted = sampleIndex(p, random); // gamma = 0
    firstCounts[emitted] += 1;
    acceptedTotal += accepted;
  }
  const firstDist = firstCounts.map((c) => c / rounds);
  return {
    firstDist,
    tvFromTarget: totalVariation(firstDist, p),
    meanAccepted: acceptedTotal / rounds,
    meanTokens: 1 + acceptedTotal / rounds,
  };
}

/* ---------------- draft trees ---------------- */

/** Nodes in a full width-b, depth-d draft tree (excluding the root). */
export function treeNodes(width, depth) {
  if (width === 1) return depth;
  return (width * (width ** depth - 1)) / (width - 1);
}

/**
 * Simplified independent-branch tree model, labelled as such on the page:
 * at each depth, width candidates each survive with probability alpha
 * independently, so the level survives with 1-(1-alpha)^width. Real tree
 * verification (EAGLE-2 dynamic trees) is not independent across branches.
 */
export function treeExpectedTokens(alpha, width, depth) {
  const level = 1 - (1 - alpha) ** width;
  return expectedTokens(level, depth);
}

/** Best (width, depth) under a verified-node budget, by expected tokens. */
export function bestTree({ alpha, budget }) {
  let best = { width: 1, depth: budget, nodes: budget, tokens: treeExpectedTokens(alpha, 1, budget) };
  for (let width = 2; width <= 6; width += 1) {
    for (let depth = 1; depth <= 12; depth += 1) {
      const nodes = treeNodes(width, depth);
      if (nodes > budget) continue;
      const tokens = treeExpectedTokens(alpha, width, depth);
      if (tokens > best.tokens + 1e-12) best = { width, depth, nodes, tokens };
    }
  }
  return best;
}

/** Plan for the showpiece: one seeded draft tree and its accepted path. */
export function planTree({ alignment = 0.82, temperature = 1, gamma = 5, width = 3, seed = 7 } = {}) {
  const { p, q } = distributions({ alignment, temperature });
  const alpha = acceptanceAlpha(p, q);
  const random = createRandom(seed);
  // Accepted path length from the same rejection process, chain view.
  let accepted = 0;
  for (let i = 0; i < gamma; i += 1) {
    const draft = sampleIndex(q, random);
    if (random() < Math.min(1, p[draft] / q[draft])) accepted += 1;
    else break;
  }
  const nodes = [];
  const walk = (depth, parent, pathProb) => {
    if (depth > gamma) return;
    for (let b = 0; b < width; b += 1) {
      const token = sampleIndex(q, random);
      const node = {
        id: nodes.length, depth, branch: b, parent, token,
        prob: pathProb * q[token],
        onAcceptedPath: b === 0 && depth <= accepted,
        beyondRejection: b === 0 && depth > accepted,
      };
      nodes.push(node);
      walk(depth + 1, node.id, node.prob);
    }
  };
  walk(1, -1, 1);
  return {
    p, q, alpha, accepted, gamma, width, nodes,
    tokens: expectedTokens(alpha, gamma),
    treeTokens: treeExpectedTokens(alpha, width, gamma),
    nodesVerified: treeNodes(width, gamma),
  };
}
