import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_N, SHIPPED, bernsteinTerms, binaryKL, binomialUpperTail, boundRows,
  buildConcentrationLab, cantelliBound, dependenceFacts, exactUpperTail,
  mcdiarmidBound, sampleComplexity, subGaussianFacts, tailCurve,
  unionFacts, unionSamplePrice, weightedInfluenceExample,
} from './concentrationModel.js';

const near = (actual, expected, tol, label) => {
  assert.ok(Math.abs(actual - expected) < tol, `${label}: ${actual} vs ${expected}`);
};

// Labelled evaluation: brute-force binomial summation, used only to
// pin the incomplete-beta exact tail. Never a bound, never on the page.
function bruteUpperTail(n, p, k) {
  let coeff = 1;
  let total = 0;
  for (let i = 0; i <= n; i += 1) {
    if (i > 0) coeff = (coeff * (n - i + 1)) / i;
    if (i >= k) total += coeff * p ** i * (1 - p) ** (n - i);
  }
  return total;
}

test('exact tail matches brute-force summation (labelled evaluation)', () => {
  for (const [n, p, k] of [[10, 0.5, 8], [30, 0.1, 30], [50, 0.3, 20], [200, 0.1, 30], [17, 0.9, 17]]) {
    near(binomialUpperTail(n, p, k), bruteUpperTail(n, p, k), 1e-10, `tail ${n},${p},${k}`);
  }
  assert.equal(binomialUpperTail(10, 0.5, 0), 1);
  assert.equal(binomialUpperTail(10, 0.5, 11), 0);
  // Lattice threshold stays inside the >= event.
  assert.equal(exactUpperTail(200, 0.1, 0.05).k, 30);
  near(exactUpperTail(200, 0.1, 0.05).tail, 0.0163265659, 1e-9, 'shipped exact');
});

test('shipped bounds: ordering, looseness ratios, all valid', () => {
  const { exact, rows } = boundRows(SHIPPED.n, SHIPPED.p, SHIPPED.eps);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  near(exact, 0.01633, 1e-4, 'exact');
  near(byId.markov.value, 2 / 3, 1e-12, 'markov');
  near(byId.chebyshev.value, 0.18, 1e-12, 'chebyshev');
  near(byId.hoeffding.value, Math.exp(-1), 1e-12, 'hoeffding');
  near(byId.chernoff.value, 0.08655, 1e-4, 'chernoff');
  near(byId.bernstein.value, 0.09246, 1e-4, 'bernstein');
  // McDiarmid on the plain mean is Hoeffding, exactly.
  near(byId.mcdiarmid.value, byId.hoeffding.value, 1e-12, 'mcdiarmid = hoeffding');
  for (const row of rows) {
    assert.ok(row.value >= exact, `${row.id} must bound the exact tail`);
    assert.equal(row.vacuous, false);
  }
  assert.ok(byId.chernoff.value < byId.bernstein.value);
  assert.ok(byId.bernstein.value < byId.chebyshev.value);
  assert.ok(byId.chebyshev.value < byId.hoeffding.value);
  near(byId.chernoff.ratio, 5.30, 0.01, 'chernoff looseness');
  near(byId.hoeffding.ratio, 22.53, 0.01, 'hoeffding looseness');
  near(byId.markov.ratio, 40.83, 0.01, 'markov looseness');
  // Cantelli sharpens Chebyshev one-sided, still loose.
  near(cantelliBound(200, 0.1, 0.05), 0.15254, 1e-4, 'cantelli');
  assert.ok(cantelliBound(200, 0.1, 0.05) < byId.chebyshev.value);
});

test('variance-aware bounds win only when variance is small', () => {
  // p = 0.5: true variance equals the 1/4 proxy, Chernoff ~ Hoeffding.
  const half = boundRows(200, 0.5, 0.05);
  const byId = Object.fromEntries(half.rows.map((r) => [r.id, r.value]));
  near(half.exact, 0.08948, 1e-4, 'p=0.5 exact');
  assert.ok(Math.abs(byId.chernoff - byId.hoeffding) < 0.001);
  assert.ok(byId.bernstein > byId.hoeffding);
  // p = 0.05: Hoeffding is 138x loose, Chernoff 6x.
  const rare = boundRows(200, 0.05, 0.05);
  const rareById = Object.fromEntries(rare.rows.map((r) => [r.id, r]));
  near(rareById.hoeffding.ratio, 138.1, 0.5, 'hoeffding at p=0.05');
  near(rareById.chernoff.ratio, 6.03, 0.05, 'chernoff at p=0.05');
});

test('vacuous bounds are flagged, never capped', () => {
  const small = boundRows(10, 0.5, 0.05);
  const cheb = small.rows.find((r) => r.id === 'chebyshev');
  near(cheb.value, 10, 1e-12, 'chebyshev uncapped');
  assert.equal(cheb.vacuous, true);
  const union = unionFacts(100, 0.0163265659);
  near(union.bound, 1.6327, 1e-3, 'union uncapped');
  assert.equal(union.vacuous, true);
});

test('sample complexity: inverted bounds vs exact stable n', () => {
  const { rows, exact } = sampleComplexity(0.1, 0.05, 0.01);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.markov.n, Infinity);
  assert.equal(byId.markov.feasible, false);
  assert.equal(byId.chebyshev.n, 3600);
  assert.equal(byId.hoeffding.n, 922);
  assert.equal(byId.chernoff.n, 377);
  assert.equal(byId.bernstein.n, 387);
  assert.equal(byId.mcdiarmid.n, 922);
  // Lattice sawtooth: first dip under delta at 207, stable from 227.
  assert.equal(exact.firstN, 207);
  assert.equal(exact.n, 227);
  assert.equal(exact.capped, false);
  assert.ok(exactUpperTail(207, 0.1, 0.05).tail <= 0.01);
  assert.ok(exactUpperTail(209, 0.1, 0.05).tail > 0.01);
  for (let n = 227; n <= 400; n += 1) {
    assert.ok(exactUpperTail(n, 0.1, 0.05).tail <= 0.01, `stable at ${n}`);
  }
  // Each inverted n really delivers its bound, and n - 1 does not.
  assert.ok(Math.exp(-2 * 922 * 0.0025) <= 0.01);
  assert.ok(Math.exp(-2 * 921 * 0.0025) > 0.01);
  // Cap is reported, not hidden: tiny eps cannot stabilise by cap 50.
  const capped = sampleComplexity(0.1, 0.01, 0.001, 50);
  assert.equal(capped.exact.n, null);
  assert.equal(capped.exact.capped, true);
});

test('union bound: exact independent and identical unions bracket it', () => {
  const facts = unionFacts(100, 0.0163265659);
  near(facts.independentUnion, 0.80721, 1e-4, 'independent union');
  near(facts.identicalUnion, 0.01633, 1e-4, 'identical union');
  assert.ok(facts.bound > facts.independentUnion);
  // Rare events: union bound is nearly tight under independence.
  const rare = unionFacts(100, 0.0001);
  near(rare.bound, 0.01, 1e-12, 'rare bound');
  near(rare.independentUnion, 0.0099507, 1e-6, 'rare independent union');
  // Sample price is log m in the exponent, not a factor m in n.
  const price = unionSamplePrice(0.1, 0.05, 0.01, 100);
  assert.equal(price.hoeffdingSingle, 922);
  assert.equal(price.hoeffdingUnion, 1843);
  assert.equal(price.chernoffSingle, 377);
  assert.equal(price.chernoffUnion, 753);
  near(price.perEventDelta, 0.0001, 1e-12, 'per-event delta');
});

test('dependence breaks Hoeffding exactly, with a floor no n removes', () => {
  // Perfect correlation: mean is 0 or 1, tail is p at every n.
  const perfect = dependenceFacts(100, 0.1, 0.2, 1);
  near(perfect.correlatedTail, 0.1, 1e-12, 'perfect-correlation tail');
  near(perfect.hoeffding, 0.00033546, 1e-7, 'hoeffding claim');
  assert.equal(perfect.violated, true);
  near(perfect.violationRatio, 298.1, 0.5, 'violation ratio');
  near(perfect.exactIndependent, 2.4451e-8, 1e-11, 'independent exact');
  // Mixture rho = 0.1: floor 0.01; by n = 1000 Hoeffding claims less.
  const mixed = dependenceFacts(1000, 0.1, 0.05, 0.1);
  near(mixed.floor, 0.01, 1e-12, 'floor');
  assert.ok(mixed.correlatedTail >= mixed.floor);
  assert.equal(mixed.violated, true);
  // rho = 0 recovers independence exactly.
  const indep = dependenceFacts(200, 0.1, 0.05, 0);
  near(indep.correlatedTail, indep.exactIndependent, 1e-15, 'rho=0');
  assert.equal(indep.violated, false);
});

test('McDiarmid prices influence concentration, not headcount', () => {
  const weighted = weightedInfluenceExample(0.05);
  near(weighted.sumSq, 0.252525, 1e-6, 'sum of squared weights');
  near(weighted.effectiveN, 3.96, 0.01, 'effective n');
  near(weighted.bound, 0.98039, 1e-4, 'weighted bound');
  near(weighted.equalBound, Math.exp(-0.5), 1e-12, 'equal-weight bound');
  assert.ok(weighted.bound > weighted.equalBound);
  // Equal influences reproduce Hoeffding at any n.
  near(mcdiarmidBound(0.05, new Array(50).fill(1 / 50)), Math.exp(-0.25), 1e-12, 'equal c_i');
});

test('sub-Gaussian proxy is Hoeffding; true variance is not a proxy', () => {
  const facts = subGaussianFacts(200, 0.1, 0.05);
  near(facts.proxyVariance, 0.25, 1e-15, 'proxy');
  near(facts.trueVariance, 0.09, 1e-12, 'true variance');
  near(facts.proxyBound, Math.exp(-1), 1e-12, 'proxy bound = hoeffding');
  near(facts.exponentRatio, 2.7778, 1e-3, 'exponent ratio');
  // The naive variance-as-proxy bound is false in the far tail:
  // it falls below the exact tail, so it is not a bound at all.
  const far = subGaussianFacts(100, 0.1, 0.2);
  const exactFar = exactUpperTail(100, 0.1, 0.2).tail;
  assert.ok(far.naiveVarianceBound < exactFar,
    `naive ${far.naiveVarianceBound} should undershoot exact ${exactFar}`);
  // Bernstein terms: variance dominates at shipped eps.
  const terms = bernsteinTerms(0.1, 0.05);
  near(terms.varianceTerm, 0.18, 1e-12, 'variance term');
  near(terms.boundTerm, 0.03, 1e-12, 'bound term');
  near(terms.boundShare, 1 / 7, 1e-12, 'bound share');
});

test('binary KL exponent and tail curve decay rates', () => {
  near(binaryKL(0.15, 0.1), 0.0122351, 1e-7, 'D(0.15||0.1)');
  assert.ok(binaryKL(0.15, 0.1) > 2 * 0.05 ** 2, 'KL beats Hoeffding exponent at p=0.1');
  const curve = tailCurve(0.1, 0.05, [100, 200, 400, 1000]);
  for (let i = 1; i < curve.length; i += 1) {
    assert.ok(curve[i].exact < curve[i - 1].exact, 'exact tail decays');
    assert.ok(curve[i].chernoff < curve[i - 1].chernoff, 'chernoff decays');
  }
  // Markov does not decay in n at all.
  near(curve[0].markov, curve[3].markov, 1e-15, 'markov flat');
  near(curve[3].exact, 4.4894e-7, 1e-10, 'exact at n=1000');
  near(curve[3].chebyshev, 0.036, 1e-12, 'chebyshev at n=1000');
});

test('lab bundle carries the shipped claims', () => {
  const lab = buildConcentrationLab();
  near(lab.shipped.exact, 0.01633, 1e-4, 'lab exact');
  assert.equal(lab.complexity.exact.n, 227);
  assert.equal(lab.perfectCorrelation.violated, true);
  assert.equal(lab.union.vacuous, true);
});

test('invalid inputs and caps throw RangeError', () => {
  const bad = [
    () => boundRows(0, 0.1, 0.05),
    () => boundRows(2.5, 0.1, 0.05),
    () => boundRows(MAX_N + 1, 0.1, 0.05),
    () => boundRows(200, 0, 0.05),
    () => boundRows(200, 1, 0.05),
    () => boundRows(200, 0.1, 0),
    () => boundRows(200, 0.1, -0.05),
    () => boundRows(200, 0.95, 0.05),
    () => boundRows(200, Number.NaN, 0.05),
    () => sampleComplexity(0.1, 0.05, 0),
    () => sampleComplexity(0.1, 0.05, 1),
    () => sampleComplexity(0.1, 0.05, 0.01, 0),
    () => sampleComplexity(0.1, 0.05, 0.01, MAX_N + 1),
    () => unionFacts(0, 0.1),
    () => unionFacts(2.5, 0.1),
    () => unionFacts(100, -0.1),
    () => unionFacts(100, 1.1),
    () => dependenceFacts(200, 0.1, 0.05, -0.1),
    () => dependenceFacts(200, 0.1, 0.05, 1.1),
    () => mcdiarmidBound(0.05, []),
    () => mcdiarmidBound(0.05, [0, 0]),
    () => mcdiarmidBound(0.05, [0.5, -0.1]),
    () => mcdiarmidBound(0, [0.5]),
    () => binaryKL(0, 0.1),
    () => binaryKL(0.15, 1),
    () => tailCurve(0.1, 0.05, []),
    () => binomialUpperTail(10, 0.5, 2.5),
  ];
  for (const fn of bad) assert.throws(fn, RangeError);
});
