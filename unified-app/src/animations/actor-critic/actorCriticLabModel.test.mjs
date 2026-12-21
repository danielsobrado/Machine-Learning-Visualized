import assert from 'node:assert/strict';
import test from 'node:test';
import {
  estimatorMoments, exactMdp, tdMseOptimalError, trainActorCritic,
} from './actorCriticLabModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('exact gradient matches finite difference of exact J', () => {
  for (const theta of [-1, 0, 1.5]) {
    const fd = (exactMdp(theta + 1e-6).J - exactMdp(theta - 1e-6).J) / 2e-6;
    close(exactMdp(theta).grad, fd, 1e-5);
  }
});

test('action-independent baseline is unbiased at any critic error', () => {
  for (const criticError of [-2, -0.5, 0, 1, 2]) {
    const { rows } = estimatorMoments({ criticError });
    close(rows.baseline.bias, 0, 1e-12);
    close(rows.reinforce.bias, 0, 1e-12);
  }
});

test('TD and Q-critic bias grow linearly with critic error', () => {
  const one = estimatorMoments({ criticError: 1 }).rows;
  const two = estimatorMoments({ criticError: 2 }).rows;
  close(two.td.bias, 2 * one.td.bias, 1e-12);
  close(two.qCritic.bias, 2 * one.qCritic.bias, 1e-12);
  assert.ok(Math.abs(one.td.bias) > 1);
  assert.ok(Math.abs(one.qCritic.bias) > 1);
});

test('exact critic: TD unbiased with lower sd than REINFORCE and baseline', () => {
  const { rows } = estimatorMoments({ criticError: 0 });
  close(rows.td.bias, 0, 1e-12);
  assert.ok(rows.td.sd < rows.baseline.sd);
  assert.ok(rows.baseline.sd < rows.reinforce.sd);
});

test('lambda interpolates TD bias to zero at lambda=1', () => {
  const biases = [0, 0.5, 0.8, 0.95, 1].map(
    (lambda) => Math.abs(estimatorMoments({ criticError: 1, lambda }).rows.lambdaReturn.bias),
  );
  for (let i = 1; i < biases.length; i += 1) assert.ok(biases[i] < biases[i - 1]);
  close(biases[4], 0, 1e-12);
  // lambda=1 lambda-return equals the baseline estimator exactly
  const { rows } = estimatorMoments({ criticError: 1, lambda: 1 });
  close(rows.lambdaReturn.sd, rows.baseline.sd, 1e-12);
});

test('aliased critic biases TD but not the baseline use of the same critic', () => {
  const { rows } = estimatorMoments({ criticMode: 'alias' });
  close(rows.baseline.bias, 0, 1e-12);
  assert.ok(Math.abs(rows.td.bias) > 0.1);
});

test('TD-MSE-optimal critic error is nonzero and biases the actor', () => {
  const opt = tdMseOptimalError(0);
  assert.ok(Math.abs(opt.err) > 0.03);
  assert.ok(opt.tdMse < opt.tdMseAtZero);
  assert.ok(Math.abs(opt.tdBias) > 0.05);
});

test('off-policy: raw estimator biased, IS unbiased with larger sd', () => {
  const { rows } = estimatorMoments({ behaviorShift: 1 });
  assert.ok(Math.abs(rows.offPolicyRaw.bias) > 0.3);
  close(rows.offPolicyIS.bias, 0, 1e-12);
  assert.ok(rows.offPolicyIS.sd > rows.offPolicyRaw.sd);
});

test('training: slow critic hurts TD, aliased critic plateaus, baseline insensitive', () => {
  const tdSlow = trainActorCritic({ method: 'td', beta: 0.005 });
  const tdFast = trainActorCritic({ method: 'td', beta: 0.3 });
  const aliasFast = trainActorCritic({ method: 'alias', beta: 0.3 });
  const reinfSlow = trainActorCritic({ method: 'reinforce', beta: 0.005 });
  assert.ok(tdFast.meanJ > tdSlow.meanJ + 0.1);
  assert.ok(aliasFast.meanJ < tdFast.meanJ - 0.1);
  assert.ok(reinfSlow.meanJ > tdSlow.meanJ + 0.1);
});

test('training is deterministic under fixed seeds', () => {
  const a = trainActorCritic({ method: 'td', beta: 0.05 });
  const b = trainActorCritic({ method: 'td', beta: 0.05 });
  close(a.meanJ, b.meanJ, 0);
});
