// Exact audit quantities for the recommender lesson. Every function is a
// closed form under its stated convention; undefined results return null
// rather than a plausible-looking zero.

function requireProbability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be in [0, 1]`);
  }
}

function requireCount(value, name, { positive = false } = {}) {
  if (!Number.isInteger(value) || value < (positive ? 1 : 0)) {
    throw new RangeError(`${name} must be a ${positive ? 'positive' : 'non-negative'} integer`);
  }
}

// Retrieval caps everything downstream: a ranker can only order what
// retrieval returned, so recall ceilings are set before ranking starts.
export function retrievalCeiling({ totalRelevant, retrievedRelevant, k }) {
  requireCount(totalRelevant, 'totalRelevant', { positive: true });
  requireCount(retrievedRelevant, 'retrievedRelevant');
  requireCount(k, 'k', { positive: true });
  if (retrievedRelevant > totalRelevant) {
    throw new RangeError('retrievedRelevant cannot exceed totalRelevant');
  }
  return {
    recallCeiling: retrievedRelevant / totalRelevant,
    recallAtKCeiling: Math.min(k, retrievedRelevant) / totalRelevant,
    precisionAtKCeiling: Math.min(k, retrievedRelevant) / k,
    unreachable: totalRelevant - retrievedRelevant,
  };
}

function dcg(grades, gain) {
  return grades.reduce(
    (sum, grade, index) => sum + gain(grade) / Math.log2(index + 2),
    0,
  );
}

export const exponentialGain = (grade) => 2 ** grade - 1;
export const linearGain = (grade) => grade;

// NDCG (graded, exponential gain), average precision and MRR (binary
// relevance: grade > 0) on the same ranking. They reward different things.
export function rankingMetricDivergence({ grades, idealGrades, totalRelevant }) {
  requireCount(totalRelevant, 'totalRelevant', { positive: true });
  const idealDcg = dcg(idealGrades, exponentialGain);
  let hits = 0;
  let precisionSum = 0;
  let firstHitRank = null;
  grades.forEach((grade, index) => {
    if (grade > 0) {
      hits += 1;
      precisionSum += hits / (index + 1);
      if (firstHitRank === null) firstHitRank = index + 1;
    }
  });
  return {
    ndcg: idealDcg > 0 ? dcg(grades, exponentialGain) / idealDcg : null,
    averagePrecision: precisionSum / totalRelevant,
    mrr: firstHitRank === null ? 0 : 1 / firstHitRank,
  };
}

// IPS correction is unbiased in expectation and expensive in variance.
// Click ~ Bernoulli(examination * theta); estimator click / examination.
export function ipsPricing({ theta, examination, clip = null }) {
  requireProbability(theta, 'theta');
  requireProbability(examination, 'examination');
  if (examination === 0) {
    // No support in the log: the corrected estimate is undefined, not zero.
    return { expectation: null, variance: null, sd: null, clippedExpectation: null };
  }
  const clickProbability = examination * theta;
  const variance = (clickProbability * (1 - clickProbability)) / examination ** 2;
  let clippedExpectation = null;
  if (clip !== null) {
    requireProbability(clip, 'clip');
    if (clip === 0) throw new RangeError('clip must be positive');
    clippedExpectation = clickProbability / Math.max(examination, clip);
  }
  return { expectation: theta, variance, sd: Math.sqrt(variance), clippedExpectation };
}

// An unclicked impression is not a negative label. Bayes: how often is an
// unclicked item actually relevant, given examination and click behaviour?
// Assumes irrelevant items are never clicked.
export function implicitNegativePosterior({ priorRelevant, examination, clickGivenRelevant }) {
  requireProbability(priorRelevant, 'priorRelevant');
  requireProbability(examination, 'examination');
  requireProbability(clickGivenRelevant, 'clickGivenRelevant');
  const noClickGivenRelevant = 1 - examination * clickGivenRelevant;
  const numerator = priorRelevant * noClickGivenRelevant;
  const denominator = numerator + (1 - priorRelevant);
  return denominator > 0 ? numerator / denominator : null;
}

// Cold start is a prior problem: raw rates from one impression are noise.
// Beta(alpha, beta) prior, posterior mean; 0/0 has no raw rate at all.
export function coldStartShrinkage({ clicks, impressions, alpha, beta }) {
  requireCount(clicks, 'clicks');
  requireCount(impressions, 'impressions');
  if (clicks > impressions) throw new RangeError('clicks cannot exceed impressions');
  if (!(alpha > 0) || !(beta > 0)) throw new RangeError('alpha and beta must be positive');
  return {
    rawRate: impressions > 0 ? clicks / impressions : null,
    posteriorMean: (clicks + alpha) / (impressions + alpha + beta),
    priorMean: alpha / (alpha + beta),
  };
}

// Exposure feedback with a fixed per-round advantage multiplies odds, not
// share: odds_t = odds_0 * advantage^t. Equal appeal plus a position
// advantage still concentrates traffic.
export function feedbackConcentration({ initialShare, advantagePerRound, rounds }) {
  requireProbability(initialShare, 'initialShare');
  if (!(advantagePerRound > 0)) throw new RangeError('advantagePerRound must be positive');
  requireCount(rounds, 'rounds');
  if (initialShare === 0 || initialShare === 1) return initialShare;
  const odds = (initialShare / (1 - initialShare)) * advantagePerRound ** rounds;
  return odds / (1 + odds);
}

// Offline evaluation of a new policy from logged data needs support:
// actions the logging policy never took have propensity zero and no IPS
// estimate exists for them, however good they are.
export function offlineSupport({ loggingPropensity }) {
  requireProbability(loggingPropensity, 'loggingPropensity');
  return {
    estimable: loggingPropensity > 0,
    ipsWeight: loggingPropensity > 0 ? 1 / loggingPropensity : null,
  };
}
