import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  ACTIONS, OPTIMAL, START, runMcts,
} from '../animations/model-based-rl-mcts/planningModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['model-based-rl-mcts'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: search in the true model finds the optimum', () => {
  assert.equal(controls.simulator, 'exact');
  const run = runMcts({ simulations: controls.simulations, c: controls.c, seed: 7 });
  assert.equal(run.chosen, OPTIMAL.policy[START]);
  assert.ok(Math.abs(run.chosenTrueQ - OPTIMAL.V[START]) < 1e-9);
  assert.equal(run.rootStats.reduce((sum, s) => sum + s.visits, 0), controls.simulations);
  assert.ok(run.tree.length > 50, 'the drawn tree is the real search tree');
});

test('showpiece failure mode: corrupted simulator, more search, worse action', () => {
  const few = runMcts({ simulations: 10, c: controls.c, seed: 7, corrupt: true });
  const many = runMcts({ simulations: 1000, c: controls.c, seed: 7, corrupt: true });
  assert.equal(ACTIONS[many.chosen], 'E', 'deep search commits to the phantom shortcut');
  assert.ok(many.chosenTrueQ < -0.8);
  assert.ok(many.chosenTrueQ <= few.chosenTrueQ);
});
