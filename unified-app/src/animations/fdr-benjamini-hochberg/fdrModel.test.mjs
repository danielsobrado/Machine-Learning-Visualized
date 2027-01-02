import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adjustedPValues, adaptiveBH, arbitraryDependenceCounterexample,
  benjaminiHochberg, benjaminiYekutieli, bhThreshold, bonferroni,
  buildFdrLab, commonShockFacts, evaluateRejections, fdpVariability,
  generatePlanted, harmonic, holm, perComparisonFacts, plantedHandToy,
  qValues, storeyPi0,
} from './fdrModel.js';

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('hand toy: BH step-up reaches back over ranks above their own line', () => {
  const { pValues, isNull } = plantedHandToy();
  const bh = benjaminiHochberg(pValues, 0.1);
  assert.equal(bh.kStar, 6);
  assert.equal(bh.sorted[3].passesOwn, false, 'rank 4 p = 0.024 above line 0.020');
  assert.equal(bh.sorted[4].passesOwn, false, 'rank 5 p = 0.026 above line 0.025');
  assert.equal(bh.sorted[5].passesOwn, true, 'rank 6 p = 0.029 under line 0.030');
  const score = evaluateRejections(bh.rejectedIndices, isNull);
  assert.deepEqual(
    [score.rejections, score.falseDiscoveries, score.trueDiscoveries],
    [6, 1, 5],
  );
  close(score.fdp, 1 / 6);
  close(score.power, 1);
});

test('hand toy: Bonferroni, Holm and BY exact counts and thresholds', () => {
  const { pValues, isNull } = plantedHandToy();
  const bonf = bonferroni(pValues, 0.1);
  close(bonf.threshold, 0.005);
  assert.equal(bonf.rejections, 2);
  const holmResult = holm(pValues, 0.1);
  assert.equal(holmResult.rejections, 3, 'Holm step-down beats Bonferroni here');
  close(holmResult.sorted[2].threshold, 0.1 / 18);
  const by = benjaminiYekutieli(pValues, 0.1);
  close(by.factor, harmonic(20));
  close(by.factor, 3.597739657143682, 1e-12);
  assert.equal(by.rejections, 2);
  for (const result of [bonf, holmResult, by]) {
    assert.equal(evaluateRejections(result.rejectedIndices, isNull).falseDiscoveries, 0);
  }
});

test('bhThreshold adapts to rank and validates', () => {
  close(bhThreshold(1, 20, 0.1), 0.005, 1e-15);
  close(bhThreshold(6, 20, 0.1), 0.03, 1e-15);
  close(bhThreshold(20, 20, 0.1), 0.1, 1e-15);
  assert.throws(() => bhThreshold(21, 20, 0.1), RangeError);
  assert.throws(() => bhThreshold(1, 20, 1), RangeError);
});

test('q-values: hand values, monotonicity, ties, rejection equivalence', () => {
  const { pValues } = plantedHandToy();
  const qv = qValues(pValues);
  close(qv[0], 0.01); close(qv[1], 0.02); close(qv[2], 0.03666666666666667);
  close(qv[3], 0.09666666666666668);
  close(qv[3], qv[5], 1e-15);
  const sortedQ = [...qv].sort((a, b) => a - b);
  for (let i = 1; i < sortedQ.length; i += 1) assert.ok(sortedQ[i] >= sortedQ[i - 1]);
  const bh = benjaminiHochberg(pValues, 0.1);
  const rejected = new Set(bh.rejectedIndices);
  qv.forEach((value, index) => {
    assert.equal(value <= 0.1 + 1e-12, rejected.has(index), `index ${index}`);
  });
  // Ties get equal q-values; p = 0 and p = 1 are legal.
  const tied = qValues([0.01, 0.01, 0, 1]);
  close(tied[0], tied[1], 1e-15);
  close(tied[2], 0, 1e-15);
  close(tied[3], 1, 1e-15);
});

test('adjusted p-values: Bonferroni, Holm, BY exact values', () => {
  const p = [0.001, 0.01, 0.04, 0.5];
  assert.deepEqual(adjustedPValues(p, 'bonferroni').map((v) => +v.toFixed(6)),
    [0.004, 0.04, 0.16, 1]);
  assert.deepEqual(adjustedPValues(p, 'holm').map((v) => +v.toFixed(6)),
    [0.004, 0.03, 0.08, 0.5]);
  const by = adjustedPValues(p, 'by');
  const bh = adjustedPValues(p, 'bh');
  by.forEach((value, i) => close(value, Math.min(1, bh[i] * harmonic(4)), 1e-12));
  assert.throws(() => adjustedPValues(p, 'sidak'), RangeError);
});

test('Storey pi0 and adaptive BH on hand and many-signal toys', () => {
  const { pValues } = plantedHandToy();
  const pi0 = storeyPi0(pValues, 0.5);
  assert.equal(pi0.countAbove, 7);
  close(pi0.estimate, 0.7, 1e-15);
  assert.equal(pi0.capped, false);
  const lab = buildFdrLab();
  close(lab.manySignals.pi0Estimate.estimate, 0.592, 1e-12);
  assert.equal(lab.manySignals.bhScore.rejections, 273);
  assert.equal(lab.manySignals.adaptiveScore.rejections, 308);
  assert.ok(lab.manySignals.adaptiveScore.power > lab.manySignals.bhScore.power);
  // Cap is reported, never silent; pi0hat = 0 throws in adaptive BH.
  const capped = storeyPi0([0.9, 0.95, 0.99], 0.5);
  assert.equal(capped.capped, true);
  close(capped.estimate, 1, 1e-15);
  assert.throws(() => adaptiveBH([0.001, 0.002], 0.1, 0.5), RangeError);
});

test('large shipped toy: BH power against FWER and BY prices', () => {
  const lab = buildFdrLab();
  assert.deepEqual(
    [lab.large.bhScore.rejections, lab.large.bhScore.falseDiscoveries,
      lab.large.bhScore.trueDiscoveries],
    [60, 6, 54],
  );
  close(lab.large.bhScore.fdp, 0.1, 1e-15);
  close(lab.large.bhScore.power, 0.54, 1e-15);
  assert.equal(lab.large.bonferroniScore.rejections, 25);
  assert.equal(lab.large.holmScore.rejections, 25);
  assert.equal(lab.large.byScore.rejections, 34);
  close(lab.large.pi0Estimate.estimate, 0.924, 1e-12);
  assert.equal(lab.large.adaptiveScore.rejections, 61);
});

test('FDP variability: mean near pi0 q, spread explodes when few or dependent', () => {
  const lab = buildFdrLab();
  close(lab.variabilityLarge.meanFdp, 0.0895769706236437, 1e-12);
  assert.ok(Math.abs(lab.variabilityLarge.meanFdp - 0.09) < 0.005, 'near pi0 q bound');
  close(lab.variabilityLarge.sdFdp, 0.044513439585430185, 1e-12);
  close(lab.variabilityFew.meanFdp, 0.09170595238095242, 1e-12);
  assert.ok(lab.variabilityFew.sdFdp > 5 * lab.variabilityLarge.sdFdp);
  close(lab.variabilityFew.probFdpAbove2q, 0.1585, 1e-12);
  close(lab.variabilityFew.probZeroRejections, 0.4605, 1e-12);
  assert.ok(lab.variabilityDependent200.sdFdp > 2 * lab.variabilityIndependent200.sdFdp);
  assert.ok(lab.variabilityDependent200.p99Fdp > 0.9);
  assert.ok(lab.variabilityIndependent200.p99Fdp < 0.4);
});

test('arbitrary dependence: exact counterexample, BH FDR = q H_m, BY safe', () => {
  const c2 = arbitraryDependenceCounterexample(2, 0.1);
  close(c2.bhFdr, 0.15, 1e-12);
  close(c2.byFdr, 0, 1e-15);
  close(c2.bonferroniFwer, 0.1, 1e-12);
  const c3 = arbitraryDependenceCounterexample(3, 0.1);
  close(c3.bhFdr, 0.1 * harmonic(3), 1e-12);
  close(c3.bhFdr, 0.18333333333333332, 1e-12);
  close(c3.byFdr, 0, 1e-15);
  const totalProb = c3.states.reduce((a, s) => a + s.prob, 0);
  close(totalProb, 1, 1e-12);
  // Marginals are valid p-values at the grid points.
  for (let k = 1; k <= 3; k += 1) {
    const prob = c3.states
      .filter((s) => s.pValues[0] <= (k * 0.1) / 3 + 1e-12)
      .reduce((a, s) => a + s.prob, 0);
    close(prob, (k * 0.1) / 3, 1e-12);
  }
  assert.throws(() => arbitraryDependenceCounterexample(11, 0.1), RangeError);
  assert.throws(() => arbitraryDependenceCounterexample(3, 0.9), RangeError);
});

test('common shock and per-comparison exact facts', () => {
  const shock = commonShockFacts(100, 0.1);
  close(shock.fdr, 0.1, 1e-15);
  close(shock.sdFdp, 0.3, 1e-12);
  const per = perComparisonFacts(1000, 0.05);
  close(per.expectedFalsePositives, 50, 1e-12);
  close(per.probNoneIndependent, 5.2918227477448005e-23, 1e-35);
});

test('edge cases: all null, all signal, p = 0 and p = 1, invalid throws', () => {
  const allNull = benjaminiHochberg([0.5, 0.6, 0.9], 0.1);
  assert.equal(allNull.rejections, 0);
  close(allNull.cutoff, 0, 1e-15);
  const allSignal = benjaminiHochberg([0, 0.001, 0.002], 0.1);
  assert.equal(allSignal.rejections, 3);
  assert.equal(benjaminiHochberg([1, 1], 0.1).rejections, 0);
  assert.equal(benjaminiHochberg([0], 0.1).rejections, 1);
  for (const bad of [[], [-0.1], [1.1], [Number.NaN], 'nope']) {
    assert.throws(() => benjaminiHochberg(bad, 0.1), RangeError);
  }
  assert.throws(() => benjaminiHochberg([0.01], 0), RangeError);
  assert.throws(() => benjaminiHochberg([0.01], 1), RangeError);
  assert.throws(() => storeyPi0([0.01], 1), RangeError);
  assert.throws(() => generatePlanted({ m0: 0, m1: 0 }), RangeError);
  assert.throws(() => generatePlanted({ dependence: 1 }), RangeError);
  assert.throws(() => evaluateRejections([0, 0], [true]), RangeError);
  assert.throws(() => fdpVariability({ m0: 10, m1: 2, replicates: 0 }), RangeError);
});

test('seeded generation replays exactly and truth stays out of procedures', () => {
  const a = generatePlanted({ m0: 50, m1: 10, seed: 7 });
  const b = generatePlanted({ m0: 50, m1: 10, seed: 7 });
  assert.deepEqual(a.pValues, b.pValues);
  assert.equal(a.isNull.filter(Boolean).length, 50);
  close(a.pi0, 50 / 60, 1e-15);
});
