import assert from 'node:assert/strict';
import test from 'node:test';
import { POLICY_ITERATION_DEFAULTS, POLICY_ITERATION_MDP } from './policyIterationConfig.js';
import {
  actionValue,
  evaluatePolicy,
  evaluatePolicyForSweeps,
  improvePolicy,
  policyBellmanResidual,
  runPolicyIteration,
  validateMdp,
} from './policyIterationModel.js';

test('MDP transition distributions are valid and terminal state has no actions', () => {
  assert.equal(validateMdp(POLICY_ITERATION_MDP), true);
  assert.deepEqual(POLICY_ITERATION_MDP.actions.Goal, {});
});

test('transition into terminal state pays reward once and has no continuation value', () => {
  const lowGoal = { Start: 0, Bridge: 0, Trap: 5, Goal: 0 };
  const highGoal = { ...lowGoal, Goal: 999 };
  const low = actionValue(POLICY_ITERATION_MDP, 'Bridge', 'forward', lowGoal, 0.9);
  const high = actionValue(POLICY_ITERATION_MDP, 'Bridge', 'forward', highGoal, 0.9);
  assert.equal(high, low);
  const terminalOnly = { ...POLICY_ITERATION_MDP, actions: { ...POLICY_ITERATION_MDP.actions, Bridge: { finish: [{ to: 'Goal', probability: 1, reward: 10 }] } } };
  assert.equal(actionValue(terminalOnly, 'Bridge', 'finish', highGoal, 0.9), 10);
});

test('policy evaluation converges to its Bellman fixed point', () => {
  const result = evaluatePolicy(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9);
  assert.equal(result.converged, true);
  assert.ok(result.residual < 1e-7);
  assert.ok(policyBellmanResidual(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, result.values, 0.9) < 1e-7);
});

test('policy improvement returns a greedy policy under evaluated values', () => {
  const evaluation = evaluatePolicy(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9);
  const improvement = improvePolicy(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, evaluation.values, 0.9);
  assert.ok(improvement.changes.length > 0);
});

test('policy iteration reaches a stable policy', () => {
  const result = runPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9);
  assert.equal(result.stable, true);
  assert.deepEqual(result.policy, { Start: 'safe', Bridge: 'forward', Trap: 'recover' });
});

test('terminal state remains exactly zero under policy iteration', () => {
  const result = runPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.95);
  assert.equal(result.values.Goal, 0);
});

test('truncated evaluation can differ materially from converged evaluation', () => {
  const short = evaluatePolicyForSweeps(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.95, 1);
  const full = evaluatePolicy(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.95).values;
  assert.ok(Math.abs(short.Trap - full.Trap) > 1);
});

import {
  chainMdp,
  compareAlgorithms,
  evaluatePolicyExact,
  gammaSweep,
  greedyPolicy,
  maxValueError,
  runExactPolicyIteration,
  runModifiedPolicyIteration,
  runValueIteration,
  scalingTable,
  solveLinearSystem,
  tieOscillationLab,
  zeroValues,
} from './policyIterationModel.js';

test('exact evaluation solves (I - gamma P) V = r to machine precision', () => {
  const exact = evaluatePolicyExact(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.99);
  assert.ok(exact.residual < 1e-12);
  const iterative = evaluatePolicy(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9);
  const exact09 = evaluatePolicyExact(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9);
  assert.ok(maxValueError(POLICY_ITERATION_MDP, iterative.values, exact09.values) < 1e-6);
});

test('improper initial policy conditioning is (1+gamma)/(1-gamma) and singular at gamma=1', () => {
  for (const gamma of [0.5, 0.9, 0.99]) {
    const { conditionInf } = evaluatePolicyExact(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, gamma);
    assert.ok(Math.abs(conditionInf - (1 + gamma) / (1 - gamma)) < 1e-6, `gamma ${gamma}`);
  }
  assert.throws(() => evaluatePolicyExact(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 1), /singular/);
  assert.throws(() => solveLinearSystem([[1, 1], [1, 1]], [1, 2]), /singular/);
});

test('exact policy iteration improves monotonically and terminates within the policy count', () => {
  for (const gamma of [0.5, 0.9, 0.99, 0.999]) {
    const result = runExactPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, gamma);
    assert.equal(result.stable, true);
    assert.ok(result.rounds <= 8, 'at most 2^3 deterministic policies');
    assert.equal(result.distinctPolicies, result.rounds, 'no policy repeats');
    for (const item of result.history) {
      if (item.minValueDelta !== null) assert.ok(item.minValueDelta >= -1e-12, `monotone at gamma ${gamma}`);
      assert.ok(item.residual < 1e-12);
    }
    assert.deepEqual(result.policy, { Start: 'safe', Bridge: 'forward', Trap: 'recover' });
  }
});

test('modified PI converges for every m and larger m trades rounds for sweeps', () => {
  const exact = runExactPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9);
  let previousRounds = Infinity;
  for (const m of [1, 2, 3, 5, 10, 20]) {
    const run = runModifiedPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9, { m });
    assert.equal(run.converged, true);
    assert.deepEqual(run.policy, exact.policy);
    assert.ok(maxValueError(POLICY_ITERATION_MDP, run.values, exact.values) < 1e-5);
    assert.ok(run.rounds <= previousRounds, 'rounds non-increasing in m');
    previousRounds = run.rounds;
    assert.ok(run.policyStableRound < run.rounds, 'policy stabilises before values do');
  }
  const inPlace = runModifiedPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9, { m: 2, inPlace: true });
  const synchronous = runModifiedPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9, { m: 2 });
  assert.ok(inPlace.sweeps < synchronous.sweeps, 'Gauss-Seidel needs fewer sweeps');
});

test('m=1 modified PI equals value iteration only from a greedy initial policy', () => {
  const greedyZero = greedyPolicy(POLICY_ITERATION_MDP, zeroValues(POLICY_ITERATION_MDP), 0.9);
  const modified = runModifiedPolicyIteration(POLICY_ITERATION_MDP, greedyZero, 0.9, { m: 1 });
  const vi = runValueIteration(POLICY_ITERATION_MDP, 0.9);
  assert.equal(modified.sweeps, vi.sweeps);
  for (let i = 0; i < vi.valueHistory.length; i += 1) {
    assert.ok(maxValueError(POLICY_ITERATION_MDP, modified.valueHistory[i], vi.valueHistory[i]) < 1e-15);
  }
  const bad = runModifiedPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9, { m: 1 });
  assert.ok(Math.abs(bad.valueHistory[1].Bridge - vi.valueHistory[1].Bridge) > 1, 'bad init differs immediately');
});

test('gamma sweep: exact rounds flat, iterative evaluation of improper policy explodes', () => {
  const rows = gammaSweep(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, [0.5, 0.9, 0.99, 0.999], 1);
  assert.ok(rows.every((row) => row.exactRounds <= 3));
  assert.equal(rows[0].iterativeEvalConverged, true);
  assert.equal(rows[3].iterativeEvalConverged, false, 'hits the sweep cap near gamma=1');
  assert.ok(rows[3].modifiedSweeps < 3 * rows[0].modifiedSweeps, 'modified PI grows only mildly');
});

test('tie handling: keeping the incumbent is stable, switching oscillates', () => {
  const tie = tieOscillationLab(0.9);
  assert.ok(Math.abs(tie.value - 10) < 1e-9);
  assert.ok(tie.keep.every((action) => action === 'alpha'));
  assert.deepEqual(tie.switchOnTie.slice(0, 4), ['alpha', 'beta', 'alpha', 'beta']);
});

test('chain scaling: dense solve work outgrows sparse sweep work', () => {
  const rows = scalingTable([5, 20, 100], 0.99, 1);
  const big = rows[rows.length - 1];
  assert.ok(big.exactRounds < big.modifiedSweeps, 'few rounds');
  assert.ok(big.exactSolveFlops > 10 * 2 * big.modifiedTransitions, 'but far more multiply-adds');
  assert.equal(big.transitionsPerSweep, 400, 'sweep cost is sparse: 4 transitions per state');
  const mdp = chainMdp(10);
  assert.equal(validateMdp(mdp), true);
  assert.throws(() => chainMdp(1), RangeError);
});

test('comparison bundle agrees on the optimal policy and rejects bad m', () => {
  const comparison = compareAlgorithms(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.99, 2);
  assert.deepEqual(comparison.modified.policy, comparison.exact.policy);
  assert.deepEqual(comparison.value.policy, comparison.exact.policy);
  assert.equal(comparison.iterativeEvaluation.converged, false);
  assert.throws(
    () => runModifiedPolicyIteration(POLICY_ITERATION_MDP, POLICY_ITERATION_DEFAULTS.initialPolicy, 0.9, { m: 0 }),
    RangeError,
  );
});
