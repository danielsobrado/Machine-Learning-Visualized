import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTIONS, CORRUPT_MDP, OPTIMAL, START, TRUE_MDP,
  buildPlanningFindings, corruptedPlanning, epsilonModel, evaluatePolicy,
  heuristicAction, learnModel, modelError, plannedRegret, rolloutError,
  rolloutEstimate, runDyna, runMcts, valueIteration,
} from './planningModel.js';

const findings = buildPlanningFindings();

test('exact optimum keeps a row of margin from the cliff', () => {
  assert.ok(Math.abs(OPTIMAL.V[START] - 0.436) < 0.01);
  assert.equal(ACTIONS[OPTIMAL.policy[START]], 'N');
  // East from the start is the cliff: exact Q* is deeply negative.
  assert.ok(OPTIMAL.Q[START][1] < -0.8);
  // The optimal policy evaluated exactly reproduces V*.
  const evaluated = evaluatePolicy(TRUE_MDP, OPTIMAL.policy);
  assert.ok(Math.abs(evaluated[START] - OPTIMAL.V[START]) < 1e-9);
  // Planning in the true model has zero regret by construction.
  assert.ok(Math.abs(plannedRegret(TRUE_MDP).regret) < 1e-9);
});

test('learned-model error falls with transitions and regret follows overall', () => {
  const sweep = findings.learnedSweep;
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].meanTV < sweep[i - 1].meanTV,
      `mean TV should fall: ${sweep[i - 1].meanTV} -> ${sweep[i].meanTV}`);
  }
  assert.ok(sweep[0].meanRegret > 0.15, 'one sample per pair plans badly');
  assert.ok(sweep.at(-1).meanRegret < 0.02, 'a hundred samples per pair nearly recovers V*');
  assert.ok(sweep.at(-1).meanTrueValue > sweep[0].meanTrueValue + 0.15);
});

test('rollout value error compounds with horizon, inside the simulation-lemma bound', () => {
  const rows = findings.compounding;
  assert.ok(rows.at(-1).maxError > rows[0].maxError + 0.05,
    'longer rollouts in a wrong model are wronger');
  assert.ok(rows.at(-1).startError > rows[1].startError + 0.1);
  for (const row of rows) {
    assert.ok(row.maxError <= row.bound + 1e-9,
      `bound must cover error at horizon ${row.horizon}`);
  }
  // Smaller per-step error, smaller compounded error at the same horizon.
  const small = rolloutError(epsilonModel(0.02), 32);
  const large = rolloutError(epsilonModel(0.1), 32);
  assert.ok(small.maxError < large.maxError);
  // No model error, no rollout error.
  assert.ok(rolloutError(TRUE_MDP, 16).maxError < 1e-12);
  assert.ok(modelError(TRUE_MDP).meanTV < 1e-12);
});

test('Dyna planning buys sample efficiency on paired streams', () => {
  const [none, five, fifty] = findings.dynaSweep;
  const at = (run, step) => run.checkpoints.find((p) => p.step === step).policyValue;
  for (const step of [100, 200, 400]) {
    assert.ok(at(fifty, step) > at(five, step), `50 planning steps beat 5 at ${step}`);
    assert.ok(at(five, step) > at(none, step), `5 planning steps beat 0 at ${step}`);
  }
  // Same seed, same environment stream: planning updates are the only
  // difference, and they are counted.
  const a = runDyna({ planningSteps: 0, seed: 3 });
  const b = runDyna({ planningSteps: 5, seed: 3 });
  assert.equal(a.envSteps, b.envSteps);
  assert.equal(a.planningUpdates, 0);
  assert.equal(b.planningUpdates, 5 * b.envSteps);
  // Deterministic replay.
  assert.deepEqual(runDyna({ planningSteps: 5, seed: 3 }).curve, b.curve);
});

test('MCTS budget buys optimal-action identification; c has units of return', () => {
  const budget = findings.mctsBudget;
  assert.ok(budget[0].optimalShare < 0.75, '10 simulations often miss the optimum');
  assert.ok(budget.at(-1).optimalShare > 0.95, '1000 simulations find it');
  assert.ok(budget.at(-1).meanChosenTrueQ > budget[0].meanChosenTrueQ);
  const [tinyC, , , bigC] = findings.mctsCSweep;
  assert.ok(tinyC.optimalShare < bigC.optimalShare - 0.15,
    'a too-small exploration constant locks onto early noise');
  assert.ok(bigC.cliffVisitShare > tinyC.cliffVisitShare,
    'a larger c spends more simulations pricing the cliff action');
  // Deterministic replay of one search.
  const r1 = runMcts({ simulations: 200, c: 1.4, seed: 7 });
  const r2 = runMcts({ simulations: 200, c: 1.4, seed: 7 });
  assert.equal(r1.chosen, r2.chosen);
  assert.deepEqual(r1.rootStats.map((s) => s.visits), r2.rootStats.map((s) => s.visits));
  assert.equal(r1.rootStats.reduce((sum, s) => sum + s.visits, 0), 200);
});

test('rollout policy bias is priced against exact Q*', () => {
  const north = findings.rolloutBias[0];
  assert.ok(Math.abs(north.trueQ - OPTIMAL.Q[START][0]) < 1e-12);
  // Random rollouts walk into the cliff: the estimate is far below Q*.
  assert.ok(north.random < north.trueQ - 0.8);
  // The heuristic hugs the cliff edge, so it is biased too, but far less.
  assert.ok(north.heuristic < north.trueQ);
  assert.ok(north.heuristic > north.random + 0.5);
  const estimate = rolloutEstimate({ action: 0, policy: 'heuristic', sims: 4000, seed: 5 });
  assert.ok(Math.abs(estimate - north.heuristic) < 1e-12);
  // The heuristic itself is not the optimal policy.
  const heuristicValue = evaluatePolicy(
    TRUE_MDP,
    Array.from({ length: 20 }, (_, s) => heuristicAction(s)),
  )[START];
  assert.ok(heuristicValue < OPTIMAL.V[START] - 0.03);
});

test('more planning in a corrupted model worsens the true return', () => {
  const shallow = corruptedPlanning(1);
  const deep = corruptedPlanning(6);
  assert.notEqual(ACTIONS[shallow.chosen], 'E', 'shallow planning cannot see the phantom');
  assert.equal(ACTIONS[deep.chosen], 'E', 'deep planning commits to the phantom shortcut');
  assert.ok(deep.believedValue > shallow.believedValue, 'believed value rises with depth');
  assert.ok(deep.trueValue < shallow.trueValue - 1, 'true value collapses');
  // Same story for MCTS inside the corrupted simulator: more simulations
  // find the phantom more reliably and choose the cliff.
  const [few, , , many] = findings.corruptMcts;
  assert.ok(many.cliffShare > few.cliffShare);
  assert.ok(many.meanChosenTrueQ < few.meanChosenTrueQ - 0.2);
  // The corrupted model really does believe the shortcut pays best.
  const believed = valueIteration(CORRUPT_MDP);
  assert.equal(ACTIONS[believed.policy[START]], 'E');
  assert.ok(believed.V[START] > OPTIMAL.V[START] + 0.5);
});

test('a learned model with enough data plans near-optimally', () => {
  const model = learnModel({ samplesPerPair: 200, seed: 42 });
  assert.ok(modelError(model).meanTV < 0.05);
  assert.ok(plannedRegret(model).regret < 0.05);
});
