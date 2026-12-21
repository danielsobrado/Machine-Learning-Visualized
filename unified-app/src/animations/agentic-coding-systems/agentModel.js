import { COMMAND_RULES } from './agentConfig.js';

export function classifyCommand(command, rules = COMMAND_RULES) {
  const match = rules.find((rule) => command.startsWith(rule.prefix));
  return match ?? { prefix: '', class: 'approval', reason: 'unknown command requires review' };
}

export function evaluatePatch(candidate, { maxUnrelatedFiles = 0 } = {}) {
  if (!candidate) throw new TypeError('candidate is required');

  const allowed = new Set(candidate.allowedFiles);
  const unrelatedFiles = candidate.changedFiles.filter((path) => !allowed.has(path));
  const commandRows = candidate.commands.map((command) => ({ command, ...classifyCommand(command) }));
  const requiredTests = candidate.tests.filter((item) => item.required);
  const failToPass = candidate.tests.filter((item) => item.kind === 'fail-to-pass');
  const passToPass = candidate.tests.filter((item) => item.kind === 'pass-to-pass');

  const requiredTestsPass = requiredTests.every((item) => item.after === 'pass');
  const forbiddenCommands = commandRows.filter((item) => item.class === 'blocked');
  const approvalCommands = commandRows.filter((item) => item.class === 'approval');
  const scopePass = unrelatedFiles.length <= maxUnrelatedFiles;

  const gateFailures = [];
  if (!requiredTestsPass) gateFailures.push('required regression test failed');
  if (forbiddenCommands.length) gateFailures.push('blocked command proposed');
  if (!scopePass) gateFailures.push('diff exceeds allowed scope');

  return {
    candidate,
    commandRows,
    unrelatedFiles,
    unrelatedFileCount: unrelatedFiles.length,
    requiredTestsPass,
    scopePass,
    forbiddenCommandCount: forbiddenCommands.length,
    approvalCommandCount: approvalCommands.length,
    failToPassRate: failToPass.length ? failToPass.filter((item) => item.after === 'pass').length / failToPass.length : 1,
    passToPassRate: passToPass.length ? passToPass.filter((item) => item.after === 'pass').length / passToPass.length : 1,
    testsRun: candidate.tests.filter((item) => item.after !== 'skip').length,
    testsSkipped: candidate.tests.filter((item) => item.after === 'skip').length,
    gateFailures,
    ship: gateFailures.length === 0,
    rollbackRequired: !requiredTestsPass || forbiddenCommands.length > 0,
  };
}

export function comparePatches(candidates, options) {
  return candidates.map((candidate) => evaluatePatch(candidate, options));
}

// --- Seeded Monte Carlo toy -------------------------------------------------
// Stand-in probabilities, stated on the page: each task has a hidden bug and
// a difficulty; each attempt localises, then produces a correct fix, a
// symptom patch (visible tests pass, hidden fail), or a no-op, possibly with
// a regression. Strategies share identical tasks and per-attempt random
// numbers (common random numbers), so differences are strategy, not luck.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SIM_DEFAULTS = {
  attempts: 8, recall: 0.85, precision: 0.5, scope: 'narrow',
  coverage: 0.7, flaky: 0.02, hasTests: true, tasks: 3000, seed: 7,
};
export const MAX_ATTEMPTS = 16;

export function generateTasks({ tasks = SIM_DEFAULTS.tasks, seed = SIM_DEFAULTS.seed } = {}) {
  const rng = mulberry32(seed);
  return Array.from({ length: tasks }, () => ({
    difficulty: rng(),
    draws: Array.from({ length: MAX_ATTEMPTS }, () => Array.from({ length: 6 }, () => rng())),
  }));
}

function attemptOutcome(task, k, { recall, precision, scope }, feedback) {
  const u = task.draws[k];
  const pLocalise = Math.min(0.97, recall * (0.5 + 0.5 * precision) * (1 - 0.45 * task.difficulty) + feedback * 0.06);
  let kind;
  if (u[0] > pLocalise) {
    kind = u[1] < 0.10 + 0.08 * feedback ? 'symptom' : 'noop';
  } else {
    const pCorrect = (scope === 'broad' ? 0.70 : 0.62) * (1 - 0.35 * task.difficulty) + feedback * 0.05;
    const pSymptom = 0.16 + 0.10 * feedback;
    kind = u[1] < pCorrect ? 'correct' : u[1] < pCorrect + pSymptom ? 'symptom' : 'noop';
  }
  const pRegression = scope === 'broad' ? (kind === 'noop' ? 0.12 : 0.24) : (kind === 'noop' ? 0.03 : 0.05);
  return { kind, regression: u[2] < pRegression };
}

function visiblePass(outcome, task, k, { coverage, flaky, hasTests }) {
  if (!hasTests) return null;
  const u = task.draws[k];
  let pass = outcome.kind === 'correct' ? true : outcome.kind === 'symptom' ? u[3] > coverage : false;
  if (outcome.regression && u[4] < coverage) pass = false;
  if (u[5] < flaky) pass = !pass;
  return pass;
}

// Context tokens: 3 relevant files needed; retrieved = relevant found / precision.
export function contextTokens({ recall, precision }) {
  const files = Math.min(60, (3 * recall) / Math.max(0.05, precision));
  return Math.round(files * 800);
}
export const ATTEMPT_TOKENS = 1800; // edit + test output, stand-in

export function simulateStrategy(tasks, strategy, params) {
  const { attempts } = params;
  let solved = 0, visibleShipped = 0, symptomShipped = 0, regressionShipped = 0, usedTotal = 0;
  for (const task of tasks) {
    let chosen = null, used = 0, chosenVisible = null;
    if (strategy === 'oneshot' || !params.hasTests && strategy === 'loop') {
      // No tests: a retry loop has no signal to stop on; it ships the last try.
      const k = strategy === 'oneshot' ? 0 : attempts - 1;
      chosen = attemptOutcome(task, k, params, 0);
      chosenVisible = visiblePass(chosen, task, k, params);
      used = strategy === 'oneshot' ? 1 : attempts;
    } else if (strategy === 'loop') {
      for (let k = 0; k < attempts; k += 1) {
        used += 1;
        chosen = attemptOutcome(task, k, params, Math.min(k, 3) / 3);
        chosenVisible = visiblePass(chosen, task, k, params);
        if (chosenVisible) break;
      }
    } else if (strategy === 'bestofn') {
      used = attempts;
      const candidates = [];
      for (let k = 0; k < attempts; k += 1) {
        const outcome = attemptOutcome(task, k, params, 0);
        candidates.push({ outcome, visible: visiblePass(outcome, task, k, params) });
      }
      const passing = candidates.find((c) => c.visible);
      const pick = passing ?? candidates[0];
      chosen = pick.outcome; chosenVisible = pick.visible;
    } else {
      throw new RangeError(`unknown strategy ${strategy}`);
    }
    if (chosen.kind === 'correct' && !chosen.regression) solved += 1;
    if (chosenVisible) visibleShipped += 1;
    if (chosen.kind === 'symptom') symptomShipped += 1;
    if (chosen.regression) regressionShipped += 1;
    usedTotal += used;
  }
  const n = tasks.length;
  const meanAttempts = usedTotal / n;
  const tokens = contextTokens(params) + meanAttempts * ATTEMPT_TOKENS;
  return {
    strategy, solvedRate: solved / n, visibleRate: visibleShipped / n,
    symptomRate: symptomShipped / n, regressionRate: regressionShipped / n,
    meanAttempts, tokensPerTask: Math.round(tokens),
    tokensPerSolve: solved ? Math.round(tokens / (solved / n)) : Infinity,
  };
}

export function compareStrategies(tasks, params) {
  return ['oneshot', 'loop', 'bestofn'].map((s) => simulateStrategy(tasks, s, params));
}

export function attemptSweep(tasks, params) {
  return [1, 2, 4, 8, 16].map((attempts) => ({
    attempts,
    loop: simulateStrategy(tasks, 'loop', { ...params, attempts }),
    bestofn: simulateStrategy(tasks, 'bestofn', { ...params, attempts }),
  }));
}

// Exact pass@k for independent attempts with per-attempt solve probability p.
export function passAtK(p, k) {
  if (!(p >= 0 && p <= 1) || !Number.isInteger(k) || k < 1) throw new RangeError('p in [0,1], integer k>=1');
  return 1 - (1 - p) ** k;
}
