import assert from 'node:assert/strict';
import test from 'node:test';
import {
  actionBreakdown,
  actionValue,
  buildMdpLab,
  compareActions,
  discountedReturn,
  effectiveHorizon,
  evaluatePolicyExact,
  expectationBackup,
  expectedImmediateReward,
  greedyChooser,
  historyIndependence,
  optimalityBackup,
  policyDistribution,
  randomChooser,
  sampleMeans,
  sampleTransition,
  simulateEpisode,
  solveOptimal,
  validateMdp,
} from './mdpModel.js';
import { MDP_HISTORIES, MDP_MODEL, MDP_POLICIES } from './mdpConfig.js';

const close = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test('MDP transition distributions are valid and sum to one', () => {
  assert.equal(validateMdp(MDP_MODEL), true);
  for (const actions of Object.values(MDP_MODEL.actions)) {
    for (const transitions of Object.values(actions)) {
      close(transitions.reduce((sum, t) => sum + t.probability, 0), 1, 1e-12);
    }
  }
  const broken = structuredClone(MDP_MODEL);
  broken.actions.Crossroad.risky[0].probability = 0.5;
  assert.throws(() => validateMdp(broken), /sum to one/);
});

test('expected immediate reward is probability weighted', () => {
  close(expectedImmediateReward(MDP_MODEL.actions.Crossroad.risky), 2.4, 1e-12);
});

test('action value combines transition reward and continuation value', () => {
  const values = { Crossroad: 4, Bridge: 5, Trap: -3, Goal: 0 };
  close(actionValue(MDP_MODEL.actions.Crossroad.safe, values, 0.8), 5, 1e-12);
});

test('terminal next state has zero continuation', () => {
  const values = { Crossroad: 4, Bridge: 5, Trap: -3, Goal: 0 };
  const goal = actionBreakdown(MDP_MODEL, 'Crossroad', 'risky', values, 0.9).transitions.find(
    (transition) => transition.to === 'Goal',
  );
  assert.equal(goal.continuationContribution, 0);
  assert.ok(goal.totalContribution > 0);
});

test('action preference can change with discount', () => {
  const values = { Crossroad: 4, Bridge: 5, Trap: -3, Goal: 0 };
  assert.equal(compareActions(MDP_MODEL, 'Crossroad', values, 0)[0].actionId, 'risky');
  assert.equal(compareActions(MDP_MODEL, 'Crossroad', values, 0.9)[0].actionId, 'safe');
});

test('seeded transition sampling is deterministic and legal', () => {
  const transitions = MDP_MODEL.actions.Crossroad.risky;
  const first = sampleTransition(transitions, 42);
  assert.deepEqual(first, sampleTransition(transitions, 42));
  assert.ok(transitions.some((t) => t.to === first.to && t.reward === first.reward));
});

test('terminal state exposes no actions', () => {
  const values = { Crossroad: 4, Bridge: 5, Trap: -3, Goal: 0 };
  const lab = buildMdpLab({
    model: MDP_MODEL,
    state: 'Goal',
    actionId: '',
    values,
    gamma: 0.9,
    seed: 1,
  });
  assert.equal(lab.terminal, true);
  assert.equal(lab.selected, null);
  assert.deepEqual(lab.comparisons, []);
  assert.deepEqual(policyDistribution(MDP_MODEL, MDP_POLICIES[0].policy, 'Goal'), []);
});

test('discounted return leaves the first reward undiscounted', () => {
  close(discountedReturn([1, 2, 3], 0.5), 1 + 1 + 0.75, 1e-12);
  close(discountedReturn([5, 5, 5], 0), 5, 1e-12);
  close(discountedReturn([5, 5, 5], 1), 15, 1e-12);
});

test('effective horizon is 1 / (1 - gamma)', () => {
  close(effectiveHorizon(0), 1, 1e-12);
  close(effectiveHorizon(0.9), 10, 1e-9);
  close(effectiveHorizon(0.99), 100, 1e-9);
  assert.equal(effectiveHorizon(1), Infinity);
});

test('sample means converge to the expectations (seeded)', () => {
  const gamma = 0.85;
  const { values } = solveOptimal(MDP_MODEL, gamma);
  const transitions = MDP_MODEL.actions.Crossroad.risky;
  const { series, expectedReward, expectedReturn } = sampleMeans(transitions, values, gamma, {
    seed: 31,
    count: 5000,
  });
  close(expectedReward, 2.4, 1e-12);
  close(expectedReturn, actionValue(transitions, values, gamma), 1e-12);
  const last = series[series.length - 1];
  assert.equal(last.n, 5000);
  // Reward sd is ~7.8, so the mean's standard error at n=5000 is ~0.11;
  // the seeded draw must land well inside a few standard errors.
  assert.ok(Math.abs(last.meanReward - expectedReward) < 0.35);
  assert.ok(Math.abs(last.meanReturn - expectedReturn) < 0.35);
  const first = series[0];
  assert.ok(
    Math.abs(last.meanReturn - expectedReturn) <= Math.abs(first.meanReturn - expectedReturn),
  );
});

test('exact policy evaluation satisfies the Bellman expectation equation', () => {
  for (const gamma of [0, 0.5, 0.85, 0.99]) {
    for (const { policy } of MDP_POLICIES) {
      const { values, residual } = evaluatePolicyExact(MDP_MODEL, policy, gamma);
      assert.ok(residual < 1e-9, `residual ${residual} at gamma ${gamma}`);
      assert.equal(values.Goal, 0);
      for (const state of MDP_MODEL.states) {
        close(expectationBackup(MDP_MODEL, policy, state, values, gamma), values[state], 1e-9);
      }
    }
  }
});

test('optimal values dominate every fixed policy, with equality for the optimal one', () => {
  for (const gamma of [0.5, 0.85, 0.99]) {
    const optimal = solveOptimal(MDP_MODEL, gamma);
    for (const { id, policy } of MDP_POLICIES) {
      const { values } = evaluatePolicyExact(MDP_MODEL, policy, gamma);
      for (const state of MDP_MODEL.states) {
        assert.ok(optimal.values[state] >= values[state] - 1e-7, `${id} beats V* in ${state}`);
      }
    }
    // Cautious is optimal at moderate gamma; the loopy +1 farm wins at 0.99.
    const bestId = gamma === 0.99 ? 'loopy' : 'cautious';
    const best = MDP_POLICIES.find((entry) => entry.id === bestId);
    const { values } = evaluatePolicyExact(MDP_MODEL, best.policy, gamma);
    for (const state of MDP_MODEL.states) close(values[state], optimal.values[state], 1e-6);
    assert.equal(optimal.policy.Bridge, gamma === 0.99 ? 'retreat' : 'finish');
  }
});

test('optimality backup of V^pi is at least V^pi, expectation backup equals it', () => {
  const gamma = 0.85;
  const { policy } = MDP_POLICIES.find((entry) => entry.id === 'reckless');
  const { values } = evaluatePolicyExact(MDP_MODEL, policy, gamma);
  for (const state of MDP_MODEL.states) {
    close(expectationBackup(MDP_MODEL, policy, state, values, gamma), values[state], 1e-9);
    assert.ok(optimalityBackup(MDP_MODEL, state, values, gamma).value >= values[state] - 1e-7);
  }
  // Reckless is improvable at Crossroad: one greedy step gains.
  assert.ok(optimalityBackup(MDP_MODEL, 'Crossroad', values, gamma).value > values.Crossroad + 1);
});

test('stochastic policy distribution is validated', () => {
  const uniform = MDP_POLICIES.find((entry) => entry.id === 'uniform').policy;
  assert.deepEqual(policyDistribution(MDP_MODEL, uniform, 'Crossroad'), [
    { actionId: 'risky', probability: 0.5 },
    { actionId: 'safe', probability: 0.5 },
  ]);
  assert.throws(
    () => policyDistribution(MDP_MODEL, { Crossroad: { risky: 0.9 } }, 'Crossroad'),
    /sum to one/,
  );
  assert.throws(
    () => evaluatePolicyExact(MDP_MODEL, MDP_POLICIES[0].policy, 1),
    /gamma must be/,
  );
});

test('rollout return is the discounted sum of its trace', () => {
  const gamma = 0.85;
  const { values } = solveOptimal(MDP_MODEL, gamma);
  const episode = simulateEpisode(MDP_MODEL, {
    start: 'Crossroad',
    gamma,
    seed: 31,
    chooseAction: greedyChooser(MDP_MODEL, values, gamma),
  });
  assert.equal(episode.terminated, true);
  assert.equal(episode.finalState, 'Goal');
  close(
    episode.totalReturn,
    discountedReturn(episode.trace.map((row) => row.reward), gamma),
    1e-12,
  );
  close(episode.trace[episode.trace.length - 1].cumulativeReturn, episode.totalReturn, 1e-12);
  // Deterministic for a fixed seed.
  const again = simulateEpisode(MDP_MODEL, {
    start: 'Crossroad',
    gamma,
    seed: 31,
    chooseAction: greedyChooser(MDP_MODEL, values, gamma),
  });
  assert.deepEqual(again.trace, episode.trace);
});

test('random rollout actions are legal and trace states chain', () => {
  const episode = simulateEpisode(MDP_MODEL, {
    start: 'Crossroad',
    gamma: 0.9,
    seed: 7,
    maxSteps: 25,
    chooseAction: randomChooser(MDP_MODEL),
  });
  episode.trace.forEach((row, index) => {
    assert.ok(MDP_MODEL.actions[row.state][row.actionId]);
    if (index > 0) assert.equal(row.state, episode.trace[index - 1].nextState);
    close(row.discount, 0.9 ** index, 1e-12);
  });
});

test('Markov property: histories arriving at Bridge face one distribution', () => {
  const rows = historyIndependence(MDP_MODEL, 'Bridge', 'finish', MDP_HISTORIES);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].distribution, rows[1].distribution);
  assert.deepEqual(rows[0].distribution, MDP_MODEL.actions.Bridge.finish);
});
