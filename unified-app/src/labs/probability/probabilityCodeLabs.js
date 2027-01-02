export const PROBABILITY_CODE_LABS = [
  // --- probability-distributions ---
  {
    id: 'dist-value-bernoulli',
    stepLabel: '52.1',
    group: 'Distribution eval',
    title: 'Bernoulli branch',
    concept: 'A dispatch function can evaluate multiple distributions.',
    objective: 'For kind=bernoulli return p or 1-p based on k.',
    difficulty: 'warmup',
    starterCode: `function distValue(kind, k, p, x, mu, sigma) {
  // TODO: implement bernoulli branch
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('bern k1', distValue('bernoulli', 1, 0.7, 0, 0, 1), 0.7);
check('bern k0', distValue('bernoulli', 0, 0.7, 0, 0, 1), 0.3);
return results;`,
    hints: ['if (kind === "bernoulli") return k === 1 ? p : 1 - p;'],
    solution: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  return 0;
}`,
    explanation: 'Branching by distribution family keeps one small API for learners.',
  },
  {
    id: 'dist-value-gaussian-coeff',
    stepLabel: '52.2',
    group: 'Distribution eval',
    title: 'Gaussian coefficient',
    concept: 'Normal PDF includes a scale coefficient term.',
    objective: 'Compute coeff = 1 / (sigma * sqrt(2*pi)).',
    difficulty: 'warmup',
    starterCode: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  if (kind === 'gaussian') {
    // TODO: coefficient term
    const coeff = 0;
    return coeff;
  }
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('coeff sigma1', distValue('gaussian', 0, 0, 0, 0, 1), 0.398942);
return results;`,
    hints: ['const coeff = 1 / (sigma * Math.sqrt(2 * Math.PI));'],
    solution: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  if (kind === 'gaussian') {
    const coeff = 1 / (sigma * Math.sqrt(2 * Math.PI));
    return coeff;
  }
  return 0;
}`,
    explanation: 'Coefficient controls density scale as variance changes.',
  },
  {
    id: 'dist-value-gaussian-pdf',
    stepLabel: '52.3',
    group: 'Distribution eval',
    title: 'Gaussian full PDF',
    concept: 'Normal density multiplies coefficient and exponential term.',
    objective: 'Return full Gaussian PDF when kind=gaussian.',
    difficulty: 'core',
    starterCode: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  if (kind === 'gaussian') {
    const coeff = 1 / (sigma * Math.sqrt(2 * Math.PI));
    // TODO: include exponent term
    return coeff;
  }
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('std normal at 1', distValue('gaussian', 0, 0, 1, 0, 1), 0.24197);
return results;`,
    hints: ['const expTerm = Math.exp(-0.5 * Math.pow((x - mu) / sigma, 2)); return coeff * expTerm;'],
    solution: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  if (kind === 'gaussian') {
    const coeff = 1 / (sigma * Math.sqrt(2 * Math.PI));
    const expTerm = Math.exp(-0.5 * Math.pow((x - mu) / sigma, 2));
    return coeff * expTerm;
  }
  return 0;
}`,
    explanation: 'Exponent controls decay as x moves away from mean.',
  },
  {
    id: 'dist-value-dispatch',
    stepLabel: '52.4',
    group: 'Distribution eval',
    title: 'Distribution dispatch fallback',
    concept: 'Unknown distribution kinds should fail safely.',
    objective: 'Return 0 for unsupported kind values.',
    difficulty: 'core',
    starterCode: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  if (kind === 'gaussian') {
    const coeff = 1 / (sigma * Math.sqrt(2 * Math.PI));
    const expTerm = Math.exp(-0.5 * Math.pow((x - mu) / sigma, 2));
    return coeff * expTerm;
  }
  // TODO: fallback for unsupported kind
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('unknown kind', distValue('poisson', 0, 0, 0, 0, 1), 0);
return results;`,
    hints: ['return 0;'],
    solution: `function distValue(kind, k, p, x, mu, sigma) {
  if (kind === 'bernoulli') return k === 1 ? p : 1 - p;
  if (kind === 'gaussian') {
    const coeff = 1 / (sigma * Math.sqrt(2 * Math.PI));
    const expTerm = Math.exp(-0.5 * Math.pow((x - mu) / sigma, 2));
    return coeff * expTerm;
  }
  return 0;
}`,
    explanation: 'Safe defaults prevent NaN propagation in teaching code.',
  },
  // --- conditional-probability ---
  {
    id: 'cond-chain-pab',
    stepLabel: '53.1',
    group: 'Conditional probability chain',
    title: 'Compute P(A|B)',
    concept: 'Conditional probability starts from P(A and B) / P(B).',
    objective: 'Compute pAGivenB from pAAndB and pB.',
    difficulty: 'warmup',
    starterCode: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  // TODO: compute pAGivenB, guard pB=0
  const pAGivenB = 0;
  return pAGivenB;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('p(a|b)', conditionalChain(0.2, 0.5, 0.5, 0.4, 0.3), 0.4);
return results;`,
    hints: ['const pAGivenB = pB === 0 ? 0 : pAAndB / pB;'],
    solution: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  const pAGivenB = pB === 0 ? 0 : pAAndB / pB;
  return pAGivenB;
}`,
    explanation: 'This checks inverse conditioning on the same joint event.',
  },
  {
    id: 'cond-chain-joint-ab',
    stepLabel: '53.2',
    group: 'Conditional probability chain',
    title: 'Rebuild joint P(A and B)',
    concept: 'Chain rule forward direction gives P(A and B) = P(A) P(B|A).',
    objective: 'Compute pAB from pA and pBGivenA.',
    difficulty: 'warmup',
    starterCode: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  // TODO: compute pAB from pA and pBGivenA
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('p(a,b)', conditionalChain(0.2, 0.5, 0.5, 0.4, 0.3), 0.2);
return results;`,
    hints: ['return pA * pBGivenA;'],
    solution: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  return pA * pBGivenA;
}`,
    explanation: 'Forward chain rule and inverse conditional should agree.',
  },
  {
    id: 'cond-chain-joint-abc',
    stepLabel: '53.3',
    group: 'Conditional probability chain',
    title: 'Chain to three events',
    concept: 'P(A,B,C) extends with P(C|A,B).',
    objective: 'Compute pABC = pA * pBGivenA * pCGivenAB.',
    difficulty: 'core',
    starterCode: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  const pAB = pA * pBGivenA;
  // TODO: multiply by pCGivenAB
  return pAB;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('p(a,b,c)', conditionalChain(0.2, 0.5, 0.5, 0.4, 0.3), 0.06);
return results;`,
    hints: ['return pAB * pCGivenAB;'],
    solution: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  const pAB = pA * pBGivenA;
  return pAB * pCGivenAB;
}`,
    explanation: 'Sequential factors build higher-order joint probabilities.',
  },
  {
    id: 'cond-chain-report',
    stepLabel: '53.4',
    group: 'Conditional probability chain',
    title: 'Combined conditional chain report',
    concept: 'A small report can expose conditional and joint quantities together.',
    objective: 'Return pAGivenB + pABC in one scalar check.',
    difficulty: 'core',
    starterCode: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  const pAGivenB = pB === 0 ? 0 : pAAndB / pB;
  const pABC = pA * pBGivenA * pCGivenAB;
  // TODO: return combined scalar pAGivenB + pABC
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('combined', conditionalChain(0.2, 0.5, 0.5, 0.4, 0.3), 0.46);
return results;`,
    hints: ['return pAGivenB + pABC;'],
    solution: `function conditionalChain(pAAndB, pB, pA, pBGivenA, pCGivenAB) {
  const pAGivenB = pB === 0 ? 0 : pAAndB / pB;
  const pABC = pA * pBGivenA * pCGivenAB;
  return pAGivenB + pABC;
}`,
    explanation: 'The final step validates both conditional and chain computations.',
  },
  // --- bayes-rule-ml ---
  {
    id: 'bayes-posterior-numerator',
    stepLabel: '54.1',
    group: 'Bayes posterior',
    title: 'Posterior numerator',
    concept: 'Bayes numerator is prior times likelihood under hypothesis.',
    objective: 'Compute num = prior * likH.',
    difficulty: 'warmup',
    starterCode: `function bayesPosterior(prior, likH, likNotH) {
  // TODO: numerator
  const num = 0;
  return num;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('numerator', bayesPosterior(0.2, 0.9, 0.1), 0.18);
return results;`,
    hints: ['const num = prior * likH;'],
    solution: `function bayesPosterior(prior, likH, likNotH) {
  const num = prior * likH;
  return num;
}`,
    explanation: 'Numerator captures evidence mass aligned with the hypothesis.',
  },
  {
    id: 'bayes-posterior-denominator',
    stepLabel: '54.2',
    group: 'Bayes posterior',
    title: 'Posterior denominator',
    concept: 'Evidence sums hypothesis and alternative paths.',
    objective: 'Compute den = num + (1-prior) * likNotH.',
    difficulty: 'warmup',
    starterCode: `function bayesPosterior(prior, likH, likNotH) {
  const num = prior * likH;
  // TODO: denominator
  const den = 0;
  return den;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('denominator', bayesPosterior(0.2, 0.9, 0.1), 0.26);
return results;`,
    hints: ['const den = num + (1 - prior) * likNotH;'],
    solution: `function bayesPosterior(prior, likH, likNotH) {
  const num = prior * likH;
  const den = num + (1 - prior) * likNotH;
  return den;
}`,
    explanation: 'Evidence normalizes posterior into a valid probability.',
  },
  {
    id: 'bayes-posterior-ratio',
    stepLabel: '54.3',
    group: 'Bayes posterior',
    title: 'Posterior ratio',
    concept: 'Posterior is numerator divided by denominator.',
    objective: 'Return num / den with zero guard.',
    difficulty: 'core',
    starterCode: `function bayesPosterior(prior, likH, likNotH) {
  const num = prior * likH;
  const den = num + (1 - prior) * likNotH;
  // TODO: return ratio with den=0 guard
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('posterior', bayesPosterior(0.01, 0.99, 0.05), 0.166667);
return results;`,
    hints: ['if (den === 0) return 0; return num / den;'],
    solution: `function bayesPosterior(prior, likH, likNotH) {
  const num = prior * likH;
  const den = num + (1 - prior) * likNotH;
  if (den === 0) return 0;
  return num / den;
}`,
    explanation: 'Ratio form is the canonical Bayes update.',
  },
  {
    id: 'bayes-posterior-full',
    stepLabel: '54.4',
    group: 'Bayes posterior',
    title: 'Stable posterior update',
    concept: 'Robust code treats prior bounds 0 and 1 correctly.',
    objective: 'Preserve correct posterior at prior extremes.',
    difficulty: 'core',
    starterCode: `function bayesPosterior(prior, likH, likNotH) {
  // TODO: prior==0 => 0, prior==1 => 1
  const num = prior * likH;
  const den = num + (1 - prior) * likNotH;
  if (den === 0) return 0;
  return num / den;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('prior 0', bayesPosterior(0, 0.9, 0.1), 0);
check('prior 1', bayesPosterior(1, 0.9, 0.1), 1);
return results;`,
    hints: ['if (prior === 0) return 0; if (prior === 1) return 1;'],
    solution: `function bayesPosterior(prior, likH, likNotH) {
  if (prior === 0) return 0;
  if (prior === 1) return 1;
  const num = prior * likH;
  const den = num + (1 - prior) * likNotH;
  if (den === 0) return 0;
  return num / den;
}`,
    explanation: 'Boundary handling avoids unstable behavior in edge-case priors.',
  },
  // --- maximum-likelihood-estimation ---
  {
    id: 'mle-loglik-guard',
    stepLabel: '55.1',
    group: 'MLE log-likelihood',
    title: 'Probability bounds guard',
    concept: 'Bernoulli log-likelihood is undefined for p outside (0,1).',
    objective: 'Return -Infinity for invalid p.',
    difficulty: 'warmup',
    starterCode: `function mleLogLik(data, p) {
  // TODO: guard invalid p
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  const passed = (Number.isNaN(expected) && Number.isNaN(actual)) || Object.is(actual, expected);
  results.push({ name, actual, expected, passed });
}
check('invalid low', mleLogLik([1, 0], 0), -Infinity);
return results;`,
    hints: ['if (p <= 0 || p >= 1) return -Infinity;'],
    solution: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  return 0;
}`,
    explanation: 'Bounds guard prevents taking log(0).',
  },
  {
    id: 'mle-loglik-term',
    stepLabel: '55.2',
    group: 'MLE log-likelihood',
    title: 'Per-sample log-likelihood term',
    concept: 'Each Bernoulli sample contributes k*log(p)+(1-k)*log(1-p).',
    objective: 'Accumulate per-sample log term.',
    difficulty: 'warmup',
    starterCode: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  let logLik = 0;
  for (let i = 0; i < data.length; i++) {
    const k = data[i];
    // TODO: accumulate term
  }
  return logLik;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('three samples', mleLogLik([1, 0, 1], 0.5), -2.07944);
return results;`,
    hints: ['logLik += k * Math.log(p) + (1 - k) * Math.log(1 - p);'],
    solution: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  let logLik = 0;
  for (let i = 0; i < data.length; i++) {
    const k = data[i];
    logLik += k * Math.log(p) + (1 - k) * Math.log(1 - p);
  }
  return logLik;
}`,
    explanation: 'Summed log terms turn product likelihood into additive objective.',
  },
  {
    id: 'mle-loglik-empty',
    stepLabel: '55.3',
    group: 'MLE log-likelihood',
    title: 'Empty dataset baseline',
    concept: 'Empty data has neutral log-likelihood of 0.',
    objective: 'Return 0 when data is empty and p valid.',
    difficulty: 'core',
    starterCode: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  // TODO: handle empty data
  let logLik = 0;
  for (let i = 0; i < data.length; i++) {
    const k = data[i];
    logLik += k * Math.log(p) + (1 - k) * Math.log(1 - p);
  }
  return logLik;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('empty data', mleLogLik([], 0.5), 0);
return results;`,
    hints: ['if (data.length === 0) return 0;'],
    solution: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  if (data.length === 0) return 0;
  let logLik = 0;
  for (let i = 0; i < data.length; i++) {
    const k = data[i];
    logLik += k * Math.log(p) + (1 - k) * Math.log(1 - p);
  }
  return logLik;
}`,
    explanation: 'Neutral objective on empty samples helps deterministic testing.',
  },
  {
    id: 'mle-loglik-full',
    stepLabel: '55.4',
    group: 'MLE log-likelihood',
    title: 'Complete MLE log-likelihood',
    concept: 'Final utility combines domain checks and per-sample accumulation.',
    objective: 'Return full Bernoulli log-likelihood value.',
    difficulty: 'core',
    starterCode: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  if (data.length === 0) return 0;
  let logLik = 0;
  for (let i = 0; i < data.length; i++) {
    const k = data[i];
    // TODO: add bernoulli log term
  }
  return logLik;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('biased p', mleLogLik([1, 0, 1], 0.8), -2.055725);
return results;`,
    hints: ['same formula as previous step'],
    solution: `function mleLogLik(data, p) {
  if (p <= 0 || p >= 1) return -Infinity;
  if (data.length === 0) return 0;
  let logLik = 0;
  for (let i = 0; i < data.length; i++) {
    const k = data[i];
    logLik += k * Math.log(p) + (1 - k) * Math.log(1 - p);
  }
  return logLik;
}`,
    explanation: 'This objective is directly optimized in Bernoulli MLE fitting.',
  },
  // --- expected-value-variance ---
  {
    id: 'moments-ev',
    stepLabel: '56.1',
    group: 'Moments from PMF',
    title: 'Expected value from PMF',
    concept: 'First moment is weighted sum of outcomes.',
    objective: 'Compute ev = sum(outcomes[i] * probs[i]).',
    difficulty: 'warmup',
    starterCode: `function momentStats(outcomes, probs) {
  let ev = 0;
  // TODO: weighted sum for EV
  return { ev, variance: 0 };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('ev die', momentStats([1, 2, 3, 4, 5, 6], [1/6, 1/6, 1/6, 1/6, 1/6, 1/6]).ev, 3.5);
return results;`,
    hints: ['ev += outcomes[i] * probs[i];'],
    solution: `function momentStats(outcomes, probs) {
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  return { ev, variance: 0 };
}`,
    explanation: 'Expected value is the center of mass of discrete outcomes.',
  },
  {
    id: 'moments-var',
    stepLabel: '56.2',
    group: 'Moments from PMF',
    title: 'Variance from PMF',
    concept: 'Second central moment captures spread around expected value.',
    objective: 'Compute variance = sum((x-ev)^2 * p).',
    difficulty: 'warmup',
    starterCode: `function momentStats(outcomes, probs) {
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  let variance = 0;
  // TODO: weighted squared deviations
  return { ev, variance };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('var die', momentStats([1, 2, 3, 4, 5, 6], [1/6, 1/6, 1/6, 1/6, 1/6, 1/6]).variance, 2.916667);
return results;`,
    hints: ['variance += Math.pow(outcomes[i] - ev, 2) * probs[i];'],
    solution: `function momentStats(outcomes, probs) {
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  let variance = 0;
  for (let i = 0; i < outcomes.length; i++) variance += Math.pow(outcomes[i] - ev, 2) * probs[i];
  return { ev, variance };
}`,
    explanation: 'Variance quantifies uncertainty around the mean outcome.',
  },
  {
    id: 'moments-prob-sum',
    stepLabel: '56.3',
    group: 'Moments from PMF',
    title: 'PMF validity check',
    concept: 'A PMF should sum to 1 for valid moment interpretation.',
    objective: 'Return NaN variance when probability sum differs from 1 by >1e-6.',
    difficulty: 'core',
    starterCode: `function momentStats(outcomes, probs) {
  let pSum = 0;
  for (let i = 0; i < probs.length; i++) pSum += probs[i];
  // TODO: guard invalid probability sums
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  let variance = 0;
  for (let i = 0; i < outcomes.length; i++) variance += Math.pow(outcomes[i] - ev, 2) * probs[i];
  return { ev, variance };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  const passed = Number.isNaN(actual) && Number.isNaN(expected);
  results.push({ name, actual, expected, passed });
}
check('invalid pmf', momentStats([1, 2], [0.2, 0.2]).variance, NaN);
return results;`,
    hints: ['if (Math.abs(pSum - 1) > 1e-6) return { ev: NaN, variance: NaN };'],
    solution: `function momentStats(outcomes, probs) {
  let pSum = 0;
  for (let i = 0; i < probs.length; i++) pSum += probs[i];
  if (Math.abs(pSum - 1) > 1e-6) return { ev: NaN, variance: NaN };
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  let variance = 0;
  for (let i = 0; i < outcomes.length; i++) variance += Math.pow(outcomes[i] - ev, 2) * probs[i];
  return { ev, variance };
}`,
    explanation: 'Input validation catches malformed PMFs early.',
  },
  {
    id: 'moments-full',
    stepLabel: '56.4',
    group: 'Moments from PMF',
    title: 'Complete moment stats',
    concept: 'Final helper returns first and second moments robustly.',
    objective: 'Return zeros for empty arrays.',
    difficulty: 'core',
    starterCode: `function momentStats(outcomes, probs) {
  // TODO: handle empty arrays
  let pSum = 0;
  for (let i = 0; i < probs.length; i++) pSum += probs[i];
  if (Math.abs(pSum - 1) > 1e-6) return { ev: NaN, variance: NaN };
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  let variance = 0;
  for (let i = 0; i < outcomes.length; i++) variance += Math.pow(outcomes[i] - ev, 2) * probs[i];
  return { ev, variance };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('empty arrays', momentStats([], []), { ev: 0, variance: 0 });
return results;`,
    hints: ['if (outcomes.length === 0 || probs.length === 0) return { ev: 0, variance: 0 };'],
    solution: `function momentStats(outcomes, probs) {
  if (outcomes.length === 0 || probs.length === 0) return { ev: 0, variance: 0 };
  let pSum = 0;
  for (let i = 0; i < probs.length; i++) pSum += probs[i];
  if (Math.abs(pSum - 1) > 1e-6) return { ev: NaN, variance: NaN };
  let ev = 0;
  for (let i = 0; i < outcomes.length; i++) ev += outcomes[i] * probs[i];
  let variance = 0;
  for (let i = 0; i < outcomes.length; i++) variance += Math.pow(outcomes[i] - ev, 2) * probs[i];
  return { ev, variance };
}`,
    explanation: 'A compact utility for PMF-derived moments across lessons.',
  },
  // --- spearman-correlation ---
  {
    id: 'spearman-rank-build',
    stepLabel: '57.1',
    group: 'Spearman correlation',
    title: 'Build rank array with ties',
    concept: 'Spearman starts by ranking each array with average tie ranks.',
    objective: 'Implement rankData with tie averaging.',
    difficulty: 'warmup',
    starterCode: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      // TODO: assign average tie rank to k in [i, j)
      i = j;
    }
    return ranks;
  }
  return rankData(x);
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('rank ties', spearmanRho([10, 20, 20, 30], [1, 2, 3, 4]), [1, 2.5, 2.5, 4]);
return results;`,
    hints: ['const avgRank = (i + 1 + j) / 2; for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;'],
    solution: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  return rankData(x);
}`,
    explanation: 'Tie-aware ranking avoids arbitrary ordering artifacts.',
  },
  {
    id: 'spearman-rank-means',
    stepLabel: '57.2',
    group: 'Spearman correlation',
    title: 'Rank means',
    concept: 'Pearson-on-ranks needs means of both rank vectors.',
    objective: 'Compute meanX and meanY from rank arrays.',
    difficulty: 'warmup',
    starterCode: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  // TODO: compute means
  const meanX = 0;
  const meanY = 0;
  return [meanX, meanY];
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('rank means', spearmanRho([1, 2, 3], [3, 2, 1]), [2, 2]);
return results;`,
    hints: ['const meanX = rx.reduce((s, v) => s + v, 0) / n;'],
    solution: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  return [meanX, meanY];
}`,
    explanation: 'Centering ranks prepares covariance-style numerator computation.',
  },
  {
    id: 'spearman-covariances',
    stepLabel: '57.3',
    group: 'Spearman correlation',
    title: 'Covariance and denominators',
    concept: 'Spearman is Pearson over ranks: numerator and two denominator sums.',
    objective: 'Accumulate num, denX, denY from centered ranks.',
    difficulty: 'core',
    starterCode: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, denX = 0, denY = 0;
  // TODO: accumulate num, denX, denY
  return [num, denX, denY];
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-9) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('perfect positive sums', spearmanRho([1, 2, 3], [1, 2, 3]), [2, 2, 2]);
return results;`,
    hints: ['dx = rx[i]-meanX; dy = ry[i]-meanY; num += dx*dy; denX += dx*dx; denY += dy*dy;'],
    solution: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  return [num, denX, denY];
}`,
    explanation: 'These three sums define Pearson correlation on ranked values.',
  },
  {
    id: 'spearman-rho-main',
    stepLabel: '57.4',
    group: 'Spearman correlation',
    title: 'Spearman rho from rank Pearson',
    concept: 'Rho is num / sqrt(denX * denY), with zero-denominator guard.',
    objective: 'Return rho value.',
    difficulty: 'core',
    starterCode: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  // TODO: return rho with zero guards
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('positive', spearmanRho([10, 20, 30, 40], [5, 15, 25, 35]), 1);
check('negative', spearmanRho([10, 20, 30, 40], [35, 25, 15, 5]), -1);
return results;`,
    hints: ['if (denX === 0 || denY === 0) return 0; return num / Math.sqrt(denX * denY);'],
    solution: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return 0;
  return num / Math.sqrt(denX * denY);
}`,
    explanation: 'Spearman captures monotonic association even beyond strict linearity.',
  },
  {
    id: 'spearman-rho-edge',
    stepLabel: '57.5',
    group: 'Spearman correlation',
    title: 'Constant-array edge case',
    concept: 'If one rank vector is constant, denominator is zero and rho should be 0.',
    objective: 'Verify zero-denominator behavior.',
    difficulty: 'core',
    starterCode: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) {
    // TODO: return 0
    return 1;
  }
  return num / Math.sqrt(denX * denY);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('constant x', spearmanRho([1, 1, 1], [1, 2, 3]), 0);
return results;`,
    hints: ['return 0;'],
    solution: `function spearmanRho(x, y) {
  function rankData(arr) {
    const sorted = arr.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
    const ranks = Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j < sorted.length && sorted[j].val === sorted[i].val) j++;
      const avgRank = (i + 1 + j) / 2;
      for (let k = i; k < j; k++) ranks[sorted[k].idx] = avgRank;
      i = j;
    }
    return ranks;
  }
  const rx = rankData(x);
  const ry = rankData(y);
  const n = rx.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return 0;
  return num / Math.sqrt(denX * denY);
}`,
    explanation: 'Constant vectors carry no rank variance, so correlation is undefined and set to 0.',
  },
  {
    id: 'gp-kernel',
    stepLabel: '83.1',
    group: 'GP posterior step',
    title: 'RBF kernel value',
    description: 'Return the RBF covariance between a and b for the given lengthscale and signal sd.',
    concept: 'The kernel is the prior over functions.',
    objective: 'Decay covariance with distance in lengthscales.',
    difficulty: 'warmup',
    starterCode: `function rbfKernel(a, b, lengthscale, signal) {
  // TODO: signal variance at zero distance, decaying with scaled distance.
  return 0;
}`,
    solution: `function rbfKernel(a, b, lengthscale, signal) {
  const r = (a - b) / lengthscale;
  return signal * signal * Math.exp(-0.5 * r * r);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('zero distance', rbfKernel(0.3, 0.3, 0.2, 1.5), 2.25);
check('one lengthscale', rbfKernel(0, 0.2, 0.2, 1), Math.exp(-0.5));
return results;`,
    hints: ['Distance measured in lengthscales decides the decay.', 'At zero distance the value is the signal variance.'],
    explanation: 'Lengthscale is the distance over which the function decorrelates; signal sd is the prior spread.',
  },
  {
    id: 'gp-posterior-one',
    stepLabel: '83.2',
    group: 'GP posterior step',
    title: 'Posterior from one observation',
    description: 'One noiseless observation y at x=0, RBF lengthscale 0.5, signal 1. Return { mean, sd } at the given x.',
    concept: 'Conditioning pins the function near data.',
    objective: 'Blend the observation by kernel weight and shrink the sd.',
    difficulty: 'warmup',
    starterCode: `function posteriorOne(y, x) {
  // TODO: weight the observation by its kernel correlation with x.
  return { mean: 0, sd: 1 };
}`,
    solution: `function posteriorOne(y, x) {
  const k = Math.exp(-0.5 * (x / 0.5) ** 2);
  return { mean: k * y, sd: Math.sqrt(Math.max(0, 1 - k * k)) };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
const at = posteriorOne(2, 0);
check('mean at observation', at.mean, 2);
check('sd at observation', at.sd, 0);
const far = posteriorOne(2, 5);
check('mean far away', Math.round(far.mean * 1e6), 0);
check('sd far away', Math.round(far.sd * 1e6), 1000000);
return results;`,
    hints: ['The kernel correlation with the observed point is the weight.', 'Explained variance is the squared correlation; the rest stays.'],
    explanation: 'Far from the observation the posterior is the prior again: mean zero, sd one.',
  },
  {
    id: 'gp-ei',
    stepLabel: '83.3',
    group: 'GP posterior step',
    title: 'Expected improvement',
    description: 'Return expected improvement for minimisation given posterior mean, sd and best observed value.',
    concept: 'EI pays for uncertainty.',
    objective: 'Price mean and sd together against the incumbent.',
    difficulty: 'core',
    starterCode: `function expectedImprovement(mu, sd, best) {
  // TODO: certain shortfall when sd is zero; otherwise weight by improvement chance.
  return Math.max(0, best - mu);
}`,
    solution: `function expectedImprovement(mu, sd, best) {
  if (sd <= 1e-12) return Math.max(0, best - mu);
  const z = (best - mu) / sd;
  const cdf = 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z ** 3)));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return (best - mu) * cdf + sd * pdf;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('exploration pays', expectedImprovement(0, 1, -0.1), 0.3509);
check('certain improvement', expectedImprovement(-0.2, 0, -0.1), 0.1);
check('certain no improvement', expectedImprovement(0.5, 0, -0.1), 0);
return results;`,
    hints: ['Two terms: shortfall weighted by improvement chance, plus a term paying for sd.', 'The starter is the greedy rule; it never explores.'],
    explanation: 'A mean worse than the incumbent can still have the highest EI when its sd is large.',
  },
  {
    id: 'gp-bo-pick',
    stepLabel: '83.4',
    group: 'GP posterior step',
    title: 'Pick the next evaluation',
    description: 'Given candidates with x, mu and sd, and the best observed value, return the x with highest expected improvement.',
    concept: 'Bayesian optimization spends uncertainty where it pays.',
    objective: 'Compose EI over candidates and pick the winner.',
    difficulty: 'core',
    starterCode: `function nextEvaluation(candidates, best) {
  // TODO: score by expected improvement, not by mean alone.
  return candidates[0].x;
}`,
    solution: `function nextEvaluation(candidates, best) {
  const cdf = (z) => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z ** 3)));
  const pdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  const ei = ({ mu, sd }) => {
    if (sd <= 1e-12) return Math.max(0, best - mu);
    const z = (best - mu) / sd;
    return (best - mu) * cdf(z) + sd * pdf(z);
  };
  return candidates.reduce((winner, c) => (ei(c) > ei(winner) ? c : winner)).x;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('explores', nextEvaluation([{ x: 0.2, mu: -0.5, sd: 0.05 }, { x: 0.8, mu: 0, sd: 1 }], -0.4), 0.8);
check('exploits when certain', nextEvaluation([{ x: 0.1, mu: -1, sd: 0 }, { x: 0.9, mu: 0, sd: 0.2 }], -0.4), 0.1);
return results;`,
    hints: ['Reuse the EI score from the previous exercise for every candidate.', 'The lowest mean is not always the winner.'],
    explanation: 'BO alternates exploration and exploitation automatically because EI prices both.',
  },
  {
    id: 'mcmc-accept',
    stepLabel: '87.1',
    group: 'MCMC step',
    title: 'Acceptance probability',
    description: 'Return the Metropolis acceptance probability from the log-density difference logRatio.',
    concept: 'Ratios cancel the normalising constant.',
    objective: 'Cap uphill moves at one and price downhill moves by the density ratio.',
    difficulty: 'warmup',
    starterCode: `function acceptProb(logRatio) {
  // TODO: uphill caps at one.
  return 0;
}`,
    solution: `function acceptProb(logRatio) {
  return Math.min(1, Math.exp(logRatio));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('uphill', acceptProb(2), 1);
check('half', acceptProb(-0.6931), 0.5);
check('tenth', acceptProb(-2.3026), 0.1);
return results;`,
    hints: ['The density ratio is the exponential of the log difference.', 'Probabilities cap at one.'],
    explanation: 'A log drop of 0.693 halves acceptance, whatever the normaliser.',
  },
  {
    id: 'mcmc-step',
    stepLabel: '87.2',
    group: 'MCMC step',
    title: 'One Metropolis step',
    description: 'Return the proposal when accepted, otherwise repeat the current point. uniform is a draw in [0, 1).',
    concept: 'Rejection repeats the point; repeats carry the mass information.',
    objective: 'Compare the uniform draw with the acceptance probability.',
    difficulty: 'warmup',
    starterCode: `function metropolisStep(current, proposal, logRatio, uniform) {
  // TODO: accept or repeat.
  return proposal;
}`,
    solution: `function metropolisStep(current, proposal, logRatio, uniform) {
  return uniform < Math.min(1, Math.exp(logRatio)) ? proposal : current;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('reject repeats', metropolisStep(1, 5, -2.3026, 0.5), 1);
check('uphill accepts', metropolisStep(1, 5, 0.5, 0.9), 5);
check('downhill accepts', metropolisStep(1, 5, -0.6931, 0.4), 5);
return results;`,
    hints: ['Reuse the acceptance probability from the previous exercise.', 'Deleting repeats would bias the sample uphill.'],
    explanation: 'Time spent repeating is how low-density proposals are priced.',
  },
  {
    id: 'mcmc-ess',
    stepLabel: '87.3',
    group: 'MCMC step',
    title: 'Effective sample size',
    description: 'Return ESS for n draws with autocorrelation time tau.',
    concept: 'Dependence divides the draw count.',
    objective: 'Convert correlated draws into independent equivalents.',
    difficulty: 'warmup',
    starterCode: `function effectiveSampleSize(n, tau) {
  // TODO: independent equivalents.
  return n;
}`,
    solution: `function effectiveSampleSize(n, tau) {
  return n / tau;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('correlated', effectiveSampleSize(4000, 25), 160);
check('independent', effectiveSampleSize(4000, 1), 4000);
return results;`,
    hints: ['Each independent equivalent costs about tau draws.'],
    explanation: 'Monte Carlo error scales with ESS, not with the raw draw count.',
  },
  {
    id: 'mcmc-diagnose',
    stepLabel: '87.4',
    group: 'MCMC step',
    title: 'Diagnose mode visits',
    description: 'Given x draws from a two-mode target split at zero, return { rightShare, switches }.',
    concept: 'Mode visits bound how well mixture weights are estimated.',
    objective: 'Count share above zero and side changes in order.',
    difficulty: 'core',
    starterCode: `function diagnoseChain(samples) {
  // TODO: share and switches.
  return { rightShare: 0, switches: 0 };
}`,
    solution: `function diagnoseChain(samples) {
  let right = 0;
  let switches = 0;
  samples.forEach((x, i) => {
    if (x > 0) right += 1;
    if (i > 0 && (x > 0) !== (samples[i - 1] > 0)) switches += 1;
  });
  return { rightShare: right / samples.length, switches };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: JSON.stringify(actual) === JSON.stringify(expected) });
}
check('mixed', diagnoseChain([-2, -1, 2, 3, -1]), { rightShare: 0.4, switches: 2 });
check('trapped', diagnoseChain([-1, -2, -1]), { rightShare: 0, switches: 0 });
return results;`,
    hints: ['Share ignores order; switches compare consecutive draws.', 'Do not sort the chain first.'],
    explanation: 'Zero switches with a bimodal target means half the posterior is unvisited.',
  },
  {
    id: 'kalman-gain',
    stepLabel: '88.1',
    group: 'Kalman filter step',
    title: 'Scalar Kalman gain',
    description: 'Return the scalar Kalman gain from predicted variance and observation noise variance.',
    concept: 'Trust is a variance ratio: uncertain prediction, precise sensor, gain near one.',
    objective: 'Divide predicted variance by the total innovation variance.',
    difficulty: 'warmup',
    starterCode: `function kalmanGain(predictedVariance, observationVariance) {
  // TODO: predicted share of total variance.
  return 0.5;
}`,
    solution: `function kalmanGain(predictedVariance, observationVariance) {
  return predictedVariance / (predictedVariance + observationVariance);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('uncertain prediction', kalmanGain(3, 1), 0.75);
check('noisy sensor', kalmanGain(1, 3), 0.25);
check('equal variances', kalmanGain(2, 2), 0.5);
return results;`,
    hints: ['Both variances belong in the denominator.', 'The numerator is the prediction share, not the sensor share.'],
    explanation: 'Only the ratio sets the gain, so scaling Q and R together changes the band, not the estimate.',
  },
  {
    id: 'kalman-update',
    stepLabel: '88.2',
    group: 'Kalman filter step',
    title: 'Scalar update',
    description: 'Return the updated scalar mean from predicted mean, predicted variance, observation and observation variance.',
    concept: 'Only the innovation moves the estimate, and only by the gain share.',
    objective: 'Add gain times observation-minus-prediction to the predicted mean.',
    difficulty: 'warmup',
    starterCode: `function kalmanUpdate(mean, predictedVariance, observation, observationVariance) {
  // TODO: gain times innovation.
  return mean;
}`,
    solution: `function kalmanUpdate(mean, predictedVariance, observation, observationVariance) {
  const gain = predictedVariance / (predictedVariance + observationVariance);
  return mean + gain * (observation - mean);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('precise sensor', kalmanUpdate(10, 3, 14, 1), 13);
check('noisy sensor', kalmanUpdate(4, 1, 7, 3), 4.75);
check('no surprise', kalmanUpdate(5, 2, 5, 1), 5);
return results;`,
    hints: ['Compute the gain first, then the surprise.', 'An observation equal to the prediction changes nothing.'],
    explanation: 'A 6-sigma outlier is believed in proportion to the gain; the Gaussian update has no impossibility discount.',
  },
  {
    id: 'kalman-predict-covariance',
    stepLabel: '88.3',
    group: 'Kalman filter step',
    title: 'Predict position variance',
    description: 'cov holds p00, p01 and p11; q is process-noise spectral density for a unit step. Return predicted position variance after one constant-velocity step.',
    concept: 'Velocity uncertainty compounds into position, which is why bands balloon through gaps.',
    objective: 'Combine position, covariance, velocity and process-noise shares.',
    difficulty: 'core',
    starterCode: `function predictPositionVariance(cov, q) {
  // TODO: one constant-velocity prediction step.
  return cov.p00;
}`,
    solution: `function predictPositionVariance(cov, q) {
  return cov.p00 + 2 * cov.p01 + cov.p11 + q / 3;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('lesson steady state', predictPositionVariance({ p00: 0.49, p01: 0.16, p11: 0.13 }, 0.05), 0.49 + 0.32 + 0.13 + 0.05 / 3);
check('no process noise', predictPositionVariance({ p00: 1, p01: 0, p11: 0.25 }, 0), 1.25);
check('correlated state', predictPositionVariance({ p00: 0.5, p01: 0.1, p11: 0.2 }, 0.3), 1.0);
return results;`,
    hints: ['The covariance term enters twice.', 'White-noise acceleration contributes a third of q to position variance.'],
    explanation: 'Prediction always grows uncertainty; updates are the only steps that shrink it.',
  },
  {
    id: 'kalman-diagnose',
    stepLabel: '88.4',
    group: 'Kalman filter step',
    title: 'Diagnose misspecification',
    description: 'stats holds innovationAutocorr and coverage. Return raise-ratio at autocorrelation at least 0.15, lower-ratio at most -0.15, scale-up below 0.88 coverage, scale-down above 0.985, else ok. Autocorrelation first.',
    concept: 'Residual colour indicts the Q/R ratio; a lying band with white residuals indicts the scale.',
    objective: 'Check autocorrelation sign before coverage.',
    difficulty: 'core',
    starterCode: `function diagnoseFilter(stats) {
  // TODO: ratio first, then scale.
  return 'ok';
}`,
    solution: `function diagnoseFilter(stats) {
  if (stats.innovationAutocorr >= 0.15) return 'raise-ratio';
  if (stats.innovationAutocorr <= -0.15) return 'lower-ratio';
  if (stats.coverage < 0.88) return 'scale-up';
  if (stats.coverage > 0.985) return 'scale-down';
  return 'ok';
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('lazy gain', diagnoseFilter({ innovationAutocorr: 0.38, coverage: 0.75 }), 'raise-ratio');
check('jumpy gain', diagnoseFilter({ innovationAutocorr: -0.28, coverage: 0.96 }), 'lower-ratio');
check('band too narrow', diagnoseFilter({ innovationAutocorr: 0.01, coverage: 0.46 }), 'scale-up');
check('healthy', diagnoseFilter({ innovationAutocorr: 0.02, coverage: 0.95 }), 'ok');
return results;`,
    hints: ['Positive correlation means surprises repeat: the gain is too lazy.', 'White residuals plus wrong coverage means one shared scale error.'],
    explanation: 'Whiteness and coverage separate ratio errors from scale errors without needing ground truth for the first.',
  },
  {
    id: 'hmm-forward-step',
    stepLabel: '89.1',
    group: 'HMM inference step',
    title: 'One forward step',
    description: 'Return the normalised forward vector after one step, from the previous forward vector, transition matrix and emission probabilities of the new symbol.',
    concept: 'Predict through transitions, weight by emission, renormalise; scaling keeps long sequences finite.',
    objective: 'Mix, weight, then renormalise the forward vector.',
    difficulty: 'warmup',
    starterCode: `function forwardStep(prevAlpha, A, emission) {
  // TODO: predict, weight, renormalise.
  return prevAlpha;
}`,
    solution: `function forwardStep(prevAlpha, A, emission) {
  const row = emission.map((e, j) =>
    prevAlpha.reduce((s, a, i) => s + a * A[i][j], 0) * e);
  const scale = row.reduce((s, v) => s + v, 0);
  return row.map((v) => v / scale);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9) });
}
check('sticky and loud', forwardStep([0.7, 0.3], [[0.9, 0.1], [0.2, 0.8]], [0.8, 0.3]), [0.8558139534883721, 0.14418604651162792]);
check('silent symbol', forwardStep([0.5, 0.5], [[0.8, 0.2], [0.1, 0.9]], [0.6, 0.6]), [0.45, 0.55]);
check('certain start', forwardStep([1, 0], [[0.9, 0.1], [0.2, 0.8]], [0.5, 0.5]), [0.9, 0.1]);
return results;`,
    hints: ['Transitions mix first, emissions weight second.', 'The result must sum to one again.'],
    explanation: 'Renormalising each step is the scaling that stops forward probabilities underflowing to zero near step 700.',
  },
  {
    id: 'hmm-viterbi-step',
    stepLabel: '89.2',
    group: 'HMM inference step',
    title: 'One Viterbi step',
    description: 'Return best joint-path log scores after one step, from previous scores, log transition matrix and log emission probabilities.',
    concept: 'Max-product keeps one best predecessor per state; sum-product is the forward pass.',
    objective: 'Maximise over predecessors in log space, then add emission.',
    difficulty: 'warmup',
    starterCode: `function viterbiStep(prevDelta, logA, logEmission) {
  // TODO: best predecessor per state.
  return prevDelta;
}`,
    solution: `function viterbiStep(prevDelta, logA, logEmission) {
  return logEmission.map((e, j) =>
    Math.max(...prevDelta.map((d, i) => d + logA[i][j])) + e);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9) });
}
check('lesson step', viterbiStep([-0.5, -1.2], [[Math.log(0.9), Math.log(0.1)], [Math.log(0.2), Math.log(0.8)]], [Math.log(0.8), Math.log(0.3)]), [-0.828504066972036, -2.627116355640146]);
check('equal emissions', viterbiStep([-0.2, -0.9], [[Math.log(0.9), Math.log(0.1)], [Math.log(0.2), Math.log(0.8)]], [Math.log(0.6), Math.log(0.6)]), [-0.2 + Math.log(0.9) + Math.log(0.6), -0.9 + Math.log(0.8) + Math.log(0.6)]);
check('certain start', viterbiStep([0, -3], [[Math.log(0.5), Math.log(0.5)], [Math.log(0.5), Math.log(0.5)]], [0, 0]), [Math.log(0.5), Math.log(0.5)]);
return results;`,
    hints: ['Scores add in log space.', 'Keep the best predecessor, never the average.'],
    explanation: 'Max versus sum over predecessors is why the best joint path disagrees with per-step marginal winners.',
  },
  {
    id: 'hmm-smooth-step',
    stepLabel: '89.3',
    group: 'HMM inference step',
    title: 'Smooth one marginal',
    description: 'alpha and beta are forward and backward vectors at one time. Return the smoothed marginal distribution.',
    concept: 'Past and future evidence weight the same state jointly.',
    objective: 'Combine forward and backward weights and renormalise.',
    difficulty: 'core',
    starterCode: `function smoothedMarginal(alpha, beta) {
  // TODO: combine past and future evidence.
  return alpha;
}`,
    solution: `function smoothedMarginal(alpha, beta) {
  const row = alpha.map((a, i) => a * beta[i]);
  const scale = row.reduce((s, v) => s + v, 0);
  return row.map((v) => v / scale);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9) });
}
check('future overturns filter', smoothedMarginal([0.7, 0.3], [0.2, 0.9]), [0.34146341463414626, 0.6585365853658537]);
check('mild future', smoothedMarginal([0.6, 0.4], [0.5, 0.4]), [0.3 / 0.46, 0.16 / 0.46]);
check('no future information', smoothedMarginal([0.5, 0.5], [1, 1]), [0.5, 0.5]);
return results;`,
    hints: ['Both vectors describe the same time step.', 'Renormalise so the marginal is a distribution.'],
    explanation: 'Smoothing overturns the filtered favourite when future symbols vote the other way; that margin is hindsight, not online skill.',
  },
  {
    id: 'hmm-diagnose',
    stepLabel: '89.4',
    group: 'HMM inference step',
    title: 'Diagnose the fitted HMM',
    description: 'stats holds labelsAligned, restartSpread, emissionSeparation and dwellMismatch. Return align-labels when labels are unaligned, more-restarts when spread exceeds 10, unidentifiable when separation is below 0.05, explicit-duration when dwell mismatch exceeds 0.3, else ok. Labels first.',
    concept: 'Arbitrary labels, local optima, silent emissions and geometric dwell are separate failures with separate repairs.',
    objective: 'Check alignment before optima, identifiability and duration shape.',
    difficulty: 'core',
    starterCode: `function diagnoseHmm(stats) {
  // TODO: labels first, then spread, separation, dwell.
  return 'ok';
}`,
    solution: `function diagnoseHmm(stats) {
  if (!stats.labelsAligned) return 'align-labels';
  if (stats.restartSpread > 10) return 'more-restarts';
  if (stats.emissionSeparation < 0.05) return 'unidentifiable';
  if (stats.dwellMismatch > 0.3) return 'explicit-duration';
  return 'ok';
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('unaligned labels', diagnoseHmm({ labelsAligned: false, restartSpread: 28, emissionSeparation: 0.3, dwellMismatch: 0.5 }), 'align-labels');
check('wide restart spread', diagnoseHmm({ labelsAligned: true, restartSpread: 28, emissionSeparation: 0.3, dwellMismatch: 0.1 }), 'more-restarts');
check('silent emissions', diagnoseHmm({ labelsAligned: true, restartSpread: 2, emissionSeparation: 0.01, dwellMismatch: 0.1 }), 'unidentifiable');
check('dwell mismatch', diagnoseHmm({ labelsAligned: true, restartSpread: 2, emissionSeparation: 0.3, dwellMismatch: 0.56 }), 'explicit-duration');
check('healthy', diagnoseHmm({ labelsAligned: true, restartSpread: 2, emissionSeparation: 0.3, dwellMismatch: 0.1 }), 'ok');
return results;`,
    hints: ['Unaligned labels make every other comparison meaningless.', 'Each remaining check names a different repair.'],
    explanation: 'Label switching, local optima, unidentifiability and geometric dwell look alike in accuracy and need different fixes.',
  },
  // --- conditional-random-fields ---
  {
    id: 'crf-transition-score',
    stepLabel: '90.1',
    group: 'CRF sequence step',
    title: 'One transition score',
    description: 'transitions is the label-to-label score matrix and prev and next are label indices. Return the transition score for that move.',
    concept: 'A CRF sequence score adds one transition score per adjacent label pair; BIO-invalid moves carry a large negative planted score.',
    objective: 'Look up one transition score.',
    difficulty: 'warmup',
    starterCode: `function transitionScore(transitions, prev, next) {
  // TODO: rows are the previous label, columns the next label.
  return 0;
}`,
    solution: `function transitionScore(transitions, prev, next) {
  return transitions[prev][next];
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
const T = [[0.3, 0.2, -3.5], [-0.1, 0, 0.9], [0.25, 0.15, 0.7]];
check('B-PER to I-PER rewarded', transitionScore(T, 1, 2), 0.9);
check('O to I-PER penalised', transitionScore(T, 0, 2), -3.5);
check('I-PER to O', transitionScore(T, 2, 0), 0.25);
return results;`,
    hints: ['The previous label picks the row; the next label picks the column.'],
    explanation: 'Swapping row and column prices the reverse move: O to I-PER is -3.5 here, I-PER to O is +0.25, and confusing them silently legalises invalid BIO.',
  },
  {
    id: 'crf-logsumexp-two',
    stepLabel: '90.2',
    group: 'CRF sequence step',
    title: 'Log-sum-exp of two path scores',
    description: 'a and b are log-space scores of two partial paths. Return the log of the sum of their exponentials, stably.',
    concept: 'Forward-backward sums over paths in log space; the max-shift keeps the exponentials in range.',
    objective: 'Combine two path scores the forward way, not the Viterbi way.',
    difficulty: 'warmup',
    starterCode: `function logSumExpTwo(a, b) {
  // TODO: sum of exponentials, then log; shift by the max for stability.
  return Math.max(a, b);
}`,
    solution: `function logSumExpTwo(a, b) {
  const m = Math.max(a, b);
  return m + Math.log(Math.exp(a - m) + Math.exp(b - m));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('equal paths add log 2', logSumExpTwo(0, 0), Math.log(2));
check('dominant path', logSumExpTwo(3, 0), 3 + Math.log(1 + Math.exp(-3)));
check('large scores stay finite', logSumExpTwo(800, 800), 800 + Math.log(2));
return results;`,
    hints: ['Two equal paths must beat either one alone; a max would say they tie.'],
    explanation: 'Using max here is the classic silent bug: it turns forward-backward into Viterbi and the partition function into the best path score.',
  },
  {
    id: 'crf-valid-pair',
    stepLabel: '90.3',
    group: 'CRF sequence step',
    title: 'Is this BIO move legal?',
    description: 'Labels are indices 0=O, 1=B-PER, 2=I-PER, 3=B-LOC, 4=I-LOC. prev is the previous label index or -1 at the start, next the label being placed. Return whether the move is valid BIO.',
    concept: 'I-PER may only follow B-PER or I-PER, I-LOC only B-LOC or I-LOC, and neither may open a sequence.',
    objective: 'Encode the BIO validity rule for one move.',
    difficulty: 'core',
    starterCode: `function validPair(prev, next) {
  // TODO: only the I- labels are constrained, by their own entity type.
  return true;
}`,
    solution: `function validPair(prev, next) {
  if (next === 2) return prev === 1 || prev === 2;
  if (next === 4) return prev === 3 || prev === 4;
  return true;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('B-PER to I-PER', validPair(1, 2), true);
check('B-LOC to I-PER invalid', validPair(3, 2), false);
check('I-PER at start invalid', validPair(-1, 2), false);
check('O after I-LOC', validPair(4, 0), true);
check('B-LOC to I-LOC', validPair(3, 4), true);
return results;`,
    hints: ['An I- label needs the same entity type immediately before it, as B- or I-.'],
    explanation: 'This is the check independent argmax fails on 68.3% of the lesson corpus sequences; masking these moves at decode time makes validity a contract.',
  },
  {
    id: 'crf-gradient-count',
    stepLabel: '90.4',
    group: 'CRF sequence step',
    title: 'One gradient component',
    description: 'empirical is how often a feature fires in the gold labelling and expected how often the model expects it under its marginals. Return the gradient of the gold log-likelihood for that feature weight.',
    concept: 'CRF training gradient is empirical counts minus expected counts, for every feature.',
    objective: 'Compute one empirical-minus-expected gradient component.',
    difficulty: 'core',
    starterCode: `function gradientCount(empirical, expected) {
  // TODO: gold counts push the weight up, expected counts push it down.
  return 0;
}`,
    solution: `function gradientCount(empirical, expected) {
  return empirical - expected;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('gold transition under-expected', gradientCount(2, 1.903), 0.097);
check('invalid transition never in gold', gradientCount(0, 0.02), -0.02);
check('perfectly expected', gradientCount(1, 1), 0);
return results;`,
    hints: ['The sign tells the update direction: positive raises the weight, negative lowers it.'],
    explanation: 'In the lesson hero, B-PER to I-PER fires twice in gold and 1.903 times in expectation, so its weight rises; O to I-PER never fires in gold and is pushed down.',
  },
  {
    id: 'pf-normalize-weights',
    stepLabel: '91.1',
    group: 'Particle filter step',
    title: 'Normalise weights, refuse the impossible',
    description: 'Return the weights scaled to sum to one, or null when they sum to zero or the array is empty.',
    concept: 'A zero total means the observation is impossible under the model; renormalising it into a uniform posterior fabricates certainty.',
    objective: 'Guard the total before dividing.',
    difficulty: 'warmup',
    starterCode: `function normalizeWeights(weights) {
  // TODO: scale to sum one, null when impossible.
  return weights;
}`,
    solution: `function normalizeWeights(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  return weights.map((w) => w / total);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: JSON.stringify(actual) === JSON.stringify(expected) });
}
check('halves', normalizeWeights([2, 2]), [0.5, 0.5]);
check('impossible', normalizeWeights([0, 0]), null);
check('empty', normalizeWeights([]), null);
return results;`,
    hints: ['The guard comes before the division.', 'Empty and all-zero both have total zero.'],
    explanation: 'Silent fallback to uniform weights hides a misspecified sensor; the lesson model throws on impossible observations for the same reason.',
  },
  {
    id: 'pf-ess',
    stepLabel: '91.2',
    group: 'Particle filter step',
    title: 'Effective sample size',
    description: 'Return the effective sample size of a weight array, or null for an empty array or zero total.',
    concept: 'ESS counts independent opinions: N for uniform weights, 1 when one particle owns the posterior.',
    objective: 'Normalise, square, sum, invert.',
    difficulty: 'warmup',
    starterCode: `function effectiveSampleSize(weights) {
  // TODO: reciprocal of summed squared normalised weights.
  return weights.length;
}`,
    solution: `function effectiveSampleSize(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  const sumSquares = weights.reduce((a, w) => a + (w / total) ** 2, 0);
  return 1 / sumSquares;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: expected === null ? actual === null : Math.abs(actual - expected) < 1e-9 });
}
check('uniform', effectiveSampleSize([0.25, 0.25, 0.25, 0.25]), 4);
check('one owner', effectiveSampleSize([1, 0, 0]), 1);
check('skewed', effectiveSampleSize([0.5, 0.25, 0.25]), 8 / 3);
check('impossible', effectiveSampleSize([0, 0]), null);
return results;`,
    hints: ['Square after normalising, not before.', 'Uniform weights must return the count exactly.'],
    explanation: 'ESS below N/2 triggers resampling; on the toy it collapses from 244 to about 1 in nine steps without it.',
  },
  {
    id: 'pf-mode-mass',
    stepLabel: '91.3',
    group: 'Particle filter step',
    title: 'Mode mass of a cloud',
    description: 'particles and weights are parallel arrays. Return the total normalised weight of particles with positive value, or null when weights sum to zero.',
    concept: 'Mode mass is the measurement that exposes drift: exact 0.5 against a cloud at 0.02 is a lost mode, however tight the cloud looks.',
    objective: 'Sum the positive side, divide by total weight.',
    difficulty: 'core',
    starterCode: `function modeMass(particles, weights) {
  // TODO: normalised weight on the positive side.
  return 0.5;
}`,
    solution: `function modeMass(particles, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  let right = 0;
  particles.forEach((x, i) => { if (x > 0) right += weights[i]; });
  return right / total;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: expected === null ? actual === null : Math.abs(actual - expected) < 1e-9 });
}
check('balanced', modeMass([-2, 2], [0.5, 0.5]), 0.5);
check('drifted', modeMass([-2, -1.9, 2], [0.49, 0.49, 0.02]), 0.02);
check('impossible', modeMass([1], [0]), null);
return results;`,
    hints: ['Divide by total weight, not particle count.', 'Zero-valued particles belong to neither mode.'],
    explanation: 'Report mode mass beside every point estimate; a 50/50 posterior summarised as one corridor is the defect.',
  },
  {
    id: 'pf-offspring-expected',
    stepLabel: '91.4',
    group: 'Particle filter step',
    title: 'Offspring mean and multinomial variance',
    description: 'Return an object with mean and variance of the offspring count for a particle of the given weight when drawing n offspring multinomially.',
    concept: 'Multinomial offspring are binomial: variance Nw(1-w) is noise systematic resampling removes almost entirely.',
    objective: 'Binomial mean and variance in one object.',
    difficulty: 'core',
    starterCode: `function offspringStats(weight, n) {
  // TODO: binomial mean and variance.
  return { mean: 0, variance: 0 };
}`,
    solution: `function offspringStats(weight, n) {
  return { mean: n * weight, variance: n * weight * (1 - weight) };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual.mean - expected.mean) < 1e-9 && Math.abs(actual.variance - expected.variance) < 1e-9 });
}
check('half weight', offspringStats(0.5, 100), { mean: 50, variance: 25 });
check('small weight', offspringStats(0.0625, 100), { mean: 6.25, variance: 5.859375 });
check('certain', offspringStats(1, 100), { mean: 100, variance: 0 });
return results;`,
    hints: ['Variance carries the complementary probability.', 'A weight-one particle has no offspring uncertainty.'],
    explanation: 'Measured multinomial variance 24.7 against theory 25 for w = 0.5; systematic resampling measured 0.0 on the same vector.',
  },
  {
    id: 'mean-standard-error',
    stepLabel: '92.1',
    group: 'CLT LLN step',
    title: 'Mean and standard error',
    description: 'sigma is a population standard deviation and n is a sample size. Return the standard error of the sample mean.',
    concept: 'Var(mean) = sigma^2/n for independent draws, so the standard error is sigma over sqrt(n), not sigma over n.',
    objective: 'Divide by the square root of the sample size.',
    difficulty: 'warmup',
    starterCode: `function standardError(sigma, n) {
  // TODO: precision is bought at square-root prices.
  return sigma / n;
}`,
    solution: `function standardError(sigma, n) {
  return sigma / Math.sqrt(n);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('payout n=10', standardError(2.1743, 10), 2.1743 / Math.sqrt(10));
check('quadruple n halves', standardError(2, 16), 0.5);
check('n=1', standardError(3, 1), 3);
return results;`,
    hints: ['Quadrupling n must halve the answer, not quarter it.', 'The variance divides by n; the standard error is its square root.'],
    explanation: 'This one square root is the economics of sample size and the denominator of every z and t statistic.',
  },
  {
    id: 'standardize-mean',
    stepLabel: '92.2',
    group: 'CLT LLN step',
    title: 'Standardise a sample mean',
    description: 'mean is a sample mean, mu and sigma are the population mean and standard deviation, and n is the sample size. Return the standardised statistic whose limit law the CLT describes.',
    concept: 'Z = (mean - mu) / (sigma/sqrt(n)): centre by mu, scale by the standard error, not by sigma.',
    objective: 'Centre, then divide by the standard error.',
    difficulty: 'warmup',
    starterCode: `function standardizeMean(mean, mu, sigma, n) {
  // TODO: the scale is the standard error, not sigma.
  return (mean - mu) / sigma;
}`,
    solution: `function standardizeMean(mean, mu, sigma, n) {
  return (mean - mu) / (sigma / Math.sqrt(n));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('at mu', standardizeMean(0.65, 0.65, 2.1743, 10), 0);
check('one SE above', standardizeMean(1.65, 0.65, 2, 4), 1);
check('scales with sqrt n', standardizeMean(1.65, 0.65, 2, 16), 2);
return results;`,
    hints: ['The same gap is more surprising at larger n; your answer must grow with n.', 'Divide by sigma/sqrt(n), the standard error from the previous drill.'],
    explanation: 'Forgetting the sqrt(n) understates surprise by exactly that factor; it is the most common standardisation bug in hand-rolled tests.',
  },
  {
    id: 'effective-sample-size',
    stepLabel: '92.3',
    group: 'CLT LLN step',
    title: 'Effective sample size under correlation',
    description: 'n is the number of draws and rho is the common pairwise correlation between them. Return the effective sample size: the independent sample size with the same variance of the mean.',
    concept: 'Equicorrelation multiplies Var(mean) by 1 + (n-1)rho, so effective n is n divided by that factor and floors near 1/rho.',
    objective: 'Discount n by the variance inflation factor.',
    difficulty: 'core',
    starterCode: `function effectiveSampleSize(n, rho) {
  // TODO: correlated draws are fewer draws.
  return n;
}`,
    solution: `function effectiveSampleSize(n, rho) {
  return n / (1 + (n - 1) * rho);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('independent', effectiveSampleSize(100, 0), 100);
check('rho 0.1 n 100', effectiveSampleSize(100, 0.1), 100 / 10.9);
check('floor near 1/rho', effectiveSampleSize(10000, 0.1), 10000 / 1000.9);
return results;`,
    hints: ['At rho = 0.1 and n = 100 the answer is about 9.2, not 100.', 'The discount factor grows with n itself; that is why it floors.'],
    explanation: 'Measured in the lesson: rho = 0.1, n = 100 gives effective n 9.2, and n = 10,000 still under 10.1. Counting rows is not counting evidence.',
  },
  {
    id: 'sample-size-for-margin',
    stepLabel: '92.4',
    group: 'CLT LLN step',
    title: 'Sample size for a margin',
    description: 'sigma is a population standard deviation and margin is a target 95% half-width using the critical value 1.96. Return the smallest integer sample size whose half-width fits the margin, for independent draws.',
    concept: 'Half-width 1.96 sigma/sqrt(n) <= margin solves to n >= (1.96 sigma/margin)^2, rounded up.',
    objective: 'Invert the half-width formula and round up to a whole draw.',
    difficulty: 'core',
    starterCode: `function sampleSizeForMargin(sigma, margin) {
  // TODO: invert the square root, then round the right way.
  return Math.round(1.96 * sigma / margin);
}`,
    solution: `function sampleSizeForMargin(sigma, margin) {
  return Math.ceil((1.96 * sigma / margin) ** 2);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('unit sigma margin 0.196', sampleSizeForMargin(1, 0.196), 100);
check('payout margin 0.2', sampleSizeForMargin(2.1743, 0.2), 455);
check('rounds up', sampleSizeForMargin(1, 0.5), 16);
return results;`,
    hints: ['Halving the margin quadruples the required n.', 'A fractional draw does not exist; the ceiling is part of the answer.'],
    explanation: 'The payout law needs n = 455 independent draws for a 0.2 margin at sigma = 2.1743; the build task prices what correlation does to that plan.',
  },
  {
    id: 'markov-bound',
    stepLabel: '93.1',
    group: 'Concentration step',
    title: 'Markov bound',
    description: 'p is a true rate and eps is a deviation above it. Return the Markov bound on the probability that a sample mean reaches p + eps.',
    concept: 'Markov spends the mean and nonnegativity only: the bound is p/(p + eps) and sample size never enters, so it cannot decay in n.',
    objective: 'Divide the mean by the threshold it must reach.',
    difficulty: 'warmup',
    starterCode: `function markovBound(p, eps) {
  // TODO: mean only; n is not available to this bound.
  return eps / (p + eps);
}`,
    solution: `function markovBound(p, eps) {
  return p / (p + eps);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped', markovBound(0.1, 0.05), 2 / 3);
check('fair coin', markovBound(0.5, 0.5), 0.5);
check('rare event', markovBound(0.01, 0.09), 0.1);
return results;`,
    hints: ['At p = 0.1, eps = 0.05 the answer is two thirds.', 'The numerator is what the mean contributes; the denominator is the threshold.'],
    explanation: 'Shipped Markov reads 0.667 against exact tail 0.01633, 40.8x loose, and stays 0.667 at every n. Weak assumptions, weak conclusion, no lies.',
  },
  {
    id: 'hoeffding-bound',
    stepLabel: '93.2',
    group: 'Concentration step',
    title: 'Hoeffding bound',
    description: 'n is a sample size and eps is a deviation. Return the Hoeffding bound for independent terms in [0, 1].',
    concept: 'Independence plus boundedness buys exponential decay: the exponent is proportional to n and to eps squared, with the constant set by the [0, 1] range.',
    objective: 'Exponentiate the negative rate times sample size.',
    difficulty: 'warmup',
    starterCode: `function hoeffdingBound(n, eps) {
  // TODO: doubling n must square the bound.
  return Math.exp(-n * eps);
}`,
    solution: `function hoeffdingBound(n, eps) {
  return Math.exp(-2 * n * eps * eps);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped', hoeffdingBound(200, 0.05), Math.exp(-1));
check('doubling n squares', hoeffdingBound(400, 0.05), Math.exp(-2));
check('large deviation', hoeffdingBound(100, 0.2), Math.exp(-8));
return results;`,
    hints: ['At n = 200, eps = 0.05 the answer is exp(-1).', 'Deviation enters squared; sample size enters linearly in the exponent.'],
    explanation: 'Shipped Hoeffding 0.3679 against exact 0.01633: exponential decay at a worst-case-variance price. At p = 0.5 the same bound is nearly honest.',
  },
  {
    id: 'union-bound',
    stepLabel: '93.3',
    group: 'Concentration step',
    title: 'Union bound, uncapped',
    description: 'm is a number of events and q is an upper bound on each event probability. Return the union bound on the probability that any event occurs, uncapped.',
    concept: 'The union bound needs no independence: probabilities simply add, and a result above 1 is vacuous information to flag, not a number to clip.',
    objective: 'Add the per-event budgets without capping the total.',
    difficulty: 'core',
    starterCode: `function unionBound(m, q) {
  // TODO: above 1 must survive as a vacuity flag.
  return Math.min(1, m * q);
}`,
    solution: `function unionBound(m, q) {
  return m * q;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('rare events', unionBound(100, 0.0001), 0.01);
check('vacuous stays visible', unionBound(100, 0.0163265659), 1.63265659);
check('single event', unionBound(1, 0.3), 0.3);
return results;`,
    hints: ['At m = 100, q = 0.01633 the answer exceeds 1 and must say so.', 'Capping at 1 would manufacture certainty the bound never claimed.'],
    explanation: 'Shipped union bound 1.633 vacuous against exact independent union 0.807; at q = 0.0001 it reads 0.0100 against exact 0.00995. Rarity is the licence.',
  },
  {
    id: 'hoeffding-sample-size',
    stepLabel: '93.4',
    group: 'Concentration step',
    title: 'Invert Hoeffding for sample size',
    description: 'eps is a deviation and delta is a failure budget. Return the smallest integer sample size whose Hoeffding guarantee fits the budget.',
    concept: 'Inverting an exponential bound puts log(1/delta) in the numerator: strict failure budgets are cheap, unlike Chebyshev 1/delta pricing.',
    objective: 'Solve the bound inequality for n and round up.',
    difficulty: 'core',
    starterCode: `function hoeffdingSampleSize(eps, delta) {
  // TODO: the budget enters through its logarithm.
  return Math.ceil(1 / (delta * eps * eps));
}`,
    solution: `function hoeffdingSampleSize(eps, delta) {
  return Math.ceil(Math.log(1 / delta) / (2 * eps * eps));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('shipped', hoeffdingSampleSize(0.05, 0.01), 922);
check('strict budget', hoeffdingSampleSize(0.1, 0.001), 346);
check('wide deviation', hoeffdingSampleSize(0.2, 0.05), 38);
return results;`,
    hints: ['Ten times stricter delta adds a constant to n, it does not multiply it.', 'A fractional draw does not exist; rounding direction is part of the guarantee.'],
    explanation: '922 shipped against Chernoff 377 and exact stable 227: inverting turns looseness into a sample bill, itemised by assumption.',
  },
  {
    id: 'ordered-selections',
    stepLabel: '94.1',
    group: 'Combinatorics step',
    title: 'Ordered selections',
    description: 'n is a pool size and k a selection size. Return the number of ordered selections of k distinct items.',
    concept: 'Order counts and items are distinct: choices shrink by one at each of the k steps, so the count is a falling product.',
    objective: 'Multiply the shrinking choices.',
    difficulty: 'warmup',
    starterCode: `function orderedSelections(n, k) {
  // TODO: choices shrink as items are used up.
  return n ** k;
}`,
    solution: `function orderedSelections(n, k) {
  let out = 1;
  for (let i = 0; i < k; i += 1) out *= n - i;
  return out;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('shipped', orderedSelections(20, 6), 27907200);
check('poker ordered', orderedSelections(52, 5), 311875200);
check('empty selection', orderedSelections(20, 0), 1);
return results;`,
    hints: ['At n = 20, k = 6 the answer is 27,907,200, not 20^6.', 'Replacement would keep choices constant; distinctness removes one each step.'],
    explanation: 'P(20, 6) = 27,907,200 shipped. The n^k starter counts selections with replacement, a different question.',
  },
  {
    id: 'unordered-selections',
    stepLabel: '94.2',
    group: 'Combinatorics step',
    title: 'Unordered selections',
    description: 'n is a pool size and k a selection size. Return the number of unordered subsets of size k.',
    concept: 'Each subset has k! orderings, so the unordered count is the ordered count with that symmetry divided out exactly.',
    objective: 'Divide ordered selections by the orderings per subset.',
    difficulty: 'warmup',
    starterCode: `function unorderedSelections(n, k) {
  // TODO: each subset was counted once per ordering of its members.
  let out = 1;
  for (let i = 0; i < k; i += 1) out *= n - i;
  return out / k;
}`,
    solution: `function unorderedSelections(n, k) {
  const r = Math.min(k, n - k);
  let out = 1;
  for (let i = 1; i <= r; i += 1) out = (out * (n - r + i)) / i;
  return out;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('shipped', unorderedSelections(20, 6), 38760);
check('poker hands', unorderedSelections(52, 5), 2598960);
check('symmetry', unorderedSelections(20, 14), 38760);
return results;`,
    hints: ['Dividing by k is the trap; the divisor counts orderings of k items.', 'C(20, 6) = 38,760 and C(20, 14) must match it.'],
    explanation: 'C(20, 6) = 38,760 against P(20, 6) = 27,907,200: the factor is exactly 6! = 720, not 6.',
  },
  {
    id: 'birthday-pairs',
    stepLabel: '94.3',
    group: 'Combinatorics step',
    title: 'Birthday pairs',
    description: 'people is a crowd size. Return the number of unordered pairs in the crowd.',
    concept: 'Collisions live on pairs, and pairs grow quadratically: that is why 23 people already pass even odds of a shared birthday.',
    objective: 'Count unordered pairs in the crowd.',
    difficulty: 'warmup',
    starterCode: `function birthdayPairs(people) {
  // TODO: pairs, not people, and order within a pair does not count.
  return people * (people - 1);
}`,
    solution: `function birthdayPairs(people) {
  return (people * (people - 1)) / 2;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('shipped', birthdayPairs(23), 253);
check('fifty people', birthdayPairs(50), 1225);
check('one person', birthdayPairs(1), 0);
return results;`,
    hints: ['23 people give 253 pairs.', 'Counting each pair in both orders doubles the answer.'],
    explanation: '253 pairs at 23 people drive the exact collision probability 0.50730; linear intuition expects to need about 182 people.',
  },
  {
    id: 'labelings-count',
    stepLabel: '94.4',
    group: 'Combinatorics step',
    title: 'Binary labelings',
    description: 'features is a number of binary features. Return the number of binary labelings of them.',
    concept: 'Each binary feature doubles the class: all labelings of d features number 2^d, the exponential class whose log sets the sample price.',
    objective: 'Double once per feature.',
    difficulty: 'core',
    starterCode: `function labelingsCount(features) {
  // TODO: each feature doubles the count, it does not add two.
  return 2 * features;
}`,
    solution: `function labelingsCount(features) {
  return 2 ** features;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('shipped', labelingsCount(20), 1048576);
check('ten features', labelingsCount(10), 1024);
check('no features', labelingsCount(0), 1);
return results;`,
    hints: ['20 features give 1,048,576, about a million.', 'Adding a feature multiplies the class by two.'],
    explanation: '2^20 = 1,048,576 labelings shipped; the uniform sample price is only n = 3,833 because the count enters through its logarithm.',
  },
  {
    id: 'fisher-bernoulli',
    stepLabel: '95.1',
    group: 'Fisher step',
    title: 'Fisher information per draw',
    description: 'p is a Bernoulli probability. Return Fisher information per draw for p.',
    concept: 'Score variance for Bernoulli is the reciprocal of draw variance: rarer events locate p more precisely in absolute terms.',
    objective: 'Return the reciprocal form, not draw variance.',
    difficulty: 'warmup',
    starterCode: `function fisherBernoulli(p) {
  // TODO: information is not draw variance.
  return p * (1 - p);
}`,
    solution: `function fisherBernoulli(p) {
  return 1 / (p * (1 - p));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped', fisherBernoulli(0.3), 100 / 21);
check('fair coin', fisherBernoulli(0.5), 4);
check('rare', fisherBernoulli(0.1), 100 / 9);
return results;`,
    hints: ['At p = 0.3 the answer is about 4.76.', 'The starter returns 0.21, which is logit information.'],
    explanation: 'I(p) = 4.7619 shipped. Draw variance 0.21 is its reciprocal and the logit-coordinate information.',
  },
  {
    id: 'crlb-variance',
    stepLabel: '95.2',
    group: 'Fisher step',
    title: 'Cramer-Rao variance bound',
    description: 'p is a Bernoulli probability and n a draw count. Return the Cramer-Rao variance bound for an unbiased estimator of p.',
    concept: 'Information adds over draws and the bound is one over total information, so variance falls as 1/n.',
    objective: 'Invert total information.',
    difficulty: 'warmup',
    starterCode: `function crlbVariance(p, n) {
  // TODO: bound is one over total information.
  return n / (p * (1 - p));
}`,
    solution: `function crlbVariance(p, n) {
  return (p * (1 - p)) / n;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped', crlbVariance(0.3, 100), 0.0021);
check('fair coin', crlbVariance(0.5, 100), 0.0025);
check('quadruple draws', crlbVariance(0.3, 400), 0.0021 / 4);
return results;`,
    hints: ['Shipped answer 0.0021, sd floor about 0.0458.', 'More draws must lower a variance bound, not raise it.'],
    explanation: 'Bound 0.0021 shipped, attained by p-hat. The starter returns total information 476.2 instead.',
  },
  {
    id: 'logit-info',
    stepLabel: '95.3',
    group: 'Fisher step',
    title: 'Logit-coordinate information',
    description: 'p is a Bernoulli probability. Return Fisher information per draw in logit coordinates.',
    concept: 'Reparametrisation multiplies information by the squared Jacobian; for logit the reciprocal cancels exactly.',
    objective: 'Apply the Jacobian transformation.',
    difficulty: 'core',
    starterCode: `function logitInfo(p) {
  // TODO: transform coordinates, do not copy I(p).
  return 1 / (p * (1 - p));
}`,
    solution: `function logitInfo(p) {
  return p * (1 - p);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped', logitInfo(0.3), 0.21);
check('fair coin', logitInfo(0.5), 0.25);
check('rare', logitInfo(0.1), 0.09);
return results;`,
    hints: ['At p = 0.3 the answer is 0.21.', 'dp/dphi for logit is p(1-p); square it against I(p).'],
    explanation: 'Logit I = 0.21 shipped, CRLB variance 0.0476. Same precision, different ruler.',
  },
  {
    id: 'natural-gradient-step',
    stepLabel: '95.4',
    group: 'Fisher step',
    title: 'Natural gradient rescaling',
    description: 'p is a Bernoulli probability and gradP a raw gradient in p-coordinates. Return the natural gradient.',
    concept: 'Natural gradient premultiplies by inverse Fisher information, stepping in distribution geometry rather than coordinate geometry.',
    objective: 'Rescale by inverse information.',
    difficulty: 'core',
    starterCode: `function naturalGradientStep(p, gradP) {
  // TODO: rescale by inverse information.
  return gradP / (p * (1 - p));
}`,
    solution: `function naturalGradientStep(p, gradP) {
  return p * (1 - p) * gradP;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped', naturalGradientStep(0.3, 10), 2.1);
check('fair coin', naturalGradientStep(0.5, 10), 2.5);
check('near boundary', naturalGradientStep(0.01, 10), 0.099);
return results;`,
    hints: ['Raw gradient 10 at p = 0.3 becomes 2.1.', 'Inverse of I(p) = 1/(p(1-p)) is p(1-p).'],
    explanation: 'Natural step 2.1 shipped; near p = 0.01 it shrinks below 0.1 because distribution geometry stretches there.',
  },
  {
    id: 'bh-threshold',
    stepLabel: '96.1',
    group: 'FDR step',
    title: 'BH critical line at a rank',
    description: 'rank, m and q describe a BH critical line. Return the threshold rank faces.',
    concept: 'The BH line rises with rank: rank 1 faces Bonferroni q/m, rank k faces k times that, because k discoveries can afford a q fraction false.',
    objective: 'Scale the rank fraction by the level.',
    difficulty: 'warmup',
    starterCode: `function bhThreshold(rank, m, q) {
  // TODO: the line rises with rank; this is the rank-1 value.
  return q / m;
}`,
    solution: `function bhThreshold(rank, m, q) {
  return (rank / m) * q;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('hand rank 6', bhThreshold(6, 20, 0.1), 0.03);
check('rank 1 is Bonferroni', bhThreshold(1, 20, 0.1), 0.005);
check('last rank', bhThreshold(20, 20, 0.1), 0.1);
return results;`,
    hints: ['Rank 6 of 20 at q = 0.1 faces 0.03.', 'The starter returns 0.005 for every rank, which is Bonferroni, not BH.'],
    explanation: 'Threshold 0.03 at hand rank 6 is what p_(6) = 0.029 passes, pulling ranks 4-5 in by reach-back.',
  },
  {
    id: 'bonferroni-threshold',
    stepLabel: '96.2',
    group: 'FDR step',
    title: 'Bonferroni per-test threshold',
    description: 'm hypotheses at family-wise level q. Return the Bonferroni per-test threshold.',
    concept: 'FWER control splits the level evenly across the family, flat for every rank, which is why it costs power against BH.',
    objective: 'Split the level across the family.',
    difficulty: 'warmup',
    starterCode: `function bonferroniThreshold(m, q) {
  // TODO: split q across the family; this spends it all per test.
  return q;
}`,
    solution: `function bonferroniThreshold(m, q) {
  return q / m;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('hand family', bonferroniThreshold(20, 0.1), 0.005);
check('shipped family', bonferroniThreshold(1000, 0.1), 0.0001);
check('single test', bonferroniThreshold(1, 0.05), 0.05);
return results;`,
    hints: ['m = 20 at q = 0.1 gives 0.005.', 'Union bound: m chances to err, so each gets an m-th of the budget.'],
    explanation: 'Threshold 0.0001 shipped is why Bonferroni rejects 25 where BH, whose line rises to 0.006 at rank 60, rejects 60.',
  },
  {
    id: 'harmonic-factor',
    stepLabel: '96.3',
    group: 'FDR step',
    title: 'Benjamini-Yekutieli harmonic factor',
    description: 'm is a family size. Return the Benjamini-Yekutieli harmonic factor H_m.',
    concept: 'BY runs BH at q/H_m to survive arbitrary dependence; H_m grows like log m, so the insurance price rises slowly with family size.',
    objective: 'Sum the reciprocals.',
    difficulty: 'core',
    starterCode: `function harmonicFactor(m) {
  // TODO: sum of reciprocals, not log m itself.
  return Math.log(m);
}`,
    solution: `function harmonicFactor(m) {
  let h = 0;
  for (let i = 1; i <= m; i += 1) h += 1 / i;
  return h;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('hand family', harmonicFactor(20), 3.597739657143682);
check('m = 3 counterexample', harmonicFactor(3), 11 / 6);
check('single', harmonicFactor(1), 1);
return results;`,
    hints: ['H_20 is about 3.5977, H_3 is 11/6.', 'log m is the growth rate, not the value; add the reciprocals.'],
    explanation: 'H_1000 = 7.4855 shipped is the BY price: 34 rejections against BH 60, buying validity under any dependence.',
  },
  {
    id: 'storey-pi0',
    stepLabel: '96.4',
    group: 'FDR step',
    title: 'Storey pi0 estimate',
    description: 'countAbove of m p-values exceed lambda. Return the Storey pi0 estimate before capping.',
    concept: 'Null p-values are uniform, so the tail fraction above lambda, rescaled by the tail width, estimates the null fraction pi0.',
    objective: 'Rescale the tail fraction.',
    difficulty: 'core',
    starterCode: `function storeyPi0(countAbove, m, lambda) {
  // TODO: rescale by the tail width; this is the raw fraction.
  return countAbove / m;
}`,
    solution: `function storeyPi0(countAbove, m, lambda) {
  return countAbove / (m * (1 - lambda));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('hand toy', storeyPi0(7, 20, 0.5), 0.7);
check('many-signal shape', storeyPi0(296, 1000, 0.5), 0.592);
check('all null expectation', storeyPi0(50, 100, 0.5), 1);
return results;`,
    hints: ['7 of 20 above 0.5 gives 0.7, not 0.35.', 'Under the null only half the p-values sit above 0.5, so double the tail fraction there.'],
    explanation: 'pi0hat 0.592 against true 0.5 in the many-signal toy: alternatives above lambda inflate it, erring conservative.',
  },
  {
    id: 'pgf-mean-binomial',
    stepLabel: '97.1',
    group: 'Generating functions step',
    title: 'Binomial mean from PGF derivative',
    description: 'n and p describe a binomial. Return its mean, as read from the PGF derivative at z = 1.',
    concept: 'G(z) = (1-p+pz)^n, G\'(1) = np: each factor contributes p to the mean.',
    objective: 'Read the mean off the derivative.',
    difficulty: 'warmup',
    starterCode: `function pgfMeanBinomial(n, p) {
  // TODO: each trial contributes; this is one trial only.
  return p;
}`,
    solution: `function pgfMeanBinomial(n, p) {
  return n * p;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('lesson binomial', pgfMeanBinomial(10, 0.3), 3);
check('shipped bench', pgfMeanBinomial(20, 0.3), 6);
check('single trial', pgfMeanBinomial(1, 0.5), 0.5);
return results;`,
    hints: ['Bin(10, 0.3) gives 3, shipped Bin(20, 0.3) gives 6.', 'Derivative of a product of n identical factors at z = 1 sums n contributions.'],
    explanation: 'Mean 6 shipped is where the coefficient bars centre; G\'(1) reads it without summing coefficients.',
  },
  {
    id: 'factorial-moment-binomial',
    stepLabel: '97.2',
    group: 'Generating functions step',
    title: 'Second factorial moment',
    description: 'n and p describe a binomial. Return E[X(X-1)], the second factorial moment.',
    concept: 'G\'\'(1) counts ordered pairs of distinct successful trials: n(n-1)p^2, not variance.',
    objective: 'Count ordered distinct pairs.',
    difficulty: 'warmup',
    starterCode: `function factorialMomentBinomial(n, p) {
  // TODO: ordered distinct trials; this is the variance.
  return n * p * (1 - p);
}`,
    solution: `function factorialMomentBinomial(n, p) {
  return n * (n - 1) * p * p;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('lesson binomial', factorialMomentBinomial(10, 0.3), 8.1);
check('fair coin pair', factorialMomentBinomial(2, 0.5), 0.5);
check('single trial', factorialMomentBinomial(1, 0.9), 0);
return results;`,
    hints: ['Bin(10, 0.3) gives 8.1, while variance is 2.1.', 'First success n choices, second distinct success n-1 choices, each with probability p.'],
    explanation: 'Variance follows as 8.1 + 3 - 9 = 2.1; confusing factorial moment with variance is the named trap.',
  },
  {
    id: 'poisson-pgf-coeff',
    stepLabel: '97.3',
    group: 'Generating functions step',
    title: 'Poisson coefficient extraction',
    description: 'lambda and k describe a Poisson law. Return P(X = k), the coefficient in its PGF expansion.',
    concept: 'exp(lambda(z-1)) expands to coefficients e^{-lambda} lambda^k / k!; iterate terms to avoid factorials.',
    objective: 'Extract one coefficient iteratively.',
    difficulty: 'core',
    starterCode: `function poissonPgfCoeff(lambda, k) {
  // TODO: build the k-th term; this is only k = 0.
  return Math.exp(-lambda);
}`,
    solution: `function poissonPgfCoeff(lambda, k) {
  let term = Math.exp(-lambda);
  for (let i = 1; i <= k; i += 1) term *= lambda / i;
  return term;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('lesson poisson', poissonPgfCoeff(2, 3), Math.exp(-2) * 8 / 6);
check('zero count', poissonPgfCoeff(2, 0), Math.exp(-2));
check('mean count', poissonPgfCoeff(3, 3), Math.exp(-3) * 27 / 6);
return results;`,
    hints: ['Poisson(2) at k = 3 gives about 0.18045.', 'Each step multiplies by lambda over the new index; start from the zero-count term.'],
    explanation: 'Coefficient 0.18045 is read off exp(2(z-1)); iterative terms never form k! directly.',
  },
  {
    id: 'chernoff-exponent',
    stepLabel: '97.4',
    group: 'Generating functions step',
    title: 'Chernoff bound from MGF optimisation',
    description: 'n, p and a with a above p describe a Bernoulli upper tail. Return the Chernoff bound value.',
    concept: 'Minimising e^{-tna} M(t)^n over t gives e^{-n D(a||p)}: KL divergence is the optimised exponent.',
    objective: 'Evaluate the optimised exponent.',
    difficulty: 'core',
    starterCode: `function chernoffExponent(n, p, a) {
  // TODO: optimised exponent, not the mean tail guess.
  return Math.exp(-n * (a - p));
}`,
    solution: `function chernoffExponent(n, p, a) {
  const kl = a * Math.log(a / p) + (1 - a) * Math.log((1 - a) / (1 - p));
  return Math.exp(-n * kl);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('concentration toy', chernoffExponent(200, 0.1, 0.15), 0.08655087475715742);
check('shipped bench shape', chernoffExponent(20, 0.3, 0.5), 0.1749012287659808);
check('larger n tighter', chernoffExponent(400, 0.1, 0.15), 0.08655087475715742 ** 2);
return results;`,
    hints: ['n = 200, p = 0.1, a = 0.15 gives about 0.08655, exact tail 0.01633.', 'Exponent is n times KL(a||p), both outcome terms included.'],
    explanation: 'Bound 0.08655 is 5.30x the exact tail; the gap is the price of the exponential tilt bound.',
  },

  {
    id: 'expected-order-statistic',
    stepLabel: '98.1',
    group: 'Order statistics step',
    title: 'Expected position of rank k',
    description: 'n and k describe a sorted uniform sample. Return the expected value of the k-th smallest.',
    concept: 'X_(k) is Beta(k, n+1-k) with mean k/(n+1): k exchangeable spacings summed.',
    objective: 'Use the n+1 denominator.',
    difficulty: 'warmup',
    starterCode: `function expectedOrderStatistic(n, k) {
  // TODO: spacings, not points; this divides by n.
  return k / n;
}`,
    solution: `function expectedOrderStatistic(n, k) {
  return k / (n + 1);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped median', expectedOrderStatistic(9, 5), 0.5);
check('expected max', expectedOrderStatistic(9, 9), 0.9);
check('expected min', expectedOrderStatistic(19, 1), 0.05);
return results;`,
    hints: ['n = 9, k = 5 gives 0.5 and the max averages 0.9, not 1.', 'n points create n+1 spacings including both edges.'],
    explanation: 'Mean k/(n+1) is gap arithmetic: each of the k spacings below X_(k) averages 1/(n+1).',
  },
  {
    id: 'spacing-mean',
    stepLabel: '98.2',
    group: 'Order statistics step',
    title: 'Mean spacing including edges',
    description: 'n describes a sorted uniform sample. Return the expected length of one spacing, edges included.',
    concept: 'Spacings are Dirichlet(1,...,1), exchangeable, each mean 1/(n+1) including edge gaps.',
    objective: 'Count gaps, not points.',
    difficulty: 'warmup',
    starterCode: `function spacingMean(n) {
  // TODO: edges count as gaps too; this splits by points.
  return 1 / n;
}`,
    solution: `function spacingMean(n) {
  return 1 / (n + 1);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped sample', spacingMean(9), 0.1);
check('single point', spacingMean(1), 0.5);
check('ninety-nine points', spacingMean(99), 0.01);
return results;`,
    hints: ['n = 9 gives 0.1 across ten gaps, edges included.', 'Gaps sum to 1 and share the mean equally by exchangeability.'],
    explanation: 'Edge gaps have the same Beta(1,n) law as middle gaps; largest seeded gap 0.3204 vs mean 0.1 shows exchangeable is not equal.',
  },
  {
    id: 'quantile-variance',
    stepLabel: '98.3',
    group: 'Order statistics step',
    title: 'Quantile variance from density',
    description: 'p, n and f describe a sample quantile with density f at the population quantile. Return its asymptotic variance.',
    concept: 'Var approx p(1-p)/(n f^2): binomial rank wobble converted to value units by local density.',
    objective: 'Square the density conversion.',
    difficulty: 'core',
    starterCode: `function quantileVariance(p, n, f) {
  // TODO: density conversion is squared in variance; this is linear.
  return p * (1 - p) / (n * f);
}`,
    solution: `function quantileVariance(p, n, f) {
  return p * (1 - p) / (n * f * f);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('laplace median', quantileVariance(0.5, 100, 0.5), 0.01);
check('uniform median', quantileVariance(0.5, 100, 1), 0.0025);
check('cauchy median', quantileVariance(0.5, 100, 1 / Math.PI), Math.PI ** 2 / 400);
return results;`,
    hints: ['Median n = 100, f = 0.5 gives 0.01, sd 0.1.', 'Numerator is the binomial factor; denominator converts probability to value, squared.'],
    explanation: 'Same n and p, median sd runs 0.05 Uniform to 0.1571 Cauchy purely through density at the quantile.',
  },
  {
    id: 'german-tank-estimate',
    stepLabel: '98.4',
    group: 'Order statistics step',
    title: 'German tank unbiased estimate',
    description: 'm is the largest serial seen in a sample of n from 1..N. Return the unbiased estimate of N.',
    concept: 'E[m] = n(N+1)/(n+1), so (n+1)/n m - 1 is unbiased; the max alone is biased low.',
    objective: 'Inflate for the unseen top spacing.',
    difficulty: 'core',
    starterCode: `function germanTankEstimate(m, n) {
  // TODO: max is biased low; this reports it raw.
  return m;
}`,
    solution: `function germanTankEstimate(m, n) {
  return ((n + 1) / n) * m - 1;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-12 });
}
check('shipped tank', germanTankEstimate(910, 10), 1000);
check('nine sampled', germanTankEstimate(450, 9), 499);
check('single serial', germanTankEstimate(100, 1), 199);
return results;`,
    hints: ['m = 910, n = 10 gives 1000, not 910.', 'Scale by (n+1)/n for the unseen top spacing, shift by 1 for serials from 1.'],
    explanation: 'At N=1000, n=10 bias is -90 and RMSE falls 122.2 to 90.9 after correction: bias correction wins on MSE too.',
  },
];
