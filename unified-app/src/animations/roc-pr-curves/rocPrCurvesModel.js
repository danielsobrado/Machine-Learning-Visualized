import { DEPLOYMENT_POPULATION, REFERENCE_BANDS } from './rocPrCurvesConstants.js';

const EPSILON = 1e-12;

export function totalCounts(bands) {
  validateBands(bands);
  return bands.reduce(
    (totals, band) => ({
      positives: totals.positives + band.positives,
      negatives: totals.negatives + band.negatives,
    }),
    { positives: 0, negatives: 0 },
  );
}

export function prevalenceOf(bands) {
  const totals = totalCounts(bands);
  const total = totals.positives + totals.negatives;
  return total === 0 ? null : totals.positives / total;
}

export function exactThresholds(bands = REFERENCE_BANDS) {
  validateBands(bands);
  const scores = [...new Set(bands.map((band) => band.score))].sort((left, right) => right - left);
  const maxScore = scores[0];
  const emptyPredictionThreshold = maxScore + Math.max(1e-9, Math.abs(maxScore) * 1e-9);
  return [emptyPredictionThreshold, ...scores];
}

export function confusionAt(threshold, bands = REFERENCE_BANDS) {
  if (!Number.isFinite(threshold)) throw new TypeError('threshold must be finite');
  const totals = totalCounts(bands);
  const predictedPositive = bands.filter((band) => band.score >= threshold);
  const tp = predictedPositive.reduce((sum, band) => sum + band.positives, 0);
  const fp = predictedPositive.reduce((sum, band) => sum + band.negatives, 0);

  return {
    tp,
    fp,
    fn: totals.positives - tp,
    tn: totals.negatives - fp,
  };
}

function ratio(numerator, denominator) {
  return denominator === 0 ? null : numerator / denominator;
}

export function metrics(counts) {
  validateCounts(counts);
  const predictedPositives = counts.tp + counts.fp;
  const actualPositives = counts.tp + counts.fn;
  const actualNegatives = counts.fp + counts.tn;
  const precision = ratio(counts.tp, predictedPositives);
  const recall = ratio(counts.tp, actualPositives);
  const fpr = ratio(counts.fp, actualNegatives);

  return {
    precision,
    recall,
    tpr: recall,
    fpr,
    predictedPositives,
    actualPositives,
    actualNegatives,
  };
}

export function prPrecisionForPlot(point) {
  return point.precision ?? 1;
}

export function curvePoints(bands = REFERENCE_BANDS, thresholds = null) {
  validateBands(bands);
  const activeThresholds = thresholds ?? exactThresholds(bands);
  if (!Array.isArray(activeThresholds) || !activeThresholds.length || activeThresholds.some((value) => !Number.isFinite(value))) {
    throw new TypeError('thresholds must be a non-empty array of finite numbers');
  }

  return activeThresholds.map((threshold) => {
    const counts = confusionAt(threshold, bands);
    const summary = metrics(counts);
    return {
      threshold,
      ...counts,
      ...summary,
      precisionPlot: prPrecisionForPlot(summary),
    };
  });
}

export function trapezoidArea(points, xKey, yKey) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  const sorted = [...points].sort((left, right) => left[xKey] - right[xKey] || right[yKey] - left[yKey]);
  return sorted.slice(1).reduce((area, point, index) => {
    const previous = sorted[index];
    const width = point[xKey] - previous[xKey];
    return area + width * (point[yKey] + previous[yKey]) / 2;
  }, 0);
}

export function rocAuc(bands = REFERENCE_BANDS) {
  validateBands(bands);
  const totals = totalCounts(bands);
  if (totals.positives === 0 || totals.negatives === 0) return null;

  let weightedWins = 0;
  for (const positiveBand of bands) {
    if (positiveBand.positives === 0) continue;
    for (const negativeBand of bands) {
      if (negativeBand.negatives === 0) continue;
      const pairWeight = positiveBand.positives * negativeBand.negatives;
      if (positiveBand.score > negativeBand.score) weightedWins += pairWeight;
      else if (positiveBand.score === negativeBand.score) weightedWins += pairWeight * 0.5;
    }
  }

  return weightedWins / (totals.positives * totals.negatives);
}

export function prAuc(bands = REFERENCE_BANDS) {
  return trapezoidArea(curvePoints(bands), 'recall', 'precisionPlot');
}

export function averagePrecision(bands = REFERENCE_BANDS) {
  validateBands(bands);
  const totals = totalCounts(bands);
  if (totals.positives === 0) return null;

  const sorted = [...bands].sort((left, right) => right.score - left.score);
  let tp = 0;
  let fp = 0;
  let previousRecall = 0;
  let area = 0;

  for (const band of sorted) {
    tp += band.positives;
    fp += band.negatives;
    const recall = tp / totals.positives;
    const precision = tp / (tp + fp);
    area += (recall - previousRecall) * precision;
    previousRecall = recall;
  }

  return area;
}

export function bestPointUnderFpr(bands, maxFpr) {
  validateProbability(maxFpr, 'maxFpr');
  const candidates = curvePoints(bands)
    .filter((point) => point.fpr !== null && point.recall !== null && point.fpr <= maxFpr + EPSILON)
    .sort((left, right) => {
      const recallDelta = right.recall - left.recall;
      if (Math.abs(recallDelta) > EPSILON) return recallDelta;
      const precisionDelta = (right.precision ?? 0) - (left.precision ?? 0);
      if (Math.abs(precisionDelta) > EPSILON) return precisionDelta;
      return right.threshold - left.threshold;
    });
  return candidates[0] ?? null;
}

export function reweightForPrevalence(
  bands,
  targetPrevalence,
  population = DEPLOYMENT_POPULATION,
) {
  validateBands(bands);
  validateProbability(targetPrevalence, 'targetPrevalence');
  if (!Number.isFinite(population) || population <= 0) throw new RangeError('population must be positive and finite');

  const totals = totalCounts(bands);
  const positiveTarget = population * targetPrevalence;
  const negativeTarget = population - positiveTarget;

  return bands.map((band) => ({
    score: band.score,
    positives: totals.positives === 0 ? 0 : (band.positives / totals.positives) * positiveTarget,
    negatives: totals.negatives === 0 ? 0 : (band.negatives / totals.negatives) * negativeTarget,
  }));
}

export function mergeBands(...collections) {
  if (!collections.length) throw new RangeError('at least one band collection is required');
  collections.forEach(validateBands);
  const byScore = new Map();
  for (const bands of collections) {
    for (const band of bands) {
      const current = byScore.get(band.score) ?? { score: band.score, positives: 0, negatives: 0 };
      current.positives += band.positives;
      current.negatives += band.negatives;
      byScore.set(band.score, current);
    }
  }
  return [...byScore.values()].sort((left, right) => right.score - left.score);
}

export function findCapacityThreshold(bands, maxAlerts, thresholds = null) {
  validateBands(bands);
  if (!Number.isFinite(maxAlerts) || maxAlerts < 0) throw new RangeError('maxAlerts must be finite and non-negative');
  const activeThresholds = thresholds ?? exactThresholds(bands);
  const candidates = activeThresholds
    .map((threshold) => ({ threshold, counts: confusionAt(threshold, bands) }))
    .map((candidate) => ({ ...candidate, summary: metrics(candidate.counts) }))
    .filter((candidate) => candidate.summary.predictedPositives <= maxAlerts + EPSILON)
    .sort((left, right) => {
      const recallDelta = (right.summary.recall ?? 0) - (left.summary.recall ?? 0);
      if (Math.abs(recallDelta) > EPSILON) return recallDelta;
      const precisionDelta = (right.summary.precision ?? 0) - (left.summary.precision ?? 0);
      if (Math.abs(precisionDelta) > EPSILON) return precisionDelta;
      return right.threshold - left.threshold;
    });

  return candidates[0] ?? null;
}

export function metricPercent(value, digits = 0) {
  return value === null ? 'N/A' : `${(value * 100).toFixed(digits)}%`;
}

function validateBands(bands) {
  if (!Array.isArray(bands) || !bands.length) throw new TypeError('bands must be a non-empty array');
  for (const band of bands) {
    if (!Number.isFinite(band?.score)) throw new TypeError('band scores must be finite');
    if (!Number.isFinite(band.positives) || band.positives < 0) throw new RangeError('band positives must be finite and non-negative');
    if (!Number.isFinite(band.negatives) || band.negatives < 0) throw new RangeError('band negatives must be finite and non-negative');
  }
}

function validateCounts(counts) {
  for (const key of ['tp', 'fp', 'fn', 'tn']) {
    if (!Number.isFinite(counts?.[key]) || counts[key] < 0) throw new RangeError(`${key} must be finite and non-negative`);
  }
}

function validateProbability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be between 0 and 1`);
}

// Partial AUC over FPR in [0, maxFpr]: trapezoid over the empirical ROC
// points, linearly interpolating TPR at the cap (a randomized threshold
// achieves points on the segment). Standardized with the McClish correction
// so chance reads 0.5 and perfection 1 at any cap.
export function partialAuc(bands, maxFpr) {
  validateBands(bands);
  validateProbability(maxFpr, 'maxFpr');
  if (maxFpr === 0) throw new RangeError('maxFpr must be positive');
  const totals = totalCounts(bands);
  if (totals.positives === 0 || totals.negatives === 0) return null;

  const points = curvePoints(bands)
    .map((point) => ({ fpr: point.fpr, tpr: point.tpr }))
    .sort((left, right) => left.fpr - right.fpr || left.tpr - right.tpr);
  let raw = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if (previous.fpr >= maxFpr) break;
    const endFpr = Math.min(point.fpr, maxFpr);
    const span = point.fpr - previous.fpr;
    const endTpr = span === 0
      ? point.tpr
      : previous.tpr + (point.tpr - previous.tpr) * ((endFpr - previous.fpr) / span);
    raw += (endFpr - previous.fpr) * (previous.tpr + endTpr) / 2;
  }
  const chance = maxFpr * maxFpr / 2;
  const standardized = 0.5 * (1 + (raw - chance) / (maxFpr - chance));
  return { raw, standardized, chance, max: maxFpr, maxFpr };
}

// Precision actually achieved by randomizing between two thresholds with
// probability q on the lower one: expected TP and FP mix linearly, so
// precision is a ratio of mixtures, not the chord between the PR points.
export function mixedThresholdPrecision(upper, lower, q) {
  validateProbability(q, 'q');
  const tp = (1 - q) * upper.tp + q * lower.tp;
  const fp = (1 - q) * upper.fp + q * lower.fp;
  return tp + fp === 0 ? null : tp / (tp + fp);
}

export function linearInterpolatedPrecision(upper, lower, q) {
  validateProbability(q, 'q');
  const upperPrecision = upper.precision ?? 1;
  const lowerPrecision = lower.precision ?? 1;
  return (1 - q) * upperPrecision + q * lowerPrecision;
}

// What a tie block at one score does to the ranking: no deterministic
// threshold operates inside the block, and ordering the block by luck moves
// AUC between the adverse and favourable extremes around the half-credit value.
export function tieBlockAudit(bands, score) {
  validateBands(bands);
  const totals = totalCounts(bands);
  const block = bands.filter((band) => band.score === score);
  if (!block.length) throw new RangeError('no band at that score');
  const blockPositives = block.reduce((sum, band) => sum + band.positives, 0);
  const blockNegatives = block.reduce((sum, band) => sum + band.negatives, 0);
  const auc = rocAuc(bands);
  const swing = totals.positives === 0 || totals.negatives === 0
    ? 0
    : 0.5 * blockPositives * blockNegatives / (totals.positives * totals.negatives);
  const above = metrics(confusionAt(score + Math.max(1e-9, Math.abs(score) * 1e-9), bands));
  const including = metrics(confusionAt(score, bands));
  return {
    blockPositives,
    blockNegatives,
    positiveShare: totals.positives === 0 ? null : blockPositives / totals.positives,
    negativeShare: totals.negatives === 0 ? null : blockNegatives / totals.negatives,
    auc,
    aucAdverse: auc === null ? null : auc - swing,
    aucFavourable: auc === null ? null : auc + swing,
    above,
    including,
  };
}

// Expected-cost-optimal observed threshold at a given prevalence, with a
// false negative costing costRatio false positives. Also returns the Youden
// point and what it costs, since Youden ignores prevalence and costs.
export function costOptimalThreshold(bands, prevalence, costRatio, population = DEPLOYMENT_POPULATION) {
  validateBands(bands);
  validateProbability(prevalence, 'prevalence');
  if (!Number.isFinite(costRatio) || costRatio <= 0) throw new RangeError('costRatio must be positive and finite');
  const projected = reweightForPrevalence(bands, prevalence, population);
  const points = curvePoints(projected).map((point) => ({
    ...point,
    cost: point.fn * costRatio + point.fp,
    youden: point.tpr - point.fpr,
  }));
  const byCost = [...points].sort((left, right) => left.cost - right.cost || right.threshold - left.threshold);
  const byYouden = [...points].sort((left, right) => right.youden - left.youden || right.threshold - left.threshold);
  return { optimal: byCost[0], youden: byYouden[0], points };
}
