import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bloomIndices,
  deletionExperiment,
  falsePositiveApproximation,
  insertIntoBits,
  queryBits,
  adversarialSearch,
  cacheAudit,
  countingOverflow,
  optimalHashCount,
  saturationAtLoad,
  setOperationAudit,
} from './bloomFilterModel.js';

test('Bloom indices are deterministic', () => {
  assert.deepEqual(bloomIndices('Cat', 8), bloomIndices('Cat', 8));
});

test('inserted items always query as possibly present before deletion', () => {
  let bits = Array(8).fill(0);
  bits = insertIntoBits(bits, 'Cat');
  assert.equal(queryBits(bits, 'Cat'), true);
});

test('naive deletion can create a false negative for another inserted item', () => {
  const result = deletionExperiment();
  assert.equal(result.protectedPresentBefore, true);
  assert.equal(result.protectedPresentAfterNaiveDelete, false);
});

test('the default deletion failure is caused by a shared bit', () => {
  const result = deletionExperiment();
  assert.ok(result.deletedIndices.some((index) => result.protectedIndices.includes(index)));
});

test('counting Bloom deletion preserves the other inserted item', () => {
  const result = deletionExperiment();
  assert.equal(result.protectedPresentAfterCountingDelete, true);
});

test('counting filter keeps shared counters above zero after one item is deleted', () => {
  const result = deletionExperiment();
  const shared = result.deletedIndices.find((index) => result.protectedIndices.includes(index));
  assert.ok(result.beforeCounts[shared] >= 2);
  assert.ok(result.afterCountingDelete[shared] >= 1);
});

test('false-positive approximation matches the standard formula', () => {
  const actual = falsePositiveApproximation({ bits: 100, items: 10, hashes: 3 });
  const expected = (1 - Math.exp(-0.3)) ** 3;
  assert.ok(Math.abs(actual - expected) < 1e-12);
});

test('invalid Bloom inputs fail explicitly', () => {
  assert.throws(() => bloomIndices('', 8), TypeError);
  assert.throws(() => bloomIndices('Cat', 0), RangeError);
  assert.throws(() => falsePositiveApproximation({ bits: 0, items: 10, hashes: 3 }), RangeError);
});

test('optimal k at 10 bits per item is 7 and beats both extremes', () => {
  const opt = optimalHashCount(10000, 1000);
  assert.equal(opt.k, 7);
  assert.ok(Math.abs(opt.rate - 0.00819) < 0.0001);
  assert.ok(falsePositiveApproximation({ bits: 10000, items: 1000, hashes: 1 }) > 0.09);
  assert.ok(falsePositiveApproximation({ bits: 10000, items: 1000, hashes: 15 }) > 0.02);
});

test('doubling load multiplies false positives far beyond doubling', () => {
  assert.ok(Math.abs(saturationAtLoad({ loadMultiple: 2 }).rate - 0.1378) < 0.001);
  assert.ok(saturationAtLoad({ loadMultiple: 4 }).rate > 0.64);
  assert.ok(saturationAtLoad({ loadMultiple: 10 }).rate > 0.99);
});

test('capped counting filter can false-negative after duplicate inserts', () => {
  const result = countingOverflow();
  assert.equal(result.remaining, 5);
  assert.equal(result.stored, 0);
  assert.equal(result.falseNegative, true);
});

test('AND of filters admits members of only one set at the single-filter rate', () => {
  const result = setOperationAudit();
  assert.equal(result.unionFill, 0.75);
  assert.ok(Math.abs(result.memberOfOneOnlyRate - 0.0078125) < 1e-12);
  assert.ok(result.randomIntersectionRate < result.memberOfOneOnlyRate / 100);
});

test('seeded adversarial search finds a false positive near the geometric expectation', () => {
  const result = adversarialSearch();
  assert.ok(result.trials >= 1 && result.trials < 1000);
  assert.ok(Math.abs(result.expectedTrials - 122) < 2);
  assert.deepEqual(adversarialSearch(), result);
});

test('blocked layout touches one line but raises the false-positive rate', () => {
  const result = cacheAudit();
  assert.ok(result.distinctLines > 6.9);
  assert.ok(result.expectedNegativeProbes > 1.9 && result.expectedNegativeProbes < 2.1);
  assert.ok(result.blockedRate > result.standardRate);
});
