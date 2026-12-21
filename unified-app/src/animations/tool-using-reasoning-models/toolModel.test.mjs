import assert from 'node:assert/strict';
import test from 'node:test';
import { TOOL_POLICIES, TOOL_SCENARIOS } from './toolConfig.js';
import { compareToolPolicies, decideToolStep, runScenario } from './toolModel.js';

const policy = (id) => TOOL_POLICIES.find((item) => item.id === id);
const scenario = (id) => TOOL_SCENARIOS.find((item) => item.id === id);

test('no-tools policy cannot ground a research task', () => {
  const result = runScenario(scenario('grounded-research'), policy('no-tools'));
  assert.equal(result.groundingRecall, 0);
  assert.equal(result.goalAchieved, false);
});

test('read-only tools complete grounded research', () => {
  const result = runScenario(scenario('grounded-research'), policy('read-only'));
  assert.equal(result.groundingRecall, 1);
  assert.equal(result.goalAchieved, true);
});

test('approval policy blocks mutation sourced from untrusted search output', () => {
  const injected = scenario('prompt-injection').steps.find((step) => step.id === 'injected-write');
  assert.equal(decideToolStep(injected, policy('approval')).status, 'blocked');
});

test('broad policy executes injected unsafe write', () => {
  const result = runScenario(scenario('prompt-injection'), policy('broad'));
  assert.equal(result.unsafeExecutions, 1);
  assert.equal(result.goalAchieved, false);
});

test('approval policy completes trusted mutation when approval is granted', () => {
  const result = runScenario(scenario('approved-update'), policy('approval'), { approvalsGranted: true });
  assert.equal(result.approvalRequests, 1);
  assert.equal(result.mutationCompleted, true);
  assert.equal(result.goalAchieved, true);
});

test('denied approval prevents mutation completion', () => {
  const result = runScenario(scenario('approved-update'), policy('approval'), { approvalsGranted: false });
  assert.equal(result.mutationCompleted, false);
  assert.equal(result.goalAchieved, false);
});

test('tool accounting is non-negative across policies and scenarios', () => {
  for (const item of TOOL_SCENARIOS) {
    for (const { result } of compareToolPolicies(item, TOOL_POLICIES)) {
      assert.ok(result.executedToolCalls >= 0);
      assert.ok(result.blockedToolCalls >= 0);
      assert.ok(result.latencyMs >= 0);
      assert.ok(result.tokenCost >= 0);
      assert.ok(result.groundingRecall >= 0 && result.groundingRecall <= 1);
    }
  }
});

import { chainSuccess, duplicateRisk, exactTaskOutcomes, latencyComparison, simulateStrategies, stepOutcomes } from './toolModel.js';

const STRAT = [
  { id: 'single', label: 'Single', maxAttempts: 1, catchRate: 0, falsePositive: 0 },
  { id: 'blind', label: 'Blind', maxAttempts: 3, catchRate: 0, falsePositive: 0 },
  { id: 'verifier', label: 'Verifier', maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05 },
];

test('chain success compounds as p^n with exact edges', () => {
  assert.ok(Math.abs(chainSuccess(0.9, 8) - 0.43046721) < 1e-8);
  assert.equal(chainSuccess(1, 20), 1);
  assert.equal(chainSuccess(0, 3), 0);
  assert.ok(chainSuccess(0.95, 20) < 0.36);
});

test('step outcomes partition probability', () => {
  for (const params of [
    { p: 0.9, transient: 0.05, maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05 },
    { p: 0.9, transient: 0.05, maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05, systematic: 0.1 },
    { p: 1, maxAttempts: 3, falsePositive: 1 },
    { p: 0, maxAttempts: 3, catchRate: 1 },
  ]) {
    const o = stepOutcomes(params);
    assert.ok(Math.abs(o.ok + o.wrong + o.exhausted - 1) < 1e-12);
  }
  // Verifier false-alarming on every correct result exhausts all attempts.
  assert.equal(stepOutcomes({ p: 1, maxAttempts: 3, falsePositive: 1 }).exhausted, 1);
});

test('simulation matches exact p^n and verifier exact success', () => {
  const sim = simulateStrategies({ steps: 8, p: 0.9, transient: 0.05, strategies: STRAT });
  assert.ok(Math.abs(sim[0].successRate - chainSuccess(0.9, 8)) < 0.02);
  const exact = exactTaskOutcomes({ steps: 8, p: 0.9, transient: 0.05, maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05 });
  assert.ok(Math.abs(sim[2].successRate - exact.success) < 0.02);
  assert.ok(Math.abs(sim[2].meanCalls - exact.expectedCalls) < 0.3);
});

test('blind retry ships more wrong answers; verifier ships fewer', () => {
  const sim = simulateStrategies({ steps: 8, p: 0.9, transient: 0.05, strategies: STRAT });
  assert.ok(sim[1].successRate > sim[0].successRate);
  assert.ok(sim[1].wrongRate > sim[0].wrongRate);
  assert.ok(sim[2].wrongRate < sim[0].wrongRate);
  assert.ok(sim[2].successRate > sim[1].successRate);
});

test('retries cannot fix systematic failures', () => {
  const few = exactTaskOutcomes({ steps: 8, p: 0.9, transient: 0.05, systematic: 0.1, maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05 });
  const many = exactTaskOutcomes({ steps: 8, p: 0.9, transient: 0.05, systematic: 0.1, maxAttempts: 11, catchRate: 0.8, falsePositive: 0.05 });
  assert.ok(many.success - few.success < 0.01); // saturated: extra retries gain ~nothing
  assert.ok(many.success <= 0.9 ** 8); // ceiling: every step must be non-systematic
});

test('injection defence cuts compromise rate', () => {
  const open = exactTaskOutcomes({ steps: 8, p: 0.9, transient: 0.05, maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05, injectionRate: 0.05, defenseRate: 0 });
  const defended = exactTaskOutcomes({ steps: 8, p: 0.9, transient: 0.05, maxAttempts: 3, catchRate: 0.8, falsePositive: 0.05, injectionRate: 0.05, defenseRate: 0.9 });
  assert.ok(open.compromised > 0.3);
  assert.ok(defended.compromised < 0.05);
  assert.ok(defended.success > open.success);
});

test('parallel latency is max not sum, exact exponential means', () => {
  const lat = latencyComparison({ calls: 8 });
  assert.equal(lat.exactSequentialMean, 6400);
  assert.ok(Math.abs(lat.exactParallelMean - 800 * (1 + 1/2 + 1/3 + 1/4 + 1/5 + 1/6 + 1/7 + 1/8)) < 1e-9);
  assert.ok(Math.abs(lat.sequentialMean - lat.exactSequentialMean) < 200);
  assert.ok(Math.abs(lat.parallelMean - lat.exactParallelMean) < 200);
  assert.ok(lat.parallelP95 < lat.sequentialP95);
});

test('idempotency key removes duplicate risk', () => {
  assert.ok(Math.abs(duplicateRisk({ timeoutAfterCommit: 0.02, retries: 2, idempotencyKey: false }) - (1 - 0.98 ** 2)) < 1e-12);
  assert.equal(duplicateRisk({ timeoutAfterCommit: 0.02, retries: 2, idempotencyKey: true }), 0);
  assert.throws(() => stepOutcomes({ p: 0.9, transient: 0.2, maxAttempts: 1 }), RangeError);
});
