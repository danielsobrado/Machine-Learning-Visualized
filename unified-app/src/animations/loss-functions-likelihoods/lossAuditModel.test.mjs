import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accumulationWeightRatio,
  buildLossAudit,
  classWeightOptimum,
  focalOptimum,
  huberNormalizer,
  huberRho,
  labelSmoothingOptimum,
  pinballNormalizer,
  poissonNll,
  properScoreExcess,
} from './lossAuditModel.js';

const close = (actual, expected, tol = 1e-6) => assert.ok(
  Math.abs(actual - expected) < tol, `${actual} vs ${expected}`,
);

test('Huber normalizer matches quadrature values and raw loss is degenerate in delta', () => {
  close(huberNormalizer(1), 2.92431010320956, 1e-6);
  close(huberNormalizer(0.5), 4.48983804825815, 1e-6);
  // Smaller delta always lowers raw loss at fixed residual...
  assert.ok(huberRho(2, 0.1) < huberRho(2, 1));
  // ...but normalized NLL rises: tuning delta on raw loss collapses.
  const nll = (d) => huberRho(2, d) + Math.log(huberNormalizer(d));
  assert.ok(nll(0.1) > nll(1));
});

test('pinball normalizer is 1/(q(1-q))', () => {
  close(pinballNormalizer(0.5), 4);
  close(pinballNormalizer(0.9), 100 / 9);
});

test('Poisson dropped-factorial loss can go negative, full NLL cannot here', () => {
  close(poissonNll(3, 2), 1.7123179275482192);
  close(poissonNll(3, 2, { dropFactorial: true }), -0.07944154167983575);
  close(poissonNll(3, 2) - poissonNll(3, 2, { dropFactorial: true }), Math.log(6));
});

test('label smoothing optimum and floor', () => {
  const smoothed = labelSmoothingOptimum(10, 0.1);
  close(smoothed.trueClass, 0.91);
  close(smoothed.minCrossEntropy, 0.5002880350577578);
  close(labelSmoothingOptimum(10, 0).minCrossEntropy, 0);
});

test('focal loss is improper, class weighting shifts optimum exactly', () => {
  close(focalOptimum(0.1, 2), 0.3058, 1e-3);
  close(focalOptimum(0.5, 2), 0.5, 1e-6);
  close(focalOptimum(0.1, 0), 0.1, 1e-6);
  close(classWeightOptimum(0.1, 9), 0.5);
  close(classWeightOptimum(0.1, 3), 0.25);
});

test('proper score excess: log charges KL, Brier charges squared gap', () => {
  const excess = properScoreExcess(0.1, 0.5);
  close(excess.log, 0.3680642071684971);
  close(excess.brier, 0.16);
  const honest = properScoreExcess(0.1, 0.1);
  close(honest.log, 0);
  close(honest.brier, 0);
});

test('unequal accumulation weights small-batch examples more', () => {
  close(accumulationWeightRatio(8, 32), 4);
  const audit = buildLossAudit({ sigma: 0.5, delta: 1, quantile: 0.9, smoothing: 0.1 });
  close(audit.gradientRatio, 4);
  close(audit.labelSmoothing.trueClass, 0.91);
});
