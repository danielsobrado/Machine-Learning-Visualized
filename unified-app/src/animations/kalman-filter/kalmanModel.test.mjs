import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRUE_Q, TRUE_R, buildKalmanLab, evaluate, misspecificationSweep,
  outlierExperiment, predict, processNoiseFactor, simulateTrack,
  steadyState, update,
} from './kalmanModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('predict and update are the exact recursions', () => {
  const predicted = predict([1, 2], [[1, 0.2], [0.2, 0.5]], 0.3);
  assert.ok(close(predicted.mean[0], 3) && close(predicted.mean[1], 2));
  // P00' = 1 + 2*0.2 + 0.5 + 0.3/3; P01' = 0.2 + 0.5 + 0.3/2; P11' = 0.5 + 0.3
  assert.ok(close(predicted.cov[0][0], 2.0));
  assert.ok(close(predicted.cov[0][1], 0.85));
  assert.ok(close(predicted.cov[1][1], 0.8));

  const step = update([3, 2], predicted.cov, 5, 2);
  // S = 2 + 2 = 4, innovation 2, gain [0.5, 0.2125]
  assert.ok(close(step.innovation, 2) && close(step.innovationVariance, 4));
  assert.ok(close(step.gain[0], 0.5) && close(step.gain[1], 0.2125));
  assert.ok(close(step.mean[0], 4) && close(step.mean[1], 2.425));
  assert.ok(close(step.cov[0][0], 1));
  assert.ok(close(step.standardizedInnovation, 1));
});

test('process noise factor reproduces Q', () => {
  const q = 0.05;
  const f = processNoiseFactor(q);
  assert.ok(close(f[0][0] ** 2, q / 3));
  assert.ok(close(f[0][0] * f[1][0], q / 2));
  assert.ok(close(f[1][0] ** 2 + f[1][1] ** 2, q));
});

test('steady-state gain at shipped truth, and gain depends only on q/R', () => {
  const steady = steadyState(TRUE_Q, TRUE_R);
  assert.ok(steady.converged);
  assert.ok(close(steady.gain[0], 0.4876, 1e-3), `gain ${steady.gain}`);
  assert.ok(close(steady.gain[1], 0.1601, 1e-3));
  assert.ok(close(steady.positionSd, 0.698, 1e-3));
  // Scaling q and R together: same gain, covariance scales with the factor.
  const scaled = steadyState(TRUE_Q * 10, TRUE_R * 10);
  assert.ok(close(scaled.gain[0], steady.gain[0], 1e-6));
  assert.ok(close(scaled.positionSd, steady.positionSd * Math.sqrt(10), 1e-6));
  // Gain near 1 is not good tracking: it is trusting the raw observation.
  assert.ok(steadyState(TRUE_Q * 100, TRUE_R).gain[0] > 0.85);
});

test('correctly specified filter: nominal coverage, white innovations, beats observations', () => {
  const optimal = evaluate({ reps: 300, seed: 7 });
  assert.ok(optimal.rmseFilter < 0.75 && optimal.rmseFilter > 0.65, `rmse ${optimal.rmseFilter}`);
  assert.ok(optimal.rmseObs > 0.95 && optimal.rmseObs < 1.05);
  assert.ok(Math.abs(optimal.coverageFilter - 0.95) < 0.02, `coverage ${optimal.coverageFilter}`);
  assert.ok(Math.abs(optimal.innovationAutocorr) < 0.05, `autocorr ${optimal.innovationAutocorr}`);
  // The smoother uses future data and wins by a wide margin, at nominal coverage.
  assert.ok(optimal.rmseSmoother < 0.65 * optimal.rmseFilter, `smoother ${optimal.rmseSmoother}`);
  assert.ok(Math.abs(optimal.coverageSmoother - 0.95) < 0.02);
});

test('misspecification moves RMSE, coverage and innovation colour in priced directions', () => {
  const { qSweep, rSweep, bothScaled } = misspecificationSweep({ reps: 200, seed: 7 });
  const at = (sweep, ratio) => sweep.find((r) => r.ratio === ratio);
  // Assumed q 100x too small: filter lags, band lies, innovations persist.
  assert.ok(at(qSweep, 0.01).rmseFilter > 1.8);
  assert.ok(at(qSweep, 0.01).coverageFilter < 0.45);
  assert.ok(at(qSweep, 0.01).innovationAutocorr > 0.6);
  // Assumed q 100x too large: gain chases noise, innovations alternate.
  assert.ok(at(qSweep, 100).innovationAutocorr < -0.4);
  assert.ok(at(qSweep, 100).rmseFilter > at(qSweep, 1).rmseFilter);
  // Assumed R 100x too small: same estimates as q 100x too large, band collapses.
  assert.ok(close(at(rSweep, 0.01).rmseFilter, at(qSweep, 100).rmseFilter, 1e-3));
  assert.ok(at(rSweep, 0.01).coverageFilter < 0.25);
  // Assumed R 10x too large: lazy gain, band covers everything, still wrong RMSE.
  assert.ok(at(rSweep, 10).coverageFilter > 0.99);
  assert.ok(at(rSweep, 10).rmseFilter > at(rSweep, 1).rmseFilter);
  // Both scaled: same steady gain, so RMSE and whiteness match to three
  // decimals after burn-in (the unscaled prior only perturbs the transient),
  // while coverage is destroyed either way.
  for (const row of bothScaled) {
    assert.ok(close(row.rmseFilter, at(qSweep, 1).rmseFilter, 1e-3));
    assert.ok(close(row.innovationAutocorr, at(qSweep, 1).innovationAutocorr, 1e-3));
  }
  assert.ok(at(bothScaled, 0.1).coverageFilter < 0.55);
  assert.ok(at(bothScaled, 10).coverageFilter > 0.99);
});

test('missing observations: estimate coasts, stated sd grows, coverage survives', () => {
  const track = simulateTrack({ seed: 7, gapLength: 8 });
  assert.equal(track.observations[25], null);
  assert.equal(track.gains[25], null);
  assert.ok(track.filteredSd[32] > 3 * track.filteredSd[24],
    `sd ${track.filteredSd[24]} -> ${track.filteredSd[32]}`);
  const gap = evaluate({ reps: 300, seed: 7, gapLength: 8 });
  assert.ok(gap.gap.rmseFilter > 2.4, `gap rmse ${gap.gap.rmseFilter}`);
  assert.ok(Math.abs(gap.gap.coverageFilter - 0.95) < 0.03, `gap coverage ${gap.gap.coverageFilter}`);
  // The smoother bridges the gap with future observations.
  assert.ok(gap.gap.rmseSmoother < 0.4 * gap.gap.rmseFilter);
});

test('one outlier: pulled in by the gain, recovered in steps, gating can lock out', () => {
  const outlier = outlierExperiment({ reps: 300, seed: 7, outlierSigma: 6 });
  assert.ok(outlier.meanPull > 2.6 && outlier.meanPull < 3.2, `pull ${outlier.meanPull}`);
  assert.ok(outlier.meanRecoverySteps >= 3 && outlier.meanRecoverySteps <= 6);
  assert.ok(outlier.rmseUngated > 0.82 && outlier.rmseUngated < 0.95);
  // A 3-sigma gate rejects the outlier most of the time yet loses badly on
  // mean RMSE: in a few percent of tracks the outlier slips through,
  // corrupts velocity, and the gate then rejects the truth (lockout).
  assert.ok(outlier.gatedRejectionRate > 0.8);
  assert.ok(outlier.lockoutRate > 0.01, `lockout ${outlier.lockoutRate}`);
  assert.ok(outlier.rmseGated > 1.5 * outlier.rmseUngated, `gated ${outlier.rmseGated}`);
  // A wider 4-sigma gate keeps most of the benefit without the tail.
  assert.ok(outlier.rmseWideGate < outlier.rmseUngated);
});

test('shipped defaults: assumed q 10x too small is the visible failure', () => {
  const lab = buildKalmanLab();
  assert.ok(close(lab.qAssumed, TRUE_Q / 10));
  assert.ok(lab.current.rmseFilter > 1.25 * lab.optimal.rmseFilter);
  assert.ok(lab.current.coverageFilter < 0.82, `coverage ${lab.current.coverageFilter}`);
  assert.ok(lab.current.innovationAutocorr > 0.3);
  assert.ok(lab.steadyAssumed.gain[0] < lab.steadyOptimal.gain[0]);
  // Deterministic replay from the seed.
  const again = simulateTrack({ seed: 7, qAssumed: lab.qAssumed, gapLength: 8, outlierSigma: 6 });
  assert.deepEqual(again.filtered, lab.track.filtered);
});
