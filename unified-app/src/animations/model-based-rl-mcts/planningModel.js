// Model-based RL / MCTS on one small tabular MDP whose exact optimum is
// known, so every planning claim can be priced against ground truth.
//
// The world is a 5x4 cliff grid: start bottom-left, goal bottom-right (+1),
// three cliff cells along the bottom (-1, terminal), step cost -0.02,
// discount 0.95, and slip: the intended move happens with probability 0.9
// and each perpendicular move with probability 0.05. Walls keep the agent
// in place. The safe route detours one row up; hugging the cliff edge is
// faster but a southward slip ends the episode, so the exact optimum keeps
// a row of margin.
//
// Everything is seeded (mulberry32); there is no Math.random anywhere.
// Disclosed simplifications: tabular states, no function approximation,
// the simulator is the true MDP except where a learned or corrupted model
// is the point of the experiment, and MCTS rollouts use a random or a
// hand-written heuristic policy rather than a learned value/policy network
// (AlphaZero-style neural MCTS is mentioned in the lesson, not simulated).

export const WIDTH = 5;
export const HEIGHT = 4;
export const GAMMA = 0.95;
export const SLIP = 0.05; // probability of each perpendicular slip
export const STEP_COST = -0.02;
export const ACTIONS = ['N', 'E', 'S', 'W'];
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export const cellIndex = (x, y) => y * WIDTH + x;
export const cellXY = (s) => [s % WIDTH, Math.floor(s / WIDTH)];
export const START = cellIndex(0, 3);
export const GOAL = cellIndex(4, 3);
export const CLIFFS = [cellIndex(1, 3), cellIndex(2, 3), cellIndex(3, 3)];
export const PHANTOM = cellIndex(3, 3); // believed treasure, really cliff
const CLIFF_SET = new Set(CLIFFS);
export const STATE_COUNT = WIDTH * HEIGHT;

export function createRandom(seed) {
  let t = (seed >>> 0) || 1;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// An MDP is { transitions, terminal } where transitions[s][a] is a list of
// { next, prob, reward } and terminal[s] marks absorbing states (value 0).
// With corrupt=true the model believes the cliff cells are passable floor
// with a small toll (-0.05, non-terminal) and that the far cliff cell
// holds a phantom treasure (+1.5, terminal): a shortcut along the bottom
// row that pays better than the goal. That wrong belief is the
// exploitation experiment; everything else about the model is exact.
export function buildMdp({ corrupt = false, slip = SLIP } = {}) {
  const terminal = Array.from({ length: STATE_COUNT }, (_, s) => (
    s === GOAL || (corrupt && s === PHANTOM) || (!corrupt && CLIFF_SET.has(s))
  ));
  const transitions = [];
  for (let s = 0; s < STATE_COUNT; s += 1) {
    const [x, y] = cellXY(s);
    transitions.push(ACTIONS.map((_, a) => {
      if (terminal[s]) return [{ next: s, prob: 1, reward: 0 }];
      const outcomes = new Map();
      const candidates = [
        [a, 1 - 2 * slip],
        [(a + 1) % 4, slip],
        [(a + 3) % 4, slip],
      ];
      for (const [dir, prob] of candidates) {
        let nx = x + DIRS[dir][0];
        let ny = y + DIRS[dir][1];
        if (nx < 0 || nx >= WIDTH || ny < 0 || ny >= HEIGHT) { nx = x; ny = y; }
        const next = cellIndex(nx, ny);
        let reward = STEP_COST;
        if (next === GOAL) reward = 1;
        else if (CLIFF_SET.has(next)) reward = corrupt ? (next === PHANTOM ? 1.5 : -0.05) : -1;
        const key = `${next}/${reward}`;
        const entry = outcomes.get(key) || { next, prob: 0, reward };
        entry.prob += prob;
        outcomes.set(key, entry);
      }
      return [...outcomes.values()];
    }));
  }
  return { transitions, terminal, corrupt };
}

export const TRUE_MDP = buildMdp();
export const CORRUPT_MDP = buildMdp({ corrupt: true });

function actionValue(mdp, V, s, a, gamma = GAMMA) {
  if (mdp.terminal[s]) return 0;
  return mdp.transitions[s][a].reduce(
    (sum, o) => sum + o.prob * (o.reward + (mdp.terminal[o.next] ? 0 : gamma * V[o.next])),
    0,
  );
}

export function qValues(mdp, V, gamma = GAMMA) {
  return Array.from({ length: STATE_COUNT }, (_, s) => (
    ACTIONS.map((_, a) => actionValue(mdp, V, s, a, gamma))
  ));
}

export function greedyPolicy(Q) {
  return Q.map((row) => row.indexOf(Math.max(...row)));
}

// Value iteration. `iterations` is a planning-depth knob: with k sweeps
// from V=0 the result is the k-step lookahead value, which is exactly how
// the corrupted-model experiment varies planning depth.
export function valueIteration(mdp, { iterations = 1000, gamma = GAMMA } = {}) {
  let V = new Array(STATE_COUNT).fill(0);
  for (let i = 0; i < iterations; i += 1) {
    const Q = qValues(mdp, V, gamma);
    const next = Q.map((row, s) => (mdp.terminal[s] ? 0 : Math.max(...row)));
    const delta = Math.max(...next.map((v, s) => Math.abs(v - V[s])));
    V = next;
    if (iterations > 50 && delta < 1e-12) break;
  }
  const Q = qValues(mdp, V, gamma);
  return { V, Q, policy: greedyPolicy(Q) };
}

// Exact policy evaluation by iterated Bellman expectation to convergence.
export function evaluatePolicy(mdp, policy, { gamma = GAMMA } = {}) {
  let V = new Array(STATE_COUNT).fill(0);
  for (let i = 0; i < 5000; i += 1) {
    const next = V.map((_, s) => (mdp.terminal[s]
      ? 0
      : actionValue(mdp, V, s, policy[s], gamma)));
    const delta = Math.max(...next.map((v, s) => Math.abs(v - V[s])));
    V = next;
    if (delta < 1e-13) break;
  }
  return V;
}

export const OPTIMAL = valueIteration(TRUE_MDP);

function sampleOutcome(mdp, s, a, u) {
  let rest = u;
  for (const o of mdp.transitions[s][a]) {
    rest -= o.prob;
    if (rest <= 0) return o;
  }
  return mdp.transitions[s][a][mdp.transitions[s][a].length - 1];
}

// --- Learned model -------------------------------------------------------
// Count-based model from a limited transition budget. Coverage is uniform
// over state-action pairs (disclosed: a real agent's visitation would be
// uneven, which only makes the error worse where it matters). Unseen
// outcomes get probability zero; there is no smoothing, so rare slips are
// simply missing from the model until sampled.
export function learnModel({ samplesPerPair, seed }) {
  const rand = createRandom(seed);
  const transitions = [];
  for (let s = 0; s < STATE_COUNT; s += 1) {
    transitions.push(ACTIONS.map((_, a) => {
      if (TRUE_MDP.terminal[s]) return [{ next: s, prob: 1, reward: 0 }];
      const counts = new Map();
      for (let i = 0; i < samplesPerPair; i += 1) {
        const o = sampleOutcome(TRUE_MDP, s, a, rand());
        const key = `${o.next}/${o.reward}`;
        const entry = counts.get(key) || { next: o.next, reward: o.reward, count: 0 };
        entry.count += 1;
        counts.set(key, entry);
      }
      return [...counts.values()].map((e) => ({
        next: e.next, reward: e.reward, prob: e.count / samplesPerPair,
      }));
    }));
  }
  return { transitions, terminal: TRUE_MDP.terminal.slice(), corrupt: false };
}

// A model whose transition distribution is the truth mixed toward uniform
// over next states by epsilon: a clean per-step error knob for the
// compounding experiment. Rewards still attach to the next state reached.
export function epsilonModel(epsilon) {
  const rewardFor = (next) => {
    if (next === GOAL) return 1;
    if (CLIFF_SET.has(next)) return -1;
    return STEP_COST;
  };
  const transitions = TRUE_MDP.transitions.map((acts, s) => acts.map((outs) => {
    if (TRUE_MDP.terminal[s]) return outs;
    const probs = new Array(STATE_COUNT).fill(epsilon / STATE_COUNT);
    for (const o of outs) probs[o.next] += (1 - epsilon) * o.prob;
    return probs
      .map((prob, next) => ({ next, prob, reward: rewardFor(next) }))
      .filter((o) => o.prob > 0);
  }));
  return { transitions, terminal: TRUE_MDP.terminal.slice(), corrupt: false };
}

// Mean and max total-variation distance between a model and the truth,
// over non-terminal state-action pairs.
export function modelError(mdp) {
  let total = 0;
  let max = 0;
  let pairs = 0;
  let rewardError = 0;
  for (let s = 0; s < STATE_COUNT; s += 1) {
    if (TRUE_MDP.terminal[s]) continue;
    for (let a = 0; a < 4; a += 1) {
      const p = new Array(STATE_COUNT).fill(0);
      const q = new Array(STATE_COUNT).fill(0);
      let rp = 0;
      let rq = 0;
      for (const o of TRUE_MDP.transitions[s][a]) { p[o.next] += o.prob; rp += o.prob * o.reward; }
      for (const o of mdp.transitions[s][a]) { q[o.next] += o.prob; rq += o.prob * o.reward; }
      const tv = 0.5 * p.reduce((sum, v, i) => sum + Math.abs(v - q[i]), 0);
      total += tv;
      max = Math.max(max, tv);
      rewardError = Math.max(rewardError, Math.abs(rp - rq));
      pairs += 1;
    }
  }
  return { meanTV: total / pairs, maxTV: max, maxRewardError: rewardError };
}

// k-step value of a fixed policy under an MDP, from V=0 (finite horizon).
function finiteHorizonValue(mdp, policy, horizon, gamma = GAMMA) {
  let V = new Array(STATE_COUNT).fill(0);
  for (let k = 0; k < horizon; k += 1) {
    V = V.map((_, s) => (mdp.terminal[s] ? 0 : actionValue(mdp, V, s, policy[s], gamma)));
  }
  return V;
}

// Rollout (finite-horizon) value error of the optimal policy planned /
// evaluated in a wrong model, against the same horizon in the truth, plus
// a simulation-lemma style bound: one-step error d (reward error plus
// gamma * TV * value span) compounded with discounting over the horizon.
// The bound is honest but loose; the measured error is the lesson.
export function rolloutError(mdp, horizon) {
  const policy = OPTIMAL.policy;
  const trueV = finiteHorizonValue(TRUE_MDP, policy, horizon);
  const modelV = finiteHorizonValue(mdp, policy, horizon);
  const err = modelV.map((v, s) => Math.abs(v - trueV[s]));
  const { maxTV, maxRewardError } = modelError(mdp);
  // Bound recursion B_{k+1} = epsR + gamma * (B_k + maxTV * span(Vhat_k)),
  // which is the simulation lemma applied one step at a time.
  let bound = 0;
  for (let k = 0; k < horizon; k += 1) {
    const vk = finiteHorizonValue(mdp, policy, k);
    const span = Math.max(...vk) - Math.min(...vk);
    bound = maxRewardError + GAMMA * (bound + maxTV * span);
  }
  return {
    horizon,
    startError: err[START],
    maxError: Math.max(...err),
    bound,
    signedStartError: modelV[START] - trueV[START],
  };
}

// Plan to convergence inside a model, then price the resulting greedy
// policy exactly in the true MDP. Regret is against V* at the start.
export function plannedRegret(mdp) {
  const plan = valueIteration(mdp);
  const trueV = evaluatePolicy(TRUE_MDP, plan.policy);
  return {
    policy: plan.policy,
    believedStartValue: plan.V[START],
    trueStartValue: trueV[START],
    regret: OPTIMAL.V[START] - trueV[START],
  };
}

// --- Dyna-Q vs model-free Q-learning -------------------------------------
// Paired comparison: the environment stream (behaviour coin, exploration
// action, transition uniform) is pre-generated per environment step from
// the seed, so every planning setting faces identical randomness at each
// step count; only the planning updates differ. The model is count-based
// and planning updates are expected updates under the empirical model
// (classic Dyna-Q stores the last sample, which suits deterministic
// worlds; with slip, expected updates over counts are the honest variant,
// disclosed in the lesson). Planning pairs are drawn uniformly from pairs
// seen so far, using a separate planning stream.
export function runDyna({
  planningSteps = 0,
  steps = 800,
  seed = 1,
  alpha = 0.2,
  epsilon = 0.1,
  checkpoints = [50, 100, 200, 400, 800],
} = {}) {
  const envRand = createRandom(seed * 7919 + 13);
  const stream = Array.from({ length: steps }, () => [envRand(), envRand(), envRand()]);
  const planRand = createRandom(seed * 104729 + 7);
  const Q = Array.from({ length: STATE_COUNT }, () => [0, 0, 0, 0]);
  const counts = new Map();
  const seen = [];
  let state = START;
  let planningUpdates = 0;
  const curve = [];

  const expectedTarget = (s, a) => {
    const outs = [...counts.get(s * 4 + a).values()];
    const total = outs.reduce((sum, o) => sum + o.count, 0);
    return outs.reduce((sum, o) => sum + (o.count / total)
      * (o.reward + (TRUE_MDP.terminal[o.next] ? 0 : GAMMA * Math.max(...Q[o.next]))), 0);
  };

  for (let step = 1; step <= steps; step += 1) {
    const [coin, actionU, transU] = stream[step - 1];
    const greedy = Q[state].indexOf(Math.max(...Q[state]));
    const action = coin < epsilon ? Math.floor(actionU * 4) : greedy;
    const outcome = sampleOutcome(TRUE_MDP, state, action, transU);
    const target = outcome.reward
      + (TRUE_MDP.terminal[outcome.next] ? 0 : GAMMA * Math.max(...Q[outcome.next]));
    Q[state][action] += alpha * (target - Q[state][action]);

    const key = state * 4 + action;
    if (!counts.has(key)) { counts.set(key, new Map()); seen.push(key); }
    const bucket = counts.get(key);
    const oKey = `${outcome.next}/${outcome.reward}`;
    const entry = bucket.get(oKey) || { next: outcome.next, reward: outcome.reward, count: 0 };
    entry.count += 1;
    bucket.set(oKey, entry);

    for (let p = 0; p < planningSteps; p += 1) {
      const pair = seen[Math.floor(planRand() * seen.length)];
      const ps = Math.floor(pair / 4);
      const pa = pair % 4;
      Q[ps][pa] += alpha * (expectedTarget(ps, pa) - Q[ps][pa]);
      planningUpdates += 1;
    }

    state = TRUE_MDP.terminal[outcome.next] ? START : outcome.next;
    if (checkpoints.includes(step)) {
      const policy = greedyPolicy(Q);
      const value = evaluatePolicy(TRUE_MDP, policy)[START];
      curve.push({ step, policyValue: value, startAction: policy[START] });
    }
  }
  return { curve, Q, planningUpdates, envSteps: steps };
}

// --- MCTS / UCT -----------------------------------------------------------
// UCT over the true simulator (or the corrupted one, when corrupt=true).
// Tree nodes are states; each action edge keeps visit counts and mean
// discounted return from that node. Selection descends by UCB, one untried
// action is expanded, then a rollout policy finishes the episode (depth
// cap 60, discounted). The chosen action is the most visited root action,
// the usual robust choice. Rollouts are random or heuristic; the heuristic
// walks greedily toward the goal by Manhattan distance and refuses to step
// intendedly onto a cliff, but it ignores slip, which is its bias.
export function heuristicAction(s, { believeCliffPassable = false } = {}) {
  const [x, y] = cellXY(s);
  const [gx, gy] = cellXY(GOAL);
  let best = 0;
  let bestScore = Infinity;
  for (let a = 0; a < 4; a += 1) {
    let nx = x + DIRS[a][0];
    let ny = y + DIRS[a][1];
    if (nx < 0 || nx >= WIDTH || ny < 0 || ny >= HEIGHT) { nx = x; ny = y; }
    const next = cellIndex(nx, ny);
    if (!believeCliffPassable && CLIFF_SET.has(next)) continue;
    // Manhattan distance plus a safety margin for hugging the cliff edge
    // (row 2, before the goal column): the heuristic knows the cliff is
    // there but not the slip probabilities, which is its bias. An agent
    // planning in the corrupted model believes the cliff is floor, so its
    // heuristic takes the shortcut.
    const edgePenalty = (!believeCliffPassable && ny >= HEIGHT - 2 && nx < WIDTH - 1) ? 1 : 0;
    const stayPenalty = next === s ? 10 : 0;
    const score = Math.abs(nx - gx) + Math.abs(ny - gy) + edgePenalty + stayPenalty;
    if (score < bestScore) { bestScore = score; best = a; }
  }
  return best;
}

function rollout(mdp, state, policy, rand, maxDepth = 60) {
  let s = state;
  let discount = 1;
  let total = 0;
  for (let depth = 0; depth < maxDepth && !mdp.terminal[s]; depth += 1) {
    const action = policy === 'heuristic'
      ? heuristicAction(s, { believeCliffPassable: Boolean(mdp.corrupt) })
      : Math.floor(rand() * 4);
    const outcome = sampleOutcome(mdp, s, action, rand());
    total += discount * outcome.reward;
    discount *= GAMMA;
    s = outcome.next;
  }
  return total;
}

// Pure rollout estimate of Q(root, action): take the action once in the
// true simulator, then follow the rollout policy. Its expectation is
// Q^rollout, not Q*: the gap is rollout bias, priced exactly.
export function rolloutEstimate({ action, policy = 'random', sims = 2000, seed = 1, root = START }) {
  const rand = createRandom(seed * 31 + action * 7 + (policy === 'heuristic' ? 3 : 0));
  let total = 0;
  for (let i = 0; i < sims; i += 1) {
    const outcome = sampleOutcome(TRUE_MDP, root, action, rand());
    total += outcome.reward
      + (TRUE_MDP.terminal[outcome.next] ? 0 : GAMMA * rollout(TRUE_MDP, outcome.next, policy, rand));
  }
  return total / sims;
}

export function runMcts({
  simulations = 200,
  c = 1.4,
  seed = 1,
  corrupt = false,
  rolloutPolicy = 'heuristic',
  root = START,
} = {}) {
  const mdp = corrupt ? CORRUPT_MDP : TRUE_MDP;
  const rand = createRandom(seed * 15485863 + simulations * 97 + Math.round(c * 100));
  // Node: { state, visits, edges: [{visits, total, children: Map(next->node)}] }
  const makeNode = (state) => ({
    state,
    visits: 0,
    edges: ACTIONS.map(() => ({ visits: 0, total: 0, children: new Map() })),
  });
  const rootNode = makeNode(root);
  const allNodes = [rootNode];

  const simulate = (node, depth) => {
    node.visits += 1;
    if (mdp.terminal[node.state] || depth > 60) return 0;
    // Expand one untried action first (in seeded random order via UCB tie
    // handling below would bias to N; instead pick untried uniformly).
    const untried = node.edges
      .map((edge, a) => (edge.visits === 0 ? a : -1))
      .filter((a) => a >= 0);
    let action;
    let expanding = false;
    if (untried.length > 0) {
      action = untried[Math.floor(rand() * untried.length)];
      expanding = true;
    } else {
      let bestScore = -Infinity;
      action = 0;
      node.edges.forEach((edge, a) => {
        const mean = edge.total / edge.visits;
        const bonus = c * Math.sqrt(Math.log(node.visits) / edge.visits);
        if (mean + bonus > bestScore) { bestScore = mean + bonus; action = a; }
      });
    }
    const edge = node.edges[action];
    const outcome = sampleOutcome(mdp, node.state, action, rand());
    let childReturn;
    if (mdp.terminal[outcome.next]) {
      childReturn = 0;
    } else if (expanding) {
      if (!edge.children.has(outcome.next)) {
        const child = makeNode(outcome.next);
        edge.children.set(outcome.next, child);
        allNodes.push(child);
      }
      childReturn = rollout(mdp, outcome.next, rolloutPolicy, rand);
    } else {
      if (!edge.children.has(outcome.next)) {
        const child = makeNode(outcome.next);
        edge.children.set(outcome.next, child);
        allNodes.push(child);
      }
      childReturn = simulate(edge.children.get(outcome.next), depth + 1);
    }
    const value = outcome.reward + GAMMA * childReturn;
    edge.visits += 1;
    edge.total += value;
    return value;
  };

  for (let i = 0; i < simulations; i += 1) simulate(rootNode, 0);

  const rootStats = rootNode.edges.map((edge, a) => ({
    action: a,
    visits: edge.visits,
    mean: edge.visits > 0 ? edge.total / edge.visits : null,
    trueQ: OPTIMAL.Q[root][a],
  }));
  const chosen = rootStats.reduce(
    (best, s) => (s.visits > rootStats[best].visits ? s.action : best),
    0,
  );
  // Flatten the tree for drawing: breadth-first, capped, with the action
  // taken from the parent and the edge visit count.
  const tree = [];
  const queue = [{ node: rootNode, depth: 0, parent: -1, viaAction: -1, edgeVisits: simulations }];
  while (queue.length > 0 && tree.length < 400) {
    const item = queue.shift();
    const id = tree.length;
    tree.push({
      id,
      state: item.node.state,
      depth: item.depth,
      parent: item.parent,
      viaAction: item.viaAction,
      visits: item.node.visits,
      edgeVisits: item.edgeVisits,
    });
    item.node.edges.forEach((edge, a) => {
      edge.children.forEach((child) => {
        queue.push({
          node: child, depth: item.depth + 1, parent: id, viaAction: a, edgeVisits: edge.visits,
        });
      });
    });
  }
  return {
    chosen,
    chosenTrueQ: OPTIMAL.Q[root][chosen],
    optimalAction: OPTIMAL.policy[root],
    rootStats,
    tree,
    nodeCount: allNodes.length,
    simulations,
    c,
    corrupt,
  };
}

// --- Corrupted model: planning depth --------------------------------------
// Horizon-limited planning inside the corrupted model. Shallow planning
// cannot see the goal through the phantom shortcut and avoids the toll;
// deeper planning finds the shortcut and commits to the cliff.
export function corruptedPlanning(depth) {
  const plan = valueIteration(CORRUPT_MDP, { iterations: depth });
  const believedQ = plan.Q[START];
  const chosen = believedQ.indexOf(Math.max(...believedQ));
  return {
    depth,
    chosen,
    believedQ,
    believedValue: believedQ[chosen],
    trueValue: OPTIMAL.Q[START][chosen],
  };
}

// --- Aggregated lab for the lesson page -----------------------------------
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

let findingsCache = null;

// Seed-averaged findings, computed once: the sweeps are the expensive part
// and do not depend on the lesson controls.
export function buildPlanningFindings() {
  if (findingsCache) return findingsCache;
  const seeds = Array.from({ length: 24 }, (_, i) => i + 1);

  // Learned-model sweep: error and exact regret vs transition budget.
  const learnedSweep = [1, 3, 10, 30, 100].map((n) => {
    const rows = seeds.map((s) => {
      const model = learnModel({ samplesPerPair: n, seed: s * 131 + n });
      const err = modelError(model);
      const regret = plannedRegret(model);
      return { meanTV: err.meanTV, regret: regret.regret, trueValue: regret.trueStartValue };
    });
    return {
      samplesPerPair: n,
      meanTV: mean(rows.map((r) => r.meanTV)),
      meanRegret: mean(rows.map((r) => r.regret)),
      meanTrueValue: mean(rows.map((r) => r.trueValue)),
    };
  });

  // Compounding: rollout value error vs horizon at a fixed per-step error.
  const compounding = [1, 2, 4, 8, 16, 32].map((h) => rolloutError(epsilonModel(0.1), h));
  const compoundingSmall = [1, 8, 32].map((h) => rolloutError(epsilonModel(0.02), h));

  // Dyna sweep, paired seeds.
  const dynaSweep = [0, 5, 50].map((p) => {
    const runs = seeds.map((s) => runDyna({ planningSteps: p, seed: s }));
    const checkpoints = runs[0].curve.map((point, i) => ({
      step: point.step,
      policyValue: mean(runs.map((r) => r.curve[i].policyValue)),
    }));
    return { planningSteps: p, checkpoints };
  });

  // MCTS budget and exploration-constant sweeps on the true simulator.
  const mctsAt = (sims, cc, corruptFlag = false) => {
    const runs = seeds.map((s) => runMcts({
      simulations: sims, c: cc, seed: s, corrupt: corruptFlag,
    }));
    return {
      simulations: sims,
      c: cc,
      optimalShare: mean(runs.map((r) => (r.chosen === r.optimalAction ? 1 : 0))),
      meanChosenTrueQ: mean(runs.map((r) => r.chosenTrueQ)),
      cliffShare: mean(runs.map((r) => (r.chosen === 1 ? 1 : 0))),
      cliffVisitShare: mean(runs.map((r) => r.rootStats[1].visits / sims)),
    };
  };
  const mctsBudget = [10, 50, 200, 1000].map((sims) => mctsAt(sims, 1.4));
  const mctsCSweep = [0.05, 0.35, 1.4, 3].map((cc) => mctsAt(200, cc));

  // Rollout bias at the root, priced against exact Q*.
  const rolloutBias = ACTIONS.map((_, a) => ({
    action: a,
    trueQ: OPTIMAL.Q[START][a],
    random: rolloutEstimate({ action: a, policy: 'random', sims: 4000, seed: 5 }),
    heuristic: rolloutEstimate({ action: a, policy: 'heuristic', sims: 4000, seed: 5 }),
  }));

  // Corrupted model: depth sweep and MCTS-in-the-wrong-model budget sweep.
  const corruptDepths = [0, 1, 2, 3, 4, 6, 10].map((d) => corruptedPlanning(d));
  const corruptMcts = [10, 50, 200, 1000].map((sims) => mctsAt(sims, 1.4, true));

  findingsCache = {
    optimal: {
      V: OPTIMAL.V, Q: OPTIMAL.Q, policy: OPTIMAL.policy, startValue: OPTIMAL.V[START],
    },
    learnedSweep,
    compounding,
    compoundingSmall,
    dynaSweep,
    mctsBudget,
    mctsCSweep,
    rolloutBias,
    corruptDepths,
    corruptMcts,
  };
  return findingsCache;
}

export function buildPlanningLab({
  planningSteps = 5,
  simulations = 200,
  c = 1.4,
  samplesPerPair = 3,
  corruptDepth = 6,
  corrupt = false,
  seed = 7,
} = {}) {
  const currentModel = learnModel({ samplesPerPair, seed: seed * 131 + samplesPerPair });
  return {
    ...buildPlanningFindings(),
    currentModel: {
      error: modelError(currentModel),
      regret: plannedRegret(currentModel),
      samplesPerPair,
    },
    currentDyna: runDyna({ planningSteps, seed }),
    currentMcts: runMcts({ simulations, c, seed, corrupt }),
    currentCorrupt: corruptedPlanning(corruptDepth),
  };
}
