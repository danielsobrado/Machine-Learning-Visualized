import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MODES, NEAR_RADIUS, _internals, buildGanLab, createRandom,
  discriminatorLoss, evaluateSamples, fid, generatorGradientScale,
  generatorLoss, jsDivergence, minimaxValue, optimalDiscriminator,
  realSamples, trainGan,
} from './ganModel.js';

const lab = buildGanLab();
const { balanced, saturating, collapsed } = lab.regimes;
const wgan = lab.regimes['wgan-gp'];

test('planted truth: real samples land on the modes, shares near uniform', () => {
  const metrics = evaluateSamples(realSamples(8000, 99));
  assert.equal(metrics.covered, 8);
  assert.ok(metrics.nearFrac > 0.99, `near ${metrics.nearFrac}`);
  for (const share of metrics.shares) assert.ok(Math.abs(share - 1 / 8) < 0.02, `share ${share}`);
  assert.equal(MODES.length, 8);
  assert.ok(NEAR_RADIUS > 0.4);
});

test('minimax value is -log 4 + 2 JS, exact on discrete atoms', () => {
  const p = new Array(8).fill(1 / 8);
  assert.ok(Math.abs(jsDivergence(p, p)) < 1e-12);
  assert.ok(Math.abs(minimaxValue(p, p) + Math.log(4)) < 1e-12);
  const disjoint = jsDivergence([1, 0], [0, 1]);
  assert.ok(Math.abs(disjoint - Math.log(2)) < 1e-12);
  assert.ok(Math.abs(minimaxValue([1, 0], [0, 1])) < 1e-12);
  // Half the modes, double weight: the shipped discrete check.
  const half = [0.25, 0, 0.25, 0, 0.25, 0, 0.25, 0];
  assert.ok(Math.abs(jsDivergence(p, half) - 0.2158) < 1e-3);
  assert.ok(Math.abs(minimaxValue(p, half) - (-Math.log(4) + 2 * jsDivergence(p, half))) < 1e-12);
  const dStar = optimalDiscriminator(p, half);
  assert.ok(Math.abs(dStar[0] - 1 / 3) < 1e-12);
  assert.equal(dStar[1], 1);
});

test('losses and gradient scales at known discriminator outputs', () => {
  assert.ok(Math.abs(discriminatorLoss([0.5], [0.5]) - 2 * Math.log(2)) < 1e-12);
  assert.ok(Math.abs(generatorLoss([0.5], 'saturating') + Math.log(2)) < 1e-12);
  assert.ok(Math.abs(generatorLoss([0.5], 'nonsaturating') - Math.log(2)) < 1e-12);
  // Confident discriminator: saturating gradient vanishes, the other does not.
  assert.equal(generatorGradientScale(0.01, 'saturating'), 0.01);
  assert.equal(generatorGradientScale(0.01, 'nonsaturating'), 0.99);
});

test('gradient starvation measured on frozen generator, trained discriminator', () => {
  const s = lab.starvation;
  assert.ok(s.dFake < 0.2, `D(fake) ${s.dFake}`);
  assert.ok(s.ratio > 4, `gradient norm ratio ${s.ratio}`);
  assert.ok(s.nonsaturatingNorm > s.saturatingNorm);
});

test('balanced regime covers all eight modes at shipped settings', () => {
  assert.equal(balanced.covered, 8);
  assert.ok(balanced.nearFrac > 0.7, `near ${balanced.nearFrac}`);
  assert.ok(Math.abs(balanced.dFake - 0.5) < 0.06, `D(fake) ${balanced.dFake}`);
  assert.ok(balanced.modeJs < 0.01, `mode JS ${balanced.modeJs}`);
});

test('saturating loss trains worse than non-saturating, same seed and budget', () => {
  assert.ok(saturating.nearFrac < balanced.nearFrac - 0.15,
    `sat near ${saturating.nearFrac} vs nonsat ${balanced.nearFrac}`);
  assert.ok(saturating.modeJs > 10 * balanced.modeJs);
  assert.equal(saturating.config.seed, balanced.config.seed);
  assert.equal(saturating.config.steps, balanced.config.steps);
});

test('discriminator-heavy training collapses to four modes with high precision', () => {
  assert.equal(collapsed.covered, 4);
  // Precision rises while coverage halves: samples look better, diversity dies.
  assert.ok(collapsed.nearFrac > balanced.nearFrac, `near ${collapsed.nearFrac}`);
  assert.ok(collapsed.modeJs > 0.1, `mode JS ${collapsed.modeJs}`);
  const dropped = collapsed.shares.filter((s) => s < 0.02);
  assert.equal(dropped.length, 4);
});

test('WGAN-GP at the same budget recovers coverage, at lower precision', () => {
  assert.equal(wgan.covered, 8);
  assert.ok(wgan.modeJs < collapsed.modeJs / 10, `mode JS ${wgan.modeJs}`);
  assert.ok(wgan.nearFrac < collapsed.nearFrac, `near ${wgan.nearFrac}`);
  assert.equal(wgan.config.dSteps, collapsed.config.dSteps);
  assert.equal(wgan.config.steps, collapsed.config.steps);
  assert.equal(wgan.config.seed, collapsed.config.seed);
  assert.equal(wgan.config.lr, collapsed.config.lr);
});

test('FID ranks the collapsed generator above WGAN-GP and shrinks with n', () => {
  // Gaussian feature moments reward precision over coverage on this toy.
  assert.ok(lab.fidByRegime.collapsed.xy < lab.fidByRegime['wgan-gp'].xy);
  assert.ok(lab.fidByRegime.balanced.xy < lab.fidByRegime.collapsed.xy);
  const sizes = lab.fidSizes;
  assert.ok(sizes[0].fid > sizes[sizes.length - 1].fid,
    `real-vs-real FID n=50 ${sizes[0].fid} vs n=5000 ${sizes.at(-1).fid}`);
  // Identical sample sets have zero FID; radius features cannot see modes.
  const real = realSamples(500, 5);
  assert.ok(Math.abs(fid(real, real, 'xy')) < 1e-9);
});

test('gradient penalty parameter gradients match finite differences', () => {
  const { makeNet, forward, gradientPenaltyGrads, zeroGrads } = _internals;
  const rand = createRandom(3);
  const D = makeNet(rand, 2, 8, 1);
  const xhat = [0.7, -1.1];
  const lambda = 10;
  const penalty = () => {
    forward(D, xhat);
    let gx0 = 0; let gx1 = 0;
    for (let j = 0; j < D.hid; j += 1) {
      const dhj = D.W2[j] * (1 - D.h[j] * D.h[j]);
      gx0 += dhj * D.W1[j * 2];
      gx1 += dhj * D.W1[j * 2 + 1];
    }
    return lambda * (Math.hypot(gx0, gx1) - 1) ** 2;
  };
  zeroGrads(D);
  gradientPenaltyGrads(D, xhat, lambda);
  let maxErr = 0;
  for (const k of ['W1', 'b1', 'W2', 'b2']) {
    for (let i = 0; i < D[k].length; i += 1) {
      const orig = D[k][i];
      const eps = 1e-6;
      D[k][i] = orig + eps; const plus = penalty();
      D[k][i] = orig - eps; const minus = penalty();
      D[k][i] = orig;
      maxErr = Math.max(maxErr, Math.abs((plus - minus) / (2 * eps) - D.grads[k][i]));
    }
  }
  assert.ok(maxErr < 1e-6, `max GP grad error ${maxErr}`);
});

test('training is seeded and reproducible', () => {
  const again = trainGan('collapsed');
  assert.deepEqual(again.shares, collapsed.shares);
  const otherSeed = trainGan('collapsed', { seed: 11 });
  assert.notDeepEqual(otherSeed.shares, collapsed.shares);
});
