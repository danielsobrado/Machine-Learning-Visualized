import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AB_MIN,
  NFE_VALUES,
  SPACING_MODES,
  abOfSigma,
  alphaBarGrid,
  ddimSigma,
  ddimStep,
  ddpmPosterior,
  distributionStats,
  integrateOde,
  logSnrOf,
  posteriorMeanX0,
  predictEps,
  sampleWith,
  sigmaOf,
  slicedDistance,
  trueMoments,
  trueSamples,
} from './diffusionSamplingModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('DDIM sigma endpoints: eta=0 deterministic, eta=1 gives beta-tilde', () => {
  for (const [abT, abS] of [[0.01, 0.1], [0.2, 0.45], [0.8, 0.95]]) {
    assert.equal(ddimSigma(abT, abS, 0), 0);
    const sigma = ddimSigma(abT, abS, 1);
    assert.ok(close(sigma ** 2, ddpmPosterior(abT, abS).betaTilde, 1e-12));
    // sigma scales linearly in eta.
    assert.ok(close(ddimSigma(abT, abS, 0.5), sigma / 2, 1e-12));
  }
  assert.equal(ddimSigma(0.9, 1, 1), 0); // final step adds no noise
  assert.throws(() => ddimSigma(0.5, 0.4, 0.5), RangeError);
  assert.throws(() => ddimSigma(0.5, 0.6, 1.5), RangeError);
});

test('DDIM eta=1 step equals the DDPM ancestral posterior mean and variance', () => {
  const xt = [0.4, -0.3];
  for (const [abT, abS] of [[0.05, 0.3], [0.2, 0.45], [0.7, 0.9]]) {
    const step = ddimStep(xt, abT, abS, 1, [0, 0]);
    const post = ddpmPosterior(abT, abS);
    xt.forEach((value, i) => {
      const ancestralMean = post.coefX0 * step.x0hat[i] + post.coefXt * value;
      assert.ok(close(step.next[i], ancestralMean, 1e-12));
    });
    assert.ok(close(step.sigma ** 2, post.betaTilde, 1e-12));
  }
});

test('DDIM eta=0 is deterministic: same seed, identical samples', () => {
  const a = sampleWith({ method: 'ddim', eta: 0, nfe: 10, count: 60, seed: 7 });
  const b = sampleWith({ method: 'ddim', eta: 0, nfe: 10, count: 60, seed: 7 });
  assert.deepEqual(a.samples, b.samples);
  const c = sampleWith({ method: 'ddim', eta: 1, nfe: 10, count: 60, seed: 7 });
  assert.notDeepEqual(a.samples, c.samples); // stochastic path differs
  // ...but the stochastic run is still reproducible from its seed.
  const d = sampleWith({ method: 'ddim', eta: 1, nfe: 10, count: 60, seed: 7 });
  assert.deepEqual(c.samples, d.samples);
});

test('Euler in sigma space is exactly DDIM eta=0 on the same grid', () => {
  for (const spacing of SPACING_MODES) {
    const ddim = sampleWith({ method: 'ddim', eta: 0, nfe: 10, spacing, count: 40, seed: 3 });
    const euler = sampleWith({ method: 'euler', nfe: 10, spacing, count: 40, seed: 3 });
    ddim.samples.forEach((point, i) => {
      assert.ok(Math.hypot(point[0] - euler.samples[i][0], point[1] - euler.samples[i][1]) < 1e-9);
    });
  }
});

test('Heun NFE accounting: N intervals cost 2N-1 evaluations', () => {
  for (const nfe of NFE_VALUES) {
    const run = sampleWith({ method: 'heun', nfe, count: 5, seed: 1 });
    assert.equal(run.usedNfe, 2 * run.intervals - 1);
    assert.ok(run.usedNfe <= nfe);
  }
  assert.equal(sampleWith({ method: 'ddim', eta: 0, nfe: 20, count: 5 }).usedNfe, 20);
});

test('Euler is first order and Heun second order on a known ODE', () => {
  // dy/dsigma = -y / sigma  =>  y(sigma) = C / sigma... use dy/ds = y*cos(s)
  // instead: y(s) = exp(sin s), integrate s from 2 down to 0.
  const f = (y, s) => [y[0] * Math.cos(s), y[1] * Math.cos(s)];
  const exact = Math.exp(Math.sin(0) - Math.sin(2));
  const errors = { euler: [], heun: [] };
  for (const intervals of [8, 16, 32, 64]) {
    const sigmas = Array.from({ length: intervals + 1 }, (_, i) => 2 - (2 * i) / intervals);
    for (const method of ['euler', 'heun']) {
      const { y } = integrateOde(f, [1, 1], sigmas, method);
      errors[method].push(Math.abs(y[0] - exact));
    }
  }
  // Halving the step roughly halves Euler error, quarters Heun error.
  for (let i = 1; i < errors.euler.length; i += 1) {
    const eulerRatio = errors.euler[i - 1] / errors.euler[i];
    const heunRatio = errors.heun[i - 1] / errors.heun[i];
    assert.ok(eulerRatio > 1.7 && eulerRatio < 2.4, `euler ratio ${eulerRatio}`);
    assert.ok(heunRatio > 3.2 && heunRatio < 4.8, `heun ratio ${heunRatio}`);
  }
  assert.ok(errors.heun[3] < errors.euler[3] / 20);
});

test('spacing grids share endpoints and increase monotonically', () => {
  for (const spacing of SPACING_MODES) {
    for (const steps of NFE_VALUES) {
      const levels = alphaBarGrid(steps, spacing);
      assert.equal(levels.length, steps + 1);
      assert.ok(close(levels[0], AB_MIN, 1e-12));
      assert.equal(levels[steps], 1);
      for (let i = 1; i < levels.length; i += 1) assert.ok(levels[i] > levels[i - 1]);
    }
  }
  // logSNR spacing: equal lambda gaps except the capped final level.
  const levels = alphaBarGrid(10, 'logsnr');
  const gaps = levels.slice(1, -1).map((ab, i) => logSnrOf(ab) - logSnrOf(levels[i]));
  gaps.forEach((gap) => assert.ok(close(gap, gaps[0], 1e-9)));
  // sigma / alphaBar conversions round-trip.
  assert.ok(close(abOfSigma(sigmaOf(0.3)), 0.3, 1e-12));
});

test('exact denoiser: eps and x0 predictions are consistent', () => {
  const xt = [1.2, -0.7];
  const ab = 0.36;
  const { mean } = posteriorMeanX0(xt, ab);
  const eps = predictEps(xt, ab);
  xt.forEach((value, i) => {
    const recovered = (value - Math.sqrt(1 - ab) * eps[i]) / Math.sqrt(ab);
    assert.ok(close(recovered, mean[i], 1e-12));
  });
});

test('empirical sliced distance falls as NFE grows (uniform grid)', () => {
  const reference = trueSamples(8000, 999);
  const configs = [
    { method: 'ddim', eta: 1 },
    { method: 'ddim', eta: 0.5 },
    { method: 'ddim', eta: 0 },
    { method: 'heun' },
  ];
  for (const config of configs) {
    const distances = NFE_VALUES.map((nfe) => slicedDistance(
      sampleWith({ ...config, nfe, count: 800, seed: 11 }).samples,
      reference,
    ));
    assert.ok(distances[3] < distances[0], `${JSON.stringify(config)} ${distances}`);
    assert.ok(distances[3] < 0.1, `${JSON.stringify(config)} final ${distances[3]}`);
  }
});

test('distribution stats recover true moments for true samples', () => {
  const stats = distributionStats(trueSamples(20000, 42));
  const truth = trueMoments();
  assert.ok(stats.meanError < 0.05);
  assert.ok(stats.covError < 0.1);
  stats.modeWeights.forEach((weight) => assert.ok(Math.abs(weight - 1 / 3) < 0.03));
  assert.ok(close(truth.mean[0], -1 / 15, 1e-12));
});

test('invalid inputs throw', () => {
  assert.throws(() => sampleWith({ method: 'nope', nfe: 10 }), RangeError);
  assert.throws(() => sampleWith({ method: 'ddim', nfe: 0 }), RangeError);
  assert.throws(() => alphaBarGrid(10, 'nope'), RangeError);
  assert.throws(() => posteriorMeanX0([0, 0], 1), RangeError);
  assert.throws(() => distributionStats([]), RangeError);
});
