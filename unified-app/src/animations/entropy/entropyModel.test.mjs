import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEntropyLab,
  crossEntropy,
  effectiveOutcomeCount,
  entropy,
  klDivergence,
  maxEntropy,
  normalizeWeights,
  selfInformation,
  simulateAverageSurprise,
} from './entropyModel.js';

test('normalizes arbitrary non-negative weights', () => {
  assert.deepEqual(normalizeWeights([2, 2, 4]), [0.25, 0.25, 0.5]);
});

test('self information matches canonical bit examples', () => {
  assert.equal(selfInformation(0.5), 1);
  assert.equal(selfInformation(0.125), 3);
  assert.equal(selfInformation(1), 0);
  assert.equal(selfInformation(0), Number.POSITIVE_INFINITY);
});

test('certain distribution has zero entropy', () => {
  assert.equal(entropy([1, 0, 0]), 0);
});

test('uniform distribution reaches log2(n) entropy', () => {
  const probabilities = Array.from({ length: 8 }, () => 1 / 8);
  assert.ok(Math.abs(entropy(probabilities) - 3) < 1e-12);
  assert.ok(Math.abs(maxEntropy(8) - 3) < 1e-12);
  assert.ok(Math.abs(effectiveOutcomeCount(probabilities) - 8) < 1e-10);
});

test('cross entropy decomposes into entropy plus KL divergence', () => {
  const p = [0.7, 0.2, 0.1];
  const q = [0.5, 0.3, 0.2];
  const ce = crossEntropy(p, q);
  const decomposition = entropy(p) + klDivergence(p, q);
  assert.ok(Math.abs(ce - decomposition) < 1e-12);
  assert.ok(klDivergence(p, q) >= 0);
});

test('KL divergence is zero only for a matched distribution in the exact case', () => {
  const p = [0.6, 0.3, 0.1];
  assert.ok(Math.abs(klDivergence(p, p)) < 1e-12);
});

test('prediction assigning zero probability to possible event gives infinite cross entropy', () => {
  assert.equal(crossEntropy([0.5, 0.5], [1, 0]), Number.POSITIVE_INFINITY);
});

test('simulation is deterministic for a fixed seed', () => {
  const first = simulateAverageSurprise([0.7, 0.2, 0.1], 500, 42);
  const second = simulateAverageSurprise([0.7, 0.2, 0.1], 500, 42);
  assert.deepEqual(first, second);
});

test('sample average surprise approaches analytic entropy', () => {
  const probabilities = [0.55, 0.25, 0.15, 0.05];
  const simulation = simulateAverageSurprise(probabilities, 50_000, 7);
  assert.ok(Math.abs(simulation.average - entropy(probabilities)) < 0.03);
});

test('lab preserves H(P,Q) = H(P) + KL(P||Q)', () => {
  const lab = buildEntropyLab({ weights: [7, 2, 1], modelTransform: 'softened', sampleSize: 100, seed: 1 });
  assert.ok(Math.abs(lab.decompositionResidual) < 1e-12);
  assert.ok(lab.entropy <= lab.maximum + 1e-12);
});

import {
  codingLab,
  estimatorLab,
  gaussianDifferentialEntropy,
  huffmanLengths,
  jointLab,
  klAsymmetry,
  perplexity,
  tempered,
} from './entropyModel.js';

test('Huffman expected length sits in [H, H+1) and Kraft sum is at most 1', () => {
  for (const p of [[0.7, 0.1, 0.1, 0.1], [0.97, 0.01, 0.01, 0.01], [0.25, 0.25, 0.25, 0.25], [0.5, 0.25, 0.125, 0.125]]) {
    const lab = codingLab(p);
    assert.ok(lab.expectedLength >= lab.entropy - 1e-12);
    assert.ok(lab.expectedLength < lab.entropy + 1);
    assert.ok(lab.kraft <= 1 + 1e-12);
  }
});

test('dyadic distribution codes at exactly H with zero redundancy', () => {
  const lab = codingLab([0.5, 0.25, 0.125, 0.125]);
  assert.ok(Math.abs(lab.redundancy) < 1e-12);
  assert.deepEqual(huffmanLengths([0.5, 0.25, 0.125, 0.125]), [1, 2, 3, 3]);
});

test('pair block coding cuts per-symbol redundancy', () => {
  const lab = codingLab([0.97, 0.01, 0.01, 0.01]);
  assert.ok(lab.redundancy > 0.8);
  assert.ok(lab.pairRedundancy < lab.redundancy / 2);
  assert.ok(lab.pairPerSymbol >= lab.entropy - 1e-12);
});

test('perplexity is 2^H and equals alphabet size when uniform', () => {
  assert.ok(Math.abs(perplexity([0.25, 0.25, 0.25, 0.25]) - 4) < 1e-12);
  assert.ok(perplexity([0.97, 0.01, 0.01, 0.01]) < 1.2);
});

test('KL is asymmetric: direction changes the value', () => {
  const { forward, reverse } = klAsymmetry([0.97, 0.01, 0.01, 0.01], [0.25, 0.25, 0.25, 0.25]);
  assert.ok(Math.abs(forward - 1.758) < 0.001);
  assert.ok(Math.abs(reverse - 2.994) < 0.001);
});

test('joint lab: chain rule, MI limits at independence and identity', () => {
  const independent = jointLab(0);
  assert.ok(Math.abs(independent.mutualInformation) < 1e-12);
  assert.ok(Math.abs(independent.hJoint - 2) < 1e-12);
  const identical = jointLab(1);
  assert.ok(Math.abs(identical.mutualInformation - 1) < 1e-12);
  assert.ok(Math.abs(identical.hYGivenX) < 1e-12);
  const mid = jointLab(0.9);
  assert.ok(Math.abs(mid.chainResidual) < 1e-12);
  assert.ok(Math.abs(mid.mutualInformation - (mid.hX - mid.hYGivenX)) < 1e-12);
  assert.ok(mid.hYGivenX <= mid.hY);
});

test('differential entropy goes negative and shifts by log2 of scale', () => {
  assert.ok(gaussianDifferentialEntropy(0.1) < 0);
  const shift = gaussianDifferentialEntropy(2) - gaussianDifferentialEntropy(1);
  assert.ok(Math.abs(shift - 1) < 1e-12);
});

test('temperature limits: sharpening lowers H, flattening approaches log2(K)', () => {
  const p = [0.7, 0.1, 0.1, 0.1];
  assert.ok(entropy(tempered(p, 0.25)) < entropy(p));
  assert.ok(entropy(tempered(p, 2)) > entropy(p));
  assert.ok(Math.abs(entropy(tempered(p, 1000)) - 2) < 0.01);
  tempered(p, 1).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 1e-12));
});

test('plug-in estimator is biased down; Miller-Madow removes most of it', () => {
  const lab = estimatorLab({ alphabet: 20, sampleSize: 50 });
  assert.ok(lab.plugin < lab.truth - 0.2);
  assert.ok(Math.abs(lab.millerMadow - lab.truth) < Math.abs(lab.plugin - lab.truth) / 3);
  const large = estimatorLab({ alphabet: 20, sampleSize: 5000 });
  assert.ok(Math.abs(large.plugin - large.truth) < 0.02);
});

import {
  crossEntropy as ce2,
  differentialEntropyShift,
  entropy as entropy2,
  jointInformation,
  klDivergence as kl2,
  maxEntropy as maxEntropy2,
  simulateAverageSurprise as sim2,
  tempered as tempered2,
} from './entropyModel.js';

test('invalid distributions and log bases throw instead of returning a number', () => {
  for (const bad of [[0.5, 0.6], [-0.1, 1.1], [Number.NaN, 1], [Infinity, 0], []]) {
    assert.throws(() => entropy2(bad), /probabilities/);
  }
  assert.throws(() => entropy2([0.5, 0.5], 1), RangeError);
  assert.throws(() => entropy2([0.5, 0.5], 0.5), RangeError);
  assert.throws(() => maxEntropy2(8, 1), RangeError);
  assert.throws(() => maxEntropy2(8, -2), RangeError);
  assert.throws(() => ce2([0.5, 0.5], [0.5, 0.4, 0.1]), RangeError);
  assert.throws(() => sim2([0.5, 0.5], 10, 1.5), RangeError);
  assert.throws(() => estimatorLab({ alphabet: 4, sampleSize: 10, repetitions: 0 }), RangeError);
});

test('0 log 0 convention, Gibbs, and KL equality condition', () => {
  assert.equal(entropy2([1, 0]), 0);
  assert.equal(ce2([1, 0], [0.5, 0.5]), 1); // zero target term contributes 0
  assert.equal(kl2([0.6, 0.4], [0.6, 0.4]), 0);
  // Equality also when Q differs only where P is zero.
  assert.ok(Math.abs(kl2([1, 0], [1, 0])) < 1e-12);
  for (const [p, q] of [[[0.9, 0.1], [0.5, 0.5]], [[0.2, 0.3, 0.5], [0.6, 0.3, 0.1]]]) {
    assert.ok(kl2(p, q) >= -1e-12);
    assert.ok(ce2(p, q) >= entropy2(p) - 1e-12);
  }
  // One direction infinite, the other finite.
  assert.equal(kl2([0.5, 0.5], [1, 0]), Number.POSITIVE_INFINITY);
  assert.ok(Number.isFinite(kl2([1, 0], [0.5, 0.5])));
  // Bits vs nats: base e is smaller by exactly ln 2.
  assert.ok(Math.abs(entropy2([0.5, 0.5], Math.E) - Math.LN2) < 1e-12);
});

test('general joint: chain rule, MI bounds, conditioning never adds entropy', () => {
  const info = jointInformation([[0.4, 0.1], [0.2, 0.3]]);
  assert.ok(Math.abs(info.chainResidual) < 1e-12);
  assert.ok(Math.abs(info.mutualInformation - (info.hY - info.hYGivenX)) < 1e-12);
  assert.ok(info.mutualInformation >= -1e-12);
  assert.ok(info.mutualInformation <= info.mutualInformationUpperBound + 1e-12);
  assert.ok(info.hYGivenX <= info.hY + 1e-12);
  assert.throws(() => jointInformation([[0.5, 0.5], [0.5]]), TypeError);
  assert.throws(() => jointInformation([[0.5, -0.1], [0.3, 0.3]]), RangeError);
  // Perfect anti-correlation informs as much as perfect correlation.
  assert.ok(Math.abs(jointLab(-1).mutualInformation - 1) < 1e-12);
  assert.ok(Math.abs(jointLab(-0.9).mutualInformation - jointLab(0.9).mutualInformation) < 1e-12);
  assert.throws(() => jointLab(1.5), RangeError);
});

test('differential entropy scaling and temperature support', () => {
  assert.equal(differentialEntropyShift(2), 1);
  assert.equal(differentialEntropyShift(-0.5), -1);
  assert.throws(() => differentialEntropyShift(0), RangeError);
  assert.ok(Math.abs(
    gaussianDifferentialEntropy(0.5) + differentialEntropyShift(4)
    - gaussianDifferentialEntropy(2),
  ) < 1e-12);
  // Zeros never revive: T -> infinity flattens over the support only.
  assert.ok(Math.abs(entropy2(tempered2([0.5, 0.5, 0, 0], 1000)) - 1) < 0.01);
  // Tied modes: T -> 0 keeps log2(#modes), not 0; no underflow to a throw.
  assert.deepEqual(tempered2([0.5, 0.5], 0.0001), [0.5, 0.5]);
  assert.ok(Math.abs(entropy2(tempered2([0.7, 0.1, 0.1, 0.1], 0.0001))) < 1e-9);
});

test('estimator asymptotic bias is flagged out of regime, exact numbers pinned', () => {
  const bad = estimatorLab({ alphabet: 200, sampleSize: 10 });
  assert.equal(bad.asymptoticRegime, false);
  assert.ok(bad.predictedBias < -bad.truth); // impossible: plug-in >= 0
  assert.ok(Math.abs(bad.plugin - 3.2779) < 0.001);
  assert.ok(Math.abs(bad.truth - 7.6439) < 0.001);
  assert.ok(bad.observedSupport <= 10);
  const good = estimatorLab({ alphabet: 20, sampleSize: 5000 });
  assert.equal(good.asymptoticRegime, true);
  assert.ok(Math.abs(good.pluginBias - good.predictedBias) < 0.01);
  const mid = estimatorLab({ alphabet: 20, sampleSize: 50 });
  assert.ok(mid.observedSupport < 20);
  assert.ok(Math.abs(mid.plugin - 4.0113) < 0.001);
  assert.ok(Math.abs(mid.millerMadow - 4.2633) < 0.001);
});

test('degenerate single-symbol coding and normalised entropy are explicit', () => {
  const lab = codingLab([1, 0, 0]);
  assert.equal(lab.expectedLength, 0);
  assert.equal(lab.fixedLength, 0);
  assert.equal(lab.liveSymbols, 1);
  const single = buildEntropyLab({ weights: [5], modelTransform: 'matched', sampleSize: 10, seed: 1 });
  assert.equal(single.normalizedEntropy, null);
});
