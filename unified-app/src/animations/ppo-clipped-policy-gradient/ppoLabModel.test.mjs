import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareVariants, exactObjective, gae, gaeMse, klEstimators,
  normalizeAdvantages, surrogateSlope, valueClipLoss, collectBatch,
} from './ppoLabModel.js';

test('gradient regions: slope is A inside, 0 in helpful-clip region, A wrong-way', () => {
  assert.equal(surrogateSlope(1.0, 2, 0.2), 2);
  assert.equal(surrogateSlope(1.5, 2, 0.2), 0); // positive A, ratio too high
  assert.equal(surrogateSlope(0.5, 2, 0.2), 2); // positive A, wrong-way: still pushes back
  assert.equal(surrogateSlope(0.5, -2, 0.2), 0); // negative A, ratio too low
  assert.equal(surrogateSlope(1.5, -2, 0.2), -2); // negative A, wrong-way
});

test('shared parameter: clipped ratios exceed 1+epsilon, KL not bounded by clip', () => {
  const c = compareVariants({ learningRate: 3, epochs: 10, epsilon: 0.2 });
  const clipped = c.variants.find((v) => v.mode === 'clipped');
  assert.ok(clipped.final.maxRatio > 1.2, `maxRatio ${clipped.final.maxRatio}`);
  assert.ok(clipped.final.clipFraction > 0);
  assert.ok(clipped.final.activeFraction < 1);
});

test('unclipped epochs drift far in KL; clipped and KL-penalty stay closer', () => {
  const c = compareVariants({ learningRate: 3, epochs: 10 });
  const by = Object.fromEntries(c.variants.map((v) => [v.mode, v.final]));
  assert.ok(by.unclipped.exactKl > 10 * by.clipped.exactKl);
  assert.ok(by.kl.exactKl < by.unclipped.exactKl);
  assert.ok(by.clipped.exactJ > c.startJ);
  assert.ok(exactObjective(1.5) > exactObjective(4)); // interior optimum: overshoot loses
});

test('KL estimators: k3 non-negative and closer than k1; k1 can be negative per-sample', () => {
  const batch = collectBatch({ batchSize: 256 });
  const est = klEstimators(batch, 0.35);
  assert.ok(est.minK1 < 0);
  assert.ok(Math.abs(est.k3 - est.exact) < Math.abs(est.k1 - est.exact));
  const zero = klEstimators(batch, 0);
  assert.ok(Math.abs(zero.exact) < 1e-12 && Math.abs(zero.k1) < 1e-12 && Math.abs(zero.k3) < 1e-12);
});

test('GAE limits: lambda=0 is TD residual, lambda=1 is return minus baseline', () => {
  const rewards = [1, 0, 2];
  const values = [0.5, 0.4, 0.3, 0];
  const g0 = gae(rewards, values, { gamma: 1, lambda: 0 });
  assert.ok(Math.abs(g0.advantages[0] - (1 + 0.4 - 0.5)) < 1e-12);
  const g1 = gae(rewards, values, { gamma: 1, lambda: 1 });
  assert.ok(Math.abs(g1.advantages[0] - (3 - 0.5)) < 1e-12);
});

test('GAE bias-variance: lambda cuts critic bias, raises variance; noise flips optimum', () => {
  const lo = gaeMse({ lambda: 0 });
  const hi = gaeMse({ lambda: 1 });
  assert.ok(Math.abs(hi.mean) < Math.abs(lo.mean));
  assert.ok(hi.variance > 5 * lo.variance);
  assert.ok(gaeMse({ lambda: 0, noise: 1 }).mse < gaeMse({ lambda: 0.95, noise: 1 }).mse);
  assert.ok(gaeMse({ lambda: 0.95, noise: 0.2 }).mse < gaeMse({ lambda: 0, noise: 0.2 }).mse);
});

test('value clipping takes max of losses; normalization degenerate guard', () => {
  const v = valueClipLoss({ oldValue: 1, newValue: 2, target: 0, clip: 0.2 });
  assert.equal(v.clippedValue, 1.2);
  assert.equal(v.loss, v.unclipped);
  assert.equal(normalizeAdvantages([2, 2, 2]).degenerate, true);
  const n = normalizeAdvantages([1, 3]);
  assert.deepEqual(n.normalized, [-1, 1]);
});
