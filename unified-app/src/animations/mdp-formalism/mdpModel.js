// Model for the MDP formalism lesson.
//
// Conventions (shared with the value-iteration lesson): reward belongs to
// the transition (s, a, s'), Goal is terminal with V(Goal) = 0 and no
// actions, and the return from time t is
//   G_t = R_{t+1} + gamma * R_{t+2} + gamma^2 * R_{t+3} + ...
// so the first reward is undiscounted. A policy is either deterministic
// ({ state: actionId }) or stochastic ({ state: { actionId: probability } }).

function validateGamma(gamma, { allowOne = true } = {}) {
  const upperOk = allowOne ? gamma <= 1 : gamma < 1;
  if (!Number.isFinite(gamma) || gamma < 0 || !upperOk) {
    throw new RangeError(`gamma must be in [0, ${allowOne ? '1]' : '1)'}`);
  }
}

export function validateMdp(model) {
  if (!model || !Array.isArray(model.states) || !model.actions) {
    throw new TypeError('invalid MDP model');
  }
  const states = new Set(model.states);
  const terminals = new Set(model.terminalStates ?? []);
  for (const terminal of terminals) {
    if (!states.has(terminal)) throw new RangeError(`unknown terminal state: ${terminal}`);
  }
  for (const [state, actions] of Object.entries(model.actions)) {
    if (!states.has(state)) throw new RangeError(`unknown action state: ${state}`);
    if (terminals.has(state)) {
      throw new RangeError(`terminal state ${state} must not expose actions`);
    }
    for (const [actionId, transitions] of Object.entries(actions)) {
      if (!Array.isArray(transitions) || transitions.length === 0) {
        throw new RangeError(`${state}/${actionId} needs transitions`);
      }
      const total = transitions.reduce((sum, transition) => sum + transition.probability, 0);
      const invalid = transitions.some(
        (transition) =>
          !states.has(transition.to) ||
          !Number.isFinite(transition.reward) ||
          !Number.isFinite(transition.probability) ||
          transition.probability < 0,
      );
      if (invalid) throw new RangeError(`invalid transition in ${state}/${actionId}`);
      if (Math.abs(total - 1) > 1e-9) {
        throw new RangeError(`${state}/${actionId} probabilities must sum to one`);
      }
    }
  }
  return true;
}

export function transitionsFor(model, state, actionId) {
  const transitions = model.actions[state]?.[actionId];
  if (!transitions) throw new RangeError(`unknown action ${state}/${actionId}`);
  return transitions;
}

export function expectedImmediateReward(transitions) {
  return transitions.reduce((sum, t) => sum + t.probability * t.reward, 0);
}

export function expectedNextValue(transitions, values) {
  return transitions.reduce((sum, t) => sum + t.probability * values[t.to], 0);
}

// Q(s, a) under continuation values V: sum_s' P(s'|s,a) [R + gamma V(s')].
export function actionValue(transitions, values, gamma) {
  validateGamma(gamma);
  return transitions.reduce(
    (sum, t) => sum + t.probability * (t.reward + gamma * values[t.to]),
    0,
  );
}

export function actionBreakdown(model, state, actionId, values, gamma) {
  validateMdp(model);
  validateGamma(gamma);
  const transitions = transitionsFor(model, state, actionId);
  return {
    transitions: transitions.map((t) => ({
      ...t,
      immediateContribution: t.probability * t.reward,
      continuationContribution: t.probability * gamma * values[t.to],
      totalContribution: t.probability * (t.reward + gamma * values[t.to]),
    })),
    expectedImmediateReward: expectedImmediateReward(transitions),
    expectedNextValue: expectedNextValue(transitions, values),
    actionValue: actionValue(transitions, values, gamma),
  };
}

export function compareActions(model, state, values, gamma) {
  validateMdp(model);
  validateGamma(gamma);
  if ((model.terminalStates ?? []).includes(state)) return [];
  return Object.keys(model.actions[state] ?? {})
    .map((actionId) => ({ actionId, ...actionBreakdown(model, state, actionId, values, gamma) }))
    .sort((a, b) => b.actionValue - a.actionValue);
}

// Deterministic seeded RNG (mulberry32) so sampled panels are reproducible.
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function drawTransition(transitions, draw) {
  let cumulative = 0;
  for (let index = 0; index < transitions.length; index += 1) {
    cumulative += transitions[index].probability;
    if (draw <= cumulative || index === transitions.length - 1) return transitions[index];
  }
  return transitions[transitions.length - 1];
}

export function sampleTransition(transitions, seed) {
  return drawTransition(transitions, mulberry32(seed)());
}

// Law of large numbers: sample the same (s, a) many times and track the
// running mean of the reward and of the one-step return r + gamma V(s').
// Both means converge to the expectations Q is built from; a single sample
// (one episode branch) generally does not equal either.
export function sampleMeans(transitions, values, gamma, { seed = 1, count = 1000 } = {}) {
  validateGamma(gamma);
  if (!Number.isInteger(count) || count <= 0) throw new RangeError('count must be positive');
  const rng = mulberry32(seed);
  const checkpoints = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000].filter(
    (n) => n <= count,
  );
  if (checkpoints[checkpoints.length - 1] !== count) checkpoints.push(count);
  const series = [];
  let rewardSum = 0;
  let returnSum = 0;
  let next = 0;
  for (let n = 1; n <= count; n += 1) {
    const t = drawTransition(transitions, rng());
    rewardSum += t.reward;
    returnSum += t.reward + gamma * values[t.to];
    if (n === checkpoints[next]) {
      series.push({ n, meanReward: rewardSum / n, meanReturn: returnSum / n });
      next += 1;
    }
  }
  return {
    series,
    expectedReward: expectedImmediateReward(transitions),
    expectedReturn: actionValue(transitions, values, gamma),
  };
}

// G = r_0 + gamma r_1 + gamma^2 r_2 + ... (first reward undiscounted).
export function discountedReturn(rewards, gamma) {
  validateGamma(gamma);
  return rewards.reduce((sum, reward, t) => sum + reward * gamma ** t, 0);
}

// Sum of discount weights gamma^0 + gamma^1 + ... = 1 / (1 - gamma):
// roughly how many future steps still matter.
export function effectiveHorizon(gamma) {
  validateGamma(gamma);
  return gamma === 1 ? Infinity : 1 / (1 - gamma);
}

// Normalise a policy into [{ actionId, probability }] for one state.
export function policyDistribution(model, policy, state) {
  if ((model.terminalStates ?? []).includes(state)) return [];
  const entry = policy[state];
  if (entry === undefined) throw new RangeError(`policy has no entry for ${state}`);
  const actions = Object.keys(model.actions[state] ?? {});
  if (typeof entry === 'string') {
    if (!actions.includes(entry)) {
      throw new RangeError(`policy action ${entry} invalid in ${state}`);
    }
    return [{ actionId: entry, probability: 1 }];
  }
  const distribution = Object.entries(entry).map(([actionId, probability]) => {
    if (!actions.includes(actionId)) {
      throw new RangeError(`policy action ${actionId} invalid in ${state}`);
    }
    if (!Number.isFinite(probability) || probability < 0) {
      throw new RangeError(`policy probability invalid in ${state}/${actionId}`);
    }
    return { actionId, probability };
  });
  const total = distribution.reduce((sum, row) => sum + row.probability, 0);
  if (Math.abs(total - 1) > 1e-9) {
    throw new RangeError(`policy probabilities in ${state} must sum to one`);
  }
  return distribution;
}

// Bellman expectation backup for a fixed policy:
//   (T^pi V)(s) = sum_a pi(a|s) sum_s' P(s'|s,a) [R + gamma V(s')]
export function expectationBackup(model, policy, state, values, gamma) {
  validateGamma(gamma);
  return policyDistribution(model, policy, state).reduce(
    (sum, { actionId, probability }) =>
      sum + probability * actionValue(transitionsFor(model, state, actionId), values, gamma),
    0,
  );
}

// Bellman optimality backup: (T* V)(s) = max_a Q(s, a) under V.
export function optimalityBackup(model, state, values, gamma) {
  validateGamma(gamma);
  const comparisons = compareActions(model, state, values, gamma);
  if (comparisons.length === 0) return { value: 0, actionId: null, comparisons };
  return { value: comparisons[0].actionValue, actionId: comparisons[0].actionId, comparisons };
}

function solveLinearSystem(matrix, rhs) {
  const n = rhs.length;
  const rows = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    if (Math.abs(rows[pivot][col]) < 1e-12) {
      throw new RangeError('singular system: policy may never terminate at this gamma');
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c <= n; c += 1) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

// Exact policy evaluation: solve V^pi = r^pi + gamma P^pi V^pi directly.
// Terminal states are pinned to 0, so they are not unknowns.
export function evaluatePolicyExact(model, policy, gamma) {
  validateMdp(model);
  validateGamma(gamma, { allowOne: false });
  const terminals = new Set(model.terminalStates ?? []);
  const unknowns = model.states.filter((state) => !terminals.has(state));
  const index = Object.fromEntries(unknowns.map((state, i) => [state, i]));
  const matrix = unknowns.map(() => unknowns.map(() => 0));
  const rhs = unknowns.map(() => 0);
  for (const state of unknowns) {
    const i = index[state];
    matrix[i][i] = 1;
    for (const { actionId, probability } of policyDistribution(model, policy, state)) {
      for (const t of transitionsFor(model, state, actionId)) {
        rhs[i] += probability * t.probability * t.reward;
        if (!terminals.has(t.to)) matrix[i][index[t.to]] -= probability * t.probability * gamma;
      }
    }
  }
  const solved = solveLinearSystem(matrix, rhs);
  const values = Object.fromEntries(
    model.states.map((state) => [state, terminals.has(state) ? 0 : solved[index[state]]]),
  );
  const residual = Math.max(
    ...model.states.map(
      (state) => Math.abs(expectationBackup(model, policy, state, values, gamma) - values[state]),
    ),
  );
  return { values, residual };
}

// Optimal values by synchronous value iteration (the next lesson's topic;
// here it only supplies the V* the formalism definitions refer to).
export function solveOptimal(model, gamma, tolerance = 1e-12, maxIterations = 10000) {
  validateMdp(model);
  validateGamma(gamma, { allowOne: false });
  let values = Object.fromEntries(model.states.map((state) => [state, 0]));
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const next = {};
    let residual = 0;
    for (const state of model.states) {
      next[state] = optimalityBackup(model, state, values, gamma).value;
      residual = Math.max(residual, Math.abs(next[state] - values[state]));
    }
    values = next;
    if (residual <= tolerance) break;
  }
  const policy = Object.fromEntries(
    model.states.map((state) => [state, optimalityBackup(model, state, values, gamma).actionId]),
  );
  return { values, policy };
}

// One sampled episode. chooseAction(state, rng) returns an actionId; the
// trace records each transition with its discounted contribution so the
// return G is visible as a sum, not a single number.
export function simulateEpisode(model, { start, gamma, seed = 1, maxSteps = 50, chooseAction }) {
  validateMdp(model);
  validateGamma(gamma);
  if (typeof chooseAction !== 'function') throw new TypeError('chooseAction is required');
  const rng = mulberry32(seed);
  const terminals = new Set(model.terminalStates ?? []);
  const trace = [];
  let state = start;
  let discount = 1;
  let totalReturn = 0;
  while (!terminals.has(state) && trace.length < maxSteps) {
    const actionId = chooseAction(state, rng);
    const transition = drawTransition(transitionsFor(model, state, actionId), rng());
    const contribution = discount * transition.reward;
    totalReturn += contribution;
    trace.push({
      step: trace.length,
      state,
      actionId,
      reward: transition.reward,
      nextState: transition.to,
      discount,
      contribution,
      cumulativeReturn: totalReturn,
    });
    discount *= gamma;
    state = transition.to;
  }
  return { trace, totalReturn, terminated: terminals.has(state), finalState: state };
}

export function greedyChooser(model, values, gamma) {
  return (state) => optimalityBackup(model, state, values, gamma).actionId;
}

export function randomChooser(model) {
  return (state, rng) => {
    const actions = Object.keys(model.actions[state] ?? {});
    return actions[Math.min(actions.length - 1, Math.floor(rng() * actions.length))];
  };
}

export function policyChooser(model, policy) {
  return (state, rng) => {
    const distribution = policyDistribution(model, policy, state);
    const draw = rng();
    let cumulative = 0;
    for (const row of distribution) {
      cumulative += row.probability;
      if (draw <= cumulative) return row.actionId;
    }
    return distribution[distribution.length - 1].actionId;
  };
}

// Markov property, concretely: two different histories that arrive at the
// same state face the identical transition distribution for an action.
// The distribution is a function of (state, action) only — history enters
// only through the state it produced.
export function historyIndependence(model, state, actionId, histories) {
  const distribution = transitionsFor(model, state, actionId);
  return histories.map((history) => ({
    history,
    state,
    actionId,
    distribution: distribution.map((t) => ({ ...t })),
  }));
}

export function buildMdpLab({ model, state, actionId, values, gamma, seed }) {
  validateMdp(model);
  const terminal = (model.terminalStates ?? []).includes(state);
  const comparisons = compareActions(model, state, values, gamma);
  if (terminal) return { terminal: true, comparisons, selected: null, sampledTransition: null };
  const selected = actionBreakdown(model, state, actionId, values, gamma);
  return {
    terminal: false,
    comparisons,
    selected,
    sampledTransition: sampleTransition(selected.transitions, seed),
    bestActionId: comparisons[0].actionId,
  };
}
