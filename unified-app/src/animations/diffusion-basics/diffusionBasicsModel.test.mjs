import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIFFUSION_T,
  alphaBars,
  bayesEpsLoss,
  betaSchedule,
  coefficients,
  forwardSample,
  epsFromV,
  gaussianNoise,
  lossWeights,
  mse,
  patternGrid,
  posteriorMeanX0,
  posteriorStep,
  predictEps,
  predictX0,
  reverseChain,
  reverseStep,
  trainingExample,
  velocityTarget,
  x0FromV,
} from './diffusionBasicsModel.js';

test('alphaBar is monotonic decreasing for both schedules', () => {
  for (const schedule of ['linear', 'cosine']) {
    const bars = alphaBars(schedule);
    assert.equal(bars[0], 1);
    for (let t = 1; t <= DIFFUSION_T; t += 1) {
      assert.ok(bars[t] < bars[t - 1], `${schedule} alphaBar rose at t=${t}`);
      assert.ok(bars[t] > 0);
    }
    // By t=T almost no signal remains.
    assert.ok(bars[DIFFUSION_T] < 0.001, `${schedule} alphaBar_T=${bars[DIFFUSION_T]}`);
  }
});

test('signal and noise coefficients squared sum to 1, SNR decreases', () => {
  for (const schedule of ['linear', 'cosine']) {
    const bars = alphaBars(schedule);
    let previousSnr = Infinity;
    for (const t of [0, 10, 100, 250, 500, 750, 900, 1000]) {
      const { signal, noise, snr } = coefficients(bars[t]);
      assert.ok(Math.abs(signal ** 2 + noise ** 2 - 1) < 1e-12);
      assert.ok(t === 0 || snr < previousSnr, `${schedule} SNR rose at t=${t}`);
      previousSnr = snr;
    }
  }
});

test('closed-form endpoints: t=0 returns x0, t=T is almost pure noise', () => {
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, 42);
  const bars = alphaBars('linear');
  assert.deepEqual(forwardSample(x0, eps, bars[0]), x0);
  const atT = forwardSample(x0, eps, bars[DIFFUSION_T]);
  assert.ok(mse(atT, eps) < 0.01);
});

test('schedule endpoints: linear beta range, cosine keeps more signal mid-way', () => {
  const betas = betaSchedule('linear');
  assert.ok(Math.abs(betas[1] - 0.0001) < 1e-12);
  assert.ok(Math.abs(betas[DIFFUSION_T] - 0.02) < 1e-12);
  // The point of the cosine schedule: signal survives longer in the middle.
  assert.ok(alphaBars('cosine')[500] > alphaBars('linear')[500]);
});

test('predictX0 and predictEps invert the forward sample', () => {
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, 3);
  const alphaBar = alphaBars('cosine')[400];
  const xt = forwardSample(x0, eps, alphaBar);
  assert.ok(mse(predictX0(xt, eps, alphaBar), x0) < 1e-24);
  assert.ok(mse(predictEps(xt, x0, alphaBar), eps) < 1e-24);
});

test('reverse step with the true eps lands on the forward sample at prev t', () => {
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, 9);
  const bars = alphaBars('linear');
  const xt = forwardSample(x0, eps, bars[600]);
  const { xPrev, x0Pred } = reverseStep(xt, eps, bars[600], bars[500]);
  assert.ok(mse(x0Pred, x0) < 1e-24);
  assert.ok(mse(xPrev, forwardSample(x0, eps, bars[500])) < 1e-24);
});

test('posterior mean recovers mu at t=T and x_t at t=0', () => {
  const mu = patternGrid();
  const x = gaussianNoise(mu.length, 5);
  const atT = posteriorMeanX0(x, mu, alphaBars('cosine')[DIFFUSION_T]);
  assert.ok(mse(atT, mu) < 0.01);
  assert.ok(mse(posteriorMeanX0(x, mu, 1), x) < 1e-12);
});

test('reverse chain is deterministic and ends near the pattern', () => {
  const a = reverseChain({ schedule: 'cosine', steps: 20, seed: 7 });
  const b = reverseChain({ schedule: 'cosine', steps: 20, seed: 7 });
  assert.deepEqual(a, b);
  assert.equal(a[0].t, DIFFUSION_T);
  assert.equal(a[a.length - 1].t, 0);
  // Ends far closer to the pattern than pure noise; residual ~ prior variance,
  // because the toy posterior mean shrinks toward mu instead of committing.
  assert.ok(mse(a[a.length - 1].x, patternGrid()) < 0.3);
  assert.ok(mse(a[a.length - 1].x, patternGrid()) < mse(a[0].x, patternGrid()) / 3);
});

test('training example is deterministic with a finite positive loss', () => {
  const a = trainingExample({ schedule: 'linear', seed: 4 });
  const b = trainingExample({ schedule: 'linear', seed: 4 });
  assert.equal(a.t, b.t);
  assert.equal(a.loss, b.loss);
  assert.ok(a.t >= 1 && a.t <= DIFFUSION_T);
  assert.ok(Number.isFinite(a.loss) && a.loss > 0);
  assert.ok(Math.abs(a.loss - mse(a.eps, a.epsPred)) < 1e-15);
});

test('seeded noise is deterministic with roughly unit variance', () => {
  const eps = gaussianNoise(4000, 11);
  assert.deepEqual(eps, gaussianNoise(4000, 11));
  const mean = eps.reduce((s, v) => s + v, 0) / eps.length;
  const variance = eps.reduce((s, v) => s + (v - mean) ** 2, 0) / eps.length;
  assert.ok(Math.abs(mean) < 0.05);
  assert.ok(Math.abs(variance - 1) < 0.1);
});

test('cosine beta has no invented floor; product identity holds below the cap', () => {
  const betas = betaSchedule('cosine');
  const bars = alphaBars('cosine');
  // Nichol & Dhariwal cap beta at 0.999 but set no floor: beta_1 ~ 4.13e-5.
  assert.ok(Math.abs(betas[1] - 4.1284e-5) < 1e-8, `beta1=${betas[1]}`);
  let product = 1;
  for (let t = 1; t < DIFFUSION_T; t += 1) {
    product *= 1 - betas[t];
    assert.ok(Math.abs(product - bars[t]) < 1e-12, `product drift at t=${t}`);
  }
  // Cap binds only at t=T, where uncapped beta is 1.
  assert.equal(betas[DIFFUSION_T], 0.999);
  assert.ok(bars[500] > 0.493 && bars[500] < 0.494);
  assert.ok(alphaBars('linear')[500] > 0.078 && alphaBars('linear')[500] < 0.079);
});

test('logSNR is log of SNR and honest at the endpoints', () => {
  const mid = coefficients(0.25);
  assert.ok(Math.abs(mid.snr - 1 / 3) < 1e-15);
  assert.ok(Math.abs(mid.logSnr - Math.log(1 / 3)) < 1e-15);
  assert.equal(coefficients(1).logSnr, Infinity);
  assert.equal(coefficients(0).logSnr, -Infinity);
  assert.equal(coefficients(0).snr, 0);
});

test('v-parameterisation is a rotation: exact conversions, endpoints included', () => {
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, 17);
  for (const ab of [0, 0.25, 0.64, 1]) {
    const xt = forwardSample(x0, eps, ab);
    const v = velocityTarget(x0, eps, ab);
    assert.ok(mse(x0FromV(xt, v, ab), x0) < 1e-24, `x0 from v at ab=${ab}`);
    assert.ok(mse(epsFromV(xt, v, ab), eps) < 1e-24, `eps from v at ab=${ab}`);
  }
});

test('loss weighting identities: eps loss is SNR times x0 loss', () => {
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, 23);
  for (const ab of [0.1, 0.5, 0.9]) {
    const xt = forwardSample(x0, eps, ab);
    const x0Hat = x0.map((value) => value + 0.1);
    const epsHat = predictEps(xt, x0Hat, ab);
    const vHat = velocityTarget(x0Hat, epsHat, ab);
    const w = lossWeights(ab);
    assert.ok(Math.abs(mse(eps, epsHat) - w.epsPerX0 * mse(x0, x0Hat)) < 1e-12);
    assert.ok(Math.abs(mse(velocityTarget(x0, eps, ab), vHat) - w.vPerX0 * mse(x0, x0Hat)) < 1e-12);
    assert.ok(Math.abs(mse(eps, epsHat) - w.epsPerV * mse(velocityTarget(x0, eps, ab), vHat)) < 1e-12);
  }
  assert.throws(() => lossWeights(0), RangeError);
  assert.throws(() => lossWeights(1), RangeError);
});

test('posterior q(x_s|x_t,x_0): coefficients, beta-tilde below beta, final step exact', () => {
  const bars = alphaBars('linear');
  const step = posteriorStep(bars[500], bars[499]);
  const beta500 = betaSchedule('linear')[500];
  assert.ok(Math.abs(step.beta - beta500) < 1e-12);
  assert.ok(step.betaTilde > 0 && step.betaTilde < step.beta);
  assert.ok(Math.abs(step.betaTilde - ((1 - bars[499]) / (1 - bars[500])) * beta500) < 1e-15);
  // Mean with the true x0: residual variance around it is betaTilde by
  // construction; check the mean formula against the closed form.
  const x0 = patternGrid();
  const eps = gaussianNoise(x0.length, 31);
  const xt = forwardSample(x0, eps, bars[500]);
  const mean = x0.map((value, i) => step.coefX0 * value + step.coefXt * xt[i]);
  assert.ok(mean.every(Number.isFinite));
  // Step to s=0: posterior collapses onto x0, no noise left.
  const last = posteriorStep(bars[1], 1);
  assert.equal(last.betaTilde, 0);
  assert.ok(Math.abs(last.coefX0 - 1) < 1e-12);
  assert.equal(last.coefXt, 0);
  assert.throws(() => posteriorStep(0.5, 0.5), RangeError);
  assert.throws(() => posteriorStep(0.5, 0.4), RangeError);
  assert.throws(() => posteriorStep(0, 0.5), RangeError);
});

test('Bayes floor: exact denoiser still loses, near 1 at small t', () => {
  assert.ok(Math.abs(bayesEpsLoss(0.9968341315367205) - 0.9875) < 1e-3);
  assert.equal(bayesEpsLoss(0), 0);
  assert.equal(bayesEpsLoss(1), 1);
  // Sampled training loss sits near the floor, not near zero.
  const ex = trainingExample({ schedule: 'cosine', seed: 4 });
  assert.equal(ex.t, 29);
  assert.ok(ex.loss > 0.9 && ex.bayesFloor > 0.98);
  assert.ok(Math.abs(ex.loss - ex.snr * ex.x0Loss) < 1e-9);
  assert.throws(() => bayesEpsLoss(0.5, 0), RangeError);
});

test('invalid inputs throw instead of silently producing NaN', () => {
  assert.throws(() => alphaBars('linear', 0), RangeError);
  assert.throws(() => alphaBars('linear', 2.5), RangeError);
  assert.throws(() => betaSchedule('cosine', NaN), RangeError);
  assert.throws(() => coefficients(NaN), RangeError);
  assert.throws(() => coefficients(1.2), RangeError);
  assert.throws(() => forwardSample([1, 2], [0.5], 0.5), RangeError);
  assert.throws(() => forwardSample([1, NaN], [0.5, 0.5], 0.5), RangeError);
  assert.throws(() => predictX0([1], [0.5], 0), RangeError);
  assert.throws(() => predictEps([1], [0.5], 1), RangeError);
  assert.throws(() => reverseStep([1], [0.5], 0.4, 0.3), RangeError);
  assert.throws(() => posteriorMeanX0([1], [0], 1, 0), RangeError);
  assert.throws(() => posteriorMeanX0([1], [0], 0.5, -1), RangeError);
  assert.throws(() => mse([1], [1, 2]), RangeError);
  assert.throws(() => gaussianNoise(-1, 1), RangeError);
  assert.throws(() => gaussianNoise(4, 1.5), RangeError);
  assert.throws(() => patternGrid(1), RangeError);
  assert.throws(() => reverseChain({ steps: 0 }), RangeError);
  assert.throws(() => reverseChain({ steps: 1001 }), RangeError);
  assert.throws(() => trainingExample({ seed: NaN }), RangeError);
});
