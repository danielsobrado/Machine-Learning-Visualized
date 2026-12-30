import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COEFFICIENTS, buildScalingLab, effectiveTokens, fitExponents,
  inferenceAwareAllocation, isoFlopPoint, kaplanAllocation,
  optimalAllocation, scalingLoss, trainFlops,
} from './scalingModel.js';

test('loss decomposes into floor plus finite-model and finite-data terms', () => {
  const c = COEFFICIENTS.besiroglu;
  assert.ok(Math.abs(scalingLoss(1e12, 1e15, c) - c.E) < 0.05);
  assert.ok(scalingLoss(1e9, 1e12, c) > scalingLoss(1e10, 1e12, c));
  assert.throws(() => scalingLoss(0, 1e12, c));
});

test('closed-form optimum satisfies the Lagrange condition and beats neighbours', () => {
  const C = 5.88e23;
  for (const coeff of Object.values(COEFFICIENTS)) {
    const opt = optimalAllocation(C, coeff);
    assert.ok(Math.abs(trainFlops(opt.N, opt.D) / C - 1) < 1e-9);
    const lhs = coeff.alpha * coeff.A / opt.N ** coeff.alpha;
    const rhs = coeff.beta * coeff.B / opt.D ** coeff.beta;
    assert.ok(Math.abs(lhs / rhs - 1) < 1e-9);
    assert.ok(opt.loss < isoFlopPoint(C, opt.ratio * 2, coeff).loss);
    assert.ok(opt.loss < isoFlopPoint(C, opt.ratio / 2, coeff).loss);
  }
});

test('refit optimum is near 20 tokens per parameter; printed coefficients are not', () => {
  const C = 5.88e23; // Chinchilla budget
  const refit = optimalAllocation(C, COEFFICIENTS.besiroglu);
  assert.ok(refit.ratio > 15 && refit.ratio < 25, `refit ratio ${refit.ratio}`);
  assert.ok(Math.abs(refit.N / 70e9 - 1) < 0.1);
  const printed = optimalAllocation(C, COEFFICIENTS.hoffmann);
  assert.ok(printed.ratio > 50, `printed ratio ${printed.ratio}`);
});

test('Chinchilla beats Gopher at equal compute under both coefficient sets', () => {
  for (const coeff of Object.values(COEFFICIENTS)) {
    assert.ok(scalingLoss(70e9, 1.4e12, coeff) < scalingLoss(280e9, 300e9, coeff));
  }
  assert.ok(Math.abs(trainFlops(70e9, 1.4e12) - trainFlops(280e9, 300e9)) / 5.88e23 < 0.15);
});

test('Kaplan exponent allocation pays a growing penalty', () => {
  const small = kaplanAllocation(1e19).loss - optimalAllocation(1e19).loss;
  const large = kaplanAllocation(5.88e23).loss - optimalAllocation(5.88e23).loss;
  assert.ok(Math.abs(small) < 1e-9);
  assert.ok(large > 0.05, `kaplan penalty ${large}`);
  assert.ok(kaplanAllocation(5.88e23).ratio < 1);
});

test('narrow-range fits extrapolate far worse than wide-range fits', () => {
  const narrow = fitExponents({ decades: 1, runs: 12 });
  const wide = fitExponents({ decades: 4, runs: 36 });
  assert.ok(narrow.meanExtrapolationError > 5 * wide.meanExtrapolationError,
    `${narrow.meanExtrapolationError} vs ${wide.meanExtrapolationError}`);
});

test('repeated data saturates: 16 epochs are worth far less than 16x', () => {
  assert.equal(effectiveTokens(100, 1).tokens, 100);
  const four = effectiveTokens(1, 4).multiplier;
  const sixteen = effectiveTokens(1, 16).multiplier;
  assert.ok(four > 3 && four < 4);
  assert.ok(sixteen > 5 && sixteen < 7);
  assert.ok(effectiveTokens(1, 1000).multiplier <= effectiveTokens(1, 16).saturation + 1e-9);
});

test('inference-aware optimum shrinks the model as served tokens grow', () => {
  const C = 5.88e23;
  const opt = optimalAllocation(C);
  const light = inferenceAwareAllocation(C + 2 * opt.N * 1e10, 1e10);
  const heavy = inferenceAwareAllocation(C + 2 * opt.N * 1e13, 1e13);
  assert.ok(heavy.N < light.N);
  assert.ok(heavy.ratio > 3 * opt.ratio, `heavy ratio ${heavy.ratio}`);
});

test('lab defaults reproduce the Chinchilla allocation', () => {
  const lab = buildScalingLab({});
  assert.ok(Math.abs(lab.chosen.N / 70e9 - 1) < 0.05);
  assert.ok(lab.chosenPenalty < 0.001);
  assert.ok(lab.kaplanPenalty > 0.05);
  assert.throws(() => buildScalingLab({ coeffSet: 'nope' }));
});
