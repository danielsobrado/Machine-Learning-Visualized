import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import { createActorCritic } from '../components/showpieces/sims/fieldActorCritic.js';
import { createAnswerPolicy } from '../components/showpieces/sims/answerPolicyModel.js';
import { createBandit } from '../components/showpieces/sims/banditModel.js';
import { createSwarm, stepCartPole } from '../components/showpieces/sims/cartPoleModel.js';
import { climb, expectedReward, rewardOf } from '../components/showpieces/sims/clippedPolicyModel.js';
import { exactValue, growTree, rollout } from '../components/showpieces/sims/futureTree.js';
import { createGridMdp, planByPolicyIteration, planByValueIteration } from '../components/showpieces/sims/gridMdp.js';
import { destinations } from '../components/showpieces/sims/patientCrowd.js';
import { createShapedMaze } from '../components/showpieces/sims/shapingRace.js';
import { MDP_MODEL, MDP_POLICIES } from '../animations/mdp-formalism/mdpConfig.js';
import { createRandom } from '../components/terrain/terrainModel.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

test('value and policy iteration agree on the same grid', () => {
  const { map, prizes, slip } = config['policy-iteration'].sim;
  const { model } = createGridMdp({ map, prizes, slip });
  const swept = planByValueIteration(model, 0.93, { tolerance: 1e-9, maxSweeps: 2000 }).at(-1).values;
  const improved = planByPolicyIteration(model, 0.93, { tolerance: 1e-9, sweepsPerRound: 3, maxRounds: 60, firstAction: 'right' });
  assert.equal(improved.at(-1).phase, 'done');
  model.states.forEach((state) => assert.ok(Math.abs(swept[state] - improved.at(-1).values[state]) < 1e-6, state));
});

test('patience moves the crowd from the near prize to the far one', () => {
  const { map, prizes, tolerance, maxSweeps } = config['rl-foundations'].sim;
  const grid = createGridMdp({ map, prizes, slip: 0 });
  const share = (gamma) => {
    const ends = destinations(grid, planByValueIteration(grid.model, gamma, { tolerance, maxSweeps }).at(-1).policy);
    return ends.filter((tile) => tile === 'G').length / ends.length;
  };
  assert.ok(share(0.6) < share(0.8) && share(0.8) < share(0.98));
  assert.equal(share(0.98), 1);
});

test('tree probabilities add up and sampled runs average to the exact value', () => {
  const setting = { model: MDP_MODEL, policy: MDP_POLICIES.find(({ id }) => id === 'uniform').policy, start: 'Crossroad', gamma: 0.9 };
  const { nodes } = growTree({ ...setting, depth: 1, prune: 0 });
  assert.ok(Math.abs(nodes.filter(({ level }) => level === 1).reduce((sum, { probability }) => sum + probability, 0) - 1) < 1e-9);
  const random = createRandom(4);
  const sampled = mean(Array.from({ length: 40000 }, () => rollout({ ...setting, random, maxSteps: 200 }).total));
  assert.ok(Math.abs(sampled - exactValue({ ...setting, sweeps: 2000 })) < 0.15);
});

test('exploring strategies find the best machine', () => {
  const settings = config['rl-exploration'].sim;
  ['ucb', 'thompson'].forEach((strategy) => {
    const shares = [1, 2, 3, 4, 5].map((seed) => {
      const bandit = createBandit({ ...settings, strategy, seed });
      while (bandit.pulls() < settings.maxPulls) bandit.pull();
      return bandit.bestShare();
    });
    assert.ok(mean(shares) > 0.5, `${strategy} ${shares}`);
  });
});

test('a falling pole accelerates and training keeps poles up longer', () => {
  assert.ok(stepCartPole([0, 0, 0.1, 0], false)[3] > 0);
  const settings = config['policy-gradients'].sim;
  const swarm = createSwarm({ ...settings, rate: 3 });
  while (swarm.updates() < settings.maxUpdates) swarm.advance();
  assert.ok(swarm.history().at(-1) > swarm.history()[0] * 3);
});

test('actor-critic learns to reach the goal', () => {
  const learner = createActorCritic(config['actor-critic'].sim);
  while (learner.steps() < 1500) learner.advance(0.97);
  assert.ok(learner.success(200) > 0.8);
});

test('exact expected reward matches sampling, and clipping protects reused batches', () => {
  const { sim } = config['ppo-clipped-policy-gradient'];
  const random = createRandom(2);
  const draws = Array.from({ length: 60000 }, () => (
    rewardOf(0.9 + 0.4 * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()), sim.settings)
  ));
  assert.ok(Math.abs(mean(draws) - expectedReward(0.9, Math.log(0.4), sim.settings)) < 0.02);
  const final = (clip) => mean(Array.from({ length: 12 }, (_, run) => (
    expectedReward(...climb({ ...sim, clip, epochs: 20, seed: 2000 + run }).at(-1), sim.settings)
  )));
  assert.ok(final(0.2) > final(null) + 0.1);
});

test('a fair hint finds a route sooner and a careless one finds none', () => {
  const { sim } = config['reward-shaping'];
  const solvedAfter = (kind) => {
    const { maze } = createShapedMaze(sim, kind);
    for (let step = 1; step <= sim.maxSteps; step += 1) {
      maze.advance({ gamma: sim.gamma, epsilon: 0.1 });
      if (maze.plan()) return step;
    }
    return Infinity;
  };
  assert.ok(solvedAfter('potential') * 2 < solvedAfter('none'));
  assert.equal(solvedAfter('naive'), Infinity);
});

test('answer policies stay normalised, DAPO rescues hard questions and loose checkers get gamed', () => {
  const run = (id, field, extra, updates) => {
    const { sim } = config[id];
    const policy = createAnswerPolicy({ ...sim.policy, ...field, ...extra });
    while (policy.updates() < updates) policy.advance();
    policy.probabilities().forEach((row) => assert.ok(Math.abs(row.reduce((sum, value) => sum + value, 0) - 1) < 1e-9));
    return policy;
  };
  const [grpo, dapo] = config['dapo-reasoning-rl'].sim.fields.map(({ policy }) => run('dapo-reasoning-rl', policy, {}, 40));
  assert.ok(dapo.accuracy() > grpo.accuracy());
  const strict = run('reasoning-rlvr-grpo', {}, { fooled: false }, 120);
  const loose = run('reasoning-rlvr-grpo', {}, { fooled: true }, 120);
  assert.ok(strict.accuracy() > 0.9 && loose.passRate() > 0.9 && loose.accuracy() < 0.85);
});
