import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLANTED, buildSurvivalLab, coxFit, generateCohort, hypotheticalOneMinusKm,
  kaplanMeier, naiveEstimates, survivalAt, trueCif, trueSurvival,
} from './survivalAnalysisModel.js';

const lab = buildSurvivalLab();

test('planted truth is exact: hazards 0.10 vs 0.06, HR 0.6, S(12) closed form', () => {
  assert.equal(PLANTED.hazardRatio, 0.6);
  assert.ok(Math.abs(trueSurvival(0.10, 12) - Math.exp(-1.2)) < 1e-12);
  assert.ok(Math.abs(lab.arms[0].truthTau - 0.3012) < 1e-3);
  assert.ok(Math.abs(lab.arms[1].truthTau - 0.4868) < 1e-3);
});

test('KM recovers truth at shipped settings; both naive estimators miss opposite ways', () => {
  for (const arm of lab.arms) {
    assert.ok(Math.abs(arm.kmTau - arm.truthTau) < 0.01, `km ${arm.kmTau} truth ${arm.truthTau}`);
    assert.ok(arm.naive.completeCase < arm.truthTau - 0.05);
    assert.ok(arm.naive.censoredAsAlive > arm.truthTau + 0.09);
    assert.ok(arm.naive.censoredBeforeTau > 80);
  }
});

test('KM on a hand-checkable risk set, censored-at-t still at risk', () => {
  const subjects = [
    { time: 1, event: 1, x: 0, entry: 0 },
    { time: 2, event: 0, x: 0, entry: 0 },
    { time: 2, event: 1, x: 0, entry: 0 },
    { time: 3, event: 1, x: 0, entry: 0 },
  ];
  const steps = kaplanMeier(subjects);
  // t=1: 3/4 survive. t=2: risk set 3 (censored-at-2 included), 1 death -> 1/2.
  assert.equal(survivalAt(steps, 1), 0.75);
  assert.equal(survivalAt(steps, 2), 0.5);
  assert.equal(survivalAt(steps, 3), 0);
  const naive = naiveEstimates(subjects, 3);
  assert.equal(naive.completeCase, 0);
  assert.equal(naive.censoredAsAlive, 0.25);
});

test('censoring sweep: KM unbiased at every rate, complete-case bias grows', () => {
  const [none, shipped, heavy] = lab.censoring;
  for (const row of lab.censoring) {
    assert.ok(Math.abs(row.km - row.truth) < 0.01, `km ${row.km} at rate ${row.censorRate}`);
  }
  assert.ok(Math.abs(none.completeCase - none.truth) < 0.01);
  assert.ok(shipped.completeCase < shipped.truth - 0.06);
  assert.ok(heavy.completeCase < heavy.truth - 0.2);
  assert.ok(heavy.censoredAsAlive > heavy.truth + 0.2);
  assert.ok(heavy.censoredShare > 0.6);
});

test('Cox partial likelihood recovers planted HR 0.6 with CI covering it', () => {
  assert.ok(Math.abs(lab.cox.hazardRatio - 0.6) < 0.03, `hr ${lab.cox.hazardRatio}`);
  assert.ok(lab.cox.ciLow < 0.6 && lab.cox.ciHigh > 0.6);
  assert.ok(lab.cox.events > 350);
  // No censoring, same seed family: still recovers.
  const clean = coxFit(generateCohort({ censorRate: 0, seed: 3 }));
  assert.ok(Math.abs(clean.hazardRatio - 0.6) < 0.12);
});

test('crossing hazards: period HRs straddle 1, single Cox HR hides both', () => {
  const { crossing } = lab;
  assert.ok(crossing.early.hazardRatio > 4, `early ${crossing.early.hazardRatio}`);
  assert.ok(crossing.late.hazardRatio < 0.25, `late ${crossing.late.hazardRatio}`);
  assert.ok(crossing.overall.hazardRatio > 1.3 && crossing.overall.hazardRatio < 1.8);
  // Exact period HRs are 5 and 1/6; survival curves cross at 9.33 months.
  assert.ok(Math.abs(crossing.crossAt - 28 / 3) < 1e-9);
  assert.ok(crossing.survivalA[0] < crossing.survivalB[0]);
  assert.ok(crossing.survivalA[1] > crossing.survivalB[1]);
});

test('competing risks: Aalen-Johansen hits true CIF, 1-KM overstates by ~0.27', () => {
  const { competing } = lab;
  assert.ok(Math.abs(trueCif(12) - 0.3637) < 1e-3);
  assert.ok(Math.abs(hypotheticalOneMinusKm(12) - 0.6171) < 1e-3);
  assert.ok(Math.abs(competing.cifTau - competing.truthCifTau) < 0.02);
  assert.ok(competing.oneMinusKmTau > competing.cifTau + 0.22);
  // CIFs plus overall survival exhaust probability.
  const last = competing.ajSteps[competing.ajSteps.length - 1];
  assert.ok(Math.abs(last.cif1 + last.cif2 + last.survival - 1) < 1e-9);
});

test('immortal time: naive HR ~0.57 for a null treatment, landmark covers 1', () => {
  const { immortal } = lab;
  assert.equal(immortal.treatedDeathsBeforeStart, 0);
  assert.ok(immortal.controlDeathsBeforeStart > 250);
  assert.equal(immortal.naiveSurvivalAtStart.treated, 1);
  assert.ok(immortal.naive.hazardRatio < 0.65, `naive ${immortal.naive.hazardRatio}`);
  assert.ok(immortal.naive.ciHigh < 1);
  assert.ok(immortal.landmark.ciLow < 1 && immortal.landmark.ciHigh > 1);
});
