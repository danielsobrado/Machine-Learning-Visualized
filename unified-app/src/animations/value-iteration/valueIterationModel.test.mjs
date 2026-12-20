import assert from 'node:assert/strict';
import test from 'node:test';
import {
  actionValue,
  bellmanBackup,
  bellmanResidual,
  compareSweepModes,
  deltaErrorBound,
  errorBound,
  extractGreedyPolicy,
  inPlaceSweep,
  policyStableSweep,
  qTable,
  runValueIteration,
  synchronousSweep,
  terminalRewardComparison,
  validateMdp,
  zeroValues,
} from './valueIterationModel.js';
import { VALUE_ITERATION_MDP } from './valueIterationConfig.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} !~= ${expected}`);
};

test('MDP is valid and Goal has no actions', () => {
  assert.equal(validateMdp(VALUE_ITERATION_MDP), true);
  assert.equal(VALUE_ITERATION_MDP.actions.Goal, undefined);
});

test('terminal state value is zero after entry reward', () => {
  const backup = bellmanBackup(VALUE_ITERATION_MDP, 'Goal', zeroValues(VALUE_ITERATION_MDP), 0.9);
  assert.equal(backup.value, 0);
  assert.equal(backup.actionId, null);
});

test('first sweep equals best expected immediate reward', () => {
  const sweep = synchronousSweep(VALUE_ITERATION_MDP, zeroValues(VALUE_ITERATION_MDP), 0.9);
  close(sweep.values.Start, 0.55 * 10 + 0.45 * -6, 1e-12);
  close(sweep.values.Bridge, 0.75 * 10 + 0.25 * -6, 1e-12);
});

test('action values use previous sweep values synchronously', () => {
  const values = zeroValues(VALUE_ITERATION_MDP);
  values.Bridge = 5;
  close(actionValue(VALUE_ITERATION_MDP, 'Start', 'safe', values, 0.8), 1 + 0.8 * 5, 1e-12);
});

test('value iteration converges to a Bellman fixed point', () => {
  const solution = runValueIteration(VALUE_ITERATION_MDP, 0.9, 1e-8, 1000);
  assert.equal(solution.converged, true);
  assert.ok(solution.residual <= 1e-8);
  assert.ok(bellmanResidual(VALUE_ITERATION_MDP, solution.values, 0.9) <= 1e-8);
});

test('high-discount optimal policy uses safe then forward', () => {
  const solution = runValueIteration(VALUE_ITERATION_MDP, 0.9, 1e-8, 1000);
  assert.equal(solution.policy.Start, 'safe');
  assert.equal(solution.policy.Bridge, 'forward');
});

test('terminal entry reward differs from a rewarding self-loop', () => {
  const comparison = terminalRewardComparison(10, 0.9);
  assert.equal(comparison.rewardOnEntry, 10);
  close(comparison.repeatedSelfLoopValue, 100, 1e-10);
});

test('gamma = 0 converges in one sweep to immediate rewards', () => {
  const solution = runValueIteration(VALUE_ITERATION_MDP, 0, 1e-9, 100);
  assert.equal(solution.sweeps, 1);
  assert.equal(solution.residual, 0);
  close(solution.values.Start, 2.8, 1e-12);
  assert.equal(solution.policy.Start, 'risk');
});

test('synchronous residual contracts by at most gamma each sweep', () => {
  const gamma = 0.9;
  const { history } = runValueIteration(VALUE_ITERATION_MDP, gamma, 1e-9, 1000);
  for (let i = 1; i < history.length; i += 1) {
    assert.ok(history[i].residual <= gamma * history[i - 1].residual + 1e-12);
    // Sweep change delta equals the previous table's Bellman residual.
    close(history[i].delta, history[i - 1].residual, 1e-12);
  }
});

test('error bound holds against a long-run solution at every sweep', () => {
  const gamma = 0.9;
  const reference = runValueIteration(VALUE_ITERATION_MDP, gamma, 1e-12, 10000).values;
  const { history } = runValueIteration(VALUE_ITERATION_MDP, gamma, 1e-6, 1000);
  for (const row of history) {
    const distance = Math.max(
      ...VALUE_ITERATION_MDP.states.map((state) => Math.abs(row.values[state] - reference[state])),
    );
    assert.ok(distance <= errorBound(row.residual, gamma) + 1e-9);
    if (row.delta !== null) {
      assert.ok(distance <= deltaErrorBound(row.delta, gamma) + 1e-9);
    }
  }
  close(errorBound(0.001, 0.99), 0.1, 1e-12);
});

test('in-place sweeps reach the same fixed point in no more sweeps', () => {
  for (const gamma of [0.5, 0.9, 0.99]) {
    const { synchronous, inPlace, maxValueGap } = compareSweepModes(
      VALUE_ITERATION_MDP, gamma, 1e-8, 10000,
    );
    assert.equal(synchronous.converged, true);
    assert.equal(inPlace.converged, true);
    assert.ok(inPlace.sweeps <= synchronous.sweeps, `gamma ${gamma}`);
    assert.ok(maxValueGap <= 1e-6, `gamma ${gamma} gap ${maxValueGap}`);
    assert.deepEqual(inPlace.policy, synchronous.policy);
  }
});

test('in-place sweep reads fresh values within the sweep', () => {
  // Order Start -> Bridge -> Trap: the Trap backup already sees the new
  // Bridge value, so it lands higher than the synchronous Trap update.
  const step = inPlaceSweep(VALUE_ITERATION_MDP, zeroValues(VALUE_ITERATION_MDP), 0.9);
  const sync = synchronousSweep(VALUE_ITERATION_MDP, zeroValues(VALUE_ITERATION_MDP), 0.9);
  assert.ok(step.values.Trap > sync.values.Trap);
});

test('Q-table margins identify the greedy action and its shortfall', () => {
  const solution = runValueIteration(VALUE_ITERATION_MDP, 0.9, 1e-10, 1000);
  const table = qTable(VALUE_ITERATION_MDP, solution.values, 0.9);
  assert.equal(table.Start.actionId, 'safe');
  const risk = table.Start.rows.find((row) => row.actionId === 'risk');
  const safe = table.Start.rows.find((row) => row.actionId === 'safe');
  assert.equal(safe.isGreedy, true);
  assert.equal(safe.shortfall, 0);
  close(risk.shortfall, table.Start.margin, 1e-12);
  assert.ok(table.Start.margin > 0);
  assert.equal(table.Trap.margin, Infinity);
  assert.deepEqual(table.Goal.rows, []);
});

test('greedy policy stabilises long before values converge', () => {
  const solution = runValueIteration(VALUE_ITERATION_MDP, 0.9, 1e-6, 1000);
  const stable = policyStableSweep(solution.history);
  assert.ok(stable < solution.sweeps);
  assert.deepEqual(solution.history[stable].policy, solution.policy);
  assert.deepEqual(extractGreedyPolicy(VALUE_ITERATION_MDP, solution.values, 0.9), solution.policy);
});

test('near gamma = 1 the optimal Bridge action flips to the reset loop', () => {
  const solution = runValueIteration(VALUE_ITERATION_MDP, 0.99, 1e-8, 10000);
  assert.equal(solution.policy.Start, 'safe');
  assert.equal(solution.policy.Bridge, 'reset');
});
