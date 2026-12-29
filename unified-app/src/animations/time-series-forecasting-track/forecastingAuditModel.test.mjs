import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coverageResolution,
  decompositionShift,
  horizonSdFactor,
  mape,
  mapeTrap,
  maseTrap,
  normalCdf,
  overlappingOrigins,
  randomWalkWidthCoverage,
  trendBaselineErrors,
} from './forecastingAuditModel.js';
import { calculateMetrics } from './forecastingModel.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
};

test('seasonal naive loses to naive under pure trend until the period', () => {
  const result = trendBaselineErrors();
  close(result.naiveMae, 1.625);
  close(result.seasonalNaiveMae, 3);
  close(result.seasonalNaiveBias, -3);
  assert.equal(result.driftMae, 0);
  assert.equal(result.crossoverHorizon, 12);
});

test('h-step sd is sqrt(h) only for a random walk and bounded otherwise', () => {
  close(horizonSdFactor(1, 12), Math.sqrt(12));
  close(horizonSdFactor(0, 12), 1);
  close(horizonSdFactor(0.5, 12), 1.1547005039664932, 1e-12);
  assert.ok(horizonSdFactor(0.9, 1000) < 1 / Math.sqrt(1 - 0.81) + 1e-9);
  assert.throws(() => horizonSdFactor(1.1, 12), RangeError);
});

test('random-walk interval width overcovers a stationary series', () => {
  close(randomWalkWidthCoverage(1, 12), 0.8, 1e-9);
  assert.ok(randomWalkWidthCoverage(0.5, 12) > 0.999);
  close(randomWalkWidthCoverage(0.9, 12), 0.9563280267071135, 1e-9);
  close(normalCdf(1.2815515655446004), 0.9, 1e-9);
});

test('MAPE is undefined at zero actuals and pays for low forecasts', () => {
  const trap = mapeTrap();
  close(trap.atMean, 200 / 3);
  close(trap.atLowOutcome, 100 / 3);
  close(trap.underforecastCap, 100);
  close(trap.overforecast, 200);
  assert.equal(trap.zeroActual, null);
  assert.equal(mape([0], [1]), null);
});

test('MASE below 1 does not beat seasonal naive out of sample', () => {
  const trap = maseTrap();
  close(trap.mase, 0.75);
  assert.equal(trap.beatsSeasonalNaiveOutOfSample, false);
  assert.equal(trap.constantSeriesMase, null);
});

test('workbench metrics report undefined MAPE and MASE instead of stand-ins', () => {
  const constantTraining = Array.from({ length: 24 }, (_, index) => ({ index, value: 10 }));
  const metrics = calculateMetrics(
    [{ index: 24, value: 0 }, { index: 25, value: 10 }],
    [{ index: 24, value: 5 }, { index: 25, value: 10 }],
    constantTraining,
  );
  assert.equal(metrics.mape, null);
  assert.equal(metrics.mase, null);
});

test('five folds cannot resolve 80 percent coverage per horizon', () => {
  const result = coverageResolution();
  assert.equal(result.pooledPoints, 60);
  close(result.perHorizonStep, 0.2);
  close(result.probabilityAllCoveredAtOneHorizon, 0.32768);
  close(result.pooledBinomialSe, 0.05163977794943222, 1e-12);
});

test('overlapping origins share most of their test points', () => {
  const result = overlappingOrigins();
  assert.equal(result.nominalPoints, 60);
  assert.equal(result.uniquePoints, 16);
  close(result.sharedFractionBetweenNeighbours, 11 / 12);
});

test('level and seasonal offsets are not identified without a constraint', () => {
  const result = decompositionShift();
  assert.equal(result.maxForecastDifference, 0);
  assert.equal(result.seasonalMeanBefore, 0);
  assert.equal(result.seasonalMeanAfter, -7);
});
