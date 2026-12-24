import test from 'node:test';
import assert from 'node:assert/strict';
import { FAULTS, diagnose, runFault, signatureMatrix } from './debuggingModel.js';

const rows = signatureMatrix({ severity: 0.7, trainSize: 800 });
const byId = Object.fromEntries(rows.map((r) => [r.fault, r]));

test('control run is healthy on every probe', () => {
  const r = byId.none;
  assert.ok(Math.abs(r.valAcc - r.prodAcc) < 0.03);
  assert.equal(r.batchAcc, 1);
  assert.ok(Math.abs(r.initialLoss - Math.LN2) < 0.02);
  assert.ok(r.shuffleValAcc <= r.majority + 0.02);
  assert.equal(r.auditAgreement, 1);
  assert.equal(r.replayAgreement, 1);
  assert.ok(r.maxSmd < 0.2);
  assert.equal(diagnose(r).verdict, 'No fault localized');
});

test('identical base rows: faults that only touch production keep validation fixed', () => {
  for (const id of ['shift', 'slice', 'pipeline']) {
    assert.equal(byId[id].valAcc, byId.none.valAcc, id);
    assert.ok(byId[id].prodAcc < byId.none.prodAcc - 0.05, id);
  }
});

test('leakage: validation perfect, production collapses, shuffle probe survives', () => {
  const r = byId.leakage;
  assert.ok(r.valAcc > 0.99);
  assert.ok(r.prodAcc < r.valAcc - 0.25);
  assert.ok(r.shuffleValAcc > 0.95, 'target-derived feature re-derived from shuffled labels');
  assert.ok(r.maxFeatureAuc > 0.99);
  assert.equal(diagnose(r).verdict, 'Leakage or duplicates');
});

test('label noise: audit sees it, replay and distribution stay clean', () => {
  const r = byId['label-noise'];
  assert.ok(r.auditAgreement < 0.85);
  assert.equal(r.replayAgreement, 1);
  assert.ok(r.maxSmd < 0.2);
  assert.ok(r.valAcc < byId.none.valAcc - 0.08);
  assert.equal(diagnose(r).verdict, 'Label noise');
});

test('shift: distribution probe fires, slices and replay stay clean', () => {
  const r = byId.shift;
  assert.ok(r.maxSmd > 1);
  assert.equal(r.replayAgreement, 1);
  assert.ok(Math.abs(r.sliceGap) < 0.12);
  assert.equal(diagnose(r).verdict, 'Distribution shift');
});

test('underfit: train and validation both low, no gap, baseline not beaten', () => {
  const r = byId.underfit;
  assert.ok(r.trainAcc < 0.72 && r.valAcc < 0.72);
  assert.ok(Math.abs(r.trainValGap) < 0.05);
  assert.ok(r.valAcc <= r.simpleValAcc + 0.01);
  assert.equal(diagnose(r).verdict, 'Underfitting / capacity');
});

test('overfit: memorization gap is the signature', () => {
  const r = byId.overfit;
  assert.equal(r.trainAcc, 1);
  assert.ok(r.trainValGap > 0.25);
  assert.ok(r.shuffleValAcc <= r.majority + 0.02);
  assert.equal(diagnose(r).verdict, 'Overfitting');
});

test('slice failure hides in the aggregate', () => {
  const r = byId.slice;
  assert.ok(r.sliceGap > 0.3);
  assert.ok(r.sliceA.acc > 0.72);
  assert.ok(r.sliceB.acc < 0.45);
  assert.ok(r.prodAcc > r.sliceB.acc + 0.15, 'aggregate looks merely mediocre');
  assert.equal(diagnose(r).verdict, 'Slice failure');
});

test('pipeline bug: only replay parity fires', () => {
  const r = byId.pipeline;
  assert.ok(r.replayAgreement < 0.92);
  assert.ok(r.maxSmd < 0.2, 'swapped features keep marginal means plausible');
  assert.equal(r.auditAgreement, 1);
  assert.equal(diagnose(r).verdict, 'Serving pipeline');
});

test('training bug: one-batch probe fails before any data probe matters', () => {
  const r = byId['training-bug'];
  assert.ok(r.batchAcc < 0.5);
  assert.ok(r.valAcc < 0.4, 'worse than chance: the sign is wrong, not the data');
  assert.ok(r.finalLoss > r.initialLoss);
  assert.equal(diagnose(r).verdict, 'Training code');
});

test('same production drop, different diseases', () => {
  const band = ['leakage', 'label-noise', 'overfit', 'slice'].map((id) => byId[id].prodAcc);
  assert.ok(Math.max(...band) - Math.min(...band) < 0.06);
  const verdicts = new Set(['leakage', 'label-noise', 'overfit', 'slice'].map((id) => diagnose(byId[id]).verdict));
  assert.equal(verdicts.size, 4);
});

test('verdicts stay correct across severity and sample size', () => {
  const expected = {
    none: 'No fault localized',
    leakage: 'Leakage or duplicates',
    'label-noise': 'Label noise',
    shift: 'Distribution shift',
    underfit: 'Underfitting / capacity',
    overfit: 'Overfitting',
    slice: 'Slice failure',
    pipeline: 'Serving pipeline',
    'training-bug': 'Training code',
  };
  for (const [severity, trainSize] of [[0.3, 800], [1, 300], [0.7, 2000]]) {
    for (const row of signatureMatrix({ severity, trainSize })) {
      assert.equal(diagnose(row).verdict, expected[row.fault], `${row.fault} sev=${severity} n=${trainSize}`);
    }
  }
});

test('severity zero-ish faults approach the control', () => {
  const mild = runFault({ fault: 'shift', severity: 0.1, trainSize: 800 });
  assert.ok(mild.maxSmd < byId.shift.maxSmd);
  assert.ok(mild.prodAcc > byId.shift.prodAcc);
});

test('every declared fault is measured', () => {
  assert.equal(rows.length, FAULTS.length);
  for (const row of rows) {
    for (const key of ['trainAcc', 'valAcc', 'prodAcc', 'shuffleValAcc', 'replayAgreement']) {
      assert.ok(row[key] >= 0 && row[key] <= 1, `${row.fault}.${key}`);
    }
  }
});
