import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASELINE, CLEAN, CORRUPTED, TARGET, ablationLab, buildCircuitsLab,
  copyingAccuracy, forward, patchingLab,
} from './circuitsModel.js';

const near = (actual, expected, tol = 0.02) => assert.ok(
  Math.abs(actual - expected) < tol, `${actual} !~= ${expected}`,
);

test('constructed induction circuit copies B after the repeated A', () => {
  const run = forward(CLEAN);
  assert.equal(run.prediction, TARGET);
  near(run.logitDiff, 1.99);
  // Primary head attends to the B position (whose predecessor was A).
  near(run.heads.primary.attention[4][2], 0.932, 0.005);
  // Previous-token head attends exactly one step back.
  assert.ok(run.heads.prev.attention[2][1] > 0.998);
  assert.ok(run.heads.prev.attention[4][3] > 0.998);
});

test('corrupted prompt (first A replaced by C) breaks copying', () => {
  const run = forward(CORRUPTED);
  assert.equal(run.prediction, BASELINE);
  near(run.logitDiff, -1.04);
});

test('copying accuracy over the seeded suite, by ablation', () => {
  assert.equal(copyingAccuracy().accuracy, 1);
  assert.equal(copyingAccuracy({ ablate: ['primary'] }).accuracy, 1);
  assert.equal(copyingAccuracy({ ablate: ['backup'] }).accuracy, 1);
  assert.equal(copyingAccuracy({ ablate: ['primary', 'backup'] }).accuracy, 0);
  assert.equal(copyingAccuracy({ ablate: ['prev'] }).accuracy, 0);
  // Same seed, same suite: paired comparisons share inputs.
  assert.deepEqual(copyingAccuracy(), copyingAccuracy());
});

test('hydra effect: backup attention and contribution rise when primary is ablated', () => {
  const { rows } = ablationLab();
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  near(byId.clean.backupAttentionToSource, 0.439, 0.005);
  near(byId['no-primary'].backupAttentionToSource, 0.932, 0.005);
  near(byId.clean.backupContribution, 0.30);
  near(byId['no-primary'].backupContribution, 1.97);
  // Single-head ablation understates the primary: its direct contribution is
  // 2.69, but ablating it drops the logit difference by only ~1.02, and
  // accuracy does not move at all. Joint ablation collapses both.
  near(byId.clean.primaryContribution, 2.69);
  near(byId.clean.logitDiff - byId['no-primary'].logitDiff, 1.02);
  assert.equal(byId['no-primary'].accuracy, 1);
  assert.equal(byId['no-both'].accuracy, 0);
  near(byId['no-both'].logitDiff, -1);
});

test('activation patching: necessity and sufficiency measured separately', () => {
  const { rows, clean, corrupted } = patchingLab();
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  near(clean.logitDiff, 1.99);
  near(corrupted.logitDiff, -1.04);
  // Prev-head output at the source position: sufficient (recovery > 1 --
  // the corrupted run still differs elsewhere, diffuse copying of C instead
  // of A lowers the baseline logit) and necessary (recovery below 0).
  near(byId['prev-at-source'].sufficiencyRecovery, 1.07);
  near(byId['prev-at-source'].necessityRecovery, -0.27);
  // Primary output at the final position carries most of the effect.
  near(byId['primary-at-final'].sufficiencyRecovery, 0.93);
  near(byId['primary-at-final'].necessityRecovery, 0.20);
  // Backup output alone is a small share in both directions.
  near(byId['backup-at-final'].sufficiencyRecovery, 0.11);
  near(byId['backup-at-final'].necessityRecovery, 0.89);
  // Control site is identical in both runs: exactly no effect.
  assert.equal(byId['prev-control'].sufficiencyRecovery, 0);
  assert.equal(byId['prev-control'].necessityRecovery, 1);
  // Residual patch after L0 matches the prev-head patch here, because the
  // only differing component at that position is the prev-token slot.
  near(byId['residual-after-l0'].sufficiencyRecovery,
    byId['prev-at-source'].sufficiencyRecovery, 1e-9);
});

test('logit lens: previous-token information is invisible until induction reads it', () => {
  const { lens } = buildCircuitsLab();
  assert.deepEqual(lens.map((l) => l.top), [BASELINE, BASELINE, TARGET, TARGET]);
  near(lens[0].logitDiff, -1);
  near(lens[1].logitDiff, -1); // L0 writes prev-token slot; unembedding ignores it
  near(lens[2].logitDiff, 1.69);
  near(lens[3].logitDiff, 1.99);
});
