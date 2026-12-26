import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  aliasRevival, alibiNeedleMass, alibiSlope, bidirectionalRowEntropy, dot,
  equivarianceError, frequencyRatio, learnedRow, learnedTable,
  nopeDecodePosition, nopeRowEntropy, norm, ntkBase, offsetCosine, offsetDot,
  pairFrequency, planDials, retrieval, ropeRotate, ropeScore, shiftInvariance,
  sinusoidal, targetMass, wavelength, yarnAttentionScale, yarnFrequencyRatio,
  yarnGamma,
} from './positionalModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('unmasked attention without position is permutation-equivariant', () => {
  assert.ok(equivarianceError({}) < 1e-12);
  assert.ok(equivarianceError({ seed: 3 }) < 1e-12);
  // A causal mask and an explicit encoding each break it, measurably.
  assert.ok(equivarianceError({ causal: true }) > 0.05);
  assert.ok(equivarianceError({ mode: 'sinusoidal' }) > 0.5);
});

test('sinusoidal norm and dot-product offset identity hold at any position', () => {
  for (const dimension of [16, 64, 128]) {
    close(norm(sinusoidal(12345, dimension)), Math.sqrt(dimension / 2), 1e-12);
    close(dot(sinusoidal(500, dimension), sinusoidal(537, dimension)),
      offsetDot(37, dimension), 1e-9);
    // Same offset elsewhere, same dot: absolute place does not enter.
    close(dot(sinusoidal(9000, dimension), sinusoidal(9037, dimension)),
      offsetDot(37, dimension), 1e-9);
  }
  close(offsetCosine(0, 64), 1, 1e-12);
  assert.ok(offsetCosine(1, 64) > 0.96 && offsetCosine(1, 64) < 0.97);
});

test('wavelengths span 2π to tens of thousands; similarity revives', () => {
  close(wavelength(0, 64), 2 * Math.PI, 1e-12);
  assert.ok(wavelength(31, 64) > 40000);
  close(pairFrequency(0, 64), 1, 1e-12);
  const revival = aliasRevival(64);
  assert.equal(revival.offset, 12);
  assert.ok(revival.cosine > 0.66);
  // Slowest pair does not complete one turn in a 64-token training length.
  assert.ok((64 * pairFrequency(31, 64)) / (2 * Math.PI) < 0.01);
});

test('learned rows past the table are undefined, not fabricated', () => {
  const table = learnedTable(64, 64);
  assert.equal(table.length, 64);
  assert.ok(Array.isArray(learnedRow(table, 63)));
  assert.equal(learnedRow(table, 64), null);
  assert.equal(learnedRow(table, 10000), null);
});

test('ALiBi slopes and needle mass decay with distance and slope', () => {
  close(alibiSlope(0, 8), 0.5, 1e-12);
  close(alibiSlope(7, 8), 1 / 256, 1e-12);
  const shallow = alibiNeedleMass({ slope: alibiSlope(7, 8), distance: 256 });
  const steep = alibiNeedleMass({ slope: alibiSlope(0, 8), distance: 256 });
  assert.ok(shallow > steep);
  assert.ok(alibiNeedleMass({ slope: 1 / 64, distance: 1024 })
    < alibiNeedleMass({ slope: 1 / 64, distance: 64 }));
});

test('retrieval: learned collapses past its table, interpolation blurs', () => {
  const inside = retrieval({ length: 64, trials: 200 });
  assert.equal(inside.accuracy.learned, 1);
  assert.ok(inside.accuracy.none < 0.1);
  const beyond = retrieval({ length: 1024, trials: 200 });
  // Clamped rows can only win for targets inside the trained fraction.
  assert.ok(beyond.accuracy.learned < 0.15, `learned ${beyond.accuracy.learned}`);
  assert.ok(beyond.accuracy.sinusoidal > 0.35);
  assert.ok(beyond.accuracy.pi < 0.1, `pi ${beyond.accuracy.pi}`);
  assert.ok(beyond.accuracy.ntk > beyond.accuracy.pi + 0.2);
  // Paired noise: rerunning is identical.
  assert.deepEqual(retrieval({ length: 256, trials: 50 }).accuracy,
    retrieval({ length: 256, trials: 50 }).accuracy);
});

test('softmax target mass dilutes with length even without noise', () => {
  const short = targetMass({ length: 64 });
  const long = targetMass({ length: 16384 });
  assert.ok(short > 0.09 && long < 0.02 && long < short / 4);
});

test('extension ratios: PI uniform, NTK leaves fast pair, matches slow', () => {
  close(frequencyRatio(0, 64, 8, 'pi'), 1 / 8, 1e-12);
  close(frequencyRatio(31, 64, 8, 'pi'), 1 / 8, 1e-12);
  close(frequencyRatio(0, 64, 8, 'ntk'), 1, 1e-12);
  close(frequencyRatio(31, 64, 8, 'ntk'), 1 / 8, 1e-12);
  close(ntkBase(10000, 8, 64), 10000 * Math.pow(8, 64 / 62), 1e-6);
  // Neighbour blur under PI, preserved under NTK.
  assert.ok(offsetCosine(1 / 16, 64) > 0.9998);
  assert.ok(offsetCosine(1, 64, ntkBase(10000, 16, 64)) < 0.98);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['positional-encoding'];
  assert.ok(entry, 'showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planDials({
    length: params.length, method: params.method,
    trainLength: entry.sim.trainLength, dimension: entry.sim.dimension,
    base: entry.sim.base, pairs: entry.sim.pairs,
  });
  assert.equal(plan.beyondTrain, params.length - entry.sim.trainLength);
  assert.ok(plan.neighbourCosine > 0.96 && plan.neighbourCosine < 0.97);
  assert.ok(plan.retrieval.sinusoidal > plan.retrieval.learned);
  assert.ok(plan.retrieval.learned > plan.retrieval.none);
  // Slowest dial turns far less than once inside the trained length.
  assert.ok(plan.dials[plan.dials.length - 1].turnsInTrain < 0.05);
  const pi = planDials({ length: 1024, method: 'pi' });
  const ntk = planDials({ length: 1024, method: 'ntk' });
  assert.ok(pi.neighbourCosine > 0.999);
  assert.ok(ntk.retrieval.ntk > pi.retrieval.pi + 0.2);
});

test('RoPE relative identity and joint-shift invariance are exact', () => {
  const q = sinusoidal(3, 64).map((v, i) => v + i / 100);
  const k = sinusoidal(9, 64).map((v, i) => v - i / 200);
  close(ropeScore(q, k, 100, 137), dot(q, ropeRotate(k, 37)), 1e-9);
  close(ropeScore(q, k, 5100, 5137), ropeScore(q, k, 100, 137), 1e-9);
  // Rotation preserves norm; values are not rotated by RoPE.
  close(norm(ropeRotate(q, 12345)), norm(q), 1e-9);
  const shift = shiftInvariance({});
  assert.ok(shift.sinusoidalVectorMove > 1, 'absolute code moves');
  assert.ok(shift.sinusoidalDotChange < 1e-9);
  assert.ok(shift.ropeScoreChange < 1e-9 && shift.ropeRelativeError < 1e-9);
  assert.equal(shift.alibiBiasChange, 0);
});

test('YaRN ramp: fast pairs untouched, slow pairs fully interpolated', () => {
  // Trained length 4096, d=64: pair 0 wavelength ~6.3 (r >> 32), pair 31 ~47k (r < 1).
  assert.equal(yarnGamma(0, 64, 4096), 1);
  assert.equal(yarnGamma(31, 64, 4096), 0);
  close(yarnFrequencyRatio(0, 64, 8, 4096), 1, 1e-12);
  close(yarnFrequencyRatio(31, 64, 8, 4096), 1 / 8, 1e-12);
  // Middle pairs land between PI (1/8) and no interpolation (1), monotone in pair.
  let previous = 1;
  for (let pair = 0; pair < 32; pair += 1) {
    const ratio = yarnFrequencyRatio(pair, 64, 8, 4096);
    assert.ok(ratio <= previous + 1e-12 && ratio >= 1 / 8);
    previous = ratio;
  }
  close(yarnAttentionScale(1), 1, 1e-12);
  close(yarnAttentionScale(8), 0.1 * Math.log(8) + 1, 1e-12);
});

test('NoPE causal mask leaks absolute position through row entropy', () => {
  for (const position of [0, 1, 9, 99, 4095]) {
    close(nopeRowEntropy(position), Math.log(position + 1), 1e-12);
    close(nopeDecodePosition(nopeRowEntropy(position)), position, 1e-6);
  }
  // Bidirectional uniform rows share one entropy: no position signal.
  close(bidirectionalRowEntropy(1024), Math.log(1024), 1e-12);
});
