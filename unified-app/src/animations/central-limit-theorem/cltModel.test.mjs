import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ar1Mean, berryEsseenBound, buildCltLab, cauchyMeanFacts, equicorrelatedMean,
  knownSigmaCoverage, ksDistance, llnTail, meanDistribution, moments,
  normalCdf, paretoFacts, planSampleSize, runningMeanTrace, tCritical,
  tIntervalCoverage,
} from './cltModel.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`);

test('planted moments are exact', () => {
  close(moments('die').mean, 3.5, 1e-12, 'die mean');
  close(moments('die').variance, 35 / 12, 1e-12, 'die variance');
  close(moments('die').skewness, 0, 1e-12, 'die skewness');
  close(moments('bernoulli').skewness, 8 / 3, 1e-12, 'bernoulli skewness');
  close(moments('payout').mean, 0.65, 1e-12, 'payout mean');
  close(moments('payout').variance, 4.7275, 1e-12, 'payout variance');
  close(moments('payout').skewness, 3.9554, 1e-3, 'payout skewness');
});

test('convolution is an exact probability law with the right mean and variance', () => {
  for (const id of ['die', 'bernoulli', 'payout']) {
    for (const n of [1, 2, 10, 30]) {
      const atoms = meanDistribution(id, n);
      close(atoms.reduce((s, a) => s + a.prob, 0), 1, 1e-12, `${id} n=${n} total`);
      const { mean, variance } = moments(id);
      close(atoms.reduce((s, a) => s + a.prob * a.mean, 0), mean, 1e-10, `${id} n=${n} mean`);
      close(
        atoms.reduce((s, a) => s + a.prob * (a.mean - mean) ** 2, 0),
        variance / n, 1e-10, `${id} n=${n} Var(mean) = sigma^2/n`,
      );
    }
  }
  // Two dice: P(mean = 3.5) = 6/36, the classic triangular peak.
  const two = meanDistribution('die', 2).find((a) => a.mean === 3.5);
  close(two.prob, 6 / 36, 1e-12, 'two-dice peak');
});

test('normal CDF approximation is accurate where the lesson reads it', () => {
  close(normalCdf(0), 0.5, 1e-7, 'Phi(0)');
  close(normalCdf(1.959963984540054), 0.975, 1e-6, 'Phi(1.96)');
  close(normalCdf(-1), 0.1586553, 1e-6, 'Phi(-1)');
});

test('KS distance shrinks like 1/sqrt(n) and stays under Berry-Esseen', () => {
  for (const id of ['die', 'bernoulli', 'payout']) {
    for (const n of [1, 5, 10, 30, 100]) {
      assert.ok(ksDistance(id, n) <= berryEsseenBound(id, n) + 1e-9,
        `${id} n=${n}: KS ${ksDistance(id, n)} > BE ${berryEsseenBound(id, n)}`);
    }
  }
  // Headline numbers pinned.
  close(ksDistance('die', 30), 0.0214, 5e-4, 'die KS n=30');
  close(ksDistance('payout', 10), 0.2581, 5e-4, 'payout KS n=10');
  close(ksDistance('payout', 100), 0.0393, 5e-4, 'payout KS n=100');
  close(berryEsseenBound('payout', 10), 0.6003, 5e-4, 'payout BE n=10');
  // Skew is the price: at n=30 the die is ~5x closer than the payout.
  assert.ok(ksDistance('payout', 30) > 5 * ksDistance('die', 30));
  // Quadrupling n roughly halves the payout KS (1/sqrt(n) rate).
  const ratio = ksDistance('payout', 100) / ksDistance('payout', 400);
  assert.ok(ratio > 1.8 && ratio < 2.6, `KS ratio ${ratio}`);
});

test('LLN tail falls exactly; Chebyshev is honest about being vacuous', () => {
  close(llnTail('payout', 10, 0.5).exact, 0.5296, 5e-4, 'payout tail n=10');
  close(llnTail('payout', 100, 0.5).exact, 0.0195, 5e-4, 'payout tail n=100');
  assert.equal(llnTail('payout', 10, 0.5).vacuous, true);
  assert.ok(llnTail('payout', 10, 0.5).chebyshev > 1, 'bound returned raw, not capped');
  for (const n of [10, 30, 100]) {
    const { exact, chebyshev } = llnTail('die', n, 0.5);
    assert.ok(exact <= chebyshev, `die n=${n} exact under Chebyshev`);
  }
});

test('t critical values match the standard table', () => {
  close(tCritical(4), 2.776, 1e-3, 't4');
  close(tCritical(9), 2.262, 1e-3, 't9');
  close(tCritical(29), 2.045, 1e-3, 't29');
  close(tCritical(10000), 1.96, 2e-3, 't large -> z');
});

test('exact t-interval coverage: nominal for the die, collapse for the payout', () => {
  close(tIntervalCoverage('die', 10).coverage, 0.9468, 5e-4, 'die t cov n=10');
  const payout10 = tIntervalCoverage('payout', 10);
  close(payout10.coverage, 0.4364, 5e-4, 'payout t cov n=10');
  close(payout10.missBelow, 0.5635, 5e-4, 'payout misses below');
  assert.ok(payout10.missAbove < 0.001, 'misses are one-directional');
  close(payout10.zeroVariance, 0.1074, 5e-4, 'all-same samples at n=10');
  close(tIntervalCoverage('payout', 50).coverage, 0.9178, 5e-4, 'payout t cov n=50');
  close(tIntervalCoverage('bernoulli', 10).coverage, 0.6497, 5e-4, 'bernoulli t cov n=10');
  // Known-sigma z coverage is far healthier: estimating sigma from a
  // skewed sample, not the CLT itself, is what collapses.
  close(knownSigmaCoverage('payout', 10), 0.9139, 5e-4, 'payout known-sigma cov');
  assert.ok(knownSigmaCoverage('payout', 10) - payout10.coverage > 0.45);
  for (const id of ['die', 'bernoulli', 'payout']) {
    const t = tIntervalCoverage(id, 20);
    close(t.coverage + t.missBelow + t.missAbove, 1, 1e-9, `${id} coverage partition`);
  }
});

test('dependence inflates Var(mean) and floors it', () => {
  const eq = equicorrelatedMean(1, 100, 0.1);
  close(eq.varianceFactor, 10.9, 1e-12, 'equicorr factor');
  close(eq.effectiveN, 9.174, 1e-3, 'equicorr ESS');
  close(eq.seInflation, 3.302, 1e-3, 'equicorr SE inflation');
  close(eq.varianceFloor, 0.1, 1e-12, 'equicorr floor');
  // Ten times the data barely helps once rho dominates.
  assert.ok(equicorrelatedMean(1, 10000, 0.1).effectiveN < 10.1);
  const ar = ar1Mean(1, 100, 0.9);
  close(ar.varianceFactor, 17.2, 0.01, 'AR(1) 0.9 factor');
  close(ar.effectiveN, 5.81, 0.01, 'AR(1) 0.9 ESS');
  close(ar.asymptoticFactor, 19, 1e-12, 'AR(1) asymptote');
  close(ar1Mean(1, 100, 0).varianceFactor, 1, 1e-12, 'rho=0 is independence');
  close(equicorrelatedMean(2, 50, 0).se, 2 / Math.sqrt(50), 1e-12, 'independent SE');
});

test('Cauchy mean does not concentrate at any n; Pareto splits LLN from CLT', () => {
  for (const n of [1, 10, 1000, 100000]) {
    const facts = cauchyMeanFacts(n);
    close(facts.pAbsGreaterThan1, 0.5, 1e-15, `Cauchy P(|mean|>1) n=${n}`);
    assert.equal(facts.iqr, 2);
    assert.equal(facts.meanExists, false);
  }
  const p15 = paretoFacts(1.5);
  assert.equal(p15.meanExists, true);
  assert.equal(p15.varianceExists, false);
  assert.equal(p15.normalLimit, false);
  close(p15.fluctuationExponent, -1 / 3, 1e-12, 'Pareto 1.5 exponent');
  assert.equal(paretoFacts(0.8).meanExists, false);
  assert.equal(paretoFacts(3).normalLimit, true);
});

test('seeded trace is reproducible and the payout path settles near mu', () => {
  const a = runningMeanTrace('payout', 1000, 7);
  const b = runningMeanTrace('payout', 1000, 7);
  assert.deepEqual(a, b);
  close(a[999], 0.68, 1e-12, 'payout trace endpoint, seed 7');
  const cauchy = runningMeanTrace('cauchy', 1000, 7);
  assert.ok(Math.max(...cauchy.map(Math.abs)) > 10, 'Cauchy path keeps jumping');
});

test('sample-size plan prices correlation, including infeasibility', () => {
  const plain = planSampleSize(moments('payout').sd, 0.2, 0);
  assert.equal(plain.feasible, true);
  assert.equal(plain.n, 455);
  const correlated = planSampleSize(moments('payout').sd, 0.2, 0.1);
  assert.equal(correlated.feasible, false);
  assert.equal(correlated.n, null);
  assert.ok(correlated.varianceFloor > correlated.targetVariance);
});

test('invalid inputs throw RangeError instead of being silently capped', () => {
  assert.throws(() => meanDistribution('nope', 10), RangeError);
  assert.throws(() => meanDistribution('die', 0), RangeError);
  assert.throws(() => meanDistribution('die', 401), RangeError);
  assert.throws(() => meanDistribution('die', 2.5), RangeError);
  assert.throws(() => tIntervalCoverage('die', 61), RangeError);
  assert.throws(() => tIntervalCoverage('die', 1), RangeError);
  assert.throws(() => llnTail('die', 10, 0), RangeError);
  assert.throws(() => llnTail('die', 10, -0.5), RangeError);
  assert.throws(() => equicorrelatedMean(1, 100, 1), RangeError);
  assert.throws(() => equicorrelatedMean(1, 100, -0.1), RangeError);
  assert.throws(() => ar1Mean(0, 100, 0.5), RangeError);
  assert.throws(() => paretoFacts(0), RangeError);
  assert.throws(() => planSampleSize(1, 0, 0), RangeError);
  assert.throws(() => normalCdf(Number.NaN), RangeError);
  assert.throws(() => runningMeanTrace('die', 10, 1.5), RangeError);
});

test('lab bundle carries the headline claims', () => {
  const lab = buildCltLab();
  close(lab.perDist.payout.tCoverage[10].coverage, 0.4364, 5e-4, 'lab payout t cov');
  close(lab.equicorr.effectiveN, 9.174, 1e-3, 'lab ESS');
  close(lab.cauchy.pAbsGreaterThan1, 0.5, 1e-15, 'lab Cauchy');
});
