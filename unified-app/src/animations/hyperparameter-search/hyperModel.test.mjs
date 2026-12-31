import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BO_OPTIMUM, boRace, boSurface, buildHyperLab, curveScore, gridSearch,
  gridVsRandom, halvingSweep, hitProbability, lrHitRates, makeCurves,
  randomSearch, runBO, runRandomBO, selectionBias, successiveHalving,
  surfaceScore,
} from './hyperModel.js';

test('planted surfaces: optima are where claimed', () => {
  assert.ok(surfaceScore([0.37, 0.62, 0.5, 0.5, 0.5, 0.5]) === 0);
  assert.ok(surfaceScore([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]) < -0.02);
  assert.ok(Math.abs(BO_OPTIMUM.value - 1.1124) < 0.001, `${BO_OPTIMUM.value}`);
  assert.ok(Math.abs(boSurface(...BO_OPTIMUM.at) - BO_OPTIMUM.value) < 1e-9);
});

test('effective dimensionality: 729 grid trials try 3 values per dim, random 729', () => {
  const { grid, meanRandomBest, randomWinRate } = gridVsRandom({ dims: 6, levels: 3, seeds: 120 });
  assert.equal(grid.trials, 729);
  assert.equal(grid.distinctPerDim, 3);
  assert.ok(Math.abs(grid.best - -0.027) < 0.001, `grid ${grid.best}`);
  assert.ok(meanRandomBest > -0.006, `random ${meanRandomBest}`);
  assert.equal(randomWinRate, 1);
  const rand = randomSearch({ dims: 6, trials: 729, seed: 42 });
  assert.equal(rand.distinctPerDim, 729);
  // Seeded rerun is identical.
  assert.equal(randomSearch({ dims: 6, trials: 729, seed: 42 }).best, rand.best);
});

test('dense 2-D grid is near tied with random, not dominant', () => {
  const { grid, meanRandomBest, randomWinRate } = gridVsRandom({ dims: 2, levels: 27, seeds: 120 });
  assert.equal(grid.trials, 729);
  assert.equal(grid.distinctPerDim, 27);
  assert.ok(Math.abs(grid.best - meanRandomBest) < 0.0002);
  assert.ok(randomWinRate > 0.5 && randomWinRate < 0.8, `${randomWinRate}`);
  assert.equal(gridSearch({ dims: 2, levels: 3 }).trials, 9);
});

test('hit probability is exact and saturates', () => {
  assert.ok(Math.abs(hitProbability(0.05, 30) - 0.7854) < 0.001);
  assert.equal(hitProbability(0, 100), 0);
  assert.equal(hitProbability(1, 1), 1);
  assert.ok(hitProbability(0.05, 60) - hitProbability(0.05, 30) < hitProbability(0.05, 30));
});

test('log scale: exact rates match seeded measurement, tenfold gap', () => {
  const lr = lrHitRates({ trials: 20 });
  assert.ok(Math.abs(lr.pUniform - 0.015) < 0.001);
  assert.ok(Math.abs(lr.pLog - 0.1505) < 0.001);
  assert.ok(Math.abs(lr.measuredUniform - lr.pUniform) < 0.005);
  assert.ok(Math.abs(lr.measuredLog - lr.pLog) < 0.01);
  assert.ok(lr.hitLog > 0.95 && lr.hitUniform < 0.3);
});

test('BO beats paired random clean, loses under noise plus misspecification', () => {
  const clean = boRace({ budget: 30, seeds: 12 });
  assert.ok(clean.meanBoRegret < 0.03, `bo ${clean.meanBoRegret}`);
  assert.ok(clean.meanRandomRegret > 0.15, `rand ${clean.meanRandomRegret}`);
  assert.equal(clean.boWinRate, 1);
  // Regret curves are non-increasing (best-so-far).
  for (let i = 1; i < clean.boCurve.length; i += 1) {
    assert.ok(clean.boCurve[i] <= clean.boCurve[i - 1] + 1e-12);
  }
  const noisy = boRace({ budget: 30, seeds: 12, noise: 0.15 });
  assert.ok(noisy.meanBoRegret < noisy.meanRandomRegret / 3, `noisy ${noisy.meanBoRegret}`);
  const misspec = boRace({ budget: 30, seeds: 12, lengthscale: 1.2 });
  assert.ok(misspec.meanBoRegret > 5 * clean.meanBoRegret, `misspec ${misspec.meanBoRegret}`);
  const broken = boRace({ budget: 30, seeds: 12, noise: 0.3, lengthscale: 1.2 });
  assert.ok(broken.meanBoRegret > broken.meanRandomRegret, `broken ${broken.meanBoRegret}`);
  assert.equal(broken.boWinRate, 0);
});

test('BO and random share initial points; random regret ignores observation noise', () => {
  const bo = runBO({ budget: 10, seed: 7001 });
  const rand = runRandomBO({ budget: 10, seed: 7001 });
  assert.deepEqual(bo.points.slice(0, 5), rand.points.slice(0, 5));
  const randNoisy = runRandomBO({ budget: 30, seed: 7001, noise: 0.5 });
  const randClean = runRandomBO({ budget: 30, seed: 7001, noise: 0 });
  assert.equal(randNoisy.finalRegret, randClean.finalRegret);
});

test('successive halving: ninth of the cost, slow best often eliminated', () => {
  const eta3 = halvingSweep({ eta: 3, seeds: 200 });
  assert.ok(Math.abs(eta3.costFraction - 1 / 9) < 0.01, `${eta3.costFraction}`);
  assert.ok(eta3.bestEliminatedRate > 0.35 && eta3.bestEliminatedRate < 0.55);
  assert.ok(eta3.meanSelectedQuality > 0.985);
  assert.ok(eta3.meanSelectedQuality < eta3.meanBestQuality);
  const eta2 = halvingSweep({ eta: 2, seeds: 200 });
  const eta4 = halvingSweep({ eta: 4, seeds: 200 });
  assert.ok(eta4.costFraction < eta2.costFraction);
  assert.ok(eta4.bestEliminatedRate > eta2.bestEliminatedRate);
  // Planted slow starter: best final quality, worst early score.
  const curves = [
    { quality: 1, tau: 20 },
    { quality: 0.8, tau: 0.2 },
    { quality: 0.7, tau: 0.2 },
  ];
  assert.ok(curveScore(curves[0], 1) < curveScore(curves[1], 1));
  assert.ok(curveScore(curves[0], 100) > curveScore(curves[1], 100));
  const run = successiveHalving(makeCurves({ seed: 3 }), { eta: 3 });
  assert.ok(run.cost < run.fullCost / 5);
  assert.ok(run.rungLog[0].alive === 81);
});

test('selection bias grows with configs; held-out correction is unbiased', () => {
  const one = selectionBias({ configs: 1, noise: 0.02, reps: 400 });
  const hundred = selectionBias({ configs: 100, noise: 0.02, reps: 400 });
  const thousand = selectionBias({ configs: 1000, noise: 0.02, reps: 400 });
  assert.ok(Math.abs(one.meanInflation) < 0.005, `${one.meanInflation}`);
  assert.ok(hundred.meanInflation > 0.035, `${hundred.meanInflation}`);
  assert.ok(thousand.meanInflation > hundred.meanInflation);
  // Held-out re-evaluation lands on winner truth, not the reported score.
  assert.ok(Math.abs(hundred.meanHeldOut - hundred.meanWinnerTrue) < 0.005);
  assert.ok(hundred.meanReported - hundred.meanHeldOut > 0.035);
  // Winner improves with trials but trails the true best: luck outranks quality.
  assert.ok(thousand.meanWinnerTrue > one.meanWinnerTrue);
  assert.ok(thousand.selectionRegret > 0.01);
  // No noise, no inflation.
  const clean = selectionBias({ configs: 100, noise: 0, reps: 50 });
  assert.ok(Math.abs(clean.meanInflation) < 1e-12);
});

test('lab bundle at shipped settings carries the headline numbers', () => {
  const lab = buildHyperLab({});
  assert.equal(lab.gridRandom.grid.trials, 729);
  assert.ok(lab.bo.meanBoRegret < lab.bo.meanRandomRegret / 5);
  assert.ok(lab.boBroken.meanBoRegret > lab.boBroken.meanRandomRegret);
  assert.equal(lab.selection.length, 4);
  assert.ok(lab.selection[3].meanInflation > lab.selection[1].meanInflation);
});
