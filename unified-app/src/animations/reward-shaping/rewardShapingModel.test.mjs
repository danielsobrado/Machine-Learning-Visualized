import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRewardShapingLab,
  discountedReturn,
  potentialBonus,
  potentialShapedReturn,
  telescopingOffset,
} from './rewardShapingModel.js';
import { SHAPING_TRAJECTORIES, STATE_POTENTIALS } from './rewardShapingConfig.js';

test('discounted return uses the reward timing exactly', () => {
  assert.ok(Math.abs(discountedReturn([0, 10], 0.9) - 9) < 1e-12);
});

test('potential bonus is gamma Phi(next) minus Phi(current)', () => {
  const value = potentialBonus({ currentState: 0, nextState: 1, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 1 });
  assert.ok(Math.abs(value - 2.1) < 1e-12);
});

test('potential shaping telescopes to a boundary term', () => {
  for (const trajectory of SHAPING_TRAJECTORIES) {
    const task = discountedReturn(trajectory.rewards, 0.9);
    const shaped = potentialShapedReturn({ states: trajectory.states, rewards: trajectory.rewards, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 1 });
    const offset = telescopingOffset({ states: trajectory.states, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 1 });
    assert.ok(Math.abs(shaped - task - offset) < 1e-10);
  }
});

test('terminal-zero potential gives the same additive offset to goal-reaching trajectories', () => {
  const fast = SHAPING_TRAJECTORIES[0];
  const slow = SHAPING_TRAJECTORIES[1];
  const fastOffset = telescopingOffset({ states: fast.states, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 1 });
  const slowOffset = telescopingOffset({ states: slow.states, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 1 });
  assert.ok(Math.abs(fastOffset - slowOffset) < 1e-12);
});

test('potential shaping preserves the preferred goal trajectory', () => {
  const lab = buildRewardShapingLab({ trajectories: SHAPING_TRAJECTORIES.slice(0, 2), potentials: STATE_POTENTIALS, gamma: 0.9, weight: 2, naiveProgressBonus: 5 });
  assert.equal(lab.taskBest, 'fast-goal');
  assert.equal(lab.potentialBest, 'fast-goal');
  assert.equal(lab.potentialPreservesBest, true);
});

test('naive positive-only progress bonuses can create a reward-hacking loop', () => {
  const lab = buildRewardShapingLab({ trajectories: SHAPING_TRAJECTORIES, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 1, naiveProgressBonus: 5 });
  assert.equal(lab.taskBest, 'fast-goal');
  assert.equal(lab.naiveBest, 'bonus-loop');
  assert.equal(lab.naiveChangesBest, true);
});

test('zero shaping weight leaves task return unchanged', () => {
  const trajectory = SHAPING_TRAJECTORIES[0];
  const task = discountedReturn(trajectory.rewards, 0.9);
  const shaped = potentialShapedReturn({ states: trajectory.states, rewards: trajectory.rewards, potentials: STATE_POTENTIALS, gamma: 0.9, weight: 0 });
  assert.ok(Math.abs(task - shaped) < 1e-12);
});

import {
  chainLearningSummary,
  chainPotential,
  chainQLearning,
  chainReward,
  chainValueIteration,
  naiveLoopReturn,
} from './rewardShapingModel.js';

test('potential shaping shifts Q by exactly -Phi(s) and preserves the policy (Ng et al.)', () => {
  const base = chainValueIteration({ type: 'none', gamma: 0.95 });
  for (const [scale, quality] of [[1, 1], [2, 0.3], [0.5, 0], [3, 0.75]]) {
    const shaped = chainValueIteration({ type: 'potential', gamma: 0.95, scale, quality });
    assert.deepEqual(shaped.policy, base.policy);
    for (let s = 0; s < 8; s += 1) {
      for (let a = 0; a < 2; a += 1) {
        const expected = base.Q[s][a] - chainPotential(s, { scale, quality });
        assert.ok(Math.abs(shaped.Q[s][a] - expected) < 1e-9, `s=${s} a=${a}`);
      }
    }
  }
});

test('naive positive-only bonus changes the optimal policy at scale 2', () => {
  const base = chainValueIteration({ type: 'none' });
  const naive = chainValueIteration({ type: 'naive', scale: 2 });
  assert.ok(base.policy.every((a) => a === 1));
  assert.equal(naive.policy[7], -1); // steps back to farm the bonus again
  const small = chainValueIteration({ type: 'naive', scale: 0.5 });
  assert.deepEqual(small.policy, base.policy);
});

test('naive loop return is the exact geometric series and beats finishing at scale 2', () => {
  assert.ok(Math.abs(naiveLoopReturn({ gamma: 0.95, scale: 2 }) - 2 / (1 - 0.95 ** 2)) < 1e-12);
  // From state 6 the loop pays more than the shaped value of going to the goal.
  const naive = chainValueIteration({ type: 'naive', scale: 2 });
  assert.ok(Math.abs(naive.V[6] - naiveLoopReturn({ scale: 2 })) < 1e-9);
});

test('gamma mismatch in the shaping term breaks policy invariance', () => {
  const mismatched = chainValueIteration({ type: 'potential', gamma: 0.95, gammaShape: 0.5 });
  assert.ok(mismatched.policy.some((a) => a === -1));
});

test('non-zero terminal potential breaks episodic invariance', () => {
  const broken = chainValueIteration({ type: 'potential', terminalPotential: -20 });
  assert.ok(broken.policy.some((a) => a === -1));
  const fine = chainValueIteration({ type: 'potential', terminalPotential: 0 });
  assert.ok(fine.policy.every((a) => a === 1));
});

test('shaped trajectory return telescopes to -Phi(s0) with zero terminal potential', () => {
  const states = [0, 1, 0, 1, 2, 3, 4, 5, 6, 7, 8];
  let shaped = 0;
  let task = 0;
  states.slice(0, -1).forEach((s, i) => {
    const action = states[i + 1] > s ? 1 : -1;
    shaped += (0.95 ** i) * chainReward(s, action, { type: 'potential', scale: 1.7, quality: 0.6 });
    task += (0.95 ** i) * chainReward(s, action, { type: 'none' });
  });
  assert.ok(Math.abs((shaped - task) - (-chainPotential(0, { scale: 1.7, quality: 0.6 }))) < 1e-10);
});

test('potential shaping speeds Q-learning by an order of magnitude on identical seeds', () => {
  const sparse = chainLearningSummary({ type: 'none', seeds: 24 });
  const shaped = chainLearningSummary({ type: 'potential', scale: 1, seeds: 24 });
  assert.equal(shaped.successRate, 1);
  assert.ok(shaped.medianEpisodes < sparse.medianEpisodes / 5);
  assert.ok(shaped.medianSteps < sparse.medianSteps / 10);
});

test('naive bonus learns the policy but wastes steps looping; large naive never does', () => {
  const naive = chainLearningSummary({ type: 'naive', scale: 1, seeds: 24 });
  const shaped = chainLearningSummary({ type: 'potential', scale: 1, seeds: 24 });
  assert.ok(naive.medianSteps > shaped.medianSteps * 3);
  const hacking = chainQLearning({ type: 'naive', scale: 2, seed: 1000 });
  assert.equal(hacking.success, false);
});

test('a bad potential keeps the optimum but can destroy learning speed', () => {
  const exact = chainValueIteration({ type: 'potential', quality: 0 });
  assert.ok(exact.policy.every((a) => a === 1));
  const bad = chainLearningSummary({ type: 'potential', quality: 0, seeds: 16 });
  const good = chainLearningSummary({ type: 'potential', quality: 1, seeds: 16 });
  assert.ok(bad.successRate < 0.6);
  assert.equal(good.successRate, 1);
});

test('zero scale potential shaping is exactly the sparse task', () => {
  for (let s = 0; s < 8; s += 1) {
    for (const action of [-1, 1]) {
      assert.equal(
        chainReward(s, action, { type: 'potential', scale: 0 }),
        chainReward(s, action, { type: 'none' }),
      );
    }
  }
});
