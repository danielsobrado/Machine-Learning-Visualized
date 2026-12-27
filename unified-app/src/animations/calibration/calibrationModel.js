import {
  MATERIAL_AUC_DROP,
  MATERIAL_ECE_RISE,
  PROBABILITY_EPSILON,
} from './calibrationConstants.js';

export function totalCount(bins) {
  validateBins(bins);
  return bins.reduce((sum, bin) => sum + bin.count, 0);
}

export function baseRate(bins) {
  validateBins(bins);
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  return total === 0 ? 0 : bins.reduce((sum, bin) => sum + bin.count * bin.observed, 0) / total;
}

export function expectedCalibrationError(bins) {
  validateBins(bins);
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  if (total === 0) return 0;
  return bins.reduce(
    (sum, bin) => sum + (bin.count / total) * Math.abs(bin.observed - bin.confidence),
    0,
  );
}

export function brierScore(bins) {
  validateBins(bins);
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  if (total === 0) return 0;
  return bins.reduce((sum, bin) => {
    const positives = bin.count * bin.observed;
    const negatives = bin.count - positives;
    return sum + positives * (1 - bin.confidence) ** 2 + negatives * bin.confidence ** 2;
  }, 0) / total;
}

export function brierDecomposition(bins) {
  validateBins(bins);
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  if (total === 0) {
    return { reliability: 0, resolution: 0, uncertainty: 0, reconstructed: 0 };
  }

  const prevalence = bins.reduce((sum, bin) => sum + bin.count * bin.observed, 0) / total;
  const reliability = bins.reduce(
    (sum, bin) => sum + (bin.count / total) * (bin.confidence - bin.observed) ** 2,
    0,
  );
  const resolution = bins.reduce(
    (sum, bin) => sum + (bin.count / total) * (bin.observed - prevalence) ** 2,
    0,
  );
  const uncertainty = prevalence * (1 - prevalence);

  return {
    reliability,
    resolution,
    uncertainty,
    reconstructed: reliability - resolution + uncertainty,
  };
}

export function logLoss(bins) {
  validateBins(bins);
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  if (total === 0) return 0;
  return bins.reduce((sum, bin) => {
    const probability = clampProbability(bin.confidence);
    return sum + bin.count * (
      -bin.observed * Math.log(probability)
      - (1 - bin.observed) * Math.log(1 - probability)
    );
  }, 0) / total;
}

export function groupedAuc(bins) {
  validateBins(bins);
  const positives = bins.map((bin) => bin.count * bin.observed);
  const negatives = bins.map((bin) => bin.count * (1 - bin.observed));
  const positiveTotal = positives.reduce((sum, value) => sum + value, 0);
  const negativeTotal = negatives.reduce((sum, value) => sum + value, 0);
  if (positiveTotal === 0 || negativeTotal === 0) return null;

  let concordance = 0;
  bins.forEach((positiveBin, positiveIndex) => {
    bins.forEach((negativeBin, negativeIndex) => {
      if (positiveBin.confidence > negativeBin.confidence) {
        concordance += positives[positiveIndex] * negatives[negativeIndex];
      } else if (positiveBin.confidence === negativeBin.confidence) {
        concordance += 0.5 * positives[positiveIndex] * negatives[negativeIndex];
      }
    });
  });

  return concordance / (positiveTotal * negativeTotal);
}

export function reliabilityMetrics(bins) {
  return {
    ece: expectedCalibrationError(bins),
    brier: brierScore(bins),
    brierComponents: brierDecomposition(bins),
    logLoss: logLoss(bins),
    auc: groupedAuc(bins),
    baseRate: baseRate(bins),
  };
}

export function calibrationBinsFromRows(rows, binCount) {
  validateCalibrationRows(rows);
  if (!Number.isInteger(binCount) || binCount < 2) {
    throw new RangeError('binCount must be an integer of at least 2');
  }

  const aggregates = Array.from({ length: binCount }, (_, index) => ({
    index,
    lower: index / binCount,
    upper: (index + 1) / binCount,
    count: 0,
    scoreSum: 0,
    positives: 0,
  }));

  rows.forEach((row) => {
    const index = Math.min(binCount - 1, Math.floor(row.probability * binCount));
    const aggregate = aggregates[index];
    aggregate.count += 1;
    aggregate.scoreSum += row.probability;
    aggregate.positives += row.label;
  });

  return aggregates
    .filter((aggregate) => aggregate.count > 0)
    .map((aggregate) => ({
      lower: aggregate.lower,
      upper: aggregate.upper,
      confidence: aggregate.scoreSum / aggregate.count,
      observed: aggregate.positives / aggregate.count,
      count: aggregate.count,
    }));
}

export function rowBrierScore(rows) {
  validateCalibrationRows(rows);
  if (rows.length === 0) return 0;
  return rows.reduce(
    (sum, row) => sum + (row.probability - row.label) ** 2,
    0,
  ) / rows.length;
}

export function rowLogLoss(rows) {
  validateCalibrationRows(rows);
  if (rows.length === 0) return 0;
  return rows.reduce((sum, row) => {
    const probability = clampProbability(row.probability);
    return sum - (
      row.label * Math.log(probability)
      + (1 - row.label) * Math.log(1 - probability)
    );
  }, 0) / rows.length;
}

export function aggregateCalibrationSlices(slices) {
  if (!Array.isArray(slices)) throw new TypeError('slices must be an array');
  const grouped = new Map();

  slices.forEach((slice) => {
    validateBins(slice.bins);
    slice.bins.forEach((bin) => {
      const key = String(bin.confidence);
      const current = grouped.get(key) ?? {
        confidence: bin.confidence,
        count: 0,
        positives: 0,
      };
      current.count += bin.count;
      current.positives += bin.count * bin.observed;
      grouped.set(key, current);
    });
  });

  return [...grouped.values()]
    .sort((a, b) => a.confidence - b.confidence)
    .map(({ confidence, count, positives }) => ({
      confidence,
      observed: count === 0 ? 0 : positives / count,
      count,
    }));
}

export function thresholdStats(bins, threshold) {
  validateBins(bins);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new RangeError('threshold must be between 0 and 1');
  }

  const predictedPositive = bins.filter((bin) => bin.confidence >= threshold);
  const predictedNegative = bins.filter((bin) => bin.confidence < threshold);
  const tp = predictedPositive.reduce((sum, bin) => sum + bin.count * bin.observed, 0);
  const fp = predictedPositive.reduce((sum, bin) => sum + bin.count * (1 - bin.observed), 0);
  const fn = predictedNegative.reduce((sum, bin) => sum + bin.count * bin.observed, 0);
  const tn = predictedNegative.reduce((sum, bin) => sum + bin.count * (1 - bin.observed), 0);

  return {
    predictedPositive: predictedPositive.reduce((sum, bin) => sum + bin.count, 0),
    precision: safeRatio(tp, tp + fp),
    recall: safeRatio(tp, tp + fn),
    tp,
    fp,
    fn,
    tn,
  };
}

export function diagnoseShift(referenceBins, liveBins) {
  const reference = reliabilityMetrics(referenceBins);
  const live = reliabilityMetrics(liveBins);
  if (reference.auc === null || live.auc === null) {
    throw new RangeError('shift diagnosis requires both positive and negative outcomes');
  }

  const aucDrop = reference.auc - live.auc;
  const eceRise = live.ece - reference.ece;
  const baseRateDelta = live.baseRate - reference.baseRate;

  if (aucDrop >= MATERIAL_AUC_DROP) {
    return diagnostic('model-drift', 'Ranking degraded', 'Discrimination fell materially. Recalibration may improve probability appearance, but it cannot recover lost ordering.', aucDrop, eceRise, baseRateDelta);
  }

  if (eceRise >= MATERIAL_ECE_RISE) {
    return diagnostic('calibration-drift', 'Calibration drift with ranking intact', 'The score ordering still works reasonably well, so held-out recalibration is worth testing after the shift source is understood.', aucDrop, eceRise, baseRateDelta);
  }

  return diagnostic('stable', 'No material calibration regression', 'Small differences can be sampling noise. Avoid adding a calibrator without evidence that it improves untouched evaluation data.', aucDrop, eceRise, baseRateDelta);
}

export function clampProbability(probability) {
  if (!Number.isFinite(probability)) throw new TypeError('probability must be finite');
  return Math.min(1 - PROBABILITY_EPSILON, Math.max(PROBABILITY_EPSILON, probability));
}

function diagnostic(severity, title, detail, aucDrop, eceRise, baseRateDelta) {
  return { severity, title, detail, aucDrop, eceRise, baseRateDelta };
}

function safeRatio(numerator, denominator) {
  return denominator === 0 ? null : numerator / denominator;
}

function validateBins(bins) {
  if (!Array.isArray(bins)) throw new TypeError('bins must be an array');
  bins.forEach((bin, index) => {
    if (!Number.isFinite(bin.confidence) || bin.confidence < 0 || bin.confidence > 1) {
      throw new RangeError(`bin ${index} confidence must be between 0 and 1`);
    }
    if (!Number.isFinite(bin.observed) || bin.observed < 0 || bin.observed > 1) {
      throw new RangeError(`bin ${index} observed rate must be between 0 and 1`);
    }
    if (!Number.isFinite(bin.count) || bin.count < 0) {
      throw new RangeError(`bin ${index} count must be non-negative`);
    }
  });
}

function validateCalibrationRows(rows) {
  if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
  rows.forEach((row, index) => {
    if (!Number.isFinite(row.probability) || row.probability < 0 || row.probability > 1) {
      throw new RangeError(`row ${index} probability must be between 0 and 1`);
    }
    if (row.label !== 0 && row.label !== 1) {
      throw new TypeError(`row ${index} label must be 0 or 1`);
    }
  });
}

// --- Estimator audit: exact/seeded checks the binned scenarios cannot show ---

function seededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sigmoidValue = (x) => 1 / (1 + Math.exp(-x));
const logitValue = (p) => Math.log(clampProbability(p) / (1 - clampProbability(p)));

// A perfectly calibrated forecaster (p uniform, y ~ Bernoulli(p)) still reports
// ECE > 0: each bin's observed rate wobbles around its mean prediction, and the
// absolute value keeps the wobble. ECE therefore has a finite-sample floor that
// grows with bin count and shrinks like 1/sqrt(n). Seeded simulation.
export function eceBiasPerfect(n, binCount = 10, reps = 100) {
  let total = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const rand = seededRng(1000 + rep);
    const bins = Array.from({ length: binCount }, () => ({ count: 0, scoreSum: 0, positives: 0 }));
    for (let i = 0; i < n; i += 1) {
      const p = rand();
      const bin = bins[Math.min(binCount - 1, Math.floor(p * binCount))];
      bin.count += 1;
      bin.scoreSum += p;
      bin.positives += rand() < p ? 1 : 0;
    }
    total += bins.reduce((sum, bin) => (bin.count === 0
      ? sum
      : sum + (bin.count / n) * Math.abs(bin.positives / bin.count - bin.scoreSum / bin.count)), 0);
  }
  return total / reps;
}

// Calibration without sharpness: both forecasters are exactly calibrated
// (ECE 0), but the constant base-rate forecast separates nothing.
export function calibratedButUseless() {
  const constant = [{ confidence: 0.3, observed: 0.3, count: 100 }];
  const sharp = [
    { confidence: 0.1, observed: 0.1, count: 50 },
    { confidence: 0.5, observed: 0.5, count: 50 },
  ];
  const describe = (bins) => ({
    ece: expectedCalibrationError(bins),
    brier: brierScore(bins),
    auc: groupedAuc(bins),
    resolution: brierDecomposition(bins).resolution,
  });
  return { constant: describe(constant), sharp: describe(sharp) };
}

// Recalibrator overfit against known truth. Scores s ~ U(0.02, 0.98); the true
// rate is sigmoid(0.5 * logit(s)), so the model is overconfident and the true
// map is a temperature of 2 (disclosed: the one-parameter family is correctly
// specified here). Each method is fitted on n seeded calibration rows and scored
// by exact expected log loss over the score distribution, so the comparison has
// no evaluation noise. Isotonic uses 10 bins, as on this page.
export function recalibratorOverfit(n, reps = 60) {
  const trueRate = (s) => sigmoidValue(0.5 * logitValue(s));
  const expectedLogLoss = (map) => {
    let total = 0;
    const grid = 400;
    for (let i = 0; i < grid; i += 1) {
      const s = 0.02 + (0.96 * (i + 0.5)) / grid;
      const q = trueRate(s);
      const p = clampProbability(map(s));
      total += -q * Math.log(p) - (1 - q) * Math.log(1 - p);
    }
    return total / grid;
  };

  const sums = { temperature: 0, platt: 0, isotonic: 0, isotonicInSample: 0 };
  for (let rep = 0; rep < reps; rep += 1) {
    const rand = seededRng(7000 + rep * 13 + n);
    const rows = Array.from({ length: n }, () => {
      const s = 0.02 + 0.96 * rand();
      return { s, y: rand() < trueRate(s) ? 1 : 0 };
    });

    // Temperature: golden-section search on calibration log loss.
    const tempLoss = (temperature) => rows.reduce((sum, row) => {
      const p = sigmoidValue(logitValue(row.s) / temperature);
      return sum - Math.log(row.y ? p : 1 - p);
    }, 0);
    let lo = 0.3;
    let hi = 4;
    for (let i = 0; i < 40; i += 1) {
      const m1 = lo + 0.382 * (hi - lo);
      const m2 = lo + 0.618 * (hi - lo);
      if (tempLoss(m1) < tempLoss(m2)) hi = m2; else lo = m1;
    }
    const temperature = (lo + hi) / 2;
    sums.temperature += expectedLogLoss((s) => sigmoidValue(logitValue(s) / temperature));

    // Platt: Newton steps for logistic regression on logit(s).
    let slope = 1;
    let intercept = 0;
    for (let iter = 0; iter < 25; iter += 1) {
      let g0 = 0; let g1 = 0; let h00 = 1e-6; let h01 = 0; let h11 = 1e-6;
      rows.forEach((row) => {
        const x = logitValue(row.s);
        const p = sigmoidValue(slope * x + intercept);
        const d = p - row.y;
        const w = p * (1 - p);
        g1 += d * x; g0 += d;
        h11 += w * x * x; h01 += w * x; h00 += w;
      });
      const det = h00 * h11 - h01 * h01;
      slope -= (h00 * g1 - h01 * g0) / det;
      intercept -= (h11 * g0 - h01 * g1) / det;
    }
    sums.platt += expectedLogLoss((s) => sigmoidValue(slope * logitValue(s) + intercept));

    // Isotonic on 10 equal-width bins (pool-adjacent-violators).
    const binCount = 10;
    const rawBins = Array.from({ length: binCount }, () => ({ count: 0, positives: 0 }));
    rows.forEach((row) => {
      const bin = rawBins[Math.min(binCount - 1, Math.floor(row.s * binCount))];
      bin.count += 1;
      bin.positives += row.y;
    });
    const blocks = [];
    rawBins.forEach((bin, index) => {
      if (bin.count === 0) return;
      blocks.push({ upper: (index + 1) / binCount, weight: bin.count, value: bin.positives / bin.count });
      while (blocks.length >= 2 && blocks.at(-2).value > blocks.at(-1).value) {
        const right = blocks.pop();
        const left = blocks.pop();
        blocks.push({
          upper: right.upper,
          weight: left.weight + right.weight,
          value: (left.value * left.weight + right.value * right.weight) / (left.weight + right.weight),
        });
      }
    });
    const isoMap = (s) => (blocks.find((block) => s <= block.upper) ?? blocks.at(-1)).value;
    sums.isotonic += expectedLogLoss(isoMap);
    sums.isotonicInSample += rows.reduce((sum, row) => {
      const p = clampProbability(isoMap(row.s));
      return sum - Math.log(row.y ? p : 1 - p);
    }, 0) / n;
  }

  return {
    raw: expectedLogLoss((s) => s),
    oracle: expectedLogLoss(trueRate),
    temperature: sums.temperature / reps,
    platt: sums.platt / reps,
    isotonic: sums.isotonic / reps,
    isotonicInSample: sums.isotonicInSample / reps,
  };
}

// Exact prior shift. Two score groups (0.2 and 0.8, equally common) are
// calibrated at prevalence 0.5. Prevalence falls to 0.1 with class-conditional
// score distributions unchanged: each posterior's odds scale by the prior-odds
// ratio, group masses reweight, and a single intercept shift in logit space
// restores exact calibration. Returns raw ECE under the new population.
export function priorShiftExact(oldPrevalence = 0.5, newPrevalence = 0.1) {
  const oddsRatio = (newPrevalence / (1 - newPrevalence)) / (oldPrevalence / (1 - oldPrevalence));
  const groups = [0.2, 0.8].map((p) => {
    const q = sigmoidValue(logitValue(p) + Math.log(oddsRatio));
    // New group mass: P'(s)/P(s) = (pi'/pi) * (p/q).
    const weight = 0.5 * (newPrevalence / oldPrevalence) * (p / q);
    return { score: p, trueRate: q, weight };
  });
  const totalWeight = groups.reduce((sum, group) => sum + group.weight, 0);
  groups.forEach((group) => { group.weight /= totalWeight; });
  return {
    interceptShift: Math.log(oddsRatio),
    groups,
    meanTrueRate: groups.reduce((sum, group) => sum + group.weight * group.trueRate, 0),
    rawEce: groups.reduce((sum, group) => sum + group.weight * Math.abs(group.score - group.trueRate), 0),
  };
}
