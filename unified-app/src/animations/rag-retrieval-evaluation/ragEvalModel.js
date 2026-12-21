// Exact retrieval-evaluation model.
//
// Conventions (stated on the page):
// - Relevance grades are 0..3. "Relevant" for binary metrics means grade >= 1.
// - nDCG uses exponential gain 2^grade - 1 and discount 1/log2(rank + 1),
//   normalised by the ideal ordering of the corpus grade multiset.
// - AP@k divides by the total number of relevant documents in the corpus,
//   not by the number retrieved, so unretrieved relevant documents hurt.
// - Recall/AP/nDCG are undefined (null) when the corpus has no relevant
//   document; they are not 0.
// - The bootstrap simulation is seeded and deterministic. Per-query scores
//   are a labelled toy: shared query difficulty plus independent system noise.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function dcg(grades, k = grades.length) {
  return grades
    .slice(0, k)
    .reduce((sum, grade, i) => sum + (2 ** grade - 1) / Math.log2(i + 2), 0);
}

export function idealDcg(corpusGrades, k) {
  return dcg([...corpusGrades].sort((a, b) => b - a), k);
}

// grades: ranked relevance grades returned by one system for one query.
// corpusGrades: grades of every relevant document in the corpus (the gold set).
export function metricsForRanking(grades, corpusGrades, k) {
  if (!Array.isArray(grades) || !Array.isArray(corpusGrades)) {
    throw new TypeError('grades and corpusGrades must be arrays');
  }
  if (!Number.isInteger(k) || k < 1) throw new RangeError('k must be a positive integer');
  const totalRelevant = corpusGrades.filter((g) => g >= 1).length;
  const top = grades.slice(0, k);
  const retrievedRelevant = top.filter((g) => g >= 1).length;
  const firstRelevant = grades.findIndex((g) => g >= 1);

  let precisionSum = 0;
  let hits = 0;
  top.forEach((grade, i) => {
    if (grade >= 1) {
      hits += 1;
      precisionSum += hits / (i + 1);
    }
  });

  const ideal = idealDcg(corpusGrades, k);
  return {
    k,
    totalRelevant,
    retrievedRelevant,
    recall: totalRelevant === 0 ? null : retrievedRelevant / totalRelevant,
    precision: retrievedRelevant / k,
    hit: retrievedRelevant > 0 ? 1 : 0,
    reciprocalRank: firstRelevant === -1 ? 0 : 1 / (firstRelevant + 1),
    averagePrecision: totalRelevant === 0 ? null : precisionSum / totalRelevant,
    dcg: dcg(grades, k),
    ndcg: ideal === 0 ? null : dcg(grades, k) / ideal,
  };
}

// Mean of a per-query metric across queries. Nulls (undefined per query, e.g.
// no relevant documents) are excluded and counted, never averaged as 0.
export function meanMetric(perQueryValues) {
  const defined = perQueryValues.filter((v) => v !== null && v !== undefined);
  return {
    mean: defined.length === 0 ? null : defined.reduce((a, b) => a + b, 0) / defined.length,
    defined: defined.length,
    excluded: perQueryValues.length - defined.length,
  };
}

export function sweepK(grades, corpusGrades, maxK = grades.length) {
  return Array.from({ length: maxK }, (_, i) => metricsForRanking(grades, corpusGrades, i + 1));
}

// --- Toy per-query scores for the significance lab -------------------------
// Both systems see the same queries. Query difficulty is shared (that is what
// makes the comparison paired); system noise is independent.
export function simulateQueryScores({ nQueries, effect, difficultySd, noiseSd, base = 0.65, seed = 20261221 }) {
  if (!Number.isInteger(nQueries) || nQueries < 2) throw new RangeError('nQueries must be an integer >= 2');
  const rng = mulberry32(seed);
  const a = [];
  const b = [];
  for (let i = 0; i < nQueries; i += 1) {
    const difficulty = gaussian(rng) * difficultySd;
    a.push(clamp01(base + difficulty + gaussian(rng) * noiseSd));
    b.push(clamp01(base + effect + difficulty + gaussian(rng) * noiseSd));
  }
  return { a, b };
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// Bootstrap CI for mean(B) - mean(A). Paired resamples queries once and takes
// both systems' scores; unpaired resamples each system independently, which
// throws away the shared-difficulty cancellation.
export function bootstrapDifference(a, b, { paired = true, resamples = 2000, seed = 777 } = {}) {
  if (a.length !== b.length || a.length < 2) throw new RangeError('a and b must have equal length >= 2');
  const n = a.length;
  const rng = mulberry32(seed);
  const diffs = [];
  for (let r = 0; r < resamples; r += 1) {
    let sumA = 0;
    let sumB = 0;
    if (paired) {
      for (let i = 0; i < n; i += 1) {
        const idx = Math.floor(rng() * n);
        sumA += a[idx];
        sumB += b[idx];
      }
    } else {
      for (let i = 0; i < n; i += 1) sumA += a[Math.floor(rng() * n)];
      for (let i = 0; i < n; i += 1) sumB += b[Math.floor(rng() * n)];
    }
    diffs.push(sumB / n - sumA / n);
  }
  diffs.sort((x, y) => x - y);
  const meanA = a.reduce((s, v) => s + v, 0) / n;
  const meanB = b.reduce((s, v) => s + v, 0) / n;
  return {
    meanA,
    meanB,
    diff: meanB - meanA,
    ciLow: quantile(diffs, 0.025),
    ciHigh: quantile(diffs, 0.975),
    // Bootstrap estimate of P(diff <= 0): how often resampling flips the sign.
    probNonPositive: diffs.filter((d) => d <= 0).length / resamples,
  };
}

// --- LLM judge vs human labels ----------------------------------------------
// prevalence: fraction of answers humans call good. sensitivity: judge passes
// a good answer. specificity: judge fails a bad answer. All exact rates.
export function judgeAgreement({ prevalence, sensitivity, specificity }) {
  for (const [name, v] of Object.entries({ prevalence, sensitivity, specificity })) {
    if (!(v >= 0 && v <= 1)) throw new RangeError(`${name} must be in [0, 1]`);
  }
  const tp = prevalence * sensitivity;
  const fn = prevalence * (1 - sensitivity);
  const tn = (1 - prevalence) * specificity;
  const fp = (1 - prevalence) * (1 - specificity);
  const judgePassRate = tp + fp;
  const accuracy = tp + tn;
  const expectedAgreement = judgePassRate * prevalence + (1 - judgePassRate) * (1 - prevalence);
  const kappa = expectedAgreement >= 1 ? null : (accuracy - expectedAgreement) / (1 - expectedAgreement);
  return {
    tp,
    fn,
    tn,
    fp,
    judgePassRate,
    truePassRate: prevalence,
    accuracy,
    kappa,
    // Of the answers the judge passes, how many are actually good.
    passPrecision: judgePassRate === 0 ? null : tp / judgePassRate,
  };
}

// --- Generation-side claims example ------------------------------------------
// claims: [{ supported: bool, cited: bool }] for one generated answer.
export function citationMetrics(claims) {
  const cited = claims.filter((c) => c.cited);
  const supported = claims.filter((c) => c.supported);
  const citedSupported = claims.filter((c) => c.cited && c.supported);
  return {
    faithfulness: claims.length === 0 ? null : supported.length / claims.length,
    citationPrecision: cited.length === 0 ? null : citedSupported.length / cited.length,
    citationRecall: supported.length === 0 ? null : citedSupported.length / supported.length,
  };
}

// --- Selective answering (abstention) ----------------------------------------
// items: [{ confidence, correct }] sorted by the system's own confidence.
// Answering only the top `coverage` fraction trades coverage for accuracy.
export function riskCoverage(items) {
  const sorted = [...items].sort((x, y) => y.confidence - x.confidence);
  return sorted.map((_, i) => {
    const answered = sorted.slice(0, i + 1);
    const correct = answered.filter((item) => item.correct).length;
    return {
      coverage: (i + 1) / sorted.length,
      accuracy: correct / answered.length,
      answered: i + 1,
    };
  });
}

export const PRESETS = {
  disagreement: {
    label: 'Metric disagreement',
    corpusGrades: [3, 3, 2, 2, 1, 1],
    systemA: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    systemB: [0, 3, 3, 2, 0, 2, 0, 0, 0, 0],
  },
  graded: {
    label: 'Graded relevance',
    corpusGrades: [3, 3, 3, 2, 2, 1, 1, 1],
    systemA: [2, 3, 0, 3, 1, 0, 2, 0, 1, 0],
    systemB: [3, 1, 2, 0, 0, 3, 1, 2, 0, 1],
  },
  sparse: {
    label: 'One relevant document',
    corpusGrades: [3],
    systemA: [0, 0, 3, 0, 0, 0, 0, 0, 0, 0],
    systemB: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3],
  },
};
