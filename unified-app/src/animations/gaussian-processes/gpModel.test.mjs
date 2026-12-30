import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GP_OBS_X, boVsRandom, buildGpLab, choleskyFlops, expectedImprovement,
  gpPosterior, gpTruth, kernelValue, lowerConfidenceBound, samplePosteriorFunctions,
} from './gpModel.js';

test('kernel is signal variance at zero distance and decays with lengthscale', () => {
  assert.equal(kernelValue(0.3, 0.3, { signal: 2 }), 4);
  assert.ok(kernelValue(0, 0.1, { lengthscale: 0.05 }) < kernelValue(0, 0.1, { lengthscale: 0.3 }));
  // RBF at one lengthscale: exp(-1/2) of signal variance.
  assert.ok(Math.abs(kernelValue(0, 0.2, { lengthscale: 0.2 }) - Math.exp(-0.5)) < 1e-12);
  assert.throws(() => kernelValue(0, 1, { kernel: 'nope' }));
  assert.throws(() => kernelValue(0, 1, { lengthscale: 0 }));
});

test('posterior interpolates noiseless observations and reverts to the prior far away', () => {
  const ys = GP_OBS_X.map(gpTruth);
  const atObs = gpPosterior(GP_OBS_X, ys, [0.38], { noise: 0 });
  assert.ok(Math.abs(atObs.mean[0] - gpTruth(0.38)) < 1e-6);
  assert.ok(atObs.sd[0] < 1e-4);
  const far = gpPosterior([0.05, 0.1, 0.15], [0, 0, 0], [0.95], { lengthscale: 0.15, noise: 0.05 });
  assert.ok(far.sd[0] > 0.999, `far sd ${far.sd[0]} should be the prior sd`);
  assert.ok(Math.abs(far.mean[0]) < 1e-6);
});

test('noise stops interpolation: posterior sd at an observed point tracks the noise', () => {
  const ys = GP_OBS_X.map(gpTruth);
  const quiet = gpPosterior(GP_OBS_X, ys, [0.38], { noise: 0.05 });
  const loud = gpPosterior(GP_OBS_X, ys, [0.38], { noise: 0.3 });
  assert.ok(Math.abs(quiet.sd[0] - 0.05) < 0.01);
  assert.ok(loud.sd[0] > 0.25);
  assert.ok(Math.abs(loud.mean[0] - gpTruth(0.38)) > Math.abs(quiet.mean[0] - gpTruth(0.38)));
});

test('lengthscale misspecification is priced by marginal likelihood, RMSE and coverage', () => {
  const tiny = buildGpLab({ lengthscale: 0.02 });
  const fitted = buildGpLab({ lengthscale: 0.15 });
  const huge = buildGpLab({ lengthscale: 0.8 });
  assert.ok(fitted.logMarginal > tiny.logMarginal + 1);
  assert.ok(fitted.logMarginal > huge.logMarginal + 50);
  assert.ok(tiny.rmse > 4 * fitted.rmse, 'too-small lengthscale forgets between points');
  assert.equal(tiny.coverage95, 1, 'too-small lengthscale is wrong but honestly wide');
  assert.ok(huge.coverage95 < 0.3, 'too-large lengthscale is confidently wrong');
});

test('EI pays for variance: an unexplored point can beat a known improvement', () => {
  // Mean worse than the incumbent but sd 1: EI 0.351. Certain improvement
  // of 0.1: EI exactly 0.1. Exploration wins on expected value.
  assert.ok(Math.abs(expectedImprovement(0, 1, -0.1) - 0.351) < 0.001);
  assert.equal(expectedImprovement(-0.2, 0, -0.1), 0.1);
  assert.equal(expectedImprovement(0.5, 0, -0.1), 0);
  assert.ok(lowerConfidenceBound(0, 1, 2) < lowerConfidenceBound(-0.5, 0.1, 2));
});

test('BO beats paired random search at a sane lengthscale and loses when misspecified', () => {
  const sane = boVsRandom({ lengthscale: 0.15 });
  assert.ok(sane.boRegret < 0.01, `BO regret ${sane.boRegret}`);
  assert.ok(sane.randomRegret > 0.05, `random regret ${sane.randomRegret}`);
  const misspecified = boVsRandom({ lengthscale: 0.8 });
  assert.ok(misspecified.boRegret > misspecified.randomRegret,
    'an over-smooth surrogate explores worse than chance');
});

test('cubic scaling: ten times the data is a thousand times the factorisation', () => {
  assert.equal(choleskyFlops(10000) / choleskyFlops(1000), 1000);
  assert.ok(Math.abs(choleskyFlops(1000) - 1e9 / 3) < 1);
});

test('posterior draws are seeded, exact-shaped and pinned near observations', () => {
  const a = samplePosteriorFunctions({});
  const b = samplePosteriorFunctions({});
  assert.deepEqual(a.draws, b.draws);
  assert.equal(a.draws.length, 5);
  assert.equal(a.draws[0].length, 61);
  const obsIndex = Math.round(0.55 * 60);
  const spreadAtObs = Math.max(...a.draws.map((d) => d[obsIndex])) - Math.min(...a.draws.map((d) => d[obsIndex]));
  const spreadFar = Math.max(...a.draws.map((d) => d[60])) - Math.min(...a.draws.map((d) => d[60]));
  assert.ok(spreadFar > spreadAtObs);
});

test('invalid inputs throw instead of falling back', () => {
  assert.throws(() => gpPosterior([], [], [0.5]));
  assert.throws(() => gpPosterior([0.1], [1, 2], [0.5]));
  assert.throws(() => gpPosterior([0.1], [1], [0.5], { noise: -1 }));
  assert.throws(() => buildGpLab({ acquisition: 'random' }));
  assert.throws(() => expectedImprovement(0, -1, 0));
});
