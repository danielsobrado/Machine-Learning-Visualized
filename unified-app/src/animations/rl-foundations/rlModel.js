function validateGamma(gamma) {
  if (!Number.isFinite(gamma) || gamma < 0 || gamma > 1) throw new RangeError('gamma must be in [0, 1]');
}

function validateRewards(rewards) {
  if (!Array.isArray(rewards) || rewards.length === 0 || rewards.some((value) => !Number.isFinite(value))) throw new TypeError('rewards must be a non-empty finite array');
}

function validateOutcomes(outcomes) {
  if (!Array.isArray(outcomes) || outcomes.length === 0) throw new TypeError('outcomes must be non-empty');
  const total = outcomes.reduce((sum, outcome) => sum + outcome.probability, 0);
  if (outcomes.some((outcome) => !Number.isFinite(outcome.probability) || outcome.probability < 0)) throw new RangeError('outcome probabilities must be non-negative');
  if (Math.abs(total - 1) > 1e-9) throw new RangeError('outcome probabilities must sum to one');
  outcomes.forEach((outcome) => validateRewards(outcome.rewards));
}

export function discountedReturn(rewards, gamma) {
  validateRewards(rewards);
  validateGamma(gamma);
  return rewards.reduce((sum, reward, index) => sum + (gamma ** index) * reward, 0);
}

export function returnsByStep(rewards, gamma) {
  validateRewards(rewards);
  validateGamma(gamma);
  const returns = Array(rewards.length).fill(0);
  let continuation = 0;
  for (let index = rewards.length - 1; index >= 0; index -= 1) {
    continuation = rewards[index] + gamma * continuation;
    returns[index] = continuation;
  }
  return returns;
}

export function expectedActionReturn(outcomes, gamma) {
  validateOutcomes(outcomes);
  validateGamma(gamma);
  return outcomes.reduce((sum, outcome) => sum + outcome.probability * discountedReturn(outcome.rewards, gamma), 0);
}

export function expectedImmediateReward(outcomes) {
  validateOutcomes(outcomes);
  return outcomes.reduce((sum, outcome) => sum + outcome.probability * outcome.rewards[0], 0);
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

export function sampleOutcome(outcomes, seed) {
  validateOutcomes(outcomes);
  const draw = mulberry32(seed)();
  let cumulative = 0;
  for (let index = 0; index < outcomes.length; index += 1) {
    cumulative += outcomes[index].probability;
    if (draw <= cumulative || index === outcomes.length - 1) return outcomes[index];
  }
  return outcomes[outcomes.length - 1];
}

export function effectiveDiscountHorizon(gamma, weightThreshold = 0.05) {
  validateGamma(gamma);
  if (!Number.isFinite(weightThreshold) || weightThreshold <= 0 || weightThreshold >= 1) throw new RangeError('weightThreshold must be in (0, 1)');
  if (gamma === 0) return 1;
  if (gamma === 1) return Number.POSITIVE_INFINITY;
  return Math.ceil(Math.log(weightThreshold) / Math.log(gamma));
}

export function buildRlFoundationsLab({ scenario, gamma, seed }) {
  if (!scenario || !Array.isArray(scenario.actions) || scenario.actions.length === 0) throw new TypeError('scenario is required');
  validateGamma(gamma);
  const actions = scenario.actions.map((action, actionIndex) => {
    const sampledOutcome = sampleOutcome(action.outcomes, seed + actionIndex * 997);
    const sampledReturns = returnsByStep(sampledOutcome.rewards, gamma);
    return {
      ...action,
      expectedReturn: expectedActionReturn(action.outcomes, gamma),
      immediateReward: expectedImmediateReward(action.outcomes),
      sampledOutcome,
      sampledReturn: sampledReturns[0],
      sampledReturns,
    };
  });
  const bestAction = actions.reduce((best, action) => action.expectedReturn > best.expectedReturn ? action : best, actions[0]);
  return { actions, bestActionId: bestAction.id, horizon: effectiveDiscountHorizon(gamma) };
}

// --- Monte Carlo vs TD(0) on the 5-state random walk (Sutton & Barto) ---
// States 1..5, terminals 0 (reward 0) and 6 (reward 1), start in 3,
// move left/right with equal probability, gamma = 1. Exact V(i) = i/6.
export const RANDOM_WALK_EXACT = [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6];

function validateAlpha(alpha) {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) throw new RangeError('alpha must be in (0, 1]');
}

export function tdError({ reward, gamma, nextValue, value }) {
  validateGamma(gamma);
  if (![reward, nextValue, value].every(Number.isFinite)) throw new TypeError('tdError inputs must be finite');
  return reward + gamma * nextValue - value;
}

function randomWalkRun(method, alpha, episodes, checkpoints, seed) {
  const random = mulberry32(seed);
  const values = [0, 0.5, 0.5, 0.5, 0.5, 0.5, 0];
  const rmseByCheckpoint = new Map();
  const rmse = () => Math.sqrt(
    RANDOM_WALK_EXACT.reduce((sum, exact, index) => sum + (values[index + 1] - exact) ** 2, 0) / 5,
  );
  for (let episode = 1; episode <= episodes; episode += 1) {
    let state = 3;
    const trajectory = [state];
    while (state > 0 && state < 6) {
      const next = state + (random() < 0.5 ? -1 : 1);
      const reward = next === 6 ? 1 : 0;
      if (method === 'td') {
        values[state] += alpha * tdError({ reward, gamma: 1, nextValue: values[next], value: values[state] });
      }
      trajectory.push(next);
      state = next;
    }
    if (method === 'mc') {
      // Constant-alpha every-visit MC: wait for the actual return, then update.
      const observedReturn = trajectory[trajectory.length - 1] === 6 ? 1 : 0;
      for (const visited of trajectory.slice(0, -1)) {
        values[visited] += alpha * (observedReturn - values[visited]);
      }
    }
    if (checkpoints.includes(episode)) rmseByCheckpoint.set(episode, rmse());
  }
  return { values: values.slice(1, 6), rmseByCheckpoint };
}

export function compareRandomWalkPrediction({ alpha = 0.1, episodes = 1000, seeds = 40 } = {}) {
  validateAlpha(alpha);
  if (!Number.isInteger(episodes) || episodes < 10) throw new RangeError('episodes must be an integer >= 10');
  if (!Number.isInteger(seeds) || seeds < 1) throw new RangeError('seeds must be a positive integer');
  const checkpoints = [1, 5, 10, 25, 50, 100, 250, 500, 1000].filter((point) => point <= episodes);
  const totals = { td: new Map(), mc: new Map() };
  const valueTotals = { td: Array(5).fill(0), mc: Array(5).fill(0) };
  for (const method of ['td', 'mc']) {
    for (let seedIndex = 0; seedIndex < seeds; seedIndex += 1) {
      const run = randomWalkRun(method, alpha, episodes, checkpoints, (seedIndex + 1) * 7919);
      run.values.forEach((value, index) => { valueTotals[method][index] += value / seeds; });
      for (const [episode, rmse] of run.rmseByCheckpoint) {
        totals[method].set(episode, (totals[method].get(episode) ?? 0) + rmse / seeds);
      }
    }
  }
  return {
    alpha,
    episodes,
    seeds,
    exactValues: [...RANDOM_WALK_EXACT],
    tdValues: valueTotals.td,
    mcValues: valueTotals.mc,
    curve: checkpoints.map((episode) => ({
      episode,
      tdRmse: totals.td.get(episode),
      mcRmse: totals.mc.get(episode),
    })),
  };
}

// --- SARSA (on-policy) vs Q-learning (off-policy) on cliff walking ---
export const CLIFF = { rows: 4, cols: 12, start: [3, 0], goal: [3, 11], stepReward: -1, cliffReward: -100 };
const CLIFF_ACTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

export function sarsaTarget({ reward, gamma, nextQ, done = false }) {
  validateGamma(gamma);
  if (!Number.isFinite(reward) || !Number.isFinite(nextQ)) throw new TypeError('sarsaTarget inputs must be finite');
  return done ? reward : reward + gamma * nextQ;
}

export function qLearningTarget({ reward, gamma, nextQValues, done = false }) {
  validateGamma(gamma);
  if (!Number.isFinite(reward) || !Array.isArray(nextQValues) || nextQValues.length === 0
    || nextQValues.some((value) => !Number.isFinite(value))) {
    throw new TypeError('qLearningTarget needs a finite reward and non-empty finite nextQValues');
  }
  return done ? reward : reward + gamma * Math.max(...nextQValues);
}

function cliffStep(row, col, action) {
  const nextRow = Math.min(CLIFF.rows - 1, Math.max(0, row + CLIFF_ACTIONS[action][0]));
  const nextCol = Math.min(CLIFF.cols - 1, Math.max(0, col + CLIFF_ACTIONS[action][1]));
  if (nextRow === 3 && nextCol >= 1 && nextCol <= 10) {
    return { row: CLIFF.start[0], col: CLIFF.start[1], reward: CLIFF.cliffReward, fell: true, done: false };
  }
  const done = nextRow === CLIFF.goal[0] && nextCol === CLIFF.goal[1];
  return { row: nextRow, col: nextCol, reward: CLIFF.stepReward, fell: false, done };
}

export function trainCliffAgent({ method, alpha = 0.5, epsilon = 0.1, episodes = 1000, seed = 104729 } = {}) {
  if (method !== 'sarsa' && method !== 'q-learning') throw new RangeError("method must be 'sarsa' or 'q-learning'");
  validateAlpha(alpha);
  if (!Number.isFinite(epsilon) || epsilon < 0 || epsilon > 1) throw new RangeError('epsilon must be in [0, 1]');
  if (!Number.isInteger(episodes) || episodes < 50) throw new RangeError('episodes must be an integer >= 50');
  const random = mulberry32(seed);
  const q = Array.from({ length: CLIFF.rows * CLIFF.cols }, () => [0, 0, 0, 0]);
  const index = (row, col) => row * CLIFF.cols + col;
  const pickAction = (state) => {
    if (random() < epsilon) return Math.floor(random() * 4);
    const best = Math.max(...q[state]);
    const tied = q[state].map((value, action) => (value === best ? action : -1)).filter((action) => action >= 0);
    return tied[Math.floor(random() * tied.length)];
  };
  let falls = 0;
  const blockReturns = [];
  let blockTotal = 0;
  for (let episode = 1; episode <= episodes; episode += 1) {
    let [row, col] = CLIFF.start;
    let action = pickAction(index(row, col));
    let episodeReturn = 0;
    for (let step = 0; step < 1000; step += 1) {
      const outcome = cliffStep(row, col, action);
      if (outcome.fell) falls += 1;
      const state = index(row, col);
      const nextState = index(outcome.row, outcome.col);
      const nextAction = outcome.done ? 0 : pickAction(nextState);
      const target = method === 'sarsa'
        ? sarsaTarget({ reward: outcome.reward, gamma: 1, nextQ: q[nextState][nextAction], done: outcome.done })
        : qLearningTarget({ reward: outcome.reward, gamma: 1, nextQValues: q[nextState], done: outcome.done });
      q[state][action] += alpha * (target - q[state][action]);
      episodeReturn += outcome.reward;
      row = outcome.row;
      col = outcome.col;
      action = nextAction;
      if (outcome.done) break;
    }
    blockTotal += episodeReturn;
    if (episode % 50 === 0) {
      blockReturns.push(blockTotal / 50);
      blockTotal = 0;
    }
  }
  const greedyPath = [[...CLIFF.start]];
  let [row, col] = CLIFF.start;
  let reachedGoal = false;
  for (let step = 0; step < 60; step += 1) {
    const state = index(row, col);
    const action = q[state].indexOf(Math.max(...q[state]));
    const outcome = cliffStep(row, col, action);
    if (outcome.fell) break;
    row = outcome.row;
    col = outcome.col;
    greedyPath.push([row, col]);
    if (outcome.done) {
      reachedGoal = true;
      break;
    }
  }
  return { method, blockReturns, falls, greedyPath, reachedGoal };
}

export function compareCliffAgents({ alpha = 0.5, epsilon = 0.1, episodes = 1000, seeds = 20 } = {}) {
  if (!Number.isInteger(seeds) || seeds < 1) throw new RangeError('seeds must be a positive integer');
  const summary = {};
  for (const method of ['sarsa', 'q-learning']) {
    const runs = Array.from({ length: seeds }, (_, seedIndex) => trainCliffAgent({
      method, alpha, epsilon, episodes, seed: (seedIndex + 1) * 104729,
    }));
    const blocks = runs[0].blockReturns.length;
    summary[method] = {
      blockReturns: Array.from({ length: blocks }, (_, block) => (
        runs.reduce((sum, run) => sum + run.blockReturns[block], 0) / seeds
      )),
      meanFalls: runs.reduce((sum, run) => sum + run.falls, 0) / seeds,
      greedyPath: runs[0].greedyPath,
      reachedGoal: runs[0].reachedGoal,
    };
  }
  return { alpha, epsilon, episodes, seeds, ...summary };
}
