import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attentionPairs, binaryEntropyBits, birthdayApprox, birthdayExact,
  birthdayFacts, birthdayThreshold, buildCombinatoricsLab, combinations,
  countingFacts, derangementProbability, derangements, distinctAssignments,
  entropyApproxFacts, factorial, hypothesisCounting, latticePaths,
  logFactorial, pascalRow, permutations, pigeonhole, starsAndBars,
  stirlingFacts, subsets, unionThree,
} from './combinatoricsModel.js';

test('shipped counts are exact and order costs exactly k!', () => {
  const s = countingFacts();
  assert.equal(s.ordered, 27907200n); // P(20, 6)
  assert.equal(s.unordered, 38760n); // C(20, 6)
  assert.equal(s.orderFactor, 720n);
  assert.equal(s.ordered, s.unordered * s.orderFactor);
  assert.equal(s.subsets, 1048576n); // 2^20
  assert.equal(s.pascalSum, s.subsets);
  assert.equal(combinations(52, 5), 2598960n); // poker hands
  assert.equal(permutations(52, 5), 311875200n);
});

test('identities: symmetry, Pascal recurrence, lattice paths, row sum', () => {
  for (const [n, k] of [[20, 6], [30, 7], [100, 50], [10, 0], [10, 10]]) {
    assert.equal(combinations(n, k), combinations(n, n - k));
    if (k > 0 && k < n) {
      assert.equal(combinations(n, k), combinations(n - 1, k - 1) + combinations(n - 1, k));
    }
    assert.equal(permutations(n, k), combinations(n, k) * factorial(k));
  }
  assert.equal(latticePaths(14, 6), combinations(20, 6));
  assert.equal(pascalRow(20).reduce((a, b) => a + b, 0n), subsets(20));
  assert.equal(factorial(0), 1n);
  assert.equal(combinations(5, 0), 1n);
});

test('stars and bars vs distinct balls: indistinguishability priced', () => {
  assert.equal(starsAndBars(10, 4), 286n); // C(13, 3)
  assert.equal(distinctAssignments(10, 4), 1048576n); // 4^10
  assert.ok(Number(distinctAssignments(10, 4)) / Number(starsAndBars(10, 4)) > 3666);
  assert.equal(starsAndBars(0, 4), 1n);
  assert.equal(starsAndBars(5, 1), 1n);
});

test('inclusion-exclusion: derangements and three-set union', () => {
  assert.equal(derangements(10), 1334961n);
  assert.equal(derangements(0), 1n);
  assert.equal(derangements(1), 0n);
  assert.equal(derangements(4), 9n);
  const p = derangementProbability(10);
  assert.ok(Math.abs(p - 0.3678794643) < 1e-9, `p ${p}`);
  assert.ok(Math.abs(p - 1 / Math.E) < 3e-8, 'within 3e-8 of 1/e by n = 10');
  assert.equal(unionThree(40, 35, 30, 15, 12, 10, 5), 73);
  assert.throws(() => unionThree(10, 10, 10, 11, 0, 0, 0), RangeError);
  assert.throws(() => unionThree(10, 10, 10, 5, 5, 5, 6), RangeError);
});

test('pigeonhole guarantees and thresholds', () => {
  const facts = pigeonhole(366, 365);
  assert.equal(facts.guaranteedMaxLoad, 2);
  assert.equal(facts.collisionForced, true);
  assert.equal(pigeonhole(365, 365).collisionForced, false);
  assert.equal(facts.itemsForLoad(3), 731);
  assert.equal(pigeonhole(0, 5).guaranteedMaxLoad, 0);
  assert.throws(() => facts.itemsForLoad(0), RangeError);
});

test('birthday exact product vs approximation, error measured', () => {
  assert.ok(Math.abs(birthdayExact(23) - 0.5072972343) < 1e-9);
  assert.ok(Math.abs(birthdayExact(22) - 0.4756953077) < 1e-9);
  assert.ok(Math.abs(birthdayExact(50) - 0.9703735796) < 1e-9);
  assert.equal(birthdayExact(366), 1); // pigeonhole, exact
  assert.equal(birthdayExact(1), 0);
  const f23 = birthdayFacts(23);
  assert.equal(f23.pairs, 253);
  assert.ok(Math.abs(f23.approx - 0.5000017522) < 1e-9);
  assert.ok(f23.approxError < -0.007 && f23.approxError > -0.008,
    `approx underestimates by ${-f23.approxError}`);
  assert.ok(birthdayApprox(50) < birthdayExact(50));
  assert.equal(birthdayThreshold(365, 0.5), 23);
  assert.equal(birthdayThreshold(365, 0.99), 57);
});

test('Stirling error shrinks like 1/(12n) and always underestimates', () => {
  for (const [n, rel] of [[10, -0.008296], [20, -0.004158], [100, -0.000833]]) {
    const f = stirlingFacts(n);
    assert.ok(Math.abs(f.relativeError - rel) < 1e-5, `n=${n} rel ${f.relativeError}`);
    assert.ok(f.ratio < 1);
    assert.ok(Math.abs(f.exactLog - logFactorial(n)) < 1e-9);
  }
  assert.ok(Math.abs(stirlingFacts(20).ratio - 0.995842) < 1e-5);
});

test('entropy approximation overcounts by the sqrt term, refinement repairs', () => {
  const f = entropyApproxFacts(100, 50);
  assert.ok(Math.abs(f.exactLog2 - 96.3487) < 1e-3);
  assert.equal(f.entropyLog2, 100);
  assert.ok(Math.abs(f.entropyRatio - 12.5645) < 1e-3, `ratio ${f.entropyRatio}`);
  assert.ok(Math.abs(f.refinedRatio - 1.0025) < 1e-3);
  const g = entropyApproxFacts(1000, 100);
  assert.ok(Math.abs(g.entropyRatio - 23.8) < 0.01);
  assert.ok(Math.abs(g.refinedRatio - 1.00084) < 1e-4);
  assert.equal(binaryEntropyBits(0.5), 1);
  assert.equal(binaryEntropyBits(0), 0);
  assert.throws(() => entropyApproxFacts(100, 0), RangeError);
  assert.throws(() => entropyApproxFacts(100, 100), RangeError);
});

test('hypothesis counting: exponential class, linear sample price', () => {
  const h = hypothesisCounting(20);
  assert.equal(h.labelings, 1048576n);
  assert.equal(h.singleN, 1060);
  assert.equal(h.uniformN, 3833);
  assert.ok(Math.abs(h.pricePerFeature - 138.63) < 0.01);
  assert.equal(hypothesisCounting(100).uniformN, 14923);
  assert.equal(hypothesisCounting(0).uniformN, h.singleN);
  assert.equal(attentionPairs(1024), 1048576);
});

test('invalid inputs throw RangeError, nothing silently clamps', () => {
  assert.throws(() => combinations(5, 6), RangeError);
  assert.throws(() => permutations(5, -1), RangeError);
  assert.throws(() => combinations(5.5, 2), RangeError);
  assert.throws(() => combinations(1001, 2), RangeError);
  assert.throws(() => starsAndBars(10, 0), RangeError);
  assert.throws(() => birthdayExact(23, 0), RangeError);
  assert.throws(() => birthdayThreshold(365, 1), RangeError);
  assert.throws(() => stirlingFacts(0), RangeError);
  assert.throws(() => hypothesisCounting(20, 0), RangeError);
  assert.throws(() => hypothesisCounting(20, 0.05, 1), RangeError);
  assert.throws(() => binaryEntropyBits(1.5), RangeError);
  assert.throws(() => countingFacts({ n: 5, k: 9 }), RangeError);
});

test('lab aggregate carries the shipped headline numbers', () => {
  const lab = buildCombinatoricsLab();
  assert.equal(lab.threshold365, 23);
  assert.equal(lab.shipped.attention1024, 1048576);
  assert.ok(Math.abs(lab.derangement10 - 0.3678794643) < 1e-9);
});
