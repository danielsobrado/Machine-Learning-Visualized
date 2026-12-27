import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEPLOYMENT_POPULATION,
  EARLY_RISER_BANDS,
  INTERPOLATION_BANDS,
  LATE_RISER_BANDS,
  TIE_BLOCK_BANDS,
  MAJORITY_SLICE_BANDS,
  MINORITY_SLICE_BANDS,
  REFERENCE_BANDS,
} from './rocPrCurvesConstants.js';
import {
  averagePrecision,
  costOptimalThreshold,
  bestPointUnderFpr,
  confusionAt,
  curvePoints,
  exactThresholds,
  findCapacityThreshold,
  linearInterpolatedPrecision,
  mergeBands,
  mixedThresholdPrecision,
  metricPercent,
  metrics,
  prAuc,
  partialAuc,
  prevalenceOf,
  reweightForPrevalence,
  rocAuc,
  tieBlockAudit,
  totalCounts,
} from './rocPrCurvesModel.js';

const closeTo = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
};

const OFF_GRID_BANDS = Object.freeze([
  { score: 0.83, positives: 1, negatives: 0 },
  { score: 0.81, positives: 0, negatives: 1 },
  { score: 0.79, positives: 1, negatives: 0 },
  { score: 0.77, positives: 0, negatives: 1 },
]);

test('reference score bands have stable support and strong ranking', () => {
  assert.deepEqual(totalCounts(REFERENCE_BANDS), { positives: 151, negatives: 237 });
  assert.ok(rocAuc(REFERENCE_BANDS) > 0.94);
  assert.ok(prAuc(REFERENCE_BANDS) > 0.9);
  assert.ok(averagePrecision(REFERENCE_BANDS) > 0.9);
});

test('curve thresholds come from observed score breakpoints rather than a fixed grid', () => {
  const thresholds = exactThresholds(OFF_GRID_BANDS);
  const points = curvePoints(OFF_GRID_BANDS);

  assert.equal(thresholds.length, 5);
  assert.deepEqual(thresholds.slice(1), [0.83, 0.81, 0.79, 0.77]);
  assert.equal(points.length, 5);
  closeTo(rocAuc(OFF_GRID_BANDS), 0.75);
});

test('ROC AUC handles tied positive-negative scores as half a ranking win', () => {
  const tied = [
    { score: 0.9, positives: 1, negatives: 1 },
    { score: 0.1, positives: 0, negatives: 1 },
  ];
  closeTo(rocAuc(tied), 0.75);
});

test('threshold metrics use the correct ROC and PR denominators', () => {
  const counts = confusionAt(0.8, REFERENCE_BANDS);
  const summary = metrics(counts);

  assert.deepEqual(counts, { tp: 70, fp: 3, fn: 81, tn: 234 });
  closeTo(summary.precision, 70 / 73);
  closeTo(summary.recall, 70 / 151);
  closeTo(summary.fpr, 3 / 237);
});

test('trapezoidal PR area and average precision are explicitly different summaries', () => {
  const trapezoidal = prAuc(REFERENCE_BANDS);
  const ap = averagePrecision(REFERENCE_BANDS);

  closeTo(trapezoidal, 0.9198231933757378);
  closeTo(ap, 0.9016362818235804);
  assert.ok(trapezoidal > ap);
});

test('prevalence reweighting preserves ROC AUC while changing PR summaries', () => {
  const rare = reweightForPrevalence(REFERENCE_BANDS, 0.02);
  const common = reweightForPrevalence(REFERENCE_BANDS, 0.3);

  closeTo(rocAuc(rare), rocAuc(common));
  assert.ok(prAuc(rare) < prAuc(common));
  assert.ok(averagePrecision(rare) < averagePrecision(common));
  closeTo(prevalenceOf(rare), 0.02);
  closeTo(prevalenceOf(common), 0.3);
});

test('rare positives turn a small FPR into many false alarms', () => {
  const rare = reweightForPrevalence(REFERENCE_BANDS, 0.02, DEPLOYMENT_POPULATION);
  const counts = confusionAt(0.5, rare);
  const summary = metrics(counts);

  assert.ok(summary.fpr < 0.12);
  assert.ok(counts.fp > 1000);
  assert.ok(summary.precision < 0.15);
});

test('capacity threshold uses exact score breakpoints and maximizes recall within budget', () => {
  const rare = reweightForPrevalence(REFERENCE_BANDS, 0.02, DEPLOYMENT_POPULATION);
  const candidate = findCapacityThreshold(rare, 300);

  assert.ok(candidate);
  assert.ok(candidate.summary.predictedPositives <= 300);
  assert.equal(candidate.threshold, 0.85);
});

test('low-FPR operating region exposes the best recall available under a strict false-alarm cap', () => {
  const candidate = bestPointUnderFpr(REFERENCE_BANDS, 0.05);

  assert.ok(candidate);
  assert.equal(candidate.threshold, 0.75);
  closeTo(candidate.recall, 96 / 151);
  closeTo(candidate.fpr, 7 / 237);
});

test('aggregate metrics can hide catastrophic minority ranking', () => {
  const aggregate = mergeBands(MAJORITY_SLICE_BANDS, MINORITY_SLICE_BANDS);

  assert.ok(rocAuc(aggregate) > 0.9);
  assert.ok(rocAuc(MINORITY_SLICE_BANDS) < 0.55);
  assert.ok(averagePrecision(MINORITY_SLICE_BANDS) < 0.2);
});

test('curve points include empty and full prediction anchors', () => {
  const points = curvePoints(REFERENCE_BANDS);
  const first = points[0];
  const last = points.at(-1);

  assert.equal(first.predictedPositives, 0);
  assert.equal(first.precisionPlot, 1);
  assert.equal(last.recall, 1);
  assert.equal(last.fpr, 1);
});

test('invalid curve inputs fail instead of producing misleading areas', () => {
  assert.throws(() => totalCounts([]), /non-empty array/);
  assert.throws(() => totalCounts([{ score: 0.5, positives: -1, negatives: 2 }]), /non-negative/);
  assert.throws(() => confusionAt(Number.NaN, REFERENCE_BANDS), /finite/);
  assert.throws(() => reweightForPrevalence(REFERENCE_BANDS, 1.2), /between 0 and 1/);
  assert.throws(() => reweightForPrevalence(REFERENCE_BANDS, 0.2, 0), /positive and finite/);
  assert.throws(() => bestPointUnderFpr(REFERENCE_BANDS, -0.1), /between 0 and 1/);
  assert.throws(() => findCapacityThreshold(REFERENCE_BANDS, -1), /non-negative/);
});

test('metric formatting handles undefined precision', () => {
  assert.equal(metricPercent(null), 'N/A');
  assert.equal(metricPercent(0.1234, 1), '12.3%');
});

test('crossing curves: higher AUC loses the low-FPR region and partial AUC', () => {
  assert.ok(rocAuc(LATE_RISER_BANDS) > rocAuc(EARLY_RISER_BANDS));
  closeTo(rocAuc(EARLY_RISER_BANDS), 0.868);
  closeTo(rocAuc(LATE_RISER_BANDS), 0.875);
  const early = partialAuc(EARLY_RISER_BANDS, 0.1);
  const late = partialAuc(LATE_RISER_BANDS, 0.1);
  closeTo(early.raw, 0.053);
  closeTo(late.raw, 0.0405);
  closeTo(early.standardized, 0.7526315789473684);
  closeTo(late.standardized, 0.6868421052631579);
  closeTo(bestPointUnderFpr(EARLY_RISER_BANDS, 0.02).recall, 0.5);
  closeTo(bestPointUnderFpr(LATE_RISER_BANDS, 0.02).recall, 0.25);
  // Partial AUC over the full range is the AUC itself.
  closeTo(partialAuc(EARLY_RISER_BANDS, 1).raw, rocAuc(EARLY_RISER_BANDS));
  assert.throws(() => partialAuc(EARLY_RISER_BANDS, 0), /positive/);
});

test('PR chord promises precision no threshold or randomization achieves', () => {
  closeTo(prAuc(INTERPOLATION_BANDS), 0.775);
  closeTo(averagePrecision(INTERPOLATION_BANDS), 0.55);
  const points = curvePoints(INTERPOLATION_BANDS);
  closeTo(linearInterpolatedPrecision(points[1], points[2], 0.5), 0.75);
  closeTo(mixedThresholdPrecision(points[1], points[2], 0.5), 55 / 105);
  assert.ok(mixedThresholdPrecision(points[1], points[2], 0.5)
    < linearInterpolatedPrecision(points[1], points[2], 0.5));
});

test('tie block cannot be split and ordering it swings AUC around half credit', () => {
  const tie = tieBlockAudit(TIE_BLOCK_BANDS, 0.5);
  closeTo(tie.positiveShare, 0.6);
  closeTo(tie.negativeShare, 0.6);
  closeTo(tie.auc, 0.66);
  closeTo(tie.aucAdverse, 0.48);
  closeTo(tie.aucFavourable, 0.84);
  closeTo(tie.above.recall, 0.2);
  closeTo(tie.above.fpr, 0);
  closeTo(tie.including.recall, 0.8);
  closeTo(tie.including.fpr, 0.6);
});

test('cost-optimal threshold moves with prevalence and cost ratio, Youden does not', () => {
  const rareCheap = costOptimalThreshold(REFERENCE_BANDS, 0.02, 1);
  const rareDear = costOptimalThreshold(REFERENCE_BANDS, 0.02, 100);
  assert.equal(rareCheap.optimal.threshold, 0.95);
  assert.equal(rareDear.optimal.threshold, 0.45);
  assert.equal(rareCheap.youden.threshold, 0.55);
  assert.equal(rareDear.youden.threshold, 0.55);
  assert.ok(rareCheap.youden.cost > 5 * rareCheap.optimal.cost);
  // At 50% prevalence with equal costs the two criteria coincide here.
  const balanced = costOptimalThreshold(REFERENCE_BANDS, 0.5, 1);
  assert.equal(balanced.optimal.threshold, balanced.youden.threshold);
  assert.throws(() => costOptimalThreshold(REFERENCE_BANDS, 0.02, 0), /positive/);
});

test('partial AUC standardization puts chance at one half at any cap', () => {
  const chance = [{ score: 0.5, positives: 50, negatives: 50 }];
  for (const cap of [0.02, 0.1, 0.5, 1]) {
    closeTo(partialAuc(chance, cap).standardized, 0.5);
  }
  const perfect = [
    { score: 0.9, positives: 50, negatives: 0 },
    { score: 0.1, positives: 0, negatives: 50 },
  ];
  closeTo(partialAuc(perfect, 0.1).standardized, 1);
});
