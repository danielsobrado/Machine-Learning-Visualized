import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  advantageVariants, budgetSweep, clippedSurrogate, difficultySweep,
  estimatorStats, groupAdvantages, groupGradient, klEstimatorStats,
  lengthWeights, planGroup, sequenceRatio, trainPrompts,
} from './grpoModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('advantage variants: loo is group mean rescaled, zero variance is exact zero', () => {
  const rewards = [1, 0, 0, 0];
  const variants = advantageVariants(rewards);
  variants.mean.advantages.forEach((value, i) => {
    close(variants.loo.advantages[i], value * (4 / 3), 1e-12);
  });
  close(variants.loo.advantages[0], 1, 1e-12);
  close(variants.grpo.advantages[0], Math.sqrt(3), 1e-12);
  assert.deepEqual(groupAdvantages([1, 1, 1]).advantages, [0, 0, 0]);
  assert.deepEqual(groupAdvantages([0, 0], 'loo').advantages, [0, 0]);
  const mean = variants.grpo.advantages.reduce((s, v) => s + v, 0) / 4;
  close(mean, 0, 1e-12);
});

test('exact enumeration: loo and raw unbiased, mean shrunk, grpo reweights by difficulty', () => {
  for (const p of [0.05, 0.15, 0.5, 0.9]) {
    const stats = estimatorStats({ p, groupSize: 8 });
    close(stats.estimators.loo.ratioToTruth, 1, 1e-12);
    close(stats.estimators.raw.ratioToTruth, 1, 1e-12);
    close(stats.estimators.mean.ratioToTruth, 7 / 8, 1e-12);
    close(stats.zeroSignalProb, p ** 8 + (1 - p) ** 8, 1e-12);
  }
  const hard = estimatorStats({ p: 0.05, groupSize: 8 });
  const middle = estimatorStats({ p: 0.5, groupSize: 8 });
  assert.ok(hard.estimators.grpo.ratioToTruth > 2.4);
  assert.ok(middle.estimators.grpo.ratioToTruth < 1.9);
  assert.ok(hard.estimators.grpo.ratioToTruth > middle.estimators.grpo.ratioToTruth * 1.25);
  // Symmetry: p and 1-p get the same multiplier.
  close(
    estimatorStats({ p: 0.1, groupSize: 8 }).estimators.grpo.ratioToTruth,
    estimatorStats({ p: 0.9, groupSize: 8 }).estimators.grpo.ratioToTruth,
    1e-12,
  );
});

test('G = 2 corner: grpo equals loo exactly; larger G raises the multiplier', () => {
  for (const p of [0.05, 0.3, 0.5]) {
    const stats = estimatorStats({ p, groupSize: 2 });
    close(stats.estimators.grpo.mean, stats.estimators.loo.mean, 1e-12);
    close(stats.estimators.grpo.sd, stats.estimators.loo.sd, 1e-12);
    close(stats.estimators.grpo.ratioToTruth, 1, 1e-12);
  }
  const ratios = [2, 4, 8, 16, 32].map(
    (groupSize) => estimatorStats({ p: 0.1, groupSize }).estimators.grpo.ratioToTruth,
  );
  for (let i = 1; i < ratios.length; i += 1) assert.ok(ratios[i] > ratios[i - 1]);
});

test('reward offset moves raw variance only; centred rules are invariant', () => {
  const base = estimatorStats({ p: 0.3, groupSize: 8 });
  const shifted = estimatorStats({ p: 0.3, groupSize: 8, rewardOffset: 5 });
  assert.ok(shifted.estimators.raw.sd > base.estimators.raw.sd * 3);
  for (const id of ['mean', 'loo', 'grpo']) {
    close(shifted.estimators[id].mean, base.estimators[id].mean, 1e-12);
    close(shifted.estimators[id].sd, base.estimators[id].sd, 1e-12);
  }
  close(groupGradient({ p: 0.3, groupSize: 8, successes: 0 }).grpo, 0, 0);
  close(groupGradient({ p: 0.3, groupSize: 8, successes: 8 }).loo, 0, 1e-12);
});

test('fixed budget: useful groups fall as G rises, zero-signal share falls', () => {
  const rows = budgetSweep({ p: 0.1, budget: 64 });
  assert.equal(rows[0].prompts, 32);
  assert.ok(rows[0].usefulGroups > rows.at(-1).usefulGroups);
  assert.ok(rows[0].zeroSignalProb > rows.at(-1).zeroSignalProb);
  assert.ok(rows.at(-1).grpoRatioToTruth > rows[0].grpoRatioToTruth);
  const sweep = difficultySweep(8);
  assert.ok(sweep[1].zeroSignalProb > 0.6); // p = 0.05
  assert.ok(sweep[4].zeroSignalProb < 0.01); // p = 0.5
});

test('length aggregation: sequence mean dilutes long responses per token', () => {
  const rows = lengthWeights({ lengths: [100, 1000], advantages: [0.5, -0.5] });
  close(Math.abs(rows[0].sequenceMean.perToken), 10 * Math.abs(rows[1].sequenceMean.perToken), 1e-15);
  close(rows[0].sequenceMean.sequenceTotal, -rows[1].sequenceMean.sequenceTotal, 1e-15);
  close(Math.abs(rows[0].tokenMean.perToken), Math.abs(rows[1].tokenMean.perToken), 1e-15);
  close(Math.abs(rows[0].constantBudget.perToken), Math.abs(rows[1].constantBudget.perToken), 1e-15);
  assert.ok(Math.abs(rows[1].tokenMean.sequenceTotal) > Math.abs(rows[0].tokenMean.sequenceTotal) * 9);
});

test('KL estimators: k1/k3 unbiased, k2 biased, k3 never negative, k1 often', () => {
  const stats = klEstimatorStats({ p: 0.8, q: 0.5 });
  close(stats.estimators.k1.mean, stats.trueKl, 1e-12);
  close(stats.estimators.k3.mean, stats.trueKl, 1e-12);
  assert.ok(stats.estimators.k2.bias < -0.015);
  assert.equal(stats.estimators.k3.negativeShare, 0);
  close(stats.estimators.k1.negativeShare, 0.2, 1e-12);
  assert.ok(stats.estimators.k3.sd < stats.estimators.k1.sd);
  const concentrated = klEstimatorStats({ p: 0.95, q: 0.5 });
  assert.ok(concentrated.estimators.k3.sd > concentrated.estimators.k1.sd);
  close(klEstimatorStats({ p: 0.5, q: 0.5 }).trueKl, 0, 1e-15);
});

test('sequence ratio leaves the clip band while token ratio stays in', () => {
  const seq = sequenceRatio({ perTokenLogRatio: 0.01, length: 512 });
  assert.equal(seq.tokenInBand, true);
  assert.equal(seq.sequenceInBand, false);
  assert.equal(seq.maxLengthInBand, 18);
  assert.equal(clippedSurrogate(1.5, 2, 0.2).objective, 2.4);
  assert.equal(clippedSurrogate(0.5, 2, 0.2).objective, 1);
});

test('seeded paired training: half-rate grpo lands near loo, full rate ahead on scale', () => {
  const training = trainPrompts({ groupSize: 8 });
  assert.ok(training.runs.grpo.finalMeanP > training.runs.loo.finalMeanP + 0.15);
  assert.ok(Math.abs(training.runs.grpoHalf.finalMeanP - training.runs.loo.finalMeanP) < 0.05);
  assert.ok(training.runs.loo.finalMeanP > training.runs.mean.finalMeanP);
  assert.ok(training.runs.grpo.hard.final > training.runs.loo.hard.final);
  for (const run of Object.values(training.runs)) {
    assert.ok(run.zeroGroupShare > 0.2 && run.zeroGroupShare < 0.45);
  }
  // Deterministic replay.
  assert.deepEqual(trainPrompts({ groupSize: 8 }).runs, training.runs);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = yaml['grpo-reasoning'];
  const controls = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planGroup({
    groupSize: controls.group,
    p: controls.p,
    estimator: controls.estimator,
    seed: entry.sim.seed,
    rows: entry.sim.rows,
  });
  assert.equal(plan.cells.length, controls.group * entry.sim.rows);
  // At shipped difficulty most groups teach, but a large minority do not,
  // and GRPO's expected gradient is more than double the truth.
  assert.ok(plan.zeroSignalProb > 0.2 && plan.zeroSignalProb < 0.35, `${plan.zeroSignalProb}`);
  assert.ok(plan.ratioToTruth > 2, `${plan.ratioToTruth}`);
  const loo = planGroup({
    groupSize: controls.group, p: controls.p, estimator: 'loo',
    seed: entry.sim.seed, rows: entry.sim.rows,
  });
  close(loo.ratioToTruth, 1, 1e-12);
  const maxGrpo = Math.max(...plan.cells.map((c) => Math.abs(c.advantage)));
  const maxLoo = Math.max(...loo.cells.map((c) => Math.abs(c.advantage)));
  assert.ok(maxGrpo > maxLoo, `${maxGrpo} vs ${maxLoo}`);
  // Zero-variance rows carry exact zero advantage under every rule.
  for (const cell of plan.cells.filter((c) => c.zeroGroup)) assert.equal(cell.advantage, 0);
});
