function assertGamma(gamma) {
  if (!Number.isFinite(gamma) || gamma < 0 || gamma > 1) throw new RangeError('gamma must be in [0, 1]');
}

export function discountedReturn(rewards, gamma) {
  assertGamma(gamma);
  if (!Array.isArray(rewards) || rewards.some((value) => !Number.isFinite(value))) throw new TypeError('rewards must be finite');
  return rewards.reduce((sum, reward, index) => sum + (gamma ** index) * reward, 0);
}

export function potentialBonus({ currentState, nextState, potentials, gamma, weight = 1 }) {
  assertGamma(gamma);
  if (!Number.isFinite(weight)) throw new TypeError('weight must be finite');
  const current = potentials[currentState];
  const next = potentials[nextState];
  if (![current, next].every(Number.isFinite)) throw new RangeError('every state needs a finite potential');
  return weight * (gamma * next - current);
}

export function potentialShapedRewards({ states, rewards, potentials, gamma, weight = 1 }) {
  if (!Array.isArray(states) || states.length !== rewards.length + 1) throw new RangeError('states must have one more item than rewards');
  return rewards.map((reward, index) => reward + potentialBonus({
    currentState: states[index],
    nextState: states[index + 1],
    potentials,
    gamma,
    weight,
  }));
}

export function potentialShapedReturn(args) {
  return discountedReturn(potentialShapedRewards(args), args.gamma);
}

export function telescopingOffset({ states, potentials, gamma, weight = 1 }) {
  assertGamma(gamma);
  const start = potentials[states[0]];
  const terminal = potentials[states[states.length - 1]];
  if (![start, terminal].every(Number.isFinite)) throw new RangeError('start and final potentials must be finite');
  return weight * (-start + (gamma ** (states.length - 1)) * terminal);
}

export function naiveProgressRewards({ states, rewards, potentials, bonusWeight }) {
  if (!Number.isFinite(bonusWeight) || bonusWeight < 0) throw new RangeError('bonusWeight must be non-negative');
  return rewards.map((reward, index) => {
    const improvement = potentials[states[index + 1]] - potentials[states[index]];
    return reward + bonusWeight * Math.max(0, improvement);
  });
}

export function naiveProgressReturn(args) {
  return discountedReturn(naiveProgressRewards(args), args.gamma);
}

export function evaluateTrajectory({ trajectory, potentials, gamma, weight, naiveProgressBonus }) {
  const taskReturn = discountedReturn(trajectory.rewards, gamma);
  const shapedRewards = potentialShapedRewards({
    states: trajectory.states,
    rewards: trajectory.rewards,
    potentials,
    gamma,
    weight,
  });
  const shapedReturn = discountedReturn(shapedRewards, gamma);
  const naiveRewards = naiveProgressRewards({
    states: trajectory.states,
    rewards: trajectory.rewards,
    potentials,
    bonusWeight: naiveProgressBonus,
  });
  const naiveReturn = discountedReturn(naiveRewards, gamma);
  return {
    ...trajectory,
    taskReturn,
    shapedRewards,
    shapedReturn,
    expectedOffset: telescopingOffset({ states: trajectory.states, potentials, gamma, weight }),
    actualOffset: shapedReturn - taskReturn,
    naiveRewards,
    naiveReturn,
  };
}

export function buildRewardShapingLab({ trajectories, potentials, gamma, weight, naiveProgressBonus }) {
  const rows = trajectories.map((trajectory) => evaluateTrajectory({ trajectory, potentials, gamma, weight, naiveProgressBonus }));
  const byTask = [...rows].sort((a, b) => b.taskReturn - a.taskReturn);
  const byPotential = [...rows].sort((a, b) => b.shapedReturn - a.shapedReturn);
  const byNaive = [...rows].sort((a, b) => b.naiveReturn - a.naiveReturn);
  return {
    rows,
    taskBest: byTask[0].id,
    potentialBest: byPotential[0].id,
    naiveBest: byNaive[0].id,
    potentialPreservesBest: byTask[0].id === byPotential[0].id,
    naiveChangesBest: byTask[0].id !== byNaive[0].id,
  };
}

// ---- Exact chain MDP -------------------------------------------------------
// States 0..7, goal state 8 (terminal), actions left (-1) / right (+1),
// left at state 0 stays put. Sparse task reward: +10 on entering the goal,
// 0 everywhere else. Potential Phi(s) interpolates between the true
// progress meter -(distance to goal) at quality 1 and a reversed meter -s
// at quality 0; Phi(goal) is terminalPotential (0 for the theorem).
export const CHAIN_STATES = 8;
export const CHAIN_GOAL = 8;
export const CHAIN_GOAL_REWARD = 10;

export function chainPotential(state, { quality = 1, scale = 1, terminalPotential = 0 } = {}) {
  if (!Number.isInteger(state) || state < 0 || state > CHAIN_GOAL) throw new RangeError('state out of range');
  if (!(quality >= 0 && quality <= 1)) throw new RangeError('quality must be in [0, 1]');
  if (!Number.isFinite(scale) || scale < 0) throw new RangeError('scale must be non-negative');
  if (state === CHAIN_GOAL) return terminalPotential;
  const truthful = -(CHAIN_GOAL - state);
  const reversed = -state;
  return scale * (quality * truthful + (1 - quality) * reversed);
}

export function chainTransition(state, action) {
  const next = Math.min(CHAIN_GOAL, Math.max(0, state + action));
  return { next, reward: next === CHAIN_GOAL ? CHAIN_GOAL_REWARD : 0, done: next === CHAIN_GOAL };
}

// type: 'none' | 'potential' | 'naive'.
// potential: F = gammaShape * Phi(s') - Phi(s)  (gammaShape defaults to gamma)
// naive:     bonus = scale * max(0, Phi_true(s') - Phi_true(s)), never a charge
export function chainReward(state, action, { type = 'none', gamma = 0.95, scale = 1, quality = 1, gammaShape = null, terminalPotential = 0 } = {}) {
  assertGamma(gamma);
  const { next, reward } = chainTransition(state, action);
  if (type === 'none') return reward;
  if (type === 'potential') {
    const g = gammaShape === null ? gamma : gammaShape;
    assertGamma(g);
    return reward + g * chainPotential(next, { quality, scale, terminalPotential })
      - chainPotential(state, { quality, scale, terminalPotential });
  }
  if (type === 'naive') {
    const gain = chainPotential(next, { quality: 1, scale: 1, terminalPotential: 0 })
      - chainPotential(state, { quality: 1, scale: 1, terminalPotential: 0 });
    return reward + scale * Math.max(0, gain);
  }
  throw new RangeError(`unknown shaping type ${type}`);
}

export function chainValueIteration(options = {}) {
  const gamma = options.gamma ?? 0.95;
  assertGamma(gamma);
  const Q = Array.from({ length: CHAIN_STATES }, () => [0, 0]);
  let residual = Infinity;
  for (let sweep = 0; sweep < 100000 && residual > 1e-13; sweep += 1) {
    residual = 0;
    for (let s = 0; s < CHAIN_STATES; s += 1) {
      [-1, 1].forEach((action, ai) => {
        const { next, done } = chainTransition(s, action);
        const value = chainReward(s, action, options) + (done ? 0 : gamma * Math.max(...Q[next]));
        residual = Math.max(residual, Math.abs(value - Q[s][ai]));
        Q[s][ai] = value;
      });
    }
  }
  const V = Q.map((row) => Math.max(...row));
  const policy = Q.map((row) => (row[1] > row[0] ? 1 : -1));
  return { Q, V, policy, residual };
}

// Exact return of the naive loop 6 -> 7 -> 6 -> 7 ... under naive shaping:
// bonus `scale` on every rightward step, 0 on the way back, forever.
export function naiveLoopReturn({ gamma = 0.95, scale = 1 } = {}) {
  assertGamma(gamma);
  return scale / (1 - gamma * gamma);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tabular Q-learning, epsilon-greedy, random start state each episode.
// Starts and exploration draws are pre-generated from the seed and indexed
// by global step, so every shaping type faces identical randomness.
// Success = greedy policy goes right in every state (the task optimum).
export function chainQLearning({ type = 'none', seed = 1, gamma = 0.95, scale = 1, quality = 1, epsilon = 0.15, alpha = 0.3, maxEpisodes = 500, maxSteps = 60 } = {}) {
  const rng = mulberry32(seed);
  const starts = Array.from({ length: maxEpisodes }, () => Math.floor(rng() * CHAIN_STATES));
  const draws = Array.from({ length: maxEpisodes * maxSteps }, () => [rng(), Math.floor(rng() * 2)]);
  const Q = Array.from({ length: CHAIN_STATES }, () => [0, 0]);
  let drawIndex = 0;
  let totalSteps = 0;
  for (let episode = 1; episode <= maxEpisodes; episode += 1) {
    let state = starts[episode - 1];
    for (let step = 0; step < maxSteps; step += 1) {
      totalSteps += 1;
      const [u, randomAction] = draws[drawIndex];
      drawIndex += 1;
      const ai = u < epsilon ? randomAction : (Q[state][1] > Q[state][0] ? 1 : 0);
      const action = ai === 1 ? 1 : -1;
      const { next, done } = chainTransition(state, action);
      const reward = chainReward(state, action, { type, gamma, scale, quality });
      const target = reward + (done ? 0 : gamma * Math.max(...Q[next]));
      Q[state][ai] += alpha * (target - Q[state][ai]);
      state = next;
      if (done) break;
    }
    if (Q.every((row) => row[1] > row[0])) {
      return { episodes: episode, steps: totalSteps, success: true };
    }
  }
  return { episodes: maxEpisodes, steps: totalSteps, success: false };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function chainLearningSummary({ seeds = 24, ...options } = {}) {
  const runs = Array.from({ length: seeds }, (_, i) => chainQLearning({ ...options, seed: 1000 + i }));
  return {
    seeds,
    successRate: runs.filter((r) => r.success).length / seeds,
    medianEpisodes: median(runs.map((r) => r.episodes)),
    medianSteps: median(runs.map((r) => r.steps)),
  };
}
