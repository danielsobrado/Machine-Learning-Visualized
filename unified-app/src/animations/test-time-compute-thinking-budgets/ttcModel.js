/*
 * Test-time compute on a planted problem population.
 *
 * Three difficulty classes with planted serial response curves
 * p(class, length): accuracy rises with thinking length, then falls
 * past a class-specific optimum (overthinking). The curves are a
 * labelled stand-in for a real model's length response; everything
 * downstream is exact arithmetic on them:
 *
 *   - plurality (majority) over correct / leading-wrong / scattered
 *     answers, exact multinomial sum;
 *   - verifier best-of-N with Gaussian scores, exact quadrature;
 *   - oracle pass@N, which no deployable selector can reach;
 *   - adaptive length allocation from a noisy difficulty signal,
 *     optimised by DP under an expected-token budget, against the
 *     difficulty-oracle allocation that no system can deploy;
 *   - correlated attempts (beta-binomial) against the independence
 *     assumption;
 *   - cost / latency Pareto points and training-vs-inference
 *     amortisation accounting.
 *
 * Selectors never see correctness: majority sees answer counts, the
 * verifier sees scores, the adaptive policy sees the signal. Only
 * the labelled oracle rows peek, and they are bounds, not strategies.
 */

export const CLASSES = [
  {
    id: 'easy', label: 'Easy', weight: 0.5, p512: 0.85, gain: 0.2,
    optimalLength: 1024, overthink: 0.12, wrongConcentration: 0.5,
  },
  {
    id: 'medium', label: 'Medium', weight: 0.35, p512: 0.5, gain: 0.55,
    optimalLength: 4096, overthink: 0.06, wrongConcentration: 0.6,
  },
  {
    id: 'hard', label: 'Hard', weight: 0.15, p512: 0.18, gain: 0.8,
    optimalLength: 16384, overthink: 0.03, wrongConcentration: 0.6,
  },
];

const logit = (p) => Math.log(p / (1 - p));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/** Planted serial response: P(one attempt of `length` tokens is correct). */
export function successAt(cls, length) {
  const doublings = Math.log2(length / 512);
  const pastOptimum = Math.max(0, Math.log2(length / cls.optimalLength));
  return sigmoid(
    logit(cls.p512) + cls.gain * doublings - cls.overthink * pastOptimum ** 2,
  );
}

export const aggregate = (fn) => CLASSES.reduce((sum, cls) => sum + cls.weight * fn(cls), 0);

/** Serial: one attempt spending the whole budget. */
export function serialAccuracy(budget) {
  return {
    accuracy: aggregate((cls) => successAt(cls, budget)),
    perClass: CLASSES.map((cls) => successAt(cls, budget)),
    tokens: budget,
    latencyTokens: budget,
  };
}

const factorial = (n) => (n <= 1 ? 1 : n * factorial(n - 1));

/**
 * Exact plurality win probability. Answers are correct with prob p,
 * the leading wrong answer with prob (1-p)*concentration, and the
 * rest scatter so no single scattered answer coalesces. Correct wins
 * when its count beats the leading wrong count; ties split.
 */
export function pluralityAccuracy(p, concentration, n) {
  const pWrong = (1 - p) * concentration;
  const pOther = 1 - p - pWrong;
  let total = 0;
  for (let correct = 0; correct <= n; correct += 1) {
    for (let wrong = 0; wrong <= n - correct; wrong += 1) {
      const other = n - correct - wrong;
      const prob = (factorial(n) / (factorial(correct) * factorial(wrong) * factorial(other)))
        * p ** correct * pWrong ** wrong * pOther ** other;
      if (correct > wrong) total += prob;
      else if (correct === wrong && correct > 0) total += 0.5 * prob;
      // correct === wrong === 0: every answer is scattered wrong.
    }
  }
  return total;
}

const phi = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

/** Standard normal CDF (Abramowitz–Stegun 26.2.17, ~1e-7 abs error). */
export function normalCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937
    + t * (-1.821255978 + t * 1.330274429))));
  const upper = phi(x) * poly;
  return x >= 0 ? 1 - upper : upper;
}

/**
 * Exact verifier best-of-N. Correct candidates score N(+d/2, 1),
 * wrong ones N(-d/2, 1); the selector picks the highest score and
 * never sees correctness. Simpson quadrature of
 *   N * p * phi(s - d/2) * [p*Phi(s - d/2) + (1-p)*Phi(s + d/2)]^(N-1).
 * At d = 0 this is exactly p: a coin-flip verifier buys nothing.
 */
export function verifierAccuracy(p, n, dPrime) {
  if (n === 1 || dPrime === 0) return p;
  const a = -9;
  const b = 9;
  const steps = 1800;
  const h = (b - a) / steps;
  let total = 0;
  for (let i = 0; i <= steps; i += 1) {
    const s = a + i * h;
    const cdfMix = p * normalCdf(s - dPrime / 2) + (1 - p) * normalCdf(s + dPrime / 2);
    const f = n * p * phi(s - dPrime / 2) * cdfMix ** (n - 1);
    total += f * (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2);
  }
  return (total * h) / 3;
}

export const passAtK = (p, n) => 1 - (1 - p) ** n;

/**
 * Parallel strategies at a fixed total token budget. The verifier
 * strategy pays `verifierTokens` per candidate out of the same
 * budget, so its attempts are slightly shorter — selection is not
 * free. Latency assumes `concurrency` attempts run at once.
 */
export function parallelStrategies({
  budget, samples, dPrime = 1.5, verifierTokens = 64, concurrency = 4,
}) {
  const length = budget / samples;
  const verifierLength = Math.max(64, (budget - samples * verifierTokens) / samples);
  const waves = Math.ceil(samples / concurrency);
  const per = (fn) => CLASSES.map(fn);
  return {
    samples,
    length,
    majority: {
      accuracy: aggregate((cls) => pluralityAccuracy(successAt(cls, length), cls.wrongConcentration, samples)),
      perClass: per((cls) => pluralityAccuracy(successAt(cls, length), cls.wrongConcentration, samples)),
      tokens: budget,
      latencyTokens: waves * length,
    },
    verifier: {
      accuracy: aggregate((cls) => verifierAccuracy(successAt(cls, verifierLength), samples, dPrime)),
      perClass: per((cls) => verifierAccuracy(successAt(cls, verifierLength), samples, dPrime)),
      tokens: budget,
      latencyTokens: waves * verifierLength + verifierTokens,
      length: verifierLength,
    },
    oracle: {
      accuracy: aggregate((cls) => passAtK(successAt(cls, length), samples)),
      perClass: per((cls) => passAtK(successAt(cls, length), samples)),
      tokens: budget,
      latencyTokens: waves * length,
    },
  };
}

/** Every split of one budget, serial included, best first per selector. */
export function allocationSweep({ budget, dPrime = 1.5 }) {
  const rows = [1, 2, 4, 8, 16, 32]
    .filter((n) => budget / n >= 128)
    .map((n) => (n === 1
      ? {
        samples: 1,
        length: budget,
        majority: serialAccuracy(budget),
        verifier: serialAccuracy(budget),
        oracle: serialAccuracy(budget),
      }
      : parallelStrategies({ budget, samples: n, dPrime })));
  const best = (key) => rows.reduce((a, b) => (b[key].accuracy > a[key].accuracy ? b : a));
  return { rows, bestMajority: best('majority'), bestVerifier: best('verifier') };
}

/** Serial curve and where the mixture peaks. */
export function serialCurve(lengths = [256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536]) {
  const rows = lengths.map((length) => ({
    length,
    accuracy: aggregate((cls) => successAt(cls, length)),
    perClass: CLASSES.map((cls) => successAt(cls, length)),
  }));
  const peak = rows.reduce((a, b) => (b.accuracy > a.accuracy ? b : a));
  return { rows, peak };
}

const LENGTH_GRID = [256, 512, 1024, 2048, 4096, 8192, 16384, 32768];

/**
 * Optimal length per observable group under an expected-token
 * budget, by DP over the length grid. `groups` is a list of
 * { weight, accuracyAt(length) } — for the oracle the groups are the
 * true classes; for the adaptive policy they are signal values with
 * posterior class mixtures. The policy never sees the true class.
 */
function optimalAllocation(groups, budget) {
  // Three groups x eight lengths: enumerate exactly, no rounding
  // that could let a policy spend more than the budget it claims.
  let best = null;
  const visit = (index, spent, value, picks) => {
    if (spent > budget) return;
    if (index === groups.length) {
      if (!best || value > best.accuracy) {
        best = { accuracy: value, lengths: picks, expectedTokens: spent };
      }
      return;
    }
    for (const length of LENGTH_GRID) {
      visit(
        index + 1,
        spent + groups[index].weight * length,
        value + groups[index].weight * groups[index].accuracyAt(length),
        [...picks, length],
      );
    }
  };
  visit(0, 0, 0, []);
  return best;
}

/**
 * Adaptive budget: a noisy difficulty signal (correct class with
 * probability `signalAccuracy`, otherwise a neighbouring class)
 * chooses the length. Compared at the same expected budget against
 * fixed serial and the undeployable difficulty oracle.
 */
export function adaptiveBudget({ budget, signalAccuracy = 0.8 }) {
  const confusion = CLASSES.map((_, i) => CLASSES.map((_, j) => {
    if (i === j) return signalAccuracy;
    const neighbours = CLASSES.filter((__, k) => Math.abs(k - i) === 1).length;
    return Math.abs(i - j) === 1 ? (1 - signalAccuracy) / neighbours : 0;
  }));
  const signalGroups = CLASSES.map((_, j) => {
    const weight = CLASSES.reduce((s, cls, i) => s + cls.weight * confusion[i][j], 0);
    return {
      weight,
      accuracyAt: (length) => CLASSES.reduce(
        (s, cls, i) => s + (cls.weight * confusion[i][j] / weight) * successAt(cls, length), 0,
      ),
    };
  });
  const oracleGroups = CLASSES.map((cls) => ({
    weight: cls.weight,
    accuracyAt: (length) => successAt(cls, length),
  }));
  return {
    fixed: serialAccuracy(budget),
    adaptive: optimalAllocation(signalGroups, budget),
    oracle: optimalAllocation(oracleGroups, budget),
    signalWeights: signalGroups.map((g) => g.weight),
  };
}

/**
 * Correlated attempts: each problem draws its own success rate from
 * Beta(mean p, concentration kappa); attempts are independent given
 * the problem. pass@N and binary majority are exact beta-binomial
 * sums. Large kappa recovers independence.
 */
export function betaBinomialPmf(n, k, p, kappa) {
  const a = p * kappa;
  const b = (1 - p) * kappa;
  const rising = (x, m) => Array.from({ length: m }, (_, i) => x + i).reduce((s, v) => s * v, 1);
  const choose = factorial(n) / (factorial(k) * factorial(n - k));
  return choose * (rising(a, k) * rising(b, n - k)) / rising(a + b, n);
}

export function correlatedAttempts({ p = 0.35, samples = 16, kappa = 2 }) {
  const pmf = Array.from({ length: samples + 1 }, (_, k) => betaBinomialPmf(samples, k, p, kappa));
  const majorityOf = (dist) => dist.reduce((s, prob, k) => s
    + prob * (k > samples / 2 ? 1 : k === samples / 2 ? 0.5 : 0), 0);
  const independent = Array.from({ length: samples + 1 }, (_, k) => {
    const choose = factorial(samples) / (factorial(k) * factorial(samples - k));
    return choose * p ** k * (1 - p) ** (samples - k);
  });
  return {
    pass: 1 - pmf[0],
    majority: majorityOf(pmf),
    independentPass: passAtK(p, samples),
    independentMajority: majorityOf(independent),
  };
}

/** Cost/latency Pareto points across budgets and strategies. */
export function paretoPoints({ dPrime = 1.5 } = {}) {
  const points = [];
  for (const budget of [512, 1024, 2048, 4096, 8192, 16384, 32768]) {
    const serial = serialAccuracy(budget);
    points.push({
      label: `serial ${budget}`, strategy: 'serial', budget,
      accuracy: serial.accuracy, latencyTokens: serial.latencyTokens,
    });
    for (const samples of [4, 8, 16]) {
      if (budget / samples < 256) continue;
      const par = parallelStrategies({ budget, samples, dPrime });
      points.push({
        label: `verifier ${samples}×${Math.round(par.verifier.length)}`, strategy: 'verifier',
        budget, accuracy: par.verifier.accuracy, latencyTokens: par.verifier.latencyTokens,
      });
      points.push({
        label: `majority ${samples}×${Math.round(par.length)}`, strategy: 'majority',
        budget, accuracy: par.majority.accuracy, latencyTokens: par.majority.latencyTokens,
      });
    }
  }
  for (const point of points) {
    point.dominated = points.some((other) => other !== point
      && other.latencyTokens <= point.latencyTokens
      && other.accuracy >= point.accuracy
      && (other.latencyTokens < point.latencyTokens || other.accuracy > point.accuracy));
  }
  return points;
}

/**
 * Training vs inference: extra training compute is paid once; the
 * small model plus test-time compute pays a per-query premium to
 * match it. Breakeven query volume where training wins.
 */
export function trainingAmortisation({
  extraTrainingTokens = 2e12,
  smallModelTokensPerQuery = 8192,
  largeModelTokensPerQuery = 1024,
} = {}) {
  const savingPerQuery = smallModelTokensPerQuery - largeModelTokensPerQuery;
  return {
    savingPerQuery,
    breakevenQueries: savingPerQuery > 0 ? extraTrainingTokens / savingPerQuery : Infinity,
    totalAt: (queries) => ({
      inferenceRoute: queries * smallModelTokensPerQuery,
      trainingRoute: extraTrainingTokens + queries * largeModelTokensPerQuery,
    }),
  };
}

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * One seeded medium problem split `samples` ways at `budget` tokens.
 * Attempts carry their answer kind and verifier score; selection is
 * by score (verifier) or plurality (majority), never by correctness.
 * Readouts are the exact population accuracies at the same settings.
 */
export function planBudgetTree({ budget = 8192, samples = 8, dPrime = 1.5, seed = 11 } = {}) {
  const random = createRandom(seed);
  const cls = CLASSES[1];
  const length = budget / samples;
  const p = successAt(cls, length);
  const attempts = Array.from({ length: samples }, (_, i) => {
    const roll = random();
    const kind = roll < p ? 'correct'
      : roll < p + (1 - p) * cls.wrongConcentration ? 'leading-wrong' : 'other';
    const score = gaussian(random) + (kind === 'correct' ? dPrime / 2 : -dPrime / 2);
    return { id: i, kind, score, length };
  });
  const verifierPick = attempts.reduce((a, b) => (b.score > a.score ? b : a));
  const counts = { correct: 0, 'leading-wrong': 0, other: 0 };
  attempts.forEach((a) => { counts[a.kind] += 1; });
  const majorityKind = counts.correct > counts['leading-wrong'] ? 'correct' : 'leading-wrong';
  const par = parallelStrategies({ budget, samples, dPrime });
  return {
    attempts,
    length,
    p,
    verifierPickId: verifierPick.id,
    verifierCorrect: verifierPick.kind === 'correct',
    majorityKind,
    majorityCorrect: majorityKind === 'correct',
    counts,
    exact: {
      serial: serialAccuracy(budget).accuracy,
      majority: par.majority.accuracy,
      verifier: par.verifier.accuracy,
      oracle: par.oracle.accuracy,
    },
  };
}
