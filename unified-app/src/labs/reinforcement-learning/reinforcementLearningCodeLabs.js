export const REINFORCEMENT_LEARNING_CODE_LABS = [
  // --- rl-foundations ---
  {
    id: 'rl-return-first',
    stepLabel: '58.1',
    group: 'Discounted return',
    title: 'First reward term',
    concept: 'Discounted episode return starts with the immediate reward at t=0 weighted by gamma^0 = 1.',
    objective: 'Inside discountedReturn, add rewards[0] to g on the first loop iteration.',
    difficulty: 'warmup',
    starterCode: `function discountedReturn(rewards, gamma) {
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    // TODO: add discount * rewards[t] to g
    discount *= gamma;
  }
  return g;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('single reward', discountedReturn([5], 0.9), 5);
return results;`,
    hints: ['g += discount * rewards[t];'],
    solution: `function discountedReturn(rewards, gamma) {
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    g += discount * rewards[t];
    discount *= gamma;
  }
  return g;
}`,
    explanation: 'The first term is always the undiscounted immediate reward.',
  },
  {
    id: 'rl-return-discount',
    stepLabel: '58.2',
    group: 'Discounted return',
    title: 'Update discount factor',
    concept: 'Each future timestep is weighted by an additional power of gamma.',
    objective: 'Multiply discount by gamma after each timestep.',
    difficulty: 'warmup',
    starterCode: `function discountedReturn(rewards, gamma) {
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    g += discount * rewards[t];
    // TODO: discount *= gamma
  }
  return g;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('two-step decay', discountedReturn([1, 1], 0.5), 1.5);
return results;`,
    hints: ['discount *= gamma;'],
    solution: `function discountedReturn(rewards, gamma) {
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    g += discount * rewards[t];
    discount *= gamma;
  }
  return g;
}`,
    explanation: 'Discount decay encodes preference for nearer rewards.',
  },
  {
    id: 'rl-discount-chain-calc',
    stepLabel: '58.3',
    group: 'Discounted return',
    title: 'Discounted episode return',
    concept: 'The full return is G = sum_t gamma^t * r_t across the trajectory.',
    objective: 'Accumulate every discounted reward in the loop.',
    difficulty: 'core',
    starterCode: `function discountedReturn(rewards, gamma) {
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    // TODO: add discount * rewards[t] to g, then update discount
    discount *= gamma;
  }
  return g;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('decaying rewards', discountedReturn([1, 2, 4], 0.5), 3.0);
return results;`,
    hints: ['g += discount * rewards[t]; discount *= gamma;'],
    solution: `function discountedReturn(rewards, gamma) {
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    g += discount * rewards[t];
    discount *= gamma;
  }
  return g;
}`,
    explanation: 'Discounted return is the objective RL algorithms maximize in episodic tasks.',
  },
  {
    id: 'rl-return-empty',
    stepLabel: '58.4',
    group: 'Discounted return',
    title: 'Empty trajectory edge case',
    concept: 'An episode with no rewards should return zero total return.',
    objective: 'Return 0 when rewards is empty.',
    difficulty: 'core',
    starterCode: `function discountedReturn(rewards, gamma) {
  // TODO: return 0 when rewards.length === 0
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    g += discount * rewards[t];
    discount *= gamma;
  }
  return g;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('empty trajectory', discountedReturn([], 0.9), 0);
return results;`,
    hints: ['if (rewards.length === 0) return 0;'],
    solution: `function discountedReturn(rewards, gamma) {
  if (rewards.length === 0) return 0;
  let g = 0;
  let discount = 1;
  for (let t = 0; t < rewards.length; t++) {
    g += discount * rewards[t];
    discount *= gamma;
  }
  return g;
}`,
    explanation: 'Edge guards keep rollout collectors safe on zero-length episodes.',
  },

  // --- mdp-formalism ---
  {
    id: 'mdp-transition-term',
    stepLabel: '59.1',
    group: 'Bellman expectation',
    title: 'Transition expectation term',
    concept: 'Each successor state contributes transProb * (reward + gamma * V(s_next)) to the action value.',
    objective: 'Inside bellmanExpectation, accumulate one transition term into qAction.',
    difficulty: 'warmup',
    starterCode: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      // TODO: qAction += transProb * (reward + gamma * nextVal)
    }
    vState += actionProb * qAction;
  }
  return vState;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const pi = [[1, 0]];
const P = [[[1, 0], [0, 1]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('single action backup', bellmanExpectation(pi, P, R, V, 0.9, 2, 2, 0), 14.5);
return results;`,
    hints: ['qAction += transProb * (reward + gamma * nextVal);'],
    solution: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    vState += actionProb * qAction;
  }
  return vState;
}`,
    explanation: 'Transition expectations combine reward and bootstrapped future value.',
  },
  {
    id: 'mdp-action-expectation',
    stepLabel: '59.2',
    group: 'Bellman expectation',
    title: 'Action expectation sum',
    concept: 'The action value qAction sums over every possible successor state.',
    objective: 'Complete the inner loop over sNext before weighting by actionProb.',
    difficulty: 'warmup',
    starterCode: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    // TODO: add actionProb * qAction to vState
  }
  return vState;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const pi = [[0.5, 0.5]];
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('mixed policy backup', bellmanExpectation(pi, P, R, V, 0.9, 2, 2, 0), 19.975);
return results;`,
    hints: ['vState += actionProb * qAction;'],
    solution: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    vState += actionProb * qAction;
  }
  return vState;
}`,
    explanation: 'Policy probability weights each action contribution into the state value.',
  },
  {
    id: 'mdp-bellman-expectation-calc',
    stepLabel: '59.3',
    group: 'Bellman expectation',
    title: 'Bellman expectation backup',
    concept: 'The Bellman expectation equation averages action values according to the current policy.',
    objective: 'Return vState after looping over all actions.',
    difficulty: 'core',
    starterCode: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    vState += actionProb * qAction;
  }
  // TODO: return vState
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const pi = [[1, 0]];
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('deterministic policy', bellmanExpectation(pi, P, R, V, 0.9, 2, 2, 0), 13.4);
return results;`,
    hints: ['return vState;'],
    solution: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    vState += actionProb * qAction;
  }
  return vState;
}`,
    explanation: 'Repeated Bellman expectation backups converge to the true value function for a fixed policy.',
  },
  {
    id: 'mdp-verify-transition',
    stepLabel: '59.4',
    group: 'Bellman expectation',
    title: 'Valid transition distribution',
    concept: 'MDP transition probabilities for each action must sum to one before backups are meaningful.',
    objective: 'Return false from bellmanExpectation when transition probabilities do not sum to 1.',
    difficulty: 'core',
    starterCode: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  for (let a = 0; a < numActions; a++) {
    let sum = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      sum += P[stateIdx][a][sNext];
    }
    // TODO: if Math.abs(sum - 1) > 1e-5, return NaN
  }
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    vState += actionProb * qAction;
  }
  return vState;
}`,
    testCode: `const results = [];
function checkNaN(name, actual) {
  results.push({ name, actual, expected: 'NaN', passed: Number.isNaN(actual) });
}
const pi = [[1]];
const P = [[[0.5, 0.3]]];
const R = [[[1, 2]]];
const V = [0, 0];
checkNaN('invalid transitions', bellmanExpectation(pi, P, R, V, 0.9, 1, 2, 0));
return results;`,
    hints: ['if (Math.abs(sum - 1) > 1e-5) return NaN;'],
    solution: `function bellmanExpectation(pi, P, R, V, gamma, numActions, numStates, stateIdx) {
  for (let a = 0; a < numActions; a++) {
    let sum = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      sum += P[stateIdx][a][sNext];
    }
    if (Math.abs(sum - 1) > 1e-5) return NaN;
  }
  let vState = 0;
  for (let a = 0; a < numActions; a++) {
    const actionProb = pi[stateIdx][a];
    let qAction = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[stateIdx][a][sNext];
      const reward = R[stateIdx][a][sNext];
      const nextVal = V[sNext];
      qAction += transProb * (reward + gamma * nextVal);
    }
    vState += actionProb * qAction;
  }
  return vState;
}`,
    explanation: 'Invalid transition rows signal malformed MDP dynamics before value iteration runs.',
  },

  // --- value-iteration ---
  {
    id: 'vi-q-term',
    stepLabel: '60.1',
    group: 'Value iteration step',
    title: 'Q-value transition term',
    concept: 'Value iteration builds each action value from expected one-step returns.',
    objective: 'Inside valueIterationUpdate, add P * (R + gamma * V) for each successor.',
    difficulty: 'warmup',
    starterCode: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      // TODO: qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext])
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  return maxQ;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const P = [[[0.8, 0.2]]];
const R = [[[10, 0]]];
const V = [5, 10];
check('one action backup', valueIterationUpdate(P, R, V, 0, 0.9, 1, 2), 13.4);
return results;`,
    hints: ['qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);'],
    solution: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  return maxQ;
}`,
    explanation: 'Each transition contributes probability-weighted reward and future value.',
  },
  {
    id: 'vi-q-value-calc',
    stepLabel: '60.2',
    group: 'Value iteration step',
    title: 'Action Q-value',
    concept: 'For a fixed action, Q(s,a) sums transition contributions across successor states.',
    objective: 'Complete the inner loop for one action before comparing actions.',
    difficulty: 'warmup',
    starterCode: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    // TODO: update maxQ if qValue is larger
  }
  return maxQ;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('max over actions', valueIterationUpdate(P, R, V, 0, 0.9, 2, 2), 26.55);
return results;`,
    hints: ['if (qValue > maxQ) maxQ = qValue;'],
    solution: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  return maxQ;
}`,
    explanation: 'Value iteration is Bellman optimality with a max over actions.',
  },
  {
    id: 'vi-backup-once',
    stepLabel: '60.3',
    group: 'Value iteration step',
    title: 'Value iteration update',
    concept: 'One sweep updates V(s) to the best achievable action value under the current value estimate.',
    objective: 'Return maxQ after scanning every action.',
    difficulty: 'core',
    starterCode: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  // TODO: return maxQ
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('value iteration update', valueIterationUpdate(P, R, V, 0, 0.9, 2, 2), 26.55);
return results;`,
    hints: ['return maxQ;'],
    solution: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  return maxQ;
}`,
    explanation: 'Repeated backups propagate optimal values through the state space.',
  },
  {
    id: 'vi-no-actions',
    stepLabel: '60.4',
    group: 'Value iteration step',
    title: 'No actions edge case',
    concept: 'Terminal or malformed states with zero actions should not produce finite maxima.',
    objective: 'Return 0 when numActions is 0.',
    difficulty: 'core',
    starterCode: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  // TODO: return 0 when numActions === 0
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  return maxQ;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('no actions', valueIterationUpdate([[]], [[[]]], [0], 0, 0.9, 0, 1), 0);
return results;`,
    hints: ['if (numActions === 0) return 0;'],
    solution: `function valueIterationUpdate(P, R, V, state, gamma, numActions, numStates) {
  if (numActions === 0) return 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) maxQ = qValue;
  }
  return maxQ;
}`,
    explanation: 'Guarding zero-action states prevents -Infinity from leaking into planners.',
  },

  // --- policy-iteration ---
  {
    id: 'pi-eval-term',
    stepLabel: '61.1',
    group: 'Policy iteration step',
    title: 'Policy evaluation term',
    concept: 'Policy evaluation updates a state value by expecting over successor states for the current policy action.',
    objective: 'Inside policyIterationStep, accumulate transProb * (reward + gamma * nextVal).',
    difficulty: 'warmup',
    starterCode: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[state][action][sNext];
      const reward = R[state][action][sNext];
      const nextVal = V[sNext];
      // TODO: newValue += transProb * (reward + gamma * nextVal)
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  return bestAction;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const pi = [1];
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('eval backup', policyIterationStep(pi, P, R, V, 0, 0.9, 2, 2, false), 26.55);
return results;`,
    hints: ['newValue += transProb * (reward + gamma * nextVal);'],
    solution: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[state][action][sNext];
      const reward = R[state][action][sNext];
      const nextVal = V[sNext];
      newValue += transProb * (reward + gamma * nextVal);
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  return bestAction;
}`,
    explanation: 'Evaluation tells you how good the current policy is in each state.',
  },
  {
    id: 'pi-eval-step-calc',
    stepLabel: '61.2',
    group: 'Policy iteration step',
    title: 'Policy evaluation return',
    concept: 'One evaluation sweep replaces V(s) with the expected return of following pi in that state.',
    objective: 'Return newValue when improve is false.',
    difficulty: 'warmup',
    starterCode: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[state][action][sNext];
      const reward = R[state][action][sNext];
      const nextVal = V[sNext];
      newValue += transProb * (reward + gamma * nextVal);
    }
    // TODO: return newValue
    return 0;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  return bestAction;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const pi = [0];
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('eval action 0', policyIterationStep(pi, P, R, V, 0, 0.9, 2, 2, false), 13.4);
return results;`,
    hints: ['return newValue;'],
    solution: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      const transProb = P[state][action][sNext];
      const reward = R[state][action][sNext];
      const nextVal = V[sNext];
      newValue += transProb * (reward + gamma * nextVal);
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  return bestAction;
}`,
    explanation: 'Policy evaluation is the inner loop of policy iteration.',
  },
  {
    id: 'pi-greedy-improve',
    stepLabel: '61.3',
    group: 'Policy iteration step',
    title: 'Greedy policy improvement',
    concept: 'Policy improvement makes the policy greedy with respect to the current value function.',
    objective: 'When improve is true, return the action with highest Q-value.',
    difficulty: 'core',
    starterCode: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      newValue += P[state][action][sNext] * (R[state][action][sNext] + gamma * V[sNext]);
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    // TODO: update bestAction when qValue is larger than maxQ
  }
  return bestAction;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const pi = [0];
const P = [[[0.8, 0.2], [0.1, 0.9]]];
const R = [[[10, 0], [0, 20]]];
const V = [5, 10];
check('greedy improvement', policyIterationStep(pi, P, R, V, 0, 0.9, 2, 2, true), 1);
return results;`,
    hints: ['if (qValue > maxQ) { maxQ = qValue; bestAction = a; }'],
    solution: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      newValue += P[state][action][sNext] * (R[state][action][sNext] + gamma * V[sNext]);
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  return bestAction;
}`,
    explanation: 'Greedy improvement monotonically improves policy performance.',
  },
  {
    id: 'pi-tie-break',
    stepLabel: '61.4',
    group: 'Policy iteration step',
    title: 'Keep first best action on ties',
    concept: 'When multiple actions tie for top Q-value, deterministic planners keep the earliest index.',
    objective: 'Only update bestAction when qValue is strictly greater than maxQ.',
    difficulty: 'core',
    starterCode: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      newValue += P[state][action][sNext] * (R[state][action][sNext] + gamma * V[sNext]);
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  // TODO: return bestAction
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const pi = [1];
const P = [[[1, 0], [1, 0]]];
const R = [[[5, 0], [5, 0]]];
const V = [0, 0];
check('tie keeps lower index', policyIterationStep(pi, P, R, V, 0, 1, 2, 2, true), 0);
return results;`,
    hints: ['return bestAction;'],
    solution: `function policyIterationStep(pi, P, R, V, state, gamma, numActions, numStates, improve) {
  if (!improve) {
    const action = pi[state];
    let newValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      newValue += P[state][action][sNext] * (R[state][action][sNext] + gamma * V[sNext]);
    }
    return newValue;
  }
  let bestAction = 0;
  let maxQ = -Infinity;
  for (let a = 0; a < numActions; a++) {
    let qValue = 0;
    for (let sNext = 0; sNext < numStates; sNext++) {
      qValue += P[state][a][sNext] * (R[state][a][sNext] + gamma * V[sNext]);
    }
    if (qValue > maxQ) {
      maxQ = qValue;
      bestAction = a;
    }
  }
  return bestAction;
}`,
    explanation: 'Deterministic tie-breaking keeps policy iteration reproducible.',
  },

  // --- q-learning ---
  {
    id: 'q-learning-select-action',
    stepLabel: '62.1',
    group: 'Epsilon-greedy selection',
    title: 'Epsilon-Greedy Action Selection',
    concept: 'Q-learning balances exploration and exploitation inside every agent step. With probability epsilon, pick a random action; otherwise pick the argmax Q-value for the current state.',
    objective: 'Inside qLearningStep, implement epsilon-greedy action selection from qTable[state].',
    difficulty: 'warmup',
    starterCode: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  // TODO: epsilon-greedy — explore with randAction when randVal < epsilon, else argmax qValues.

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    tdTarget = reward + gamma * maxNextQ;
  }

  qTable[state][action] = currentQ;
  return { action, updatedQ: qTable[state][action] };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const table = [[1.5, 3.0, 2.0], [0.0, 0.0]];
check('explore random choice', qLearningStep(table, 0, 0, 0, false, 0.1, 0.9, 0.2, 0.1, 0).action, 0);
check('exploit best choice', qLearningStep(table, 0, 0, 0, false, 0.1, 0.9, 0.2, 0.5, 1).action, 1);
check('exploit with negatives', qLearningStep([[ -5, -2, -10 ]], 0, 0, 0, true, 0.1, 0.9, 0.1, 0.3, 2).action, 1);
check('explore boundary', qLearningStep([[1, 2]], 0, 0, 0, true, 0.1, 0.9, 0.5, 0.499, 1).action, 1);
return results;`,
    hints: [
      'If randVal < epsilon, return randAction as the selected action.',
      'Otherwise scan qValues for the index of the maximum value.',
      'Initialize maxIdx = 0 and update when qValues[i] > qValues[maxIdx].',
    ],
    solution: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    tdTarget = reward + gamma * maxNextQ;
  }

  qTable[state][action] = currentQ;
  return { action, updatedQ: qTable[state][action] };
}`,
    explanation: 'Epsilon-greedy selection is the first decision inside every Q-learning step before the TD update runs.',
  },
  {
    id: 'q-learning-td-target',
    stepLabel: '62.2',
    group: 'Terminal-aware TD target',
    title: 'Terminal-Aware TD Target',
    concept: 'The TD target is reward plus discounted best next-state value. Terminal transitions have no future actions, so the target collapses to reward alone.',
    objective: 'Inside qLearningStep, compute tdTarget = reward + gamma * maxNextQ only when the transition is not terminal.',
    difficulty: 'core',
    starterCode: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    // TODO: set tdTarget = reward + gamma * maxNextQ for non-terminal transitions.
  }

  qTable[state][action] = currentQ + alpha * (tdTarget - currentQ);
  return { action, updatedQ: qTable[state][action] };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const nonTerminal = [[0, 0], [5, 10, 3]];
const out1 = qLearningStep(nonTerminal, 0, 2.0, 1, false, 1.0, 0.9, 0, 0, 0);
check('non-terminal td target with alpha=1', out1.updatedQ, 11.0);
const terminal = [[0, 0], [4, 4]];
const out2 = qLearningStep(terminal, 0, 1.5, 1, true, 1.0, 0.9, 0, 0, 0);
check('terminal td target is reward only', out2.updatedQ, 1.5);
const zeroGamma = [[0], [10, 20]];
const out3 = qLearningStep(zeroGamma, 0, 3.0, 1, false, 1.0, 0.0, 0, 0, 0);
check('zero discount ignores future', out3.updatedQ, 3.0);
return results;`,
    hints: [
      'Inside the !isTerminal branch, tdTarget should include the discounted best next Q-value.',
      'Use tdTarget = reward + gamma * maxNextQ.',
      'Terminal transitions keep tdTarget = reward.',
    ],
    solution: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    tdTarget = reward + gamma * maxNextQ;
  }

  qTable[state][action] = currentQ + alpha * (tdTarget - currentQ);
  return { action, updatedQ: qTable[state][action] };
}`,
    explanation: 'Terminal states must not inherit discounted successor values; the TD target becomes the immediate reward.',
  },
  {
    id: 'q-learning-update-step',
    stepLabel: '62.3',
    group: 'Tabular Q-update',
    title: 'Q-Value Temporal Difference Update',
    concept: 'Q-learning blends the old estimate toward the TD target: Q_new = Q_old + alpha * (target - Q_old).',
    objective: 'Inside qLearningStep, write the alpha-blending update back into qTable[state][action].',
    difficulty: 'core',
    starterCode: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    tdTarget = reward + gamma * maxNextQ;
  }

  // TODO: update qTable[state][action] with alpha blending toward tdTarget.
  return { action, updatedQ: qTable[state][action] };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const table = [[4.0, 2.0], [3.0, 8.5]];
const out = qLearningStep(table, 0, 10.0, 1, true, 0.1, 0.9, 0, 0, 0);
check('alpha blend toward terminal target', out.updatedQ, 4.6);
check('table cell updated in place', table[0][0], 4.6);
const table2 = [[10.0, 1.0], [3.0, 1.0]];
const full = qLearningStep(table2, 1, 2.5, 0, true, 0.2, 0.9, 0, 0, 0);
check('second state update', full.updatedQ, 2.9);
return results;`,
    hints: [
      'Use currentQ + alpha * (tdTarget - currentQ).',
      'Assign the result to qTable[state][action].',
      'Return the updated value in updatedQ.',
    ],
    solution: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    tdTarget = reward + gamma * maxNextQ;
  }

  qTable[state][action] = currentQ + alpha * (tdTarget - currentQ);
  return { action, updatedQ: qTable[state][action] };
}`,
    explanation: 'The learning rate alpha low-pass filters stochastic TD targets so single transitions do not destabilize the table.',
  },
  {
    id: 'q-learning-full-step',
    stepLabel: '62.4',
    group: 'Complete agent step',
    title: 'Complete Tabular Q-Learning Step',
    concept: 'A full agent step selects an action, bootstraps from the best next-state value when non-terminal, and writes the TD update back into the Q-table.',
    objective: 'Verify the complete qLearningStep handles both non-terminal bootstrapping and terminal transitions in one pass.',
    difficulty: 'challenge',
    starterCode: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    // TODO: finish the non-terminal TD target inside this full agent step.
  }

  qTable[state][action] = currentQ + alpha * (tdTarget - currentQ);
  return { action, updatedQ: qTable[state][action] };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const qTable = [[1.0, 2.0], [3.0, 4.0]];
const val1 = qLearningStep(qTable, 0, 1.5, 1, false, 0.5, 0.9, 0, 0, 1);
check('non-terminal full step', val1.updatedQ, 3.55);
check('non-terminal table write', qTable[0][1], 3.55);
const val2 = qLearningStep(qTable, 1, 2.5, 0, true, 0.2, 0.9, 1, 0.5, 0);
check('terminal full step', val2.updatedQ, 2.9);
check('terminal table write', qTable[1][0], 2.9);
return results;`,
    hints: [
      'Non-terminal tdTarget needs reward + gamma * maxNextQ.',
      'Terminal transitions keep tdTarget = reward.',
      'The alpha blend and table write should already be in place from prior steps.',
    ],
    solution: `/**
 * Runs one tabular Q-learning transition: select an action, compute TD target, update Q in-place.
 * @param {number[][]} qTable - Q(state, action) table updated in-place.
 * @param {number} state - Current state index.
 * @param {number} reward - Immediate reward after the transition.
 * @param {number} nextState - Successor state index (ignored when terminal).
 * @param {boolean} isTerminal - Whether nextState ends the episode.
 * @param {number} alpha - Learning rate for the TD update.
 * @param {number} gamma - Discount factor for future returns.
 * @param {number} epsilon - Exploration probability.
 * @param {number} randVal - Uniform random value in [0, 1) for explore/exploit.
 * @param {number} randAction - Random action index used when exploring.
 * @returns {{ action: number, updatedQ: number }} Selected action and updated Q(state, action).
 */
function qLearningStep(qTable, state, reward, nextState, isTerminal, alpha, gamma, epsilon, randVal, randAction) {
  const qValues = qTable[state];
  if (qValues.length === 0) {
    return { action: 0, updatedQ: 0 };
  }

  let action = 0;
  if (randVal < epsilon) {
    action = randAction;
  } else {
    let maxIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[maxIdx]) maxIdx = i;
    }
    action = maxIdx;
  }

  const currentQ = qValues[action];
  let tdTarget = reward;
  if (!isTerminal) {
    const nextQValues = qTable[nextState];
    let maxNextQ = nextQValues[0];
    for (let i = 1; i < nextQValues.length; i++) {
      if (nextQValues[i] > maxNextQ) maxNextQ = nextQValues[i];
    }
    tdTarget = reward + gamma * maxNextQ;
  }

  qTable[state][action] = currentQ + alpha * (tdTarget - currentQ);
  return { action, updatedQ: qTable[state][action] };
}`,
    explanation: 'Integrating exploration, bootstrapping, terminal handling, and in-place table updates is the core tabular Q-learning agent step.',
  },

  // --- rl-exploration ---
  {
    id: 'exploration-epsilon-greedy',
    stepLabel: '63.1',
    group: 'Exploration step',
    title: 'Epsilon-greedy explore branch',
    concept: 'Epsilon-greedy explores random actions with probability epsilon.',
    objective: 'Inside explorationStep, return randomActionIdx when randomVal < epsilon.',
    difficulty: 'warmup',
    starterCode: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  // TODO: if randomVal < epsilon, return randomActionIdx
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('explore random', explorationStep([1, 3, 2], [1, 1, 1], 0.2, 0.1, 2, 10), 2);
return results;`,
    hints: ['if (randomVal < epsilon) return randomActionIdx;'],
    solution: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    explanation: 'Random exploration collects data for poorly understood actions.',
  },
  {
    id: 'exploration-ucb-unvisited',
    stepLabel: '63.2',
    group: 'Exploration step',
    title: 'UCB infinite bonus',
    concept: 'UCB assigns infinite priority to actions that have never been tried.',
    objective: 'Use score = Infinity when visit count n is 0.',
    difficulty: 'warmup',
    starterCode: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    // TODO: score = Infinity when n === 0, else UCB formula
    let score = mean;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('unvisited arm wins', explorationStep([1, 5], [2, 0], 0, 0.5, 0, 20), 1);
return results;`,
    hints: ['const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);'],
    solution: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    explanation: 'Infinite optimism forces every arm to be tried at least once.',
  },
  {
    id: 'exploration-ucb-score',
    stepLabel: '63.3',
    group: 'Exploration step',
    title: 'UCB1 score',
    concept: 'UCB1 adds an uncertainty bonus mean + c * sqrt(ln(t) / n) to balance exploration and exploitation.',
    objective: 'Compute the UCB score for visited arms.',
    difficulty: 'core',
    starterCode: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean;
    // TODO: add UCB bonus c * sqrt(log(totalSteps) / n) when n > 0
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-4) {
  if (a === Infinity && b === Infinity) return true;
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('ucb arm picked', explorationStep([3.5, 3.4], [10, 10], 0, 0.5, 0, 100, 2.0), 0);
return results;`,
    hints: ['score = mean + c * Math.sqrt(Math.log(totalSteps) / n);'],
    solution: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    explanation: 'UCB favors high-reward arms and under-sampled arms simultaneously.',
  },
  {
    id: 'exploration-pick-best',
    stepLabel: '63.4',
    group: 'Exploration step',
    title: 'Select highest exploration score',
    concept: 'After epsilon exploration, the agent exploits the action with the highest UCB score.',
    objective: 'Return bestIdx with the maximum score.',
    difficulty: 'core',
    starterCode: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  // TODO: return bestIdx
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('exploit ucb winner', explorationStep([1.5, 3.0, 2.0], [5, 5, 5], 0, 0.5, 0, 50), 1);
return results;`,
    hints: ['return bestIdx;'],
    solution: `function explorationStep(qValues, visitCounts, epsilon, randomVal, randomActionIdx, totalSteps, c = 2.0) {
  if (randomVal < epsilon) return randomActionIdx;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    const n = visitCounts[i];
    const mean = qValues[i];
    const score = n === 0 ? Infinity : mean + c * Math.sqrt(Math.log(totalSteps) / n);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
    explanation: 'Combining epsilon-greedy and UCB covers two major exploration strategies in one step function.',
  },

  // --- policy-gradients ---
  {
    id: 'pg-baseline-subtract',
    stepLabel: '64.1',
    group: 'Policy gradient step',
    title: 'Advantage baseline',
    concept: 'Policy gradients subtract a baseline from returns to reduce variance.',
    objective: 'Inside policyGradientStep, compute advantage = returnVal - baseline.',
    difficulty: 'warmup',
    starterCode: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  // TODO: advantage = returnVal - baseline
  const advantage = 0;
  return logProbGrad * advantage;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('positive advantage weight', policyGradientStep(1, 10, 7.5), 2.5);
return results;`,
    hints: ['const advantage = returnVal - baseline;'],
    solution: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  const advantage = returnVal - baseline;
  return logProbGrad * advantage;
}`,
    explanation: 'Advantages center learning signal around typical performance.',
  },
  {
    id: 'pg-surrogate-multiply',
    stepLabel: '64.2',
    group: 'Policy gradient step',
    title: 'Surrogate gradient weight',
    concept: 'The REINFORCE surrogate multiplies the log-probability gradient by the advantage.',
    objective: 'Return logProbGrad * advantage.',
    difficulty: 'warmup',
    starterCode: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  const advantage = returnVal - baseline;
  // TODO: return logProbGrad * advantage
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('negative advantage weight', policyGradientStep(0.5, 2, 6), -2);
return results;`,
    hints: ['return logProbGrad * advantage;'],
    solution: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  const advantage = returnVal - baseline;
  return logProbGrad * advantage;
}`,
    explanation: 'Positive advantages increase action probability; negative ones decrease it.',
  },
  {
    id: 'pg-surrogate-loss',
    stepLabel: '64.3',
    group: 'Policy gradient step',
    title: 'Policy gradient step',
    concept: 'One policy-gradient step scales the log-prob gradient by the advantage estimate.',
    objective: 'Combine baseline subtraction and multiplication in one return.',
    difficulty: 'core',
    starterCode: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  const advantage = returnVal - baseline;
  const weight = logProbGrad * advantage;
  // TODO: return weight
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('positive scale step', policyGradientStep(0.5, 10, 6), 2);
return results;`,
    hints: ['return weight;'],
    solution: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  const advantage = returnVal - baseline;
  return logProbGrad * advantage;
}`,
    explanation: 'This scalar weight plugs directly into automatic differentiation graphs.',
  },
  {
    id: 'pg-zero-gradient',
    stepLabel: '64.4',
    group: 'Policy gradient step',
    title: 'Zero gradient edge case',
    concept: 'If the log-probability gradient is zero, the policy update should not move.',
    objective: 'Return 0 when logProbGrad is 0.',
    difficulty: 'core',
    starterCode: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  // TODO: return 0 when logProbGrad === 0
  const advantage = returnVal - baseline;
  return logProbGrad * advantage;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('zero grad', policyGradientStep(0, 10, 5), 0);
return results;`,
    hints: ['if (logProbGrad === 0) return 0;'],
    solution: `function policyGradientStep(logProbGrad, returnVal, baseline) {
  if (logProbGrad === 0) return 0;
  const advantage = returnVal - baseline;
  return logProbGrad * advantage;
}`,
    explanation: 'Zero-gradient guards avoid wasted optimizer steps on saturated policies.',
  },

  // --- actor-critic ---
  {
    id: 'ac-td-error-calc',
    stepLabel: '65.1',
    group: 'Actor-critic step',
    title: 'TD error delta',
    concept: 'Actor-critic methods use TD error as the advantage signal: delta = r + gamma * V(s_next) - V(s).',
    objective: 'Inside actorCriticStep, compute delta.',
    difficulty: 'warmup',
    starterCode: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  let bootstrap = isTerminal ? 0 : nextValue;
  // TODO: delta = reward + gamma * bootstrap - currentValue
  const delta = 0;
  const loss = -logProb * delta;
  return { delta, loss };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('td error', actorCriticStep(2, 8, 10, 0.9, -1, false).delta, 3);
return results;`,
    hints: ['const delta = reward + gamma * bootstrap - currentValue;'],
    solution: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  const bootstrap = isTerminal ? 0 : nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  const loss = -logProb * delta;
  return { delta, loss };
}`,
    explanation: 'TD error measures whether the transition beat the critic expectation.',
  },
  {
    id: 'ac-terminal-bootstrap',
    stepLabel: '65.2',
    group: 'Actor-critic step',
    title: 'Terminal bootstrap zero',
    concept: 'At terminal states there is no future value to bootstrap from.',
    objective: 'Set bootstrap to 0 when isTerminal is true.',
    difficulty: 'warmup',
    starterCode: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  // TODO: bootstrap = isTerminal ? 0 : nextValue
  let bootstrap = nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  const loss = -logProb * delta;
  return { delta, loss };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('terminal delta', actorCriticStep(1, 0.5, 9, 0.9, -1, true).delta, 0.5);
return results;`,
    hints: ['const bootstrap = isTerminal ? 0 : nextValue;'],
    solution: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  const bootstrap = isTerminal ? 0 : nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  const loss = -logProb * delta;
  return { delta, loss };
}`,
    explanation: 'Zero terminal bootstrap prevents fictitious future value from leaking in.',
  },
  {
    id: 'ac-actor-loss-calc',
    stepLabel: '65.3',
    group: 'Actor-critic step',
    title: 'Actor surrogate loss',
    concept: 'The actor minimizes loss = -log pi(a|s) * delta to follow positive TD errors.',
    objective: 'Compute loss = -logProb * delta.',
    difficulty: 'core',
    starterCode: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  const bootstrap = isTerminal ? 0 : nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  // TODO: loss = -logProb * delta
  const loss = 0;
  return { delta, loss };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('actor loss', actorCriticStep(0, 0, 0, 0.9, -1.2, true).loss, 0);
return results;`,
    hints: ['const loss = -logProb * delta;'],
    solution: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  const bootstrap = isTerminal ? 0 : nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  const loss = -logProb * delta;
  return { delta, loss };
}`,
    explanation: 'Actor loss couples policy logits to critic feedback.',
  },
  {
    id: 'ac-step-return',
    stepLabel: '65.4',
    group: 'Actor-critic step',
    title: 'Return critic and actor outputs',
    concept: 'One actor-critic step returns both TD error and actor loss for dual optimization.',
    objective: 'Return { delta, loss }.',
    difficulty: 'core',
    starterCode: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  const bootstrap = isTerminal ? 0 : nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  const loss = -logProb * delta;
  // TODO: return { delta, loss }
  return { delta: 0, loss: 0 };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const out = actorCriticStep(2, 8, 10, 0.9, -1.2, false);
check('positive loss', out.loss, 3.6);
return results;`,
    hints: ['return { delta, loss };'],
    solution: `function actorCriticStep(reward, currentValue, nextValue, gamma, logProb, isTerminal) {
  const bootstrap = isTerminal ? 0 : nextValue;
  const delta = reward + gamma * bootstrap - currentValue;
  const loss = -logProb * delta;
  return { delta, loss };
}`,
    explanation: 'Joint outputs let critic and actor optimizers update from the same transition.',
  },

  // --- reward-shaping ---
  {
    id: 'rs-shaped-reward-calc',
    stepLabel: '66.1',
    group: 'Shaped reward step',
    title: 'Potential-based shaping',
    concept: 'Potential-based shaping uses F = gamma * phi(s_next) - phi(s) without changing optimal policies.',
    objective: 'Inside totalShapedReward, compute shaping = gamma * phiNext - phiCurrent.',
    difficulty: 'warmup',
    starterCode: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  // TODO: shaping = gamma * phiNext - phiCurrent
  const shaping = 0;
  return rawReward + shaping;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('shaping only', totalShapedReward(0, 2, 5, 0.9), 2.5);
return results;`,
    hints: ['const shaping = gamma * phiNext - phiCurrent;'],
    solution: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  const shaping = gamma * phiNext - phiCurrent;
  return rawReward + shaping;
}`,
    explanation: 'Shaping adds dense guidance while preserving optimal policy invariants.',
  },
  {
    id: 'rs-add-raw',
    stepLabel: '66.2',
    group: 'Shaped reward step',
    title: 'Add raw environment reward',
    concept: 'The learner still receives the true environment reward in addition to shaping.',
    objective: 'Return rawReward + shaping.',
    difficulty: 'warmup',
    starterCode: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  const shaping = gamma * phiNext - phiCurrent;
  // TODO: return rawReward + shaping
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('combined shaping', totalShapedReward(1, 2, 5, 0.9), 3.5);
return results;`,
    hints: ['return rawReward + shaping;'],
    solution: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  const shaping = gamma * phiNext - phiCurrent;
  return rawReward + shaping;
}`,
    explanation: 'Total reward is what the agent optimizes during training.',
  },
  {
    id: 'rs-total-step-calc',
    stepLabel: '66.3',
    group: 'Shaped reward step',
    title: 'Total shaped step reward',
    concept: 'Reward shaping accelerates learning in sparse environments by adding informative intermediate signal.',
    objective: 'Compute shaping and add it to rawReward in one function.',
    difficulty: 'core',
    starterCode: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  const shaping = gamma * phiNext - phiCurrent;
  const total = rawReward + shaping;
  // TODO: return total
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('negative shaping', totalShapedReward(1, 5, 2, 0.9), -2.2);
return results;`,
    hints: ['return total;'],
    solution: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  const shaping = gamma * phiNext - phiCurrent;
  return rawReward + shaping;
}`,
    explanation: 'Shaped rewards make long horizons easier to credit assign.',
  },
  {
    id: 'rs-zero-potential',
    stepLabel: '66.4',
    group: 'Shaped reward step',
    title: 'Zero potential passthrough',
    concept: 'When current and next potentials are both zero, shaping vanishes and only raw reward remains.',
    objective: 'Return rawReward when phiCurrent and phiNext are both 0.',
    difficulty: 'core',
    starterCode: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  // TODO: if phiCurrent === 0 && phiNext === 0, return rawReward
  const shaping = gamma * phiNext - phiCurrent;
  return rawReward + shaping;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('no shaping', totalShapedReward(4, 0, 0, 0.9), 4);
return results;`,
    hints: ['if (phiCurrent === 0 && phiNext === 0) return rawReward;'],
    solution: `function totalShapedReward(rawReward, phiCurrent, phiNext, gamma) {
  if (phiCurrent === 0 && phiNext === 0) return rawReward;
  const shaping = gamma * phiNext - phiCurrent;
  return rawReward + shaping;
}`,
    explanation: 'Zero potentials recover unshaped RL when no heuristic is available.',
  },

  // --- grpo-reasoning ---
  {
    id: 'grpo-reasoning-sum',
    stepLabel: '67.1',
    group: 'Relative advantage',
    title: 'Group score sum',
    concept: 'GRPO compares rewards within a sampled group. The sum is the first step toward the group baseline.',
    objective: 'Compute the sum of all scores inside getRelativeAdvantages.',
    difficulty: 'warmup',
    starterCode: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  // TODO: compute sum of scores
  const sum = 0;
  const mean = sum / n;
  let variance = scores.reduce((s, val) => s + Math.pow(val - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    advantages.push((scores[i] - mean) / std);
  }
  return advantages;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const adv = getRelativeAdvantages([2, 4, 6]);
check('below mean negative', adv[0] < 0, true);
check('above mean positive', adv[2] > 0, true);
return results;`,
    hints: ['const sum = scores.reduce((acc, s) => acc + s, 0);'],
    solution: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  const sum = scores.reduce((acc, s) => acc + s, 0);
  const mean = sum / n;
  let variance = scores.reduce((s, val) => s + Math.pow(val - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    advantages.push((scores[i] - mean) / std);
  }
  return advantages;
}`,
    explanation: 'Group sums anchor the relative baseline used by GRPO.',
  },
  {
    id: 'grpo-reasoning-mean',
    stepLabel: '67.2',
    group: 'Relative advantage',
    title: 'Group baseline mean',
    concept: 'The group mean is the average reward for the sampled answers at the current policy.',
    objective: 'Compute mean = sum / n.',
    difficulty: 'warmup',
    starterCode: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  const sum = scores.reduce((acc, s) => acc + s, 0);
  // TODO: compute mean
  const mean = 0;
  let variance = scores.reduce((s, val) => s + Math.pow(val - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    advantages.push((scores[i] - mean) / std);
  }
  return advantages;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('mean centered middle', getRelativeAdvantages([2, 4, 6])[1], 0);
return results;`,
    hints: ['const mean = sum / n;'],
    solution: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  const sum = scores.reduce((acc, s) => acc + s, 0);
  const mean = sum / n;
  let variance = scores.reduce((s, val) => s + Math.pow(val - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    advantages.push((scores[i] - mean) / std);
  }
  return advantages;
}`,
    explanation: 'Subtracting the mean centers advantages around zero.',
  },
  {
    id: 'grpo-reasoning-center',
    stepLabel: '67.3',
    group: 'Relative advantage',
    title: 'Centered scores',
    concept: 'Centered rewards show which samples beat the group average before normalization.',
    objective: 'Push scores[i] - mean before dividing by std.',
    difficulty: 'warmup',
    starterCode: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  const mean = scores.reduce((sum, s) => sum + s, 0) / n;
  let variance = scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    // TODO: push scores[i] - mean
    advantages.push(0);
  }
  return advantages;
}`,
    testCode: `const results = [];
function approxArray(a, b, tol = 1e-5) {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: approxArray(actual, expected) });
}
check('centered scores', getRelativeAdvantages([2, 4, 6]), [-2, 0, 2]);
return results;`,
    hints: ['advantages.push(scores[i] - mean);'],
    solution: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  const mean = scores.reduce((sum, s) => sum + s, 0) / n;
  let variance = scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    advantages.push(scores[i] - mean);
  }
  return advantages;
}`,
    explanation: 'Centered scores are the unscaled GRPO advantages.',
  },
  {
    id: 'grpo-reasoning-advantage',
    stepLabel: '67.4',
    group: 'Relative advantage',
    title: 'GRPO relative advantage',
    concept: 'Final GRPO advantages divide centered scores by the group standard deviation.',
    objective: 'Return (scores[i] - mean) / std for each score.',
    difficulty: 'core',
    starterCode: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  const mean = scores.reduce((sum, s) => sum + s, 0) / n;
  let variance = scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    // TODO: push (scores[i] - mean) / std
    advantages.push(scores[i] - mean);
  }
  return advantages;
}`,
    testCode: `const results = [];
function approxArray(a, b, tol = 1e-5) {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: approxArray(actual, expected) });
}
check('standardized advantages', getRelativeAdvantages([2, 4, 6]), [-1.22474, 0, 1.22474]);
check('zero variance', getRelativeAdvantages([3, 3, 3]), [0, 0, 0]);
return results;`,
    hints: ['advantages.push((scores[i] - mean) / std);'],
    solution: `function getRelativeAdvantages(scores) {
  const n = scores.length;
  if (n === 0) return [];
  const mean = scores.reduce((sum, s) => sum + s, 0) / n;
  let variance = scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / n;
  const std = Math.sqrt(variance) || 1e-8;
  const advantages = [];
  for (let i = 0; i < n; i++) {
    advantages.push((scores[i] - mean) / std);
  }
  return advantages;
}`,
    explanation: 'Standardized group advantages replace critic networks in GRPO training.',
  },

  // --- dapo-reasoning-rl ---
  {
    id: 'dapo-clip-reward',
    stepLabel: '68.1',
    group: 'DAPO advantage',
    title: 'Reward clipping',
    concept: 'DAPO clips reward to bounded interval for stability.',
    objective: 'Compute clipped reward in [low, high].',
    difficulty: 'warmup',
    starterCode: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  // TODO: clip reward
  const clipped = reward;
  return clipped;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('clip high', dapoAdvantage(3, 0.8, 0.4, 0.5, -2, 2), 2);
return results;`,
    hints: ['const clipped = Math.max(low, Math.min(high, reward));'],
    solution: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  return clipped;
}`,
    explanation: 'Clipping prevents outlier rewards from dominating policy updates.',
  },
  {
    id: 'dapo-kl-penalty',
    stepLabel: '68.2',
    group: 'DAPO advantage',
    title: 'KL penalty term',
    concept: 'DAPO subtracts beta * log(policy/ref) as regularization.',
    objective: 'Compute penalty term.',
    difficulty: 'warmup',
    starterCode: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  // TODO: penalty = beta * Math.log(probPol / probRef)
  const penalty = 0;
  return penalty;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('penalty', dapoAdvantage(2, 0.8, 0.4, 0.5, -2, 2), 0.346574);
return results;`,
    hints: ['const penalty = beta * Math.log(probPol / probRef);'],
    solution: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  const penalty = beta * Math.log(probPol / probRef);
  return penalty;
}`,
    explanation: 'Penalty discourages excessive drift from reference behavior.',
  },
  {
    id: 'dapo-adv-core',
    stepLabel: '68.3',
    group: 'DAPO advantage',
    title: 'Decoupled advantage',
    concept: 'DAPO advantage is clipped reward minus KL penalty.',
    objective: 'Return clipped - penalty.',
    difficulty: 'core',
    starterCode: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  const penalty = beta * Math.log(probPol / probRef);
  // TODO: compute final advantage
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('dapo advantage', dapoAdvantage(2, 0.8, 0.4, 0.5, -2, 2), 1.653426);
return results;`,
    hints: ['return clipped - penalty;'],
    solution: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  const penalty = beta * Math.log(probPol / probRef);
  return clipped - penalty;
}`,
    explanation: 'This combines bounded rewards with conservative policy regularization.',
  },
  {
    id: 'dapo-adv-safe',
    stepLabel: '68.4',
    group: 'DAPO advantage',
    title: 'Numerically safe DAPO advantage',
    concept: 'Probability guards avoid invalid logs.',
    objective: 'Return clipped reward if probPol<=0 or probRef<=0.',
    difficulty: 'core',
    starterCode: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  // TODO: guard invalid probabilities
  const penalty = beta * Math.log(probPol / probRef);
  return clipped - penalty;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('invalid probs', dapoAdvantage(1, 0, 0.4, 0.5, -2, 2), 1);
return results;`,
    hints: ['if (probPol <= 0 || probRef <= 0) return clipped;'],
    solution: `function dapoAdvantage(reward, probPol, probRef, beta, low, high) {
  const clipped = Math.max(low, Math.min(high, reward));
  if (probPol <= 0 || probRef <= 0) return clipped;
  const penalty = beta * Math.log(probPol / probRef);
  return clipped - penalty;
}`,
    explanation: 'Safe guards keep optimization loops from crashing on bad inputs.',
  },
  // --- markov-chains ---
  {
    id: 'markov-next-dist',
    stepLabel: '69.1',
    group: 'Markov chain step',
    title: 'One-step distribution multiply',
    concept: 'Next state distribution is row-vector times transition matrix.',
    objective: 'Compute nextDist = stateDist * P.',
    difficulty: 'warmup',
    starterCode: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      // TODO: accumulate stateDist[i] * P[i][j]
      sum += 0;
    }
    nextDist[j] = sum;
  }
  return { nextDist, isStationary: false };
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-9) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const P = [[0.7,0.3],[0.4,0.6]];
check('next dist', markovAnalyze([0.6,0.4], P, [4/7,3/7], 1e-5).nextDist, [0.58,0.42]);
return results;`,
    hints: ['sum += stateDist[i] * P[i][j];'],
    solution: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += stateDist[i] * P[i][j];
    }
    nextDist[j] = sum;
  }
  return { nextDist, isStationary: false };
}`,
    explanation: 'This is the core linear step in Markov dynamics.',
  },
  {
    id: 'markov-pi-next',
    stepLabel: '69.2',
    group: 'Markov chain step',
    title: 'Stationary candidate transition',
    concept: 'Stationary check compares piP against pi.',
    objective: 'Compute piNext = pi * P.',
    difficulty: 'warmup',
    starterCode: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const piNext = Array(pi.length).fill(0);
  // TODO: fill piNext via pi * P
  return { nextDist, isStationary: piNext[0] };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const P = [[0.7,0.3],[0.4,0.6]];
check('piNext[0]', markovAnalyze([0.6,0.4], P, [4/7,3/7], 1e-5).isStationary, 4/7);
return results;`,
    hints: ['same matrix multiply loop using pi instead of stateDist'],
    solution: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  return { nextDist, isStationary: piNext[0] };
}`,
    explanation: 'Stationary candidates remain unchanged by transition dynamics.',
  },
  {
    id: 'markov-stationary-check',
    stepLabel: '69.3',
    group: 'Markov chain step',
    title: 'Tolerance-based stationary check',
    concept: 'Numerical stationary checks use absolute tolerance.',
    objective: 'Set isStationary true only if all |piNext[i]-pi[i]| <= tol.',
    difficulty: 'core',
    starterCode: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  // TODO: implement tolerance check
  const isStationary = false;
  return { nextDist, isStationary };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const P = [[0.7,0.3],[0.4,0.6]];
check('stationary true', markovAnalyze([0.6,0.4], P, [4/7,3/7], 1e-5).isStationary, true);
check('stationary false', markovAnalyze([0.6,0.4], P, [0.6,0.4], 1e-5).isStationary, false);
return results;`,
    hints: ['use loop and break on first mismatch > tol'],
    solution: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  let isStationary = true;
  for (let i = 0; i < pi.length; i++) {
    if (Math.abs(piNext[i] - pi[i]) > tol) {
      isStationary = false;
      break;
    }
  }
  return { nextDist, isStationary };
}`,
    explanation: 'Tolerance makes stationary checks robust to floating-point noise.',
  },
  {
    id: 'markov-normalize-next',
    stepLabel: '69.4',
    group: 'Markov chain step',
    title: 'Normalize next distribution',
    concept: 'Small numeric drift can slightly break sum-to-one property.',
    objective: 'Normalize nextDist by its sum when sum > 0.',
    difficulty: 'core',
    starterCode: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  // TODO: normalize nextDist
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  let isStationary = true;
  for (let i = 0; i < pi.length; i++) if (Math.abs(piNext[i] - pi[i]) > tol) isStationary = false;
  return { nextDist, isStationary };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const P = [[0.7,0.3],[0.4,0.6]];
const out = markovAnalyze([0.6,0.4], P, [4/7,3/7], 1e-5).nextDist;
check('sum one', out[0] + out[1], 1);
return results;`,
    hints: ['const total = nextDist.reduce((s, v) => s + v, 0); if (total > 0) divide each by total'],
    solution: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const total = nextDist.reduce((s, v) => s + v, 0);
  if (total > 0) for (let i = 0; i < nextDist.length; i++) nextDist[i] /= total;
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  let isStationary = true;
  for (let i = 0; i < pi.length; i++) if (Math.abs(piNext[i] - pi[i]) > tol) isStationary = false;
  return { nextDist, isStationary };
}`,
    explanation: 'Normalization preserves probabilistic interpretation after computation.',
  },
  {
    id: 'markov-step-full',
    stepLabel: '69.5',
    group: 'Markov chain step',
    title: 'Complete Markov analysis step',
    concept: 'Final helper reports both transition output and stationarity status.',
    objective: 'Return false stationarity when pi length mismatches matrix size.',
    difficulty: 'core',
    starterCode: `function markovAnalyze(stateDist, P, pi, tol) {
  // TODO: guard mismatched pi size
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const total = nextDist.reduce((s, v) => s + v, 0);
  if (total > 0) for (let i = 0; i < nextDist.length; i++) nextDist[i] /= total;
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  let isStationary = true;
  for (let i = 0; i < pi.length; i++) if (Math.abs(piNext[i] - pi[i]) > tol) isStationary = false;
  return { nextDist, isStationary };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const P = [[0.7,0.3],[0.4,0.6]];
check('pi mismatch', markovAnalyze([0.6,0.4], P, [1], 1e-5).isStationary, false);
return results;`,
    hints: ['if (pi.length !== P.length) return { nextDist, isStationary: false };'],
    solution: `function markovAnalyze(stateDist, P, pi, tol) {
  const n = stateDist.length;
  const nextDist = Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stateDist[i] * P[i][j];
    nextDist[j] = sum;
  }
  const total = nextDist.reduce((s, v) => s + v, 0);
  if (total > 0) for (let i = 0; i < nextDist.length; i++) nextDist[i] /= total;
  if (pi.length !== P.length) return { nextDist, isStationary: false };
  const piNext = Array(pi.length).fill(0);
  for (let j = 0; j < pi.length; j++) {
    let sum = 0;
    for (let i = 0; i < pi.length; i++) sum += pi[i] * P[i][j];
    piNext[j] = sum;
  }
  let isStationary = true;
  for (let i = 0; i < pi.length; i++) if (Math.abs(piNext[i] - pi[i]) > tol) isStationary = false;
  return { nextDist, isStationary };
}`,
    explanation: 'A complete step function supports both simulation and diagnostics.',
  },
  {
    id: 'planning-uct',
    stepLabel: '70.1',
    group: 'Planning step',
    title: 'UCT score',
    description: 'mean is an action mean return, c the exploration constant, parentVisits the node visits and visits the action visits. Return the UCT score; unvisited actions come first.',
    concept: 'Exploration bonus shrinks with visits and scales with return range.',
    objective: 'Combine mean return with the visit-count bonus, handling zero visits.',
    difficulty: 'warmup',
    starterCode: `function uctScore(mean, c, parentVisits, visits) {
  // TODO: mean plus exploration bonus; unvisited first.
  return mean;
}`,
    solution: `function uctScore(mean, c, parentVisits, visits) {
  if (visits === 0) return Infinity;
  return mean + c * Math.sqrt(Math.log(parentVisits) / visits);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('visited action', uctScore(0.2, 1.4, 200, 25), 0.844);
check('unvisited first', uctScore(0.2, 1.4, 200, 0) === Infinity ? 1 : 0, 1);
check('negative mean', uctScore(-0.5, 0.7, 100, 10), -0.025);
return results;`,
    hints: ['The bonus grows with parent visits and shrinks with the action own visits.', 'Zero visits cannot divide; that action must be tried first.'],
    explanation: 'c has units of return, so copying it across reward scales changes how much search explores.',
  },
  {
    id: 'planning-backup',
    stepLabel: '70.2',
    group: 'Planning step',
    title: 'Discounted backup',
    description: 'Return the value at a parent node from the reward received, the discount gamma and the child return.',
    concept: 'A reward one step deeper is worth gamma times as much at the parent.',
    objective: 'Discount the child return before adding the immediate reward.',
    difficulty: 'warmup',
    starterCode: `function backupValue(reward, gamma, childReturn) {
  // TODO: immediate reward plus discounted future.
  return reward;
}`,
    solution: `function backupValue(reward, gamma, childReturn) {
  return reward + gamma * childReturn;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('step then goal', backupValue(-0.02, 0.95, 1), 0.93);
check('terminal reward', backupValue(1, 0.95, 0), 1);
check('pure future', backupValue(0, 0.9, 2), 1.8);
return results;`,
    hints: ['The child return happens one step later than the reward.', 'Terminal children contribute no future term.'],
    explanation: 'Undiscounted backups make deep phantom rewards look immediate, so search chases them harder.',
  },
  {
    id: 'planning-dyna',
    stepLabel: '70.3',
    group: 'Planning step',
    title: 'Dyna planning update',
    description: 'q is the current value, alpha the step size, outcomes lists model outcomes with prob, reward, nextQ and terminal. Return q after one expected planning update under the model at discount gamma.',
    concept: 'Planning rehearses the model outcome distribution, rare slips included.',
    objective: 'Form the probability-weighted target, then move partway toward it.',
    difficulty: 'warmup',
    starterCode: `function dynaUpdate(q, alpha, outcomes, gamma) {
  // TODO: expected target under the model, then a partial step.
  return q;
}`,
    solution: `function dynaUpdate(q, alpha, outcomes, gamma) {
  const target = outcomes.reduce((sum, o) => sum + o.prob * (o.reward + (o.terminal ? 0 : gamma * o.nextQ)), 0);
  return q + alpha * (target - q);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-4 });
}
check('slip included', dynaUpdate(0, 0.5, [{ prob: 0.9, reward: -0.02, nextQ: 0.5, terminal: false }, { prob: 0.1, reward: -1, nextQ: 0, terminal: true }], 0.95), 0.1548);
check('certain goal', dynaUpdate(0.2, 1, [{ prob: 1, reward: 1, nextQ: 0, terminal: true }], 0.95), 1);
check('small step', dynaUpdate(0, 0.1, [{ prob: 1, reward: 0, nextQ: 1, terminal: false }], 0.9), 0.09);
return results;`,
    hints: ['Weight each outcome by its model probability.', 'Terminal outcomes have no future term, whatever nextQ says.'],
    explanation: 'Expected updates under a count model keep the rare cliff slip in every rehearsal.',
  },
  {
    id: 'planning-choose',
    stepLabel: '70.4',
    group: 'Planning step',
    title: 'Choose a planner under model uncertainty',
    description: 'candidates holds planners with believed value, rewardError and tv for their model. Given gamma and the value span, return the index with the best worst-case value: believed minus its simulation-lemma error bound. First index wins a tie.',
    concept: 'Believed value must be discounted by how wrong the model could be.',
    objective: 'Penalise each planner by its own compounded model-error bound.',
    difficulty: 'core',
    starterCode: `function choosePlanner(candidates, gamma, span) {
  // TODO: worst-case value per planner, then the best index.
  return 0;
}`,
    solution: `function choosePlanner(candidates, gamma, span) {
  let best = 0;
  let bestScore = -Infinity;
  candidates.forEach((candidate, index) => {
    const bound = (candidate.rewardError + gamma * candidate.tv * span) / (1 - gamma);
    const score = candidate.believed - bound;
    if (score > bestScore) { bestScore = score; best = index; }
  });
  return best;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('phantom loses', choosePlanner([{ believed: 1.21, rewardError: 0, tv: 0.4 }, { believed: 0.44, rewardError: 0, tv: 0.02 }], 0.9, 1), 1);
check('accurate model wins', choosePlanner([{ believed: 0.65, rewardError: 0.01, tv: 0.01 }, { believed: 0.4, rewardError: 0, tv: 0 }], 0.9, 1), 0);
check('single candidate', choosePlanner([{ believed: 0.3, rewardError: 0, tv: 0.1 }], 0.95, 2), 0);
return results;`,
    hints: ['Each planner penalty comes from its own model error.', 'The bound compounds over the horizon, so gamma appears twice.'],
    explanation: 'A planner that believes 1.21 through a badly wrong model is worse than one that believes 0.44 through a nearly right one.',
  },
  {
    id: 'offline-bc',
    stepLabel: '91.1',
    group: 'Offline RL step',
    title: 'Behaviour cloning from counts',
    description: 'counts holds how often each action was taken at one state. Return the index behaviour cloning would choose; first index wins a tie.',
    concept: 'Cloning copies behaviour frequencies, ceiling and loops included.',
    objective: 'Pick the majority action from dataset counts.',
    difficulty: 'warmup',
    starterCode: `function bcAction(counts) {
  // TODO: majority action; first index wins a tie.
  return 0;
}`,
    solution: `function bcAction(counts) {
  let best = 0;
  counts.forEach((count, index) => { if (count > counts[best]) best = index; });
  return best;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('majority advance', bcAction([40, 60, 0]), 1);
check('tie goes first', bcAction([5, 5, 1]), 0);
check('only leap seen', bcAction([0, 0, 7]), 2);
return results;`,
    hints: ['Cloning copies frequencies, so the most frequent action wins.', 'Strictly greater keeps the first index on a tie.'],
    explanation: 'BC never revalues transitions: majority advance is optimal here, majority retreat loops forever on random data.',
  },
  {
    id: 'offline-target',
    stepLabel: '91.2',
    group: 'Offline RL step',
    title: 'Supported bootstrap target',
    description: 'Return a fitted-Q target: reward plus discounted best next value over actions with dataset support in counts. Terminal transitions have no future term.',
    concept: 'The bootstrap max must not range over actions the data never took.',
    objective: 'Restrict the next-action max to supported actions.',
    difficulty: 'warmup',
    starterCode: `function fittedTarget(reward, gamma, nextQ, counts, terminal) {
  // TODO: best supported next value, discounted; terminal has no future.
  return reward;
}`,
    solution: `function fittedTarget(reward, gamma, nextQ, counts, terminal) {
  if (terminal) return reward;
  const supported = nextQ.filter((q, index) => counts[index] > 0);
  return reward + gamma * Math.max(...supported);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('unseen excluded', fittedTarget(-0.05, 0.95, [0.8, 0.9, 0.95], [10, 20, 0], false), 0.805);
check('terminal', fittedTarget(0.95, 0.95, [0.8, 0.9, 0.95], [10, 20, 0], true), 0.95);
check('one supported', fittedTarget(0, 0.9, [0.1, 0.2], [0, 5], false), 0.18);
return results;`,
    hints: ['Which next actions has the dataset actually seen?', 'Terminal outcomes have no future term, whatever nextQ says.'],
    explanation: 'Letting an unseen action set the target is how extrapolated values train the next round of Q.',
  },
  {
    id: 'offline-penalty',
    stepLabel: '91.3',
    group: 'Offline RL step',
    title: 'CQL-style penalty term',
    description: 'qValues holds Q per action at one state and behaviour the behaviour probabilities. Return logsumexp of Q minus the behaviour-expected Q.',
    concept: 'The penalty is large when some action Q sits far above what behaviour collects.',
    objective: 'Compute a numerically stable soft maximum minus a weighted mean.',
    difficulty: 'warmup',
    starterCode: `function cqlPenalty(qValues, behaviour) {
  // TODO: soft maximum over all actions minus behaviour expectation.
  return 0;
}`,
    solution: `function cqlPenalty(qValues, behaviour) {
  const m = Math.max(...qValues);
  const lse = m + Math.log(qValues.reduce((sum, q) => sum + Math.exp(q - m), 0));
  const expected = qValues.reduce((sum, q, index) => sum + behaviour[index] * q, 0);
  return lse - expected;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('unseen inflated', cqlPenalty([0.2, 0.5, 0.9], [0.4, 0.6, 0]), 1.293);
check('equal values', cqlPenalty([0, 0], [0.5, 0.5]), 0.693);
check('behaviour is max', cqlPenalty([1, 1, 1], [1, 0, 0]), 1.099);
return results;`,
    hints: ['Subtract the maximum before exponentiating, then add it back.', 'The behaviour term is a probability-weighted mean of Q.'],
    explanation: 'Minimising this term pushes down unsupported Q and pushes up the actions behaviour actually took.',
  },
  {
    id: 'offline-choose',
    stepLabel: '91.4',
    group: 'Offline RL step',
    title: 'Choose under a support penalty',
    description: 'qValues holds estimated values, counts the dataset count per action, alpha the penalty for zero support. Return the best penalised action index; first wins a tie.',
    concept: 'Pessimism changes which action wins; a small penalty may not flip it.',
    objective: 'Penalise unsupported actions, then compare.',
    difficulty: 'core',
    starterCode: `function offlineAction(qValues, counts, alpha) {
  // TODO: penalise zero-support actions, then the best index.
  return 0;
}`,
    solution: `function offlineAction(qValues, counts, alpha) {
  let best = 0;
  let bestScore = -Infinity;
  qValues.forEach((q, index) => {
    const score = q - (counts[index] === 0 ? alpha : 0);
    if (score > bestScore) { bestScore = score; best = index; }
  });
  return best;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('penalty flips winner', offlineAction([0.2, 0.5, 0.9], [40, 60, 0], 0.5), 1);
check('small penalty does not', offlineAction([0.2, 0.5, 0.9], [40, 60, 0], 0.1), 2);
check('supported wins', offlineAction([0.9, 0.5], [0, 10], 0.5), 1);
return results;`,
    hints: ['Only zero-count actions pay the penalty.', 'Compare penalised scores, not raw values.'],
    explanation: 'The penalty dose decides the policy: too small and the extrapolated action still wins.',
  },
  {
    id: 'reward-margin',
    stepLabel: '92.1',
    group: 'Reward modelling step',
    title: 'Preference margin between two scores',
    description: 'chosen and rejected are reward model scores for one preference pair. Return the margin between them.',
    concept: 'Only score differences enter Bradley-Terry; the zero point is unidentifiable.',
    objective: 'Return chosen minus rejected, signed.',
    difficulty: 'warmup',
    starterCode: `function margin(chosen, rejected) {
  // TODO: signed gap, not the sum of the two scores.
  return chosen + rejected;
}`,
    solution: `function margin(chosen, rejected) {
  return chosen - rejected;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('chosen ahead', margin(1.2, 0.2), 1);
check('rejected ahead', margin(0.4, -0.6), 1);
check('tie', margin(0.5, 0.5), 0);
check('shift invariant', margin(6.2, 5.2), 1);
return results;`,
    hints: ['Shifting both scores by the same constant must not change the answer.'],
    explanation: 'The margin is the only thing a preference pair teaches; absolute reward values carry no shared unit across models.',
  },
  {
    id: 'reward-bt-loss',
    stepLabel: '92.2',
    group: 'Reward modelling step',
    title: 'Bradley-Terry loss of one pair',
    description: 'chosen and rejected are reward model scores for one preference pair. Return the Bradley-Terry loss that pair contributes.',
    concept: 'The loss is the negative log of the predicted win probability, sigmoid of the margin.',
    objective: 'Convert the margin to a win probability, then take its negative logarithm.',
    difficulty: 'warmup',
    starterCode: `function btPairLoss(chosen, rejected) {
  // TODO: probability first, then negative log.
  return 1 / (1 + Math.exp(-(chosen - rejected)));
}`,
    solution: `function btPairLoss(chosen, rejected) {
  return Math.log(1 + Math.exp(-(chosen - rejected)));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('tie costs log 2', btPairLoss(0.5, 0.5), Math.LN2);
check('margin one', btPairLoss(1.2, 0.2), Math.log(1 + Math.exp(-1)));
check('ranked backwards', btPairLoss(0, 1), Math.log(1 + Math.exp(1)));
return results;`,
    hints: ['A tie must cost about 0.693, and ranking backwards must cost more than that.'],
    explanation: 'The starter returns the win probability itself; the loss punishes confident wrong rankings without bound.',
  },
  {
    id: 'reward-kl',
    stepLabel: '92.3',
    group: 'Reward modelling step',
    title: 'KL of a mean-shifted policy',
    description: 'mu holds the mean shift of a unit-variance Gaussian policy from its reference. Return the KL divergence in nats.',
    concept: 'KL is the budget optimisation spends; for a mean shift it is half the squared length.',
    objective: 'Square every component, sum, and halve.',
    difficulty: 'warmup',
    starterCode: `function policyKl(mu) {
  // TODO: squared length, halved -- not the sum of components.
  return mu.reduce((sum, v) => sum + v, 0) / 2;
}`,
    solution: `function policyKl(mu) {
  return mu.reduce((sum, v) => sum + v * v, 0) / 2;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('reference', policyKl([0, 0, 0]), 0);
check('unit shift', policyKl([1, 0]), 0.5);
check('lesson peak region', policyKl([1.47, 1.25, 0.58]), (1.47 ** 2 + 1.25 ** 2 + 0.58 ** 2) / 2);
check('sign free', policyKl([-2]), 2);
return results;`,
    hints: ['KL cannot be negative, and opposite shifts cost the same.'],
    explanation: 'True reward peaked near KL 2 nats in the lesson; this is the meter that tells you when you have spent it.',
  },
  {
    id: 'reward-pessimistic',
    stepLabel: '92.4',
    group: 'Reward modelling step',
    title: 'Pessimistic ensemble score',
    description: 'mean and sd summarise an ensemble of reward models on one response, lambda weights pessimism. Return the pessimistic score.',
    concept: 'Disagreement is priced as a cost so the policy avoids where members cannot agree.',
    objective: 'Subtract the weighted disagreement from the mean.',
    difficulty: 'core',
    starterCode: `function pessimisticScore(mean, sd, lambda) {
  // TODO: disagreement is a cost, not a bonus.
  return mean + lambda * sd;
}`,
    solution: `function pessimisticScore(mean, sd, lambda) {
  return mean - lambda * sd;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('no pessimism', pessimisticScore(2, 0.5, 0), 2);
check('priced disagreement', pessimisticScore(2, 0.5, 2), 1);
check('members agree', pessimisticScore(-1, 0, 4), -1);
return results;`,
    hints: ['Higher disagreement must lower the score the policy chases.'],
    explanation: 'In the lesson this rescued true reward at fixed pressure mostly by spending less KL; shared bias survives it.',
  },
  {
    id: 'imitation-bc-loss',
    stepLabel: '93.1',
    group: 'Imitation learning step',
    title: 'Behavioral cloning loss',
    description: 'probs holds the probability the learner assigned to the expert action on each demonstration. Return mean negative log probability, or null for an empty batch.',
    concept: 'BC is supervised classification on expert states; the loss says nothing about learner-visited states.',
    objective: 'Compute mean negative log likelihood with the empty case honest.',
    difficulty: 'warmup',
    starterCode: `function bcLoss(probs) {
  // TODO: surprise per example, averaged; empty batch has no loss.
  return probs.reduce((sum, p) => sum + p, 0) / probs.length;
}`,
    solution: `function bcLoss(probs) {
  if (probs.length === 0) return null;
  return probs.reduce((sum, p) => sum - Math.log(p), 0) / probs.length;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: expected === null ? actual === null : Math.abs(actual - expected) < 1e-9 });
}
check('confident and right', bcLoss([1, 1]), 0);
check('uniform over three actions', bcLoss([1 / 3, 1 / 3]), Math.log(3));
check('empty batch', bcLoss([]), null);
return results;`,
    hints: ['Each example contributes the negative log of the probability given to the expert action.'],
    explanation: 'A signal-cloning learner reaches lower BC loss than the state feature (error 0.02 vs 0.10) precisely because the leaked feature predicts the label; the loss cannot tell cause from effect.',
  },
  {
    id: 'imitation-compound-scales',
    stepLabel: '93.2',
    group: 'Imitation learning step',
    title: 'Linear vs quadratic compounding scales',
    description: 'epsilon is error under the expert distribution and horizon the number of steps. Return an object with linear and quadratic compounding cost scales.',
    concept: 'Interactive aggregation scales like epsilon T; plain cloning like epsilon T squared.',
    objective: 'Return both scales without swapping them.',
    difficulty: 'warmup',
    starterCode: `function compoundScales(epsilon, horizon) {
  // TODO: which scale belongs to cloning, and which to aggregation?
  return { linear: epsilon * horizon * horizon, quadratic: epsilon * horizon };
}`,
    solution: `function compoundScales(epsilon, horizon) {
  return { linear: epsilon * horizon, quadratic: epsilon * horizon * horizon };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual.linear - expected.linear) < 1e-9 && Math.abs(actual.quadratic - expected.quadratic) < 1e-9 });
}
check('toy settings', compoundScales(0.02, 50), { linear: 1, quadratic: 50 });
check('single step', compoundScales(0.1, 1), { linear: 0.1, quadratic: 0.1 });
check('no error', compoundScales(0, 100), { linear: 0, quadratic: 0 });
return results;`,
    hints: ['The quadratic scale counts pairs of steps an early error can spoil.'],
    explanation: 'At epsilon 0.023 and T=50 the scales are 1.16 and 58, with measured BC cost 21.74 between them; the quadratic scale is a warning, not a prediction.',
  },
  {
    id: 'imitation-occupancy-tv',
    stepLabel: '93.3',
    group: 'Imitation learning step',
    title: 'Occupancy total-variation distance',
    description: 'learner and expert are occupancy distributions over the same states. Return their total-variation distance.',
    concept: 'TV between occupancies bounds how much bounded per-step cost can differ between training and deployment distributions.',
    objective: 'Compute half the L1 distance between distributions.',
    difficulty: 'warmup',
    starterCode: `function occupancyTv(learner, expert) {
  // TODO: absolute differences need the factor that makes this a distance.
  return learner.reduce((sum, p, i) => sum + Math.abs(p - expert[i]), 0);
}`,
    solution: `function occupancyTv(learner, expert) {
  return 0.5 * learner.reduce((sum, p, i) => sum + Math.abs(p - expert[i]), 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('identical occupancy', occupancyTv([0.5, 0.5], [0.5, 0.5]), 0);
check('disjoint occupancy', occupancyTv([1, 0], [0, 1]), 1);
check('toy-like shift', occupancyTv([0.845, 0.155], [1, 0]), 0.155);
return results;`,
    hints: ['Without the half, disjoint distributions would score two instead of one.'],
    explanation: 'Expert occupancy on the toy is a point mass, so mean TV equals off-support time: 0.155 at T=50, growing to 0.207 at T=100.',
  },
  {
    id: 'imitation-off-support',
    stepLabel: '93.4',
    group: 'Imitation learning step',
    title: 'Off-support occupancy mass',
    description: 'occupancy holds probability mass per state index and support lists demonstrated state indices. Return the mass outside the support.',
    concept: 'Off-support time is where demo accuracy stops applying and compounding starts.',
    objective: 'Sum occupancy mass outside the support set.',
    difficulty: 'warmup',
    starterCode: `function offSupport(occupancy, support) {
  // TODO: mass inside the support is the complement, not the answer.
  return support.reduce((sum, i) => sum + occupancy[i], 0);
}`,
    solution: `function offSupport(occupancy, support) {
  const inside = new Set(support);
  return occupancy.reduce((sum, p, i) => (inside.has(i) ? sum : sum + p), 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('all on support', offSupport([1, 0, 0], [0]), 0);
check('toy centre lane', offSupport([0.077, 0.845, 0.078], [1]), 0.155);
check('empty support', offSupport([0.5, 0.5], []), 1);
return results;`,
    hints: ['Add mass whose index is not demonstrated; demonstrated mass is what you subtract from one.'],
    explanation: 'BC spends 15.5% of steps off-support at T=50 on the toy; DAgger aggregation cuts that to 3.2% by labelling exactly those states.',
  },

  {
    id: 'games-best-response',
    stepLabel: '94.1',
    group: 'Multi-agent games step',
    title: 'Best response to a mixed strategy',
    description: "A is a payoff matrix (rows are your actions, columns the opponent's) and y the opponent's mixed strategy. Return the index of your best pure response, breaking ties toward the lowest index.",
    concept: 'Against an adaptive opponent every lean has a priced counter; the best response is the row earning most against the opponent mix.',
    objective: 'Price every row against the mix, then take the argmax.',
    difficulty: 'warmup',
    starterCode: `function bestResponseAction(A, y) {
  // TODO: price each row against y, return the best row index.
  return 0;
}`,
    solution: `function bestResponseAction(A, y) {
  const values = A.map((row) => row.reduce((sum, a, j) => sum + a * y[j], 0));
  return values.indexOf(Math.max(...values));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
const RPS = [[0, -1, 1], [1, 0, -1], [-1, 1, 0]];
check('paper counters rock lean', bestResponseAction(RPS, [0.5, 0.3, 0.2]), 1);
check('scissors counters paper lean', bestResponseAction(RPS, [0.2, 0.6, 0.2]), 2);
check('uniform ties to first', bestResponseAction(RPS, [1 / 3, 1 / 3, 1 / 3]), 0);
return results;`,
    hints: ['Expected payoff of a row is its dot product with the opponent mix.', 'indexOf the maximum breaks ties toward the lowest index for free.'],
    explanation: 'Against (0.5, 0.3, 0.2) paper earns 0.30 per round; against uniform every row earns 0, the Nash signature.',
  },
  {
    id: 'games-exploitability',
    stepLabel: '94.2',
    group: 'Multi-agent games step',
    title: 'Exploitability of one strategy',
    description: 'A is a payoff matrix, s your mixed strategy and value the game value. Return how much a best-responding opponent wins per round against s, above the value.',
    concept: 'Exploitability grades a strategy against its perfect counter, the measurement self-play win rate cannot give because self-payoff is 0 by symmetry.',
    objective: 'Take the largest counter payoff against s, subtract the value.',
    difficulty: 'warmup',
    starterCode: `function exploitability(A, s, value) {
  // TODO: best counter payoff against s, above value.
  return 0;
}`,
    solution: `function exploitability(A, s, value) {
  const values = A.map((row) => row.reduce((sum, a, j) => sum + a * s[j], 0));
  return Math.max(...values) - value;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
const RPS = [[0, -1, 1], [1, 0, -1], [-1, 1, 0]];
check('pure rock', exploitability(RPS, [1, 0, 0], 0), 1);
check('rock lean', exploitability(RPS, [0.5, 0.3, 0.2], 0), 0.3);
check('uniform Nash', exploitability(RPS, [1 / 3, 1 / 3, 1 / 3], 0), 0);
return results;`,
    hints: ['Price every pure counter against your mix before choosing the opponent move.', 'Subtract the game value once, after the maximum.'],
    explanation: 'Anchors: pure strategies 1, 60/20/20 mixes 0.40, uniform 0. The fictitious-play average reaches 0.0012 while its last iterate stays 1.',
  },
  {
    id: 'games-average-strategy',
    stepLabel: '94.3',
    group: 'Multi-agent games step',
    title: 'Time-average strategy of a run',
    description: 'strategies is an array of mixed strategies played over a self-play run. Return their time-average strategy, or null when the array is empty.',
    concept: 'Convergence in fictitious play and regret matching is a property of the average strategy; the last iterate cycles at exploitability up to 1.',
    objective: 'Average component by component, guarding the empty run.',
    difficulty: 'core',
    starterCode: `function averageStrategy(strategies) {
  // TODO: component-wise mean, null when empty.
  return strategies[0] ?? null;
}`,
    solution: `function averageStrategy(strategies) {
  if (strategies.length === 0) return null;
  return strategies[0].map((_, i) => strategies.reduce((sum, s) => sum + s[i], 0) / strategies.length);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  const passed = expected === null ? actual === null
    : actual.length === expected.length && actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9);
  results.push({ name, actual, expected, passed });
}
check('pure cycle averages to Nash', averageStrategy([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), [1 / 3, 1 / 3, 1 / 3]);
check('two mixes', averageStrategy([[0.6, 0.4], [0.2, 0.8]]), [0.4, 0.6]);
check('empty run', averageStrategy([]), null);
return results;`,
    hints: ['Each component averages independently over the run.', 'An empty run returns null, not a zero strategy.'],
    explanation: 'Averaging the pure cycle gives exactly uniform; averaging 100,000 fictitious-play iterates gives exploitability 0.0012.',
  },
  {
    id: 'games-mixture',
    stepLabel: '94.4',
    group: 'Multi-agent games step',
    title: 'Strategy a population mixture plays',
    description: 'population is an array of mixed strategies and weights their population weights. Return the single mixed strategy the weighted population plays.',
    concept: 'A population is a strategy: uniform weights over the pure cycle play Nash, skewed weights play a leaning mix an opponent can price.',
    objective: 'Weight member probabilities and renormalise by total weight.',
    difficulty: 'core',
    starterCode: `function mixtureStrategy(population, weights) {
  // TODO: weighted mean of member strategies.
  return population[0];
}`,
    solution: `function mixtureStrategy(population, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  return population[0].map((_, i) => population.reduce((sum, s, k) => sum + weights[k] * s[i], 0) / total);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  const passed = actual.length === expected.length
    && actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9);
  results.push({ name, actual, expected, passed });
}
const pure = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
check('uniform population is Nash', mixtureStrategy(pure, [1, 1, 1]), [1 / 3, 1 / 3, 1 / 3]);
check('skewed population leans', mixtureStrategy(pure, [2, 1, 1]), [0.5, 0.25, 0.25]);
check('single champion', mixtureStrategy(pure, [0, 1, 0]), [0, 1, 0]);
return results;`,
    hints: ['Weights need not sum to 1; divide by their total.', 'Zero weight removes a member exactly, which is latest-champion training.'],
    explanation: 'The 2:1:1 mixture is (0.5, 0.25, 0.25) with exploitability 0.25; uniform weights are unexploitable.',
  },
];
