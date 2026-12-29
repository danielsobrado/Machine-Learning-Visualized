import test from 'node:test';
import assert from 'node:assert/strict';

import {
  earlyStoppingFilter,
  effectiveDegreesOfFreedom,
  interpolationRisk,
  labelNoiseVoteError,
  optimismGap,
  seededDoubleDescent,
  selectionBias,
} from './overfittingAuditModel.js';

function closeTo(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

test('pure-noise risk peaks at the interpolation threshold and descends again', () => {
  const classical = interpolationRisk({ examples: 40, parameters: 20 });
  closeTo(classical.excess, 20 / 19);
  closeTo(classical.train, 0.5);
  const wide = interpolationRisk({ examples: 40, parameters: 80 });
  closeTo(wide.excess, 40 / 39);
  assert.equal(wide.train, 0);
  const wider = interpolationRisk({ examples: 40, parameters: 400 });
  closeTo(wider.excess, 40 / 359);
  assert.ok(wider.total < wide.total);
  // Near p = n the expected risk does not exist; it must stay null.
  for (const p of [39, 40, 41]) {
    const threshold = interpolationRisk({ examples: 40, parameters: p });
    assert.equal(threshold.regime, 'threshold');
    assert.equal(threshold.total, null);
  }
  assert.throws(() => interpolationRisk({ examples: 0, parameters: 5 }), RangeError);
});

test('optimism gap is 2 sigma2 df / n and halves when n doubles', () => {
  closeTo(optimismGap({ degreesOfFreedom: 10, examples: 100, sigma2: 1 }), 0.2);
  closeTo(optimismGap({ degreesOfFreedom: 10, examples: 200, sigma2: 1 }), 0.1);
  closeTo(optimismGap({ degreesOfFreedom: 0, examples: 100 }), 0);
});

test('ridge effective df counts directions, not parameters', () => {
  const singularValues = [10, 3, 1, 0.3, 0.1];
  closeTo(effectiveDegreesOfFreedom(singularValues, 0), 5);
  const df = effectiveDegreesOfFreedom(singularValues, 1);
  assert.ok(df > 2.4 && df < 2.6, `df ${df}`);
  assert.ok(effectiveDegreesOfFreedom(singularValues, 100) < 0.6);
  assert.throws(() => effectiveDegreesOfFreedom([], 1), RangeError);
});

test('label noise: 1-NN memorises, majority vote averages the flips away', () => {
  closeTo(labelNoiseVoteError(1, 0.2), 0.2);
  const eleven = labelNoiseVoteError(11, 0.2);
  assert.ok(eleven > 0.005 && eleven < 0.02, `11-NN error ${eleven}`);
  assert.ok(labelNoiseVoteError(21, 0.2) < eleven);
  closeTo(labelNoiseVoteError(11, 0), 0);
  assert.throws(() => labelNoiseVoteError(10, 0.2), RangeError);
});

test('early stopping fits stiff directions first and caps effective df', () => {
  const early = earlyStoppingFilter([5, 1, 0.2, 0.04], 0.1, 10);
  assert.ok(early.filters[0] > 0.99);
  assert.ok(early.filters[3] < 0.05);
  assert.ok(early.degreesOfFreedom > 1.8 && early.degreesOfFreedom < 1.95);
  const late = earlyStoppingFilter([5, 1, 0.2, 0.04], 0.1, 100);
  assert.ok(late.degreesOfFreedom > early.degreesOfFreedom);
  assert.ok(late.degreesOfFreedom < 4);
  assert.throws(() => earlyStoppingFilter([30], 0.1, 10), RangeError);
});

test('selection on a reused validation set inflates the reported score', () => {
  const single = selectionBias({ models: 1, validationSize: 200, trueAccuracy: 0.8 });
  closeTo(single.bias, 0);
  const hundred = selectionBias({ models: 100, validationSize: 200, trueAccuracy: 0.8 });
  closeTo(hundred.sd, Math.sqrt(0.16 / 200), 1e-12);
  assert.ok(hundred.bias > 0.06 && hundred.bias < 0.08, `bias ${hundred.bias}`);
  assert.ok(hundred.expectedReported > 0.86);
  const biggerValidation = selectionBias({ models: 100, validationSize: 2000, trueAccuracy: 0.8 });
  assert.ok(biggerValidation.bias < hundred.bias / 2.5);
});

test('seeded double descent: peak at p = n, second descent, train error pinned at zero', () => {
  const rows = seededDoubleDescent();
  const byWidth = new Map(rows.map((row) => [row.parameters, row]));
  assert.ok(byWidth.get(40).testRisk > byWidth.get(20).testRisk * 3);
  assert.ok(byWidth.get(400).testRisk < byWidth.get(60).testRisk);
  assert.ok(byWidth.get(400).trainMse < 1e-6);
  assert.ok(byWidth.get(5).trainMse > 0.2);
  // The second descent need not beat the classical side.
  assert.ok(byWidth.get(400).testRisk > byWidth.get(5).testRisk);
  // Ridge tames the peak.
  const ridged = seededDoubleDescent({ lambda: 1 });
  const ridgedPeak = ridged.find((row) => row.parameters === 40);
  assert.ok(ridgedPeak.testRisk < byWidth.get(40).testRisk / 3);
});
