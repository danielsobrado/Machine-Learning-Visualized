import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, bcCounts, buildImitationLab, causalConfusion, errorAt,
  evaluatePolicy, expertAction, learnerProbs, runDagger,
} from './imitationModel.js';

const lab = buildImitationLab();
const at = (horizon) => lab.horizonSweep.find((row) => row.horizon === horizon);

test('expert policy steers to centre; unseen states are uniform guesses', () => {
  assert.equal(expertAction(3), -1);
  assert.equal(expertAction(-3), 1);
  assert.equal(expertAction(0), 0);
  assert.ok(Math.abs(errorAt(1, bcCounts()) - 2 / 3) < 1e-12);
  assert.ok(Math.abs(lab.epsilon - 0.0232) < 0.001);
  const probs = learnerProbs(2, bcCounts());
  assert.ok(Math.abs(probs.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.ok(Math.abs(probs[0] - 1 / 3) < 1e-12); // correct action, uniform
});

test('BC compounding: cost per step grows with horizon, between eps*T and eps*T^2', () => {
  assert.ok(at(10).costPerStep < at(25).costPerStep);
  assert.ok(at(25).costPerStep < at(50).costPerStep);
  assert.ok(at(50).costPerStep < at(100).costPerStep);
  for (const row of lab.horizonSweep) {
    assert.ok(row.cost > row.linearBound, `T=${row.horizon} above eps*T`);
    assert.ok(row.cost < row.quadraticBound, `T=${row.horizon} below eps*T^2`);
  }
  // The gap over the linear scale itself grows roughly linearly in T.
  assert.ok(at(100).cost / at(100).linearBound > 5 * (at(10).cost / at(10).linearBound));
  assert.ok(Math.abs(at(50).cost - 21.74) < 0.1);
});

test('covariate shift: learner occupancy diverges from expert occupancy', () => {
  assert.ok(Math.abs(at(50).offSupport - 0.155) < 0.01);
  assert.ok(Math.abs(at(50).meanTv - at(50).offSupport) < 1e-9);
  assert.ok(at(100).offSupport > at(10).offSupport + 0.1);
  assert.ok(at(50).everOff > 0.6); // most rollouts leave the demo support
  const occSum = Object.values(at(50).occupancy).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(occSum - 1) < 1e-9);
});

test('DAgger closes most of the gap; same labels spent on BC do not', () => {
  const first = lab.dagger[0];
  const last = lab.dagger[lab.dagger.length - 1];
  assert.equal(last.queries, TOY.daggerRounds * TOY.rolloutsPerRound * TOY.horizon);
  assert.ok(last.cost < first.cost / 8, `${first.cost} -> ${last.cost}`);
  assert.ok(last.offSupport < first.offSupport / 4);
  // Paired budget: identical extra label count, all at d = 0.
  assert.ok(last.bcExtraCost > 0.9 * first.cost);
  assert.ok(last.cost < last.bcExtraCost / 8);
  for (let i = 1; i < lab.dagger.length; i += 1) {
    assert.ok(lab.dagger[i].cost < lab.dagger[i - 1].cost);
  }
  // Deterministic under the shipped seed.
  assert.deepEqual(runDagger().map((r) => r.cost), lab.dagger.map((r) => r.cost));
});

test('causal confusion: signal wins demos, collapses under intervention', () => {
  const c = causalConfusion();
  assert.equal(c.bcPicks, 'signal');
  assert.ok(Math.abs(c.signalDemoError - 0.02) < 1e-12);
  assert.ok(Math.abs(c.stateDemoError - 0.1) < 1e-12);
  assert.ok(Math.abs(c.signalShiftedError - 0.9) < 1e-12);
  assert.ok(c.signalShiftedError > 8 * c.stateShiftedError);
});

test('invalid inputs throw instead of silently falling back', () => {
  assert.throws(() => evaluatePolicy(bcCounts(), 0));
  assert.throws(() => errorAt(TOY.halfWidth + 1, bcCounts()));
  assert.throws(() => errorAt(0, bcCounts(), 0.9));
  assert.throws(() => causalConfusion({ signalMatchDemo: 1.5 }));
});
