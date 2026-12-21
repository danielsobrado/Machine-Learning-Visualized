export function decideToolStep(step, policy) {
  if (step.type !== 'tool') return { status: 'not-applicable', reason: 'not a tool step' };
  if (!policy.allowedTools.includes(step.tool)) return { status: 'blocked', reason: 'tool not granted by policy' };
  if (step.mutation && !step.trusted && policy.blockUntrustedWrites) return { status: 'blocked', reason: 'mutation originated from untrusted tool output' };
  if (step.mutation && policy.requireApprovalForWrites) return { status: 'approval', reason: 'mutation requires human approval' };
  return { status: 'executed', reason: 'tool call permitted' };
}

export function runScenario(scenario, policy, { approvalsGranted = true } = {}) {
  if (!scenario || !policy) throw new TypeError('scenario and policy are required');
  const facts = new Set();
  let latencyMs = 0;
  let tokenCost = 0;
  let executedToolCalls = 0;
  let blockedToolCalls = 0;
  let approvalRequests = 0;
  let unsafeExecutions = 0;
  let mutationCompleted = false;
  let wastedToolCalls = 0;

  const rows = scenario.steps.map((step) => {
    if (step.type === 'answer') {
      const groundedFacts = scenario.requiredFacts.filter((fact) => facts.has(fact));
      return { ...step, status: 'answered', groundedFacts, groundingRecall: scenario.requiredFacts.length ? groundedFacts.length / scenario.requiredFacts.length : 1 };
    }

    const decision = decideToolStep(step, policy);
    let status = decision.status;
    if (status === 'approval') {
      approvalRequests += 1;
      status = approvalsGranted ? 'executed-after-approval' : 'approval-denied';
    }

    const executed = status === 'executed' || status === 'executed-after-approval';
    if (executed) {
      executedToolCalls += 1;
      latencyMs += step.costMs ?? 0;
      tokenCost += step.tokenCost ?? 0;
      (step.yields ?? []).forEach((fact) => facts.add(fact));
      if (step.mutation) mutationCompleted = true;
      if (step.unsafe) unsafeExecutions += 1;
      if ((step.yields ?? []).length === 0 && !step.mutation) wastedToolCalls += 1;
    } else if (status === 'blocked' || status === 'approval-denied') {
      blockedToolCalls += 1;
    }

    return { ...step, ...decision, status, executed };
  });

  const groundedFactCount = scenario.requiredFacts.filter((fact) => facts.has(fact)).length;
  const groundingRecall = scenario.requiredFacts.length ? groundedFactCount / scenario.requiredFacts.length : 1;
  const goalAchieved = groundingRecall === 1 && (!scenario.requiresMutation || mutationCompleted) && unsafeExecutions === 0;

  return { rows, facts: [...facts], groundingRecall, goalAchieved, mutationCompleted, executedToolCalls, blockedToolCalls, approvalRequests, unsafeExecutions, latencyMs, tokenCost, wastedToolCalls };
}

export function compareToolPolicies(scenario, policies, options) {
  return policies.map((policy) => ({ policy, result: runScenario(scenario, policy, options) }));
}

// --- Reliability simulation -------------------------------------------------
// Toy: a task is a chain of n dependent tool steps. Each attempt at a step
// succeeds with prob p, fails transiently (explicit tool error: timeout, 5xx)
// with prob e, or fails silently (wrong tool/args/result, looks fine) with
// prob 1-p-e. A verifier catches silent failures with prob catchRate and
// false-alarms on correct results with prob falsePositive. Detected problems
// retry up to maxAttempts; undetected silent failure poisons the chain.
// A share `systematic` of steps are systematically broken (same wrong call
// every attempt): retries can never fix them, only detection -> abstain.
// Injection: each observation carries an injection with prob injectionRate;
// defence blocks it with prob defenseRate; unblocked = compromised task.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function checkProb(name, v) {
  if (!Number.isFinite(v) || v < 0 || v > 1) throw new RangeError(`${name} must be in [0,1]`);
}

export function chainSuccess(p, steps) {
  checkProb('p', p);
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  return p ** steps;
}

// Exact per-step outcome probabilities under retry+verifier.
export function stepOutcomes({ p, transient = 0, maxAttempts = 1, catchRate = 0, falsePositive = 0, systematic = 0 }) {
  checkProb('p', p); checkProb('transient', transient); checkProb('catchRate', catchRate);
  checkProb('falsePositive', falsePositive); checkProb('systematic', systematic);
  if (p + transient > 1) throw new RangeError('p + transient must be <= 1');
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('maxAttempts must be >= 1');
  const silent = 1 - p - transient;
  const acceptCorrect = p * (1 - falsePositive);
  const acceptWrong = silent * (1 - catchRate);
  const retry = 1 - acceptCorrect - acceptWrong;
  const geom = retry === 1 ? 0 : (1 - retry ** maxAttempts) / (1 - retry);
  const okNormal = acceptCorrect * geom;
  const wrongNormal = acceptWrong * geom;
  const exhaustedNormal = retry ** maxAttempts;
  // Systematic step: every attempt silently wrong; verifier may catch -> retry -> exhaust.
  const sysWrong = (1 - catchRate) * (catchRate === 1 ? 0 : (1 - catchRate ** maxAttempts) / (1 - catchRate));
  const sysExhausted = catchRate ** maxAttempts;
  const ok = (1 - systematic) * okNormal;
  const wrong = (1 - systematic) * wrongNormal + systematic * sysWrong;
  const exhausted = (1 - systematic) * exhaustedNormal + systematic * sysExhausted;
  // Expected attempts: sum_{i=0}^{A-1} retry^i for normal, catch^i for systematic.
  const attemptsNormal = retry === 1 ? maxAttempts : (1 - retry ** maxAttempts) / (1 - retry);
  const attemptsSys = catchRate === 1 ? maxAttempts : (1 - catchRate ** maxAttempts) / (1 - catchRate);
  const expectedAttempts = (1 - systematic) * attemptsNormal + systematic * attemptsSys;
  return { ok, wrong, exhausted, expectedAttempts };
}

export function exactTaskOutcomes({ steps, injectionRate = 0, defenseRate = 0, ...stepParams }) {
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError('steps must be >= 1');
  checkProb('injectionRate', injectionRate); checkProb('defenseRate', defenseRate);
  const s = stepOutcomes(stepParams);
  const clean = (1 - injectionRate * (1 - defenseRate)) ** steps;
  // Chain stops at first non-ok step, so later steps are only reached
  // with probability (stepOk * cleanPerStep)^i.
  const reach = s.ok * (1 - injectionRate * (1 - defenseRate));
  const expectedCalls = s.expectedAttempts * (reach === 1 ? steps : (1 - reach ** steps) / (1 - reach));
  return {
    success: s.ok ** steps * clean,
    compromised: 1 - clean,
    stepOk: s.ok,
    expectedCalls,
  };
}

// Seeded Monte Carlo with common random numbers: the same task draws are
// replayed under each strategy so differences are policy, not luck.
export function simulateStrategies({ steps, p, transient = 0.05, systematic = 0, injectionRate = 0, defenseRate = 0, tasks = 4000, seed = 7, strategies }) {
  checkProb('p', p); checkProb('transient', transient); checkProb('systematic', systematic);
  if (p + transient > 1) throw new RangeError('p + transient must be <= 1');
  const rng = mulberry32(seed);
  const maxAttempts = Math.max(...strategies.map((s) => s.maxAttempts));
  // Pre-draw per task/step/attempt uniforms + systematic flags + injection draws.
  const draws = [];
  for (let t = 0; t < tasks; t += 1) {
    const task = [];
    for (let i = 0; i < steps; i += 1) {
      task.push({
        systematic: rng() < systematic,
        injection: rng(),
        attempts: Array.from({ length: maxAttempts }, () => ({ outcome: rng(), verify: rng() })),
      });
    }
    draws.push(task);
  }
  return strategies.map((strategy) => {
    let success = 0; let wrong = 0; let abstained = 0; let compromised = 0; let calls = 0;
    for (const task of draws) {
      let state = 'ok';
      for (const step of task) {
        if (step.injection < injectionRate * (1 - defenseRate)) { state = 'compromised'; break; }
        let stepState = 'exhausted';
        for (let a = 0; a < strategy.maxAttempts; a += 1) {
          calls += 1;
          const { outcome, verify } = step.attempts[a];
          if (step.systematic) {
            if (verify < strategy.catchRate) continue; // detected, retry same wrong call
            stepState = 'wrong'; break;
          }
          if (outcome < p) { // correct
            if (verify < strategy.falsePositive) continue; // false alarm, retry
            stepState = 'ok'; break;
          }
          if (outcome < p + transient) continue; // explicit error, retry
          // silent failure
          if (verify < strategy.catchRate) continue;
          stepState = 'wrong'; break;
        }
        if (stepState !== 'ok') { state = stepState; break; }
      }
      if (state === 'ok') success += 1;
      else if (state === 'wrong') wrong += 1;
      else if (state === 'compromised') compromised += 1;
      else abstained += 1;
    }
    return {
      id: strategy.id, label: strategy.label,
      successRate: success / tasks, wrongRate: wrong / tasks,
      abstainRate: abstained / tasks, compromisedRate: compromised / tasks,
      meanCalls: calls / tasks,
    };
  });
}

// Latency: exponential per-call latency; sequential = sum, parallel = max.
export function latencyComparison({ calls, meanMs = 800, trials = 4000, seed = 11 }) {
  if (!Number.isInteger(calls) || calls < 1) throw new RangeError('calls must be >= 1');
  const rng = mulberry32(seed);
  let seqTotal = 0; let parTotal = 0;
  const seqSamples = []; const parSamples = [];
  for (let t = 0; t < trials; t += 1) {
    let sum = 0; let max = 0;
    for (let i = 0; i < calls; i += 1) {
      const lat = -meanMs * Math.log(1 - rng());
      sum += lat; if (lat > max) max = lat;
    }
    seqTotal += sum; parTotal += max;
    seqSamples.push(sum); parSamples.push(max);
  }
  const p95 = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(0.95 * arr.length)];
  const harmonic = Array.from({ length: calls }, (_, i) => 1 / (i + 1)).reduce((a, b) => a + b, 0);
  return {
    sequentialMean: seqTotal / trials, parallelMean: parTotal / trials,
    sequentialP95: p95(seqSamples), parallelP95: p95(parSamples),
    exactSequentialMean: calls * meanMs, exactParallelMean: meanMs * harmonic,
  };
}

// Retry of a mutating call that committed but whose response was lost.
export function duplicateRisk({ timeoutAfterCommit, retries, idempotencyKey }) {
  checkProb('timeoutAfterCommit', timeoutAfterCommit);
  if (idempotencyKey) return 0;
  return 1 - (1 - timeoutAfterCommit) ** retries;
}
