function assertProbability(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('probability must be in [0, 1]');
}

export function validateMdp(mdp) {
  if (!mdp || !Array.isArray(mdp.states) || !mdp.actions) throw new TypeError('invalid MDP');
  const terminals = new Set(mdp.terminalStates ?? []);
  for (const state of mdp.states) {
    const actions = mdp.actions[state];
    if (!actions || typeof actions !== 'object') throw new TypeError(`missing actions for ${state}`);
    if (terminals.has(state)) {
      if (Object.keys(actions).length !== 0) throw new RangeError(`terminal state ${state} must not expose actions`);
      continue;
    }
    if (Object.keys(actions).length === 0) throw new RangeError(`non-terminal state ${state} needs actions`);
    for (const transitions of Object.values(actions)) {
      const total = transitions.reduce((sum, transition) => {
        assertProbability(transition.probability);
        if (!Number.isFinite(transition.reward)) throw new TypeError('reward must be finite');
        if (!mdp.states.includes(transition.to)) throw new RangeError(`unknown state ${transition.to}`);
        return sum + transition.probability;
      }, 0);
      if (Math.abs(total - 1) > 1e-9) throw new RangeError(`transition probabilities from ${state} must sum to one`);
    }
  }
  return true;
}

export function zeroValues(mdp) {
  return Object.fromEntries(mdp.states.map((state) => [state, 0]));
}

export function actionValue(mdp, state, actionId, values, discount) {
  if (!Number.isFinite(discount) || discount < 0 || discount > 1) throw new RangeError('discount must be in [0, 1]');
  const transitions = mdp.actions[state]?.[actionId];
  if (!transitions) throw new RangeError(`unknown action ${actionId} for ${state}`);
  const terminals = new Set(mdp.terminalStates ?? []);
  return transitions.reduce((sum, transition) => {
    const continuation = terminals.has(transition.to) ? 0 : values[transition.to];
    return sum + transition.probability * (transition.reward + discount * continuation);
  }, 0);
}

export function policyBellmanResidual(mdp, policy, values, discount) {
  const terminals = new Set(mdp.terminalStates ?? []);
  let residual = 0;
  for (const state of mdp.states) {
    const target = terminals.has(state) ? 0 : actionValue(mdp, state, policy[state], values, discount);
    residual = Math.max(residual, Math.abs(target - values[state]));
  }
  return residual;
}

export function evaluatePolicy(mdp, policy, discount, { tolerance = 1e-8, maxIterations = 500 } = {}) {
  validateMdp(mdp);
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new RangeError('tolerance must be positive');
  if (!Number.isInteger(maxIterations) || maxIterations <= 0) throw new RangeError('maxIterations must be positive');
  const terminals = new Set(mdp.terminalStates ?? []);
  let values = zeroValues(mdp);
  let iterations = 0;
  let delta = Number.POSITIVE_INFINITY;

  while (iterations < maxIterations && delta > tolerance) {
    const next = { ...values };
    delta = 0;
    for (const state of mdp.states) {
      if (terminals.has(state)) {
        next[state] = 0;
        continue;
      }
      const value = actionValue(mdp, state, policy[state], values, discount);
      delta = Math.max(delta, Math.abs(value - values[state]));
      next[state] = value;
    }
    values = next;
    iterations += 1;
  }

  return {
    values,
    iterations,
    converged: delta <= tolerance,
    delta,
    residual: policyBellmanResidual(mdp, policy, values, discount),
  };
}

export function greedyAction(mdp, state, values, discount, incumbent = null) {
  const candidates = Object.keys(mdp.actions[state]).map((actionId) => ({
    actionId,
    value: actionValue(mdp, state, actionId, values, discount),
  }));
  if (candidates.length === 0) return null;
  const best = candidates.reduce((winner, candidate) => candidate.value > winner.value ? candidate : winner, candidates[0]);
  // Keeping the incumbent on an exact tie is what stops improvement from
  // churning between equally good actions forever.
  const incumbentCandidate = candidates.find((candidate) => candidate.actionId === incumbent);
  if (incumbentCandidate && incumbentCandidate.value >= best.value - 1e-12) return incumbentCandidate;
  return best;
}

export function improvePolicy(mdp, policy, values, discount, { tieBreak = 'keep' } = {}) {
  const terminals = new Set(mdp.terminalStates ?? []);
  const nextPolicy = { ...policy };
  const changes = [];
  for (const state of mdp.states) {
    if (terminals.has(state)) continue;
    let best = greedyAction(mdp, state, values, discount, tieBreak === 'keep' ? policy[state] : null);
    if (tieBreak === 'switch') {
      const tied = Object.keys(mdp.actions[state])
        .map((actionId) => ({ actionId, value: actionValue(mdp, state, actionId, values, discount) }))
        .filter((candidate) => candidate.value >= best.value - 1e-12 && candidate.actionId !== policy[state]);
      if (tied.length > 0) best = tied[0];
    }
    nextPolicy[state] = best.actionId;
    if (policy[state] !== best.actionId) changes.push({ state, from: policy[state], to: best.actionId, actionValue: best.value });
  }
  return { policy: nextPolicy, changes, stable: changes.length === 0 };
}

export function runPolicyIteration(mdp, initialPolicy, discount, options = {}) {
  const maxPolicyIterations = options.maxPolicyIterations ?? 20;
  let policy = { ...initialPolicy };
  const history = [];

  for (let round = 0; round < maxPolicyIterations; round += 1) {
    const evaluation = evaluatePolicy(mdp, policy, discount, options);
    const improvement = improvePolicy(mdp, policy, evaluation.values, discount);
    history.push({ round, policy: { ...policy }, evaluation, improvement });
    if (improvement.stable) return { policy, values: evaluation.values, history, stable: true, rounds: round + 1 };
    policy = improvement.policy;
  }

  const evaluation = evaluatePolicy(mdp, policy, discount, options);
  return { policy, values: evaluation.values, history, stable: false, rounds: maxPolicyIterations };
}

export function evaluatePolicyForSweeps(mdp, policy, discount, sweeps) {
  if (!Number.isInteger(sweeps) || sweeps < 0) throw new RangeError('sweeps must be non-negative');
  const terminals = new Set(mdp.terminalStates ?? []);
  let values = zeroValues(mdp);
  for (let iteration = 0; iteration < sweeps; iteration += 1) {
    const next = { ...values };
    for (const state of mdp.states) {
      next[state] = terminals.has(state) ? 0 : actionValue(mdp, state, policy[state], values, discount);
    }
    values = next;
  }
  return values;
}

// ---------------------------------------------------------------------------
// Exact evaluation, modified policy iteration, and work accounting.
// Work convention used across this page: one transition evaluation counts as
// 2 multiply-adds (p * (r + gamma * V)); a dense Gaussian-elimination solve
// counts its inner-loop multiply-adds directly. Sparse direct solvers can
// beat the dense count on structured MDPs; the page says so.
// ---------------------------------------------------------------------------

export function nonTerminalStates(mdp) {
  const terminals = new Set(mdp.terminalStates ?? []);
  return mdp.states.filter((state) => !terminals.has(state));
}

export function buildPolicySystem(mdp, policy, discount) {
  validateMdp(mdp);
  const states = nonTerminalStates(mdp);
  const index = Object.fromEntries(states.map((state, i) => [state, i]));
  const terminals = new Set(mdp.terminalStates ?? []);
  const matrix = states.map((state, i) => {
    const row = new Array(states.length).fill(0);
    row[i] = 1;
    for (const transition of mdp.actions[state][policy[state]]) {
      if (!terminals.has(transition.to)) row[index[transition.to]] -= discount * transition.probability;
    }
    return row;
  });
  const rewardVector = states.map((state) => mdp.actions[state][policy[state]]
    .reduce((sum, transition) => sum + transition.probability * transition.reward, 0));
  return { states, matrix, rewardVector };
}

export function solveLinearSystem(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  let flops = 0;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-14) throw new RangeError('singular system: (I - gamma P) is not invertible');
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let row = col + 1; row < n; row += 1) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k <= n; k += 1) { a[row][k] -= factor * a[col][k]; flops += 1; }
    }
  }
  const x = new Array(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = a[row][n];
    for (let k = row + 1; k < n; k += 1) { sum -= a[row][k] * x[k]; flops += 1; }
    x[row] = sum / a[row][row];
  }
  return { x, flops };
}

const infNorm = (matrix) => Math.max(...matrix.map((row) => row.reduce((s, v) => s + Math.abs(v), 0)));

export function evaluatePolicyExact(mdp, policy, discount) {
  const { states, matrix, rewardVector } = buildPolicySystem(mdp, policy, discount);
  const { x, flops } = solveLinearSystem(matrix, rewardVector);
  const values = zeroValues(mdp);
  states.forEach((state, i) => { values[state] = x[i]; });
  // Infinity-norm condition number via explicit inverse columns (small n here).
  const inverseColumns = states.map((_, j) => solveLinearSystem(
    matrix, states.map((__, i) => (i === j ? 1 : 0)),
  ).x);
  const inverse = states.map((_, i) => inverseColumns.map((column) => column[i]));
  return {
    values,
    flops,
    residual: policyBellmanResidual(mdp, policy, values, discount),
    conditionInf: infNorm(matrix) * infNorm(inverse),
    matrix,
    rewardVector,
    states,
  };
}

export function greedyPolicy(mdp, values, discount, incumbent = null) {
  const policy = {};
  for (const state of nonTerminalStates(mdp)) {
    policy[state] = greedyAction(mdp, state, values, discount, incumbent?.[state]).actionId;
  }
  return policy;
}

export function optimalityResidual(mdp, values, discount) {
  let residual = 0;
  for (const state of nonTerminalStates(mdp)) {
    const best = greedyAction(mdp, state, values, discount).value;
    residual = Math.max(residual, Math.abs(best - values[state]));
  }
  return residual;
}

export function policyTransitionCount(mdp, policy) {
  return nonTerminalStates(mdp).reduce((sum, state) => sum + mdp.actions[state][policy[state]].length, 0);
}

export function allTransitionCount(mdp) {
  return nonTerminalStates(mdp).reduce(
    (sum, state) => sum + Object.values(mdp.actions[state]).reduce((s, t) => s + t.length, 0), 0,
  );
}

const samePolicy = (a, b, states) => states.every((state) => a[state] === b[state]);

export function runExactPolicyIteration(mdp, initialPolicy, discount, { maxRounds = 100 } = {}) {
  const states = nonTerminalStates(mdp);
  let policy = { ...initialPolicy };
  const history = [];
  const seen = new Set();
  let totalFlops = 0;
  let previousValues = null;
  for (let round = 0; round < maxRounds; round += 1) {
    const key = states.map((state) => policy[state]).join('|');
    const repeated = seen.has(key);
    seen.add(key);
    const evaluation = evaluatePolicyExact(mdp, policy, discount);
    totalFlops += evaluation.flops;
    const improvement = improvePolicy(mdp, policy, evaluation.values, discount);
    const minValueDelta = previousValues === null ? null
      : Math.min(...states.map((state) => evaluation.values[state] - previousValues[state]));
    history.push({
      round, policy: { ...policy }, values: evaluation.values, residual: evaluation.residual,
      conditionInf: evaluation.conditionInf, flops: evaluation.flops,
      changes: improvement.changes, stable: improvement.stable, minValueDelta, repeated,
    });
    previousValues = evaluation.values;
    if (improvement.stable) {
      return {
        policy, values: evaluation.values, history, rounds: round + 1, stable: true,
        totalFlops, improvementTransitions: (round + 1) * allTransitionCount(mdp),
        distinctPolicies: seen.size,
      };
    }
    policy = improvement.policy;
  }
  return { policy, values: previousValues, history, rounds: maxRounds, stable: false, totalFlops, distinctPolicies: seen.size };
}

export function runModifiedPolicyIteration(mdp, initialPolicy, discount, {
  m = 1, inPlace = false, tolerance = 1e-6, maxRounds = 100000, initialValues = null,
} = {}) {
  if (!Number.isInteger(m) || m < 1) throw new RangeError('m must be a positive integer');
  const states = nonTerminalStates(mdp);
  let policy = { ...initialPolicy };
  let values = initialValues ? { ...initialValues } : zeroValues(mdp);
  let sweeps = 0;
  let transitions = 0;
  let lastPolicyChangeRound = -1;
  const valueHistory = [{ ...values }];
  for (let round = 0; round < maxRounds; round += 1) {
    for (let sweep = 0; sweep < m; sweep += 1) {
      transitions += policyTransitionCount(mdp, policy);
      if (inPlace) {
        for (const state of states) values[state] = actionValue(mdp, state, policy[state], values, discount);
      } else {
        const next = { ...values };
        for (const state of states) next[state] = actionValue(mdp, state, policy[state], values, discount);
        values = next;
      }
      sweeps += 1;
      valueHistory.push({ ...values });
    }
    transitions += allTransitionCount(mdp);
    const improvement = improvePolicy(mdp, policy, values, discount);
    const residual = optimalityResidual(mdp, values, discount);
    if (!improvement.stable) lastPolicyChangeRound = round;
    policy = improvement.policy;
    if (improvement.stable && residual <= tolerance) {
      return {
        policy, values, rounds: round + 1, sweeps, transitions, residual,
        policyStableRound: lastPolicyChangeRound + 2, valueHistory, converged: true,
      };
    }
  }
  return {
    policy, values, rounds: maxRounds, sweeps, transitions,
    residual: optimalityResidual(mdp, values, discount),
    policyStableRound: lastPolicyChangeRound + 2, valueHistory, converged: false,
  };
}

export function runValueIteration(mdp, discount, { tolerance = 1e-6, maxSweeps = 100000 } = {}) {
  const states = nonTerminalStates(mdp);
  let values = zeroValues(mdp);
  let transitions = 0;
  let previousPolicy = null;
  let lastPolicyChangeSweep = 0;
  const valueHistory = [{ ...values }];
  for (let sweep = 1; sweep <= maxSweeps; sweep += 1) {
    transitions += allTransitionCount(mdp);
    const next = { ...values };
    for (const state of states) next[state] = greedyAction(mdp, state, values, discount).value;
    values = next;
    valueHistory.push({ ...values });
    const policy = greedyPolicy(mdp, values, discount, previousPolicy);
    if (previousPolicy && !samePolicy(policy, previousPolicy, states)) lastPolicyChangeSweep = sweep;
    previousPolicy = policy;
    const residual = optimalityResidual(mdp, values, discount);
    if (residual <= tolerance) {
      return {
        policy, values, sweeps: sweep, transitions, residual,
        policyStableSweep: lastPolicyChangeSweep + 1, valueHistory, converged: true,
      };
    }
  }
  return {
    policy: previousPolicy, values, sweeps: maxSweeps, transitions,
    residual: optimalityResidual(mdp, values, discount),
    policyStableSweep: lastPolicyChangeSweep + 1, valueHistory, converged: false,
  };
}

export function maxValueError(mdp, values, reference) {
  return Math.max(...nonTerminalStates(mdp).map((state) => Math.abs(values[state] - reference[state])));
}

export function compareAlgorithms(mdp, initialPolicy, discount, m) {
  const exact = runExactPolicyIteration(mdp, initialPolicy, discount);
  const modified = runModifiedPolicyIteration(mdp, initialPolicy, discount, { m });
  const modifiedInPlace = runModifiedPolicyIteration(mdp, initialPolicy, discount, { m, inPlace: true });
  const value = runValueIteration(mdp, discount);
  const iterativeEvaluation = evaluatePolicy(mdp, initialPolicy, discount, { tolerance: 1e-8, maxIterations: 500 });
  const exactInitial = evaluatePolicyExact(mdp, initialPolicy, discount);
  return {
    exact, modified, modifiedInPlace, value, iterativeEvaluation, exactInitial,
    modifiedError: maxValueError(mdp, modified.values, exact.values),
    valueError: maxValueError(mdp, value.values, exact.values),
  };
}

export function gammaSweep(mdp, initialPolicy, gammas, m) {
  return gammas.map((discount) => {
    const comparison = compareAlgorithms(mdp, initialPolicy, discount, m);
    return {
      discount,
      exactRounds: comparison.exact.rounds,
      exactFlops: comparison.exact.totalFlops,
      conditionInf: comparison.exactInitial.conditionInf,
      iterativeEvalSweeps: comparison.iterativeEvaluation.iterations,
      iterativeEvalConverged: comparison.iterativeEvaluation.converged,
      modifiedSweeps: comparison.modified.sweeps,
      modifiedRounds: comparison.modified.rounds,
      valueSweeps: comparison.value.sweeps,
    };
  });
}

// Identical twin actions: switching on ties oscillates forever, keeping the
// incumbent is stable immediately. Both policies have exactly the same value.
export function tieOscillationLab(discount = 0.9, rounds = 6) {
  const mdp = {
    states: ['Loop'],
    terminalStates: [],
    actions: {
      Loop: {
        alpha: [{ to: 'Loop', probability: 1, reward: 1 }],
        beta: [{ to: 'Loop', probability: 1, reward: 1 }],
      },
    },
  };
  const values = evaluatePolicyExact(mdp, { Loop: 'alpha' }, discount).values;
  const sequence = (tieBreak) => {
    let policy = { Loop: 'alpha' };
    const seen = [policy.Loop];
    for (let i = 0; i < rounds; i += 1) {
      policy = improvePolicy(mdp, policy, values, discount, { tieBreak }).policy;
      seen.push(policy.Loop);
    }
    return seen;
  };
  return { value: values.Loop, keep: sequence('keep'), switchOnTie: sequence('switch') };
}

export function chainMdp(n) {
  if (!Number.isInteger(n) || n < 2) throw new RangeError('n must be an integer >= 2');
  const states = [...Array(n).keys()].map((i) => `s${i}`).concat(['Goal']);
  const actions = { Goal: {} };
  for (let i = 0; i < n; i += 1) {
    const left = i === 0 ? 's0' : `s${i - 1}`;
    const right = i === n - 1 ? 'Goal' : `s${i + 1}`;
    const rightReward = right === 'Goal' ? 9 : -1;
    actions[`s${i}`] = {
      left: [
        { to: left, probability: 0.9, reward: -1 },
        { to: right, probability: 0.1, reward: rightReward },
      ],
      right: [
        { to: right, probability: 0.9, reward: rightReward },
        { to: left, probability: 0.1, reward: -1 },
      ],
    };
  }
  return { states, terminalStates: ['Goal'], actions };
}

export function scalingTable(sizes, discount = 0.99, m = 1) {
  return sizes.map((n) => {
    const mdp = chainMdp(n);
    const initialPolicy = Object.fromEntries(nonTerminalStates(mdp).map((state) => [state, 'left']));
    const exact = runExactPolicyIteration(mdp, initialPolicy, discount);
    const modified = runModifiedPolicyIteration(mdp, initialPolicy, discount, { m });
    const value = runValueIteration(mdp, discount);
    return {
      n,
      exactRounds: exact.rounds,
      exactSolveFlops: exact.totalFlops,
      modifiedRounds: modified.rounds,
      modifiedSweeps: modified.sweeps,
      modifiedTransitions: modified.transitions,
      valueSweeps: value.sweeps,
      valueTransitions: value.transitions,
      denseMatrixEntries: n * n,
      transitionsPerSweep: allTransitionCount(mdp),
    };
  });
}
