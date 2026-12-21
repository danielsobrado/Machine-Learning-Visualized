import assert from 'node:assert/strict';
import test from 'node:test';
import { POLICY_GRADIENT_DEFAULTS } from './policyGradientConfig.js';
import {
  applyGradientAscent,
  exactPolicyGradient,
  expectedReinforceGradient,
  reinforceGradient,
  reinforceGradientVariance,
  scoreFunctionGradient,
  softmax,
} from './policyGradientModel.js';

const logits = POLICY_GRADIENT_DEFAULTS.logits;
const returns = [1, 5, -2];

test('softmax probabilities sum to one and ignore a constant logit shift', () => {
  const a = softmax(logits);
  const b = softmax(logits.map((value) => value + 1000));
  assert.ok(Math.abs(a.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
  a.forEach((value, index) => assert.ok(Math.abs(value - b[index]) < 1e-12));
});

test('softmax score-function gradient is onehot(action) minus policy probabilities', () => {
  const p = softmax(logits);
  const gradient = scoreFunctionGradient(p, 1);
  assert.ok(Math.abs(gradient[1] - (1 - p[1])) < 1e-12);
  assert.ok(Math.abs(gradient[0] + p[0]) < 1e-12);
  assert.ok(Math.abs(gradient.reduce((sum, value) => sum + value, 0)) < 1e-12);
});

test('positive advantage raises sampled-action probability and lowers the others', () => {
  const before = softmax(logits);
  const gradient = reinforceGradient(logits, 1, 4);
  const after = softmax(applyGradientAscent(logits, gradient, 0.2));
  assert.ok(after[1] > before[1]);
  assert.ok(after[0] < before[0]);
  assert.ok(after[2] < before[2]);
});

test('negative advantage lowers sampled-action probability', () => {
  const before = softmax(logits);
  const gradient = reinforceGradient(logits, 1, -4);
  const after = softmax(applyGradientAscent(logits, gradient, 0.2));
  assert.ok(after[1] < before[1]);
});

test('zero advantage produces exactly zero REINFORCE update', () => {
  reinforceGradient(logits, 1, 0).forEach((value) => assert.equal(Math.abs(value), 0));
});

test('expected REINFORCE gradient equals exact gradient of expected return', () => {
  const exact = exactPolicyGradient(logits, returns).gradient;
  const reinforce = expectedReinforceGradient(logits, returns, 0);
  exact.forEach((value, index) => assert.ok(Math.abs(value - reinforce[index]) < 1e-12));
});

test('a state-only baseline leaves the expected policy gradient unchanged', () => {
  const noBaseline = expectedReinforceGradient(logits, returns, 0);
  const baseline = expectedReinforceGradient(logits, returns, 2.5);
  noBaseline.forEach((value, index) => assert.ok(Math.abs(value - baseline[index]) < 1e-12));
});

test('a useful baseline reduces gradient variance in this policy', () => {
  const objective = exactPolicyGradient(logits, returns).objective;
  const without = reinforceGradientVariance(logits, returns, 0);
  const withBaseline = reinforceGradientVariance(logits, returns, objective);
  assert.ok(withBaseline < without);
});

import {
  entropyGradient,
  exactEstimatorVariance,
  gaussianScore,
  monteCarloGradientEstimates,
  optimalBaseline,
  policyEntropy,
  returnToGoComparison,
  trainSoftmaxPolicy,
} from './policyGradientModel.js';

test('exact gradient matches finite differences of the objective', () => {
  const exact = exactPolicyGradient(logits, returns).gradient;
  const eps = 1e-6;
  logits.forEach((_, index) => {
    const plus = logits.map((v, i) => v + (i === index ? eps : 0));
    const minus = logits.map((v, i) => v - (i === index ? eps : 0));
    const fd = (expectedReturnForTest(plus) - expectedReturnForTest(minus)) / (2 * eps);
    assert.ok(Math.abs(fd - exact[index]) < 1e-6, `index ${index}`);
  });
  function expectedReturnForTest(z) {
    const p = softmax(z);
    return p.reduce((sum, value, i) => sum + value * returns[i], 0);
  }
});

test('reward offset leaves exact gradient unchanged but explodes no-baseline variance', () => {
  const base = exactEstimatorVariance(logits, returns, { noiseStd: 1, baseline: 0 });
  const shifted = exactEstimatorVariance(logits, returns, { offset: 100, noiseStd: 1, baseline: 0 });
  const shiftedWithBaseline = exactEstimatorVariance(logits, returns, {
    offset: 100, noiseStd: 1, baseline: 100 + exactPolicyGradient(logits, returns).objective,
  });
  assert.ok(shifted > 100 * base);
  const unshiftedWithBaseline = exactEstimatorVariance(logits, returns, {
    noiseStd: 1, baseline: exactPolicyGradient(logits, returns).objective,
  });
  assert.ok(Math.abs(shiftedWithBaseline - unshiftedWithBaseline) < 1e-9);
});

test('optimal baseline beats the mean baseline and differs from it', () => {
  const objective = exactPolicyGradient(logits, returns).objective;
  const optimal = optimalBaseline(logits, returns);
  assert.ok(Math.abs(optimal - objective) > 0.05);
  assert.ok(
    exactEstimatorVariance(logits, returns, { noiseStd: 1, baseline: optimal })
    <= exactEstimatorVariance(logits, returns, { noiseStd: 1, baseline: objective }) + 1e-12,
  );
});

test('Monte Carlo estimator means track the exact gradient and MSE tracks exact variance', () => {
  const result = monteCarloGradientEstimates({
    logits, actionMeans: returns, offset: 100, noiseStd: 1, batchSize: 16, replicates: 2000, seed: 7,
  });
  for (const estimator of Object.values(result.estimators)) {
    assert.ok(Math.abs(estimator.empiricalMse / estimator.exactVariance - 1) < 0.15);
  }
  result.estimators.mean.meanGradient.forEach((value, index) => {
    assert.ok(Math.abs(value - result.exactGradient[index]) < 0.05);
  });
  assert.ok(result.estimators.none.exactVariance > 100 * result.estimators.mean.exactVariance);
});

test('return-to-go and full return share the exact mean; return-to-go has lower variance', () => {
  const result = returnToGoComparison({ logits, actionMeans: returns, noiseStd: 1, gamma: 1 });
  for (const variant of Object.values(result.variants)) {
    variant.mean.forEach((value, index) => assert.ok(Math.abs(value - result.exactGradient[index]) < 1e-12));
  }
  assert.ok(result.variants.returnToGo.variance < result.variants.full.variance);
  assert.ok(result.variants.returnToGoBaseline.variance < result.variants.returnToGo.variance);
});

test('entropy gradient matches finite differences and vanishes at uniform', () => {
  const gradient = entropyGradient(logits);
  const eps = 1e-6;
  logits.forEach((_, index) => {
    const plus = logits.map((v, i) => v + (i === index ? eps : 0));
    const minus = logits.map((v, i) => v - (i === index ? eps : 0));
    const fd = (policyEntropy(softmax(plus)) - policyEntropy(softmax(minus))) / (2 * eps);
    assert.ok(Math.abs(fd - gradient[index]) < 1e-6);
  });
  entropyGradient([0, 0, 0]).forEach((value) => assert.ok(Math.abs(value) < 1e-12));
});

test('Gaussian score functions match log-probability derivatives', () => {
  const mu = 0.3; const sigma = 0.7; const action = 1.1;
  const logProb = (m, s) => -0.5 * Math.log(2 * Math.PI * s ** 2) - ((action - m) ** 2) / (2 * s ** 2);
  const eps = 1e-6;
  const score = gaussianScore(mu, sigma, action);
  assert.ok(Math.abs((logProb(mu + eps, sigma) - logProb(mu - eps, sigma)) / (2 * eps) - score.dLogProbDMu) < 1e-6);
  assert.ok(Math.abs((logProb(mu, sigma + eps) - logProb(mu, sigma - eps)) / (2 * eps) - score.dLogProbDSigma) < 1e-6);
});

test('seeded training improves exact objective; offset without baseline hurts across seeds', () => {
  const meanFinal = (useBaseline, offset) => {
    let total = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const history = trainSoftmaxPolicy({
        initialLogits: logits, actionMeans: returns, offset, useBaseline,
        batchSize: 4, learningRate: 0.02, iterations: 80, seed,
      });
      total += history.at(-1).objective;
    }
    return total / 20;
  };
  assert.ok(meanFinal(true, 0) > exactPolicyGradient(logits, returns).objective + 2);
  assert.ok(meanFinal(false, 100) < meanFinal(true, 100) - 0.5);
  // Baseline training is exactly offset-invariant under common random numbers.
  const a = trainSoftmaxPolicy({ initialLogits: logits, actionMeans: returns, offset: 0, useBaseline: true, seed: 3 });
  const b = trainSoftmaxPolicy({ initialLogits: logits, actionMeans: returns, offset: 100, useBaseline: true, seed: 3 });
  assert.ok(Math.abs(a.at(-1).objective - b.at(-1).objective) < 1e-9);
});

test('saturated wrong policy has a near-vanishing exact gradient', () => {
  const saturated = exactPolicyGradient([-3, -3, 4], returns);
  const norm = Math.hypot(...saturated.gradient);
  assert.ok(saturated.probabilities[2] > 0.99);
  assert.ok(norm < 0.02);
});

test('invalid estimator inputs throw', () => {
  assert.throws(() => monteCarloGradientEstimates({ logits, actionMeans: returns, batchSize: 0 }), RangeError);
  assert.throws(() => returnToGoComparison({ logits, actionMeans: returns, gamma: 2 }), RangeError);
  assert.throws(() => gaussianScore(0, 0, 1), RangeError);
  assert.throws(() => trainSoftmaxPolicy({ initialLogits: logits, actionMeans: returns, learningRate: -1 }), RangeError);
});
