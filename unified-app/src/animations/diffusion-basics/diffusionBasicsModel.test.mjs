import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIFFUSION_T,
  alphaBars,
  betaSchedule,
  coefficients,
  forwardSample,
  gaussianNoise,
  mse,
  patternGrid,
  posteriorMeanX0,
  predictEps,
  predictX0,
  reverseChain,
  reverseStep,
  trainingExample,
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
