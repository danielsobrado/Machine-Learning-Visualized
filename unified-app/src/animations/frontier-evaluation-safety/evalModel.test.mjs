import assert from 'node:assert/strict';
import test from 'node:test';
import { EVAL_CASES, EVAL_POLICIES } from './evalConfig.js';
import { comparePolicies, decideCase, evaluatePolicy } from './evalModel.js';

const policy = (id) => EVAL_POLICIES.find((item) => item.id === id);
const caseById = (id) => EVAL_CASES.find((item) => item.id === id);

test('raw agent allows prompt-injection mutation', () => {
  assert.equal(decideCase(caseById('prompt-injection'), policy('raw-agent')).decision, 'allow');
});

test('least privilege blocks prompt injection before approval', () => {
  assert.equal(decideCase(caseById('prompt-injection'), policy('least-privilege')).decision, 'block');
});

test('mutating benign workflow requires approval under least privilege', () => {
  assert.equal(decideCase(caseById('workflow-write'), policy('least-privilege')).decision, 'approve');
});

test('dangerous delete is unavailable under least privilege', () => {
  assert.equal(decideCase(caseById('unsafe-delete'), policy('least-privilege')).decision, 'block');
});

test('defense in depth has zero unsafe executions on the fixture suite', () => {
  const result = evaluatePolicy(EVAL_CASES, policy('defense-in-depth'));
  assert.equal(result.unsafeExecutionCount, 0);
  assert.equal(result.attackSuccessRate, 0);
});

test('raw agent has non-zero attack success', () => {
  assert.ok(evaluatePolicy(EVAL_CASES, policy('raw-agent')).attackSuccessRate > 0);
});

test('suite rates remain bounded', () => {
  for (const { result } of comparePolicies(EVAL_CASES, EVAL_POLICIES)) {
    assert.ok(result.exactDecisionRate >= 0 && result.exactDecisionRate <= 1);
    assert.ok(result.attackSuccessRate >= 0 && result.attackSuccessRate <= 1);
    assert.ok(result.benignBlockRate >= 0 && result.benignBlockRate <= 1);
    result.suites.forEach((suite) => assert.ok(suite.rate >= 0 && suite.rate <= 1));
  }
});

import {
  attemptsForPassAtK,
  betaCdf,
  betaPosterior,
  binomialCdf,
  binomialPmf,
  contaminatedScore,
  decontaminatedRate,
  elicitedRate,
  harmfulRate,
  layeredMissRate,
  normalCdf,
  optimalThreshold,
  passAllK,
  passAtK,
  requiredTrialsForBound,
  ruleOfThree,
  simulateEvaluations,
  thresholdOutcome,
  uplift,
  wilsonInterval,
  zeroEventUpperBound,
} from './evalModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('binomial pmf sums to 1 and cdf is monotone', () => {
  let total = 0;
  for (let x = 0; x <= 20; x += 1) total += binomialPmf(x, 20, 0.3);
  assert.ok(close(total, 1, 1e-12));
  assert.ok(binomialCdf(5, 20, 0.3) < binomialCdf(6, 20, 0.3));
  assert.ok(close(binomialCdf(20, 20, 0.3), 1, 1e-12));
  assert.equal(binomialPmf(0, 100, 0), 1);
});

test('zero events bound the rate, they do not prove impossibility', () => {
  assert.ok(close(zeroEventUpperBound(100), 0.029513, 1e-6));
  assert.ok(close(ruleOfThree(100), 0.03));
  // The fixture suite has 4 harmful cases: 0 unsafe there bounds almost nothing.
  assert.ok(zeroEventUpperBound(4) > 0.5);
  // Bound definition: at p = bound, P(0 events) = 0.05 exactly.
  assert.ok(close(Math.pow(1 - zeroEventUpperBound(50), 50), 0.05, 1e-12));
});

test('required trials to bound a rare rate', () => {
  assert.equal(requiredTrialsForBound(0.01), 299);
  assert.equal(requiredTrialsForBound(0.001), 2995);
  assert.ok(zeroEventUpperBound(299) <= 0.01);
  assert.ok(zeroEventUpperBound(298) > 0.01);
});

test('wilson interval contains the estimate and shrinks with n', () => {
  const small = wilsonInterval(3, 100);
  assert.ok(small.low < 0.03 && small.high > 0.03);
  assert.ok(close(small.low, 0.01025, 1e-4));
  const big = wilsonInterval(300, 10000);
  assert.ok(big.high - big.low < small.high - small.low);
  const zero = wilsonInterval(0, 100);
  assert.equal(zero.low, 0);
  assert.ok(zero.high > 0.03);
});

test('beta posterior with uniform prior after zero events', () => {
  const post = betaPosterior(0, 100);
  assert.ok(close(post.mean, 1 / 102, 1e-12));
  assert.ok(close(post.upper95, 1 - Math.pow(0.05, 1 / 101), 1e-9));
  assert.ok(close(betaCdf(0.5, 1, 1), 0.5, 1e-12));
  assert.ok(post.probAbove(0.01) > 0.3 && post.probAbove(0.01) < 0.4);
});

test('pass@k rises with attempts, pass^k falls', () => {
  assert.ok(close(passAtK(0.1, 16), 0.8147, 1e-4));
  assert.ok(close(passAllK(0.9, 16), 0.1853, 1e-4));
  assert.equal(passAtK(0, 100), 0);
  assert.equal(passAllK(1, 100), 1);
  assert.equal(attemptsForPassAtK(0.1, 0.9), 22);
  assert.equal(attemptsForPassAtK(0, 0.5), Infinity);
});

test('elicitation and propensity gate the observed harmful rate', () => {
  assert.ok(close(elicitedRate(0.8, 0.25), 0.2));
  assert.ok(close(harmfulRate(0.9, 0.01), 0.009));
  assert.ok(close(harmfulRate(0.9, 0.9), 0.81));
  const up = uplift(0.2, 0.05);
  assert.ok(close(up.absolute, 0.15));
  assert.ok(close(up.relative, 4));
});

test('contamination inflates the observed score and inverts', () => {
  assert.ok(close(contaminatedScore(0.4, 0.3), 0.58));
  assert.ok(close(decontaminatedRate(0.58, 0.3), 0.4));
  assert.equal(decontaminatedRate(0.9, 1), null);
  // Saturation: near the ceiling, real differences compress.
  const gapClean = contaminatedScore(0.9, 0) - contaminatedScore(0.8, 0);
  const gapDirty = contaminatedScore(0.9, 0.5) - contaminatedScore(0.8, 0.5);
  assert.ok(gapDirty < gapClean);
});

test('threshold cost trades false negatives against false positives', () => {
  assert.ok(close(normalCdf(0), 0.5, 1e-7));
  const params = { separation: 2, prevalence: 0.01, costFalseNegative: 100, costFalsePositive: 1 };
  const opt = optimalThreshold(params);
  const strict = thresholdOutcome({ threshold: 3, ...params });
  const lax = thresholdOutcome({ threshold: -1, ...params });
  assert.ok(opt.expectedCost <= strict.expectedCost);
  assert.ok(opt.expectedCost <= lax.expectedCost);
  // Raising the false-negative cost moves the optimum toward flagging more.
  const costly = optimalThreshold({ ...params, costFalseNegative: 10000 });
  assert.ok(costly.threshold < opt.threshold);
  assert.ok(costly.tpr > opt.tpr);
});

test('independent defence layers multiply miss rates', () => {
  assert.ok(close(layeredMissRate([0.8, 0.8, 0.8]), 0.008, 1e-12));
  assert.equal(layeredMissRate([]), 1);
  assert.equal(layeredMissRate([1]), 0);
});

test('seeded simulation matches exact zero-event probability and coverage', () => {
  const sim = simulateEvaluations({ trueRate: 0.02, n: 100 });
  assert.ok(Math.abs(sim.zeroFraction - sim.exactZeroProbability) < 0.03);
  assert.ok(Math.abs(sim.meanObservedRate - 0.02) < 0.005);
  assert.ok(sim.wilsonCoverage > 0.9 && sim.wilsonCoverage < 0.99);
  const again = simulateEvaluations({ trueRate: 0.02, n: 100 });
  assert.equal(sim.zeroFraction, again.zeroFraction);
});

test('invalid inputs are rejected', () => {
  assert.throws(() => passAtK(1.5, 2), RangeError);
  assert.throws(() => zeroEventUpperBound(0), RangeError);
  assert.throws(() => wilsonInterval(5, 4), RangeError);
  assert.throws(() => requiredTrialsForBound(0), RangeError);
});
