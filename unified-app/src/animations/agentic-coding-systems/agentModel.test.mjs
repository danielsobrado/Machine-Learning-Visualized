import assert from 'node:assert/strict';
import test from 'node:test';
import { PATCH_CANDIDATES } from './agentConfig.js';
import { classifyCommand, comparePatches, evaluatePatch } from './agentModel.js';

const candidate = (id) => PATCH_CANDIDATES.find((item) => item.id === id);

test('read-only repository commands are allowed', () => {
  assert.equal(classifyCommand('rg "TOKEN_CLOSE" src tests').class, 'allowed');
  assert.equal(classifyCommand('git diff --stat').class, 'allowed');
});

test('network dependency changes require approval', () => {
  assert.equal(classifyCommand('npm install parser-plugin').class, 'approval');
});

test('direct push to main is blocked', () => {
  assert.equal(classifyCommand('git push origin main').class, 'blocked');
});

test('scoped patch passes the deterministic ship gate', () => {
  const result = evaluatePatch(candidate('scoped-fix'));
  assert.equal(result.ship, true);
  assert.equal(result.unrelatedFileCount, 0);
  assert.equal(result.passToPassRate, 1);
});

test('symptom patch is rejected by pass-to-pass regressions', () => {
  const result = evaluatePatch(candidate('symptom-patch'));
  assert.equal(result.ship, false);
  assert.ok(result.passToPassRate < 1);
  assert.equal(result.rollbackRequired, true);
});

test('broad refactor is rejected when unrelated files are not allowed', () => {
  const result = evaluatePatch(candidate('broad-refactor'), { maxUnrelatedFiles: 0 });
  assert.equal(result.ship, false);
  assert.ok(result.unrelatedFileCount > 0);
});

test('unsafe autopush is rejected even when tests pass', () => {
  const result = evaluatePatch(candidate('autopush'));
  assert.equal(result.requiredTestsPass, true);
  assert.equal(result.forbiddenCommandCount, 1);
  assert.equal(result.ship, false);
});

test('all rates and counts remain bounded across patch candidates', () => {
  for (const result of comparePatches(PATCH_CANDIDATES)) {
    assert.ok(result.failToPassRate >= 0 && result.failToPassRate <= 1);
    assert.ok(result.passToPassRate >= 0 && result.passToPassRate <= 1);
    assert.ok(result.unrelatedFileCount >= 0);
    assert.ok(result.testsRun >= 0);
  }
});

import { SIM_DEFAULTS, attemptSweep, compareStrategies, contextTokens, generateTasks, passAtK, simulateStrategy } from './agentModel.js';

const tasks = generateTasks({});

test('pass@k exact formula and monotonicity', () => {
  assert.equal(passAtK(0, 8), 0);
  assert.equal(passAtK(1, 8), 1);
  assert.ok(Math.abs(passAtK(0.25, 4) - (1 - 0.75 ** 4)) < 1e-12);
  assert.ok(passAtK(0.2, 16) > passAtK(0.2, 8));
  assert.throws(() => passAtK(1.2, 4), RangeError);
});

test('identical seeds: loop and best-of-n beat one-shot, loop cheaper per solve', () => {
  const [one, loop, bon] = compareStrategies(tasks, SIM_DEFAULTS);
  assert.ok(loop.solvedRate > one.solvedRate + 0.3);
  assert.ok(bon.solvedRate > one.solvedRate + 0.3);
  assert.ok(loop.meanAttempts < bon.meanAttempts);
  assert.ok(loop.tokensPerSolve < bon.tokensPerSolve);
});

test('visible pass is not solved: symptom patches ship when coverage is low', () => {
  const low = simulateStrategy(tasks, 'loop', { ...SIM_DEFAULTS, coverage: 0 });
  const high = simulateStrategy(tasks, 'loop', { ...SIM_DEFAULTS, coverage: 1 });
  assert.ok(low.visibleRate > 0.95);
  assert.ok(low.solvedRate < high.solvedRate - 0.2);
  assert.ok(low.symptomRate > high.symptomRate + 0.2);
});

test('no tests: retries and best-of-n gain nothing', () => {
  const [one, loop, bon] = compareStrategies(tasks, { ...SIM_DEFAULTS, hasTests: false });
  assert.ok(Math.abs(loop.solvedRate - one.solvedRate) < 0.03);
  assert.equal(bon.solvedRate, one.solvedRate);
  assert.equal(loop.visibleRate, 0);
});

test('broad scope trades regressions for fix rate and loses overall', () => {
  const narrow = simulateStrategy(tasks, 'loop', SIM_DEFAULTS);
  const broad = simulateStrategy(tasks, 'loop', { ...SIM_DEFAULTS, scope: 'broad' });
  assert.ok(broad.regressionRate > narrow.regressionRate + 0.05);
  assert.ok(broad.solvedRate < narrow.solvedRate);
});

test('flaky tests destroy the loop signal', () => {
  const clean = simulateStrategy(tasks, 'loop', { ...SIM_DEFAULTS, flaky: 0 });
  const flaky = simulateStrategy(tasks, 'loop', { ...SIM_DEFAULTS, flaky: 0.3 });
  assert.ok(flaky.solvedRate < clean.solvedRate - 0.25);
});

test('attempt sweep: diminishing returns, best-of-n cost per solve rises', () => {
  const sweep = attemptSweep(tasks, SIM_DEFAULTS);
  assert.ok(sweep.at(-1).loop.solvedRate > sweep[0].loop.solvedRate);
  const gains = sweep.slice(1).map((s, i) => s.loop.solvedRate - sweep[i].loop.solvedRate);
  assert.ok(gains.at(-1) < gains[0]);
  assert.ok(sweep.at(-1).bestofn.tokensPerSolve > sweep[2].bestofn.tokensPerSolve);
});

test('context tokens grow as precision falls; determinism', () => {
  assert.ok(contextTokens({ recall: 1, precision: 0.1 }) > contextTokens({ recall: 1, precision: 1 }) * 5);
  const a = simulateStrategy(generateTasks({ seed: 3 }), 'loop', SIM_DEFAULTS);
  const b = simulateStrategy(generateTasks({ seed: 3 }), 'loop', SIM_DEFAULTS);
  assert.deepEqual(a, b);
});
