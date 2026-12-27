import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHypothesisLab,
  inverseNormalCdf,
  multipleComparisons,
  normalCdf,
  nullPValueDistribution,
  optionalStopping,
  powerForEffect,
  requiredSampleSize,
  twoSidedPValue,
  winnersCurse,
} from './hypothesisModel.js';

const base = { observedEffect: 4, designEffect: 5, noiseSd: 18, sampleSize: 180, alpha: 5, meaningfulThreshold: 5 };

test('inverse normal is continuous and accurate around common confidence levels', () => {
  assert.ok(Math.abs(inverseNormalCdf(0.975) - 1.95996) < 0.001);
  assert.notEqual(inverseNormalCdf(0.975), inverseNormalCdf(0.98));
  assert.ok(Math.abs(normalCdf(inverseNormalCdf(0.93)) - 0.93) < 1e-4);
});

test('two-sided p-value matches the standard normal definition', () => {
  assert.ok(Math.abs(twoSidedPValue(1.95996) - 0.05) < 0.001);
  assert.equal(twoSidedPValue(0), 1);
});

test('significance and the confidence interval agree', () => {
  const lab = buildHypothesisLab({ ...base, observedEffect: 6 });
  const excludesZero = lab.metrics.confidenceInterval[0] > 0 || lab.metrics.confidenceInterval[1] < 0;
  assert.equal(lab.metrics.statisticallySignificant, excludesZero);
});

test('design power is based on the declared design effect, not the observed estimate', () => {
  const a = buildHypothesisLab({ ...base, observedEffect: 1 });
  const b = buildHypothesisLab({ ...base, observedEffect: 12 });
  assert.equal(a.metrics.designPower, b.metrics.designPower);
  assert.notEqual(a.metrics.pValue, b.metrics.pValue);
});

test('power increases with sample size and effect magnitude', () => {
  const small = powerForEffect({ effect: 3, standardError: 2, alpha: 5 });
  const largeEffect = powerForEffect({ effect: 6, standardError: 2, alpha: 5 });
  const lowerSe = powerForEffect({ effect: 3, standardError: 1, alpha: 5 });
  assert.ok(largeEffect > small);
  assert.ok(lowerSe > small);
});

test('practical significance remains separate from statistical significance', () => {
  const lab = buildHypothesisLab({ ...base, observedEffect: 2, noiseSd: 8, sampleSize: 1200, meaningfulThreshold: 5 });
  assert.equal(lab.metrics.statisticallySignificant, true);
  assert.equal(lab.metrics.practicallyMeaningful, false);
});

test('null p-values are uniform: every decile holds about a tenth', () => {
  const lab = nullPValueDistribution();
  for (const share of lab.decileShares) assert.ok(Math.abs(share - 0.1) < 0.015, `decile ${share}`);
  assert.ok(Math.abs(lab.shareBelowAlpha - 0.05) < 0.01);
});

test('multiplicity: twenty null tests usually produce a false discovery', () => {
  const lab = multipleComparisons({ tests: 20 });
  assert.ok(Math.abs(lab.familyWiseError - 0.642) < 0.001);
  assert.equal(lab.expectedFalsePositives, 1);
  assert.equal(lab.bonferroniAlpha, 0.0025);
  assert.ok(lab.sidakAlpha > lab.bonferroniAlpha);
  assert.ok(multipleComparisons({ tests: 100 }).familyWiseError > 0.99);
});

test('peeking inflates the false-positive rate far beyond alpha', () => {
  const one = optionalStopping({ looks: 1 });
  const ten = optionalStopping({ looks: 10 });
  const fifty = optionalStopping({ looks: 50 });
  assert.ok(Math.abs(one.everSignificantShare - 0.05) < 0.01);
  assert.ok(ten.everSignificantShare > 0.15);
  assert.ok(fifty.everSignificantShare > ten.everSignificantShare);
});

test("winner's curse: low power inflates significant estimates", () => {
  const low = winnersCurse({ trueEffectSe: 1 });
  assert.ok(Math.abs(low.power - 0.17) < 0.01);
  assert.ok(Math.abs(low.expectedAbsGivenSignificant - 2.49) < 0.02);
  assert.ok(low.exaggeration > 2.4);
  const designed = winnersCurse({ trueEffectSe: 2.8 });
  assert.ok(Math.abs(designed.power - 0.8) < 0.01);
  assert.ok(designed.exaggeration < 1.15);
  assert.ok(winnersCurse({ trueEffectSe: 0.5 }).signErrorShare > 0.08);
});

test('halving the effect worth detecting quadruples the required sample', () => {
  const full = requiredSampleSize({ effect: 5, noiseSd: 18 });
  const half = requiredSampleSize({ effect: 2.5, noiseSd: 18 });
  assert.equal(full, 102);
  assert.ok(Math.abs(half / full - 4) < 0.05);
});
