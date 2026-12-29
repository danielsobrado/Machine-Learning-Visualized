import test from 'node:test';
import assert from 'node:assert/strict';

import {
  accuracyStandardError,
  effectiveRows,
  embargoRows,
  expectedSelectedScore,
  giantGroupDeviation,
  randomSplitClassCount,
  refitGain,
  requiredTestRows,
  shiftReweighting,
} from './splitAuditModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !~= ${b}`);

test('proportions are not precision: 10% of 1,000 is ±9.8 points, 1% of 100,000 is ±3.1', () => {
  close(accuracyStandardError({ testRows: 100 }), 0.05);
  close(1.96 * accuracyStandardError({ testRows: 100 }), 0.098);
  close(accuracyStandardError({ testRows: 1000 }), 0.0158113883, 1e-9);
  assert.equal(requiredTestRows({ halfWidth: 0.01 }), 9604);
  // Halving the interval quadruples the rows.
  assert.equal(requiredTestRows({ halfWidth: 0.02 }), 2401);
});

test('random split of a rare class: hypergeometric spread, stratification fixes only the label', () => {
  const rare = randomSplitClassCount({ population: 1000, positives: 50, testRows: 100 });
  close(rare.mean, 5);
  close(rare.variance, 4.2792792793, 1e-9);
  close(rare.sd, 2.0686, 1e-3);
  close(rare.probabilityZero, 0.0044758, 1e-6);
  // Drawing the whole population leaves no variance at all.
  const all = randomSplitClassCount({ population: 100, positives: 30, testRows: 100 });
  close(all.variance, 0);
  close(all.probabilityZero, 0);
});

test('correlated rows shrink effective n and inflate the standard error', () => {
  const grouped = effectiveRows({ rows: 1000, rowsPerEntity: 10, correlation: 0.5 });
  close(grouped.designEffect, 5.5);
  close(grouped.effective, 1000 / 5.5);
  close(grouped.seInflation, Math.sqrt(5.5));
  close(effectiveRows({ rows: 1000, rowsPerEntity: 10, correlation: 0 }).effective, 1000);
});

test('a giant group makes the target test share unreachable whole', () => {
  close(giantGroupDeviation({ groupShare: 0.4, testShare: 0.2 }), 0.2);
  close(giantGroupDeviation({ groupShare: 0.1, testShare: 0.2 }), 0);
});

test('label horizon leaks across a time boundary until embargoed', () => {
  assert.deepEqual(embargoRows({ trainDays: 80, horizonDays: 7 }), { leaking: 7, usable: 73 });
  assert.deepEqual(embargoRows({ trainDays: 5, horizonDays: 7 }), { leaking: 5, usable: 0 });
});

test('refit on train+val gains along the curve; validation estimated the smaller model', () => {
  const refit = refitGain({ trainRows: 600, validationRows: 200 });
  close(refit.trainOnly, 0.1);
  close(refit.refit, 0.095);
  close(refit.gain, 0.005);
});

test('test reuse priced exactly: best of 20 equal candidates on 80 rows reads 83.7%', () => {
  close(expectedSelectedScore({ candidates: 1, testRows: 80, trueAccuracy: 0.75 }), 0.75, 1e-9);
  close(expectedSelectedScore({ candidates: 4, testRows: 80, trueAccuracy: 0.75 }), 0.7991158, 1e-6);
  close(expectedSelectedScore({ candidates: 20, testRows: 80, trueAccuracy: 0.75 }), 0.8370374, 1e-6);
  // A bigger test shrinks, but does not erase, the winner's optimism.
  const big = expectedSelectedScore({ candidates: 20, testRows: 800, trueAccuracy: 0.75 });
  assert.ok(big > 0.75 && big < 0.78);
});

test('shift: test mix flatters, reweighting fixes the mean and costs effective rows', () => {
  const shift = shiftReweighting({
    testShareA: 0.9, deployShareA: 0.5, accuracyA: 0.9, accuracyB: 0.6, testRows: 100,
  });
  close(shift.testAccuracy, 0.87);
  close(shift.deployAccuracy, 0.75);
  close(shift.effectiveRows, 36);
  assert.throws(
    () => shiftReweighting({ testShareA: 1, deployShareA: 0.5, accuracyA: 0.9, accuracyB: 0.6, testRows: 100 }),
    RangeError,
  );
});

test('invalid audit inputs fail loudly', () => {
  assert.throws(() => accuracyStandardError({ testRows: 0 }), RangeError);
  assert.throws(() => randomSplitClassCount({ population: 10, positives: 11, testRows: 5 }), RangeError);
  assert.throws(() => expectedSelectedScore({ candidates: 0, testRows: 80, trueAccuracy: 0.75 }), RangeError);
});
