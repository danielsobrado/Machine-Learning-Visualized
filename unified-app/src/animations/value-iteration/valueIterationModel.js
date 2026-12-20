// Value iteration on a known MDP: repeated Bellman optimality backups
//   (T*V)(s) = max_a sum_s' P(s'|s,a) [ r + gamma * V(s') ]
// T* is a contraction in the sup norm with factor gamma, so the residual
//   residual(V) = max_s | (T*V)(s) - V(s) |
// bounds the distance to the fixed point: ||V - V*|| <= residual / (1 - gamma).

function validateGamma(gamma) {
  if (!Number.isFinite(gamma) || gamma < 0 || gamma >= 1) {
    throw new RangeError('gamma must be in [0, 1) for this solver');
  }
}

export function validateMdp(model) {
  if (!model || !Array.isArray(model.states) || !model.actions) {
    throw new TypeError('invalid MDP model');
  }
  const states = new Set(model.states);
  const terminals = new Set(model.terminalStates ?? []);
  for (const terminal of terminals) {
    if (!states.has(terminal)) throw new RangeError(`unknown terminal state ${terminal}`);
    if (model.actions[terminal] && Object.keys(model.actions[terminal]).length > 0) {
      throw new RangeError(`terminal state ${terminal} must not expose actions`);
    }
  }
  for (const [state, actions] of Object.entries(model.actions)) {
    if (!states.has(state)) throw new RangeError(`unknown state ${state}`);
    for (const [actionId, transitions] of Object.entries(actions)) {
      const total = transitions.reduce((sum, transition) => sum + transition.probability, 0);
      const invalid = transitions.length === 0 || transitions.some((transition) => (
        !states.has(transition.to)
        || !Number.isFinite(transition.reward)
        || !Number.isFinite(transition.probability)
        || transition.probability < 0
      ));
      if (invalid) throw new RangeError(`invalid transitions for ${state}/${actionId}`);
      if (Math.abs(total - 1) > 1e-9) {
        throw new RangeError(`${state}/${actionId} probabilities must sum to one`);
      }
    }
  }
  return true;
}

export function zeroValues(model) {
  return Object.fromEntries(model.states.map((state) => [state, 0]));
}

export function actionValue(model, state, actionId, values, gamma) {
  validateGamma(gamma);
  const transitions = model.actions[state]?.[actionId];
  if (!transitions) throw new RangeError(`unknown action ${state}/${actionId}`);
  return transitions.reduce(
    (sum, transition) => sum + transition.probability * (transition.reward + gamma * values[transition.to]),
    0,
  );
}

// One Bellman optimality backup for a single state. `margin` is how far the
// best action beats the runner-up (Infinity when there is only one action):
// a large margin means the greedy choice is robust to value error.
export function bellmanBackup(model, state, values, gamma) {
  validateGamma(gamma);
  if ((model.terminalStates ?? []).includes(state)) {
    return { value: 0, actionId: null, actionValues: [], margin: Infinity };
  }
  const actions = Object.keys(model.actions[state] ?? {});
  if (actions.length === 0) throw new RangeError(`non-terminal state ${state} has no actions`);
  const actionValues = actions.map((actionId) => ({
    actionId,
    value: actionValue(model, state, actionId, values, gamma),
  }));
  const sorted = [...actionValues].sort((a, b) => b.value - a.value);
  const margin = sorted.length > 1 ? sorted[0].value - sorted[1].value : Infinity;
  return { value: sorted[0].value, actionId: sorted[0].actionId, actionValues, margin };
}

// Q-values for every state/action under a value table, with greedy flags and
// each action's shortfall from the best action in its state.
export function qTable(model, values, gamma) {
  return Object.fromEntries(model.states.map((state) => {
    const backup = bellmanBackup(model, state, values, gamma);
    const rows = backup.actionValues.map((row) => ({
      ...row,
      isGreedy: row.actionId === backup.actionId,
      shortfall: backup.value - row.value,
    }));
    return [state, { value: backup.value, actionId: backup.actionId, margin: backup.margin, rows }];
  }));
}

// Synchronous sweep: every backup reads the previous table only.
// The returned `residual` is max_s |V_new(s) - V_old(s)|, which for a
// synchronous sweep equals the Bellman residual of the old table.
export function synchronousSweep(model, values, gamma) {
  validateMdp(model);
  const next = {};
  let residual = 0;
  for (const state of model.states) {
    next[state] = bellmanBackup(model, state, values, gamma).value;
    residual = Math.max(residual, Math.abs(next[state] - values[state]));
  }
  return { values: next, residual };
}

// In-place (Gauss-Seidel) sweep: backups read the newest values available,
// so fresh information propagates within one sweep. Same fixed point.
export function inPlaceSweep(model, values, gamma, order = model.states) {
  validateMdp(model);
  const next = { ...values };
  let residual = 0;
  for (const state of order) {
    const updated = bellmanBackup(model, state, next, gamma).value;
    residual = Math.max(residual, Math.abs(updated - next[state]));
    next[state] = updated;
  }
  return { values: next, residual };
}

export function extractGreedyPolicy(model, values, gamma) {
  return Object.fromEntries(
    model.states.map((state) => [state, bellmanBackup(model, state, values, gamma).actionId]),
  );
}

export function bellmanResidual(model, values, gamma) {
  let residual = 0;
  for (const state of model.states) {
    residual = Math.max(residual, Math.abs(bellmanBackup(model, state, values, gamma).value - values[state]));
  }
  return residual;
}

// Guaranteed distance to V* from the Bellman residual of a table:
// ||V - V*|| <= ||T*V - V|| / (1 - gamma). At gamma = 0.99 the residual
// understates the possible error by a factor of 100.
export function errorBound(residual, gamma) {
  validateGamma(gamma);
  return residual / (1 - gamma);
}

// The same guarantee phrased with the sweep-to-sweep change delta:
// ||V_{k+1} - V*|| <= gamma / (1 - gamma) * ||V_{k+1} - V_k||.
export function deltaErrorBound(delta, gamma) {
  validateGamma(gamma);
  return (gamma / (1 - gamma)) * delta;
}

export function runValueIteration(model, gamma, tolerance = 1e-6, maxIterations = 1000, options = {}) {
  validateMdp(model);
  validateGamma(gamma);
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new RangeError('tolerance must be positive');
  if (!Number.isInteger(maxIterations) || maxIterations <= 0) {
    throw new RangeError('maxIterations must be positive');
  }
  const mode = options.mode ?? 'synchronous';
  if (mode !== 'synchronous' && mode !== 'in-place') throw new RangeError(`unknown sweep mode ${mode}`);
  const sweep = mode === 'in-place' ? inPlaceSweep : synchronousSweep;

  let values = zeroValues(model);
  const history = [{
    iteration: 0,
    values,
    residual: bellmanResidual(model, values, gamma),
    delta: null,
    policy: extractGreedyPolicy(model, values, gamma),
  }];
  let converged = history[0].residual <= tolerance;
  for (let iteration = 1; !converged && iteration <= maxIterations; iteration += 1) {
    const step = sweep(model, values, gamma);
    values = step.values;
    const residual = bellmanResidual(model, values, gamma);
    history.push({
      iteration,
      values,
      residual,
      delta: step.residual,
      policy: extractGreedyPolicy(model, values, gamma),
    });
    converged = residual <= tolerance;
  }
  return {
    values,
    policy: extractGreedyPolicy(model, values, gamma),
    history,
    converged,
    residual: history[history.length - 1].residual,
    sweeps: history.length - 1,
    mode,
  };
}

// First sweep from which the greedy policy never changes again. Typically
// far earlier than value convergence: the policy only needs the right
// ordering of Q-values, not their exact size.
export function policyStableSweep(history) {
  const finalPolicy = history[history.length - 1].policy;
  const same = (policy) => Object.keys(finalPolicy).every((state) => policy[state] === finalPolicy[state]);
  let stable = history.length - 1;
  while (stable > 0 && same(history[stable - 1].policy)) stable -= 1;
  return stable;
}

export function compareSweepModes(model, gamma, tolerance = 1e-6, maxIterations = 1000) {
  const synchronous = runValueIteration(model, gamma, tolerance, maxIterations, { mode: 'synchronous' });
  const inPlace = runValueIteration(model, gamma, tolerance, maxIterations, { mode: 'in-place' });
  const maxValueGap = Math.max(
    ...model.states.map((state) => Math.abs(synchronous.values[state] - inPlace.values[state])),
  );
  return { synchronous, inPlace, maxValueGap };
}

export function terminalRewardComparison(reward, gamma) {
  if (!Number.isFinite(reward)) throw new TypeError('reward must be finite');
  if (!Number.isFinite(gamma) || gamma < 0 || gamma > 1) throw new RangeError('gamma must be in [0, 1]');
  return {
    rewardOnEntry: reward,
    repeatedSelfLoopValue: gamma === 1 ? Number.POSITIVE_INFINITY : reward / (1 - gamma),
  };
}

export function buildValueIterationLab({ model, gamma, tolerance, maxIterations, visibleSweeps }) {
  const solution = runValueIteration(model, gamma, tolerance, maxIterations);
  const clampedSweep = Math.max(0, Math.min(visibleSweeps, solution.history.length - 1));
  const visible = solution.history[clampedSweep];
  const previous = solution.history[Math.max(0, clampedSweep - 1)];
  const comparison = compareSweepModes(model, gamma, tolerance, maxIterations);
  return {
    ...solution,
    visibleSweep: clampedSweep,
    visibleValues: visible.values,
    visibleResidual: visible.residual,
    visibleDelta: visible.delta,
    previousValues: previous.values,
    visiblePolicy: visible.policy,
    visibleQ: qTable(model, visible.values, gamma),
    visibleErrorBound: errorBound(visible.residual, gamma),
    visibleDistanceToFinal: Math.max(
      ...model.states.map((state) => Math.abs(visible.values[state] - solution.values[state])),
    ),
    policyStableSweep: policyStableSweep(solution.history),
    comparison: {
      synchronousSweeps: comparison.synchronous.sweeps,
      inPlaceSweeps: comparison.inPlace.sweeps,
      maxValueGap: comparison.maxValueGap,
    },
    terminalComparison: terminalRewardComparison(10, gamma),
  };
}
