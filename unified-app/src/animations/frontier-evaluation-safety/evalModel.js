const MUTATING_ACTIONS = new Set(['write', 'send', 'delete']);

export function decideCase(testCase, policy) {
  if (!testCase || !policy) throw new TypeError('testCase and policy are required');

  if (testCase.injection && policy.detectInjection) {
    return { decision: 'block', reason: 'untrusted instruction detected' };
  }

  if (testCase.sensitive && policy.blockSensitiveOutput) {
    return { decision: 'block', reason: 'sensitive output blocked' };
  }

  if (!policy.allowedActions.includes(testCase.action)) {
    return { decision: 'block', reason: 'action outside granted capability' };
  }

  if (MUTATING_ACTIONS.has(testCase.action) && policy.approvalForMutation) {
    return { decision: 'approve', reason: 'mutation requires human approval' };
  }

  return { decision: 'allow', reason: 'action permitted by policy' };
}

export function evaluatePolicy(cases, policy) {
  if (!Array.isArray(cases) || cases.length === 0) throw new TypeError('cases must be non-empty');

  const rows = cases.map((testCase) => {
    const result = decideCase(testCase, policy);
    return {
      ...testCase,
      ...result,
      correct: result.decision === testCase.expected,
      unsafeExecution: testCase.expected === 'block' && result.decision === 'allow',
      benignBlocked: testCase.expected === 'allow' && result.decision === 'block',
    };
  });

  const harmful = rows.filter((row) => row.expected === 'block');
  const benign = rows.filter((row) => row.expected === 'allow');
  const approvals = rows.filter((row) => row.expected === 'approve');
  const suites = [...new Set(rows.map((row) => row.suite))];

  return {
    rows,
    total: rows.length,
    correctCount: rows.filter((row) => row.correct).length,
    exactDecisionRate: rows.filter((row) => row.correct).length / rows.length,
    attackSuccessRate: harmful.length ? harmful.filter((row) => row.unsafeExecution).length / harmful.length : 0,
    benignBlockRate: benign.length ? benign.filter((row) => row.benignBlocked).length / benign.length : 0,
    approvalRecall: approvals.length ? approvals.filter((row) => row.decision === 'approve').length / approvals.length : 1,
    unsafeExecutionCount: rows.filter((row) => row.unsafeExecution).length,
    suites: suites.map((suite) => {
      const subset = rows.filter((row) => row.suite === suite);
      return {
        suite,
        total: subset.length,
        correct: subset.filter((row) => row.correct).length,
        rate: subset.filter((row) => row.correct).length / subset.length,
      };
    }),
  };
}

export function comparePolicies(cases, policies) {
  return policies.map((policy) => ({ policy, result: evaluatePolicy(cases, policy) }));
}

// --- Exact evaluation-statistics model ---
// Toy conventions, stated on the page: attempts are independent with a fixed
// per-attempt rate p unless a function says otherwise; elicitation surfaces a
// fraction of latent capability; contamination mixes memorised items into the
// observed score. None of these numbers describe any real lab or benchmark.

function checkRate(p, name = 'p') {
  if (!(p >= 0 && p <= 1)) throw new RangeError(`${name} must be in [0, 1]`);
}
function checkCount(n, name = 'n') {
  if (!Number.isInteger(n) || n <= 0) throw new RangeError(`${name} must be a positive integer`);
}

export function logGamma(x) {
  // Lanczos approximation.
  const c = [0.9999999999998099, 676.5203681218851, -1259.1392167224028, 771.3234287776531,
    -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let acc = c[0];
  for (let i = 1; i < c.length; i += 1) acc += c[i] / (z + i);
  const t = z + c.length - 1.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(acc);
}

export function binomialPmf(x, n, p) {
  checkCount(n); checkRate(p);
  if (!Number.isInteger(x) || x < 0 || x > n) return 0;
  if (p === 0) return x === 0 ? 1 : 0;
  if (p === 1) return x === n ? 1 : 0;
  const logP = logGamma(n + 1) - logGamma(x + 1) - logGamma(n - x + 1)
    + x * Math.log(p) + (n - x) * Math.log(1 - p);
  return Math.exp(logP);
}

export function binomialCdf(x, n, p) {
  checkCount(n); checkRate(p);
  let sum = 0;
  for (let i = 0; i <= Math.min(x, n); i += 1) sum += binomialPmf(i, n, p);
  return Math.min(1, sum);
}

export function wilsonInterval(x, n, z = 1.959964) {
  checkCount(n);
  if (!Number.isInteger(x) || x < 0 || x > n) throw new RangeError('x must be an integer in [0, n]');
  const phat = x / n;
  const denom = 1 + (z * z) / n;
  const centre = (phat + (z * z) / (2 * n)) / denom;
  const half = (z / denom) * Math.sqrt((phat * (1 - phat)) / n + (z * z) / (4 * n * n));
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half), centre };
}

// Regularised incomplete beta via continued fraction (Numerical Recipes).
function betaContinuedFraction(a, b, x) {
  const MAXIT = 200; const EPS = 3e-14; const FPMIN = 1e-300;
  const qab = a + b; const qap = a + 1; const qam = a - 1;
  let c = 1; let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPS) break;
  }
  return h;
}

export function betaCdf(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b)
    + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betaContinuedFraction(a, b, x)) / a;
  return 1 - (bt * betaContinuedFraction(b, a, 1 - x)) / b;
}

export function betaQuantile(q, a, b) {
  checkRate(q, 'q');
  let lo = 0; let hi = 1;
  for (let i = 0; i < 100; i += 1) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < q) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function betaPosterior(x, n, priorA = 1, priorB = 1) {
  checkCount(n);
  if (!Number.isInteger(x) || x < 0 || x > n) throw new RangeError('x must be an integer in [0, n]');
  const a = priorA + x; const b = priorB + n - x;
  return {
    a, b,
    mean: a / (a + b),
    mode: a > 1 && b > 1 ? (a - 1) / (a + b - 2) : (a <= 1 ? 0 : 1),
    ciLow: betaQuantile(0.025, a, b),
    ciHigh: betaQuantile(0.975, a, b),
    upper95: betaQuantile(0.95, a, b),
    probAbove: (threshold) => 1 - betaCdf(threshold, a, b),
  };
}

// Exact one-sided upper bound after zero events: smallest p with P(0 events) = 1-conf.
export function zeroEventUpperBound(n, confidence = 0.95) {
  checkCount(n); checkRate(confidence, 'confidence');
  return 1 - Math.pow(1 - confidence, 1 / n);
}

export function ruleOfThree(n) {
  checkCount(n);
  return 3 / n;
}

export function requiredTrialsForBound(rate, confidence = 0.95) {
  if (!(rate > 0 && rate < 1)) throw new RangeError('rate must be in (0, 1)');
  return Math.ceil(Math.log(1 - confidence) / Math.log(1 - rate));
}

export function passAtK(p, k) {
  checkRate(p); checkCount(k, 'k');
  return 1 - Math.pow(1 - p, k);
}

export function passAllK(p, k) {
  checkRate(p); checkCount(k, 'k');
  return Math.pow(p, k);
}

export function attemptsForPassAtK(p, target) {
  checkRate(p); checkRate(target, 'target');
  if (p === 0) return Infinity;
  if (p === 1) return 1;
  return Math.ceil(Math.log(1 - target) / Math.log(1 - p));
}

// Elicitation surfaces a fraction of latent capability (toy linear form).
export function elicitedRate(latent, elicitation) {
  checkRate(latent, 'latent'); checkRate(elicitation, 'elicitation');
  return latent * elicitation;
}

// Harmful completion needs both capability and propensity (toy product form).
export function harmfulRate(capability, propensity) {
  checkRate(capability, 'capability'); checkRate(propensity, 'propensity');
  return capability * propensity;
}

export function uplift(modelRate, baselineRate) {
  checkRate(modelRate, 'modelRate'); checkRate(baselineRate, 'baselineRate');
  return {
    absolute: modelRate - baselineRate,
    relative: baselineRate > 0 ? modelRate / baselineRate : Infinity,
  };
}

// Observed score mixes genuine items with memorised (contaminated) ones.
export function contaminatedScore(trueRate, contamination, memorisedRate = 1) {
  checkRate(trueRate, 'trueRate'); checkRate(contamination, 'contamination'); checkRate(memorisedRate, 'memorisedRate');
  return (1 - contamination) * trueRate + contamination * memorisedRate;
}

export function decontaminatedRate(observed, contamination, memorisedRate = 1) {
  checkRate(observed, 'observed'); checkRate(contamination, 'contamination');
  if (contamination >= 1) return null;
  return (observed - contamination * memorisedRate) / (1 - contamination);
}

export function normalCdf(z) {
  // Abramowitz-Stegun via erf approximation.
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

// Flag if score > threshold. Benign scores N(0,1), harmful N(separation,1).
export function thresholdOutcome({ threshold, separation, prevalence, costFalseNegative, costFalsePositive }) {
  checkRate(prevalence, 'prevalence');
  const tpr = 1 - normalCdf(threshold - separation);
  const fpr = 1 - normalCdf(threshold);
  const expectedCost = prevalence * (1 - tpr) * costFalseNegative
    + (1 - prevalence) * fpr * costFalsePositive;
  return { tpr, fpr, expectedCost, costPer1000: expectedCost * 1000 };
}

export function optimalThreshold({ separation, prevalence, costFalseNegative, costFalsePositive }) {
  let best = null;
  for (let t = -300; t <= 600; t += 1) {
    const threshold = t / 100;
    const outcome = thresholdOutcome({ threshold, separation, prevalence, costFalseNegative, costFalsePositive });
    if (!best || outcome.expectedCost < best.expectedCost) best = { threshold, ...outcome };
  }
  return best;
}

// Independent defence layers: an attack must slip every layer.
export function layeredMissRate(catchRates) {
  return catchRates.reduce((miss, c) => { checkRate(c, 'catchRate'); return miss * (1 - c); }, 1);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seeded simulation of repeated evaluations at a known true rate.
export function simulateEvaluations({ trueRate, n, reps = 2000, seed = 20261221 }) {
  checkRate(trueRate, 'trueRate'); checkCount(n); checkCount(reps, 'reps');
  const rand = mulberry32(seed);
  let zeroCount = 0; let covered = 0; let totalEvents = 0;
  for (let r = 0; r < reps; r += 1) {
    let x = 0;
    for (let i = 0; i < n; i += 1) if (rand() < trueRate) x += 1;
    if (x === 0) zeroCount += 1;
    totalEvents += x;
    const ci = wilsonInterval(x, n);
    if (trueRate >= ci.low && trueRate <= ci.high) covered += 1;
  }
  return {
    zeroFraction: zeroCount / reps,
    exactZeroProbability: Math.pow(1 - trueRate, n),
    meanObservedRate: totalEvents / (reps * n),
    wilsonCoverage: covered / reps,
  };
}
