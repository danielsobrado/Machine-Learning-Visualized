import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  CLASSES,
  adaptiveBudget,
  allocationSweep,
  betaBinomialPmf,
  correlatedAttempts,
  parallelStrategies,
  paretoPoints,
  passAtK,
  planBudgetTree,
  pluralityAccuracy,
  serialAccuracy,
  serialCurve,
  successAt,
  trainingAmortisation,
  verifierAccuracy,
} from './ttcModel.js';

const close = (actual, expected, tol = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} != ${expected}`);
};

test('planted population is a distribution with the stated 512-token rates', () => {
  close(CLASSES.reduce((s, c) => s + c.weight, 0), 1, 1e-12);
  for (const cls of CLASSES) close(successAt(cls, 512), cls.p512, 1e-12);
  close(serialAccuracy(512).accuracy, 0.627, 1e-12);
});

test('plurality: concentrated wrong answers can outvote the truth', () => {
  // No concentration: scattered wrong answers never coalesce.
  close(pluralityAccuracy(0.5, 0, 5), 1 - 0.5 ** 5, 1e-12);
  // Hard class at 512 tokens, 16 attempts: worse than one attempt.
  const hard = pluralityAccuracy(0.18, 0.6, 16);
  assert.ok(hard < 0.1 && hard < 0.18, `hard majority ${hard}`);
  // Easy class: majority helps.
  assert.ok(pluralityAccuracy(0.85, 0.5, 16) > 0.99);
  close(pluralityAccuracy(0.35, 0.6, 1), 0.35, 1e-12);
});

test('verifier: coin flip buys nothing, perfect separation reaches oracle', () => {
  close(verifierAccuracy(0.35, 16, 0), 0.35, 1e-12);
  close(verifierAccuracy(0.35, 1, 2), 0.35, 1e-12);
  const strong = verifierAccuracy(0.35, 16, 6);
  assert.ok(Math.abs(strong - passAtK(0.35, 16)) < 0.01, `strong ${strong}`);
  // Monotone in separation, never above oracle.
  let previous = 0;
  for (const d of [0, 0.5, 1, 1.5, 2, 3]) {
    const value = verifierAccuracy(0.35, 16, d);
    assert.ok(value >= previous && value <= passAtK(0.35, 16) + 1e-9);
    previous = value;
  }
});

test('equal budgets: interior optimum, oversplitting loses to serial', () => {
  const sweep = allocationSweep({ budget: 8192, dPrime: 1.5 });
  for (const row of sweep.rows) {
    assert.equal(row.majority.tokens, 8192);
    assert.equal(row.verifier.tokens, 8192);
    assert.ok(row.oracle.accuracy >= row.verifier.accuracy - 1e-9);
  }
  assert.equal(sweep.bestMajority.samples, 4);
  assert.equal(sweep.bestVerifier.samples, 4);
  const serial = serialAccuracy(8192).accuracy;
  const oversplit = sweep.rows.find((r) => r.samples === 32);
  assert.ok(oversplit.majority.accuracy < serial);
  assert.ok(sweep.bestVerifier.verifier.accuracy > sweep.bestMajority.majority.accuracy);
  assert.ok(sweep.bestMajority.majority.accuracy > serial);
});

test('serial overthinking: mixture peaks then falls, easy class collapses', () => {
  const { rows, peak } = serialCurve();
  assert.equal(peak.length, 8192);
  const at = (length) => rows.find((r) => r.length === length);
  assert.ok(at(65536).accuracy < at(1024).accuracy);
  assert.ok(at(32768).perClass[0] < 0.55); // easy, from 0.874 peak
  assert.ok(at(32768).perClass[2] > at(8192).perClass[2]); // hard still improving
});

test('adaptive budget: signal captures most of the oracle, chance signal degenerates', () => {
  const fixed = adaptiveBudget({ budget: 2048, signalAccuracy: 0.8 });
  assert.ok(fixed.adaptive.accuracy > fixed.fixed.accuracy + 0.01);
  assert.ok(fixed.adaptive.accuracy <= fixed.oracle.accuracy + 1e-12);
  assert.ok(fixed.adaptive.expectedTokens <= 2048);
  assert.ok(fixed.oracle.expectedTokens < 2048); // shortening easy is a gain
  const chance = adaptiveBudget({ budget: 2048, signalAccuracy: 0.34 });
  close(chance.adaptive.accuracy, chance.fixed.accuracy, 1e-9);
  const perfect = adaptiveBudget({ budget: 2048, signalAccuracy: 1 });
  close(perfect.adaptive.accuracy, perfect.oracle.accuracy, 1e-12);
});

test('correlation destroys pass@N against the independence promise', () => {
  const pmf = Array.from({ length: 17 }, (_, k) => betaBinomialPmf(16, k, 0.35, 2));
  close(pmf.reduce((a, b) => a + b, 0), 1, 1e-9);
  const corr = correlatedAttempts({ p: 0.35, samples: 16, kappa: 2 });
  assert.ok(corr.independentPass > 0.998);
  assert.ok(corr.pass < 0.87, `correlated pass ${corr.pass}`);
  const nearIndependent = correlatedAttempts({ p: 0.35, samples: 16, kappa: 5000 });
  close(nearIndependent.pass, nearIndependent.independentPass, 0.01);
});

test('pareto frontier: no frontier point is dominated, serial is slow', () => {
  const points = paretoPoints({ dPrime: 1.5 });
  const frontier = points.filter((p) => !p.dominated);
  assert.ok(frontier.length >= 5);
  for (const point of frontier) {
    assert.ok(!points.some((other) => other !== point
      && other.latencyTokens <= point.latencyTokens
      && other.accuracy > point.accuracy));
  }
  // Parallel verifier reaches serial-8192 accuracy at far lower latency.
  const serial = serialAccuracy(8192);
  assert.ok(frontier.some((p) => p.accuracy >= serial.accuracy
    && p.latencyTokens <= serial.latencyTokens / 4));
});

test('training amortisation breakeven is exact', () => {
  const amort = trainingAmortisation({});
  const at = amort.totalAt(amort.breakevenQueries);
  close(at.inferenceRoute, at.trainingRoute, 1e3);
  assert.ok(amort.breakevenQueries > 2e8 && amort.breakevenQueries < 3.5e8);
  const noSaving = trainingAmortisation({
    smallModelTokensPerQuery: 1024, largeModelTokensPerQuery: 1024,
  });
  assert.equal(noSaving.breakevenQueries, Infinity);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = yaml['test-time-compute-thinking-budgets'];
  assert.ok(entry, 'showpiece YAML entry exists');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planBudgetTree({ ...params, seed: entry.sim.seed });
  assert.equal(plan.attempts.length, params.samples);
  // Exact readouts: verifier beats majority beats serial at shipped split,
  // and oracle bounds them all.
  assert.ok(plan.exact.verifier > plan.exact.majority);
  assert.ok(plan.exact.majority > plan.exact.serial);
  assert.ok(plan.exact.oracle >= plan.exact.verifier);
  // Seeded draw is reproducible and selection follows scores, not truth.
  const again = planBudgetTree({ ...params, seed: entry.sim.seed });
  assert.deepEqual(again.attempts, plan.attempts);
  const bestScore = Math.max(...plan.attempts.map((a) => a.score));
  assert.equal(plan.attempts[plan.verifierPickId].score, bestScore);
  // Oversplitting the shipped budget under majority loses to serial.
  const oversplit = parallelStrategies({ budget: params.budget, samples: 32, dPrime: params.dPrime });
  assert.ok(oversplit.majority.accuracy < plan.exact.serial);
});
