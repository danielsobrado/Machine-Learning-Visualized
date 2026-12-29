// Exact audit quantities for the split lesson. No simulation: every value is
// a closed form or an exact discrete sum under its stated convention.

function requirePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}
function requireProb(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be in [0, 1]`);
}

/** Standard error of an accuracy estimate from n independent test rows. */
export function accuracyStandardError({ accuracy = 0.5, testRows }) {
  requireProb(accuracy, 'accuracy');
  requirePositive(testRows, 'testRows');
  return Math.sqrt((accuracy * (1 - accuracy)) / testRows);
}

/** Rows needed for a ±halfWidth Wald interval at worst-case accuracy 0.5. */
export function requiredTestRows({ halfWidth, accuracy = 0.5, z = 1.96 }) {
  requirePositive(halfWidth, 'halfWidth');
  requireProb(accuracy, 'accuracy');
  return Math.ceil((z * z * accuracy * (1 - accuracy)) / (halfWidth * halfWidth));
}

/**
 * Positives landing in a random test draw: hypergeometric(N, K, n).
 * Stratification fixes the count at its mean, so its variance is exactly 0 —
 * for the label only; it says nothing about entities, time or covariates.
 */
export function randomSplitClassCount({ population, positives, testRows }) {
  requirePositive(population, 'population');
  if (!Number.isInteger(positives) || positives < 0 || positives > population) {
    throw new RangeError('positives must be an integer in [0, population]');
  }
  if (!Number.isInteger(testRows) || testRows < 1 || testRows > population) {
    throw new RangeError('testRows must be an integer in [1, population]');
  }
  const p = positives / population;
  const mean = testRows * p;
  const variance = population > 1
    ? testRows * p * (1 - p) * ((population - testRows) / (population - 1))
    : 0;
  // P(no positive in the draw), exact product form.
  let probabilityZero = 1;
  if (testRows > population - positives) probabilityZero = 0;
  else {
    for (let i = 0; i < testRows; i += 1) {
      probabilityZero *= (population - positives - i) / (population - i);
    }
  }
  return { mean, variance, sd: Math.sqrt(variance), probabilityZero };
}

/**
 * Correlated rows: m rows per entity with intra-entity correlation rho behave
 * like N / (1 + (m-1)rho) independent rows for a mean's variance.
 */
export function effectiveRows({ rows, rowsPerEntity, correlation }) {
  requirePositive(rows, 'rows');
  requirePositive(rowsPerEntity, 'rowsPerEntity');
  requireProb(correlation, 'correlation');
  const designEffect = 1 + (rowsPerEntity - 1) * correlation;
  return { designEffect, effective: rows / designEffect, seInflation: Math.sqrt(designEffect) };
}

/**
 * A group holding share s of all rows cannot fit a test target t < s without
 * splitting the group: the closest whole-group test share is s (overshoot)
 * or 0 (the group sits in train). Returns the unavoidable deviation.
 */
export function giantGroupDeviation({ groupShare, testShare }) {
  requireProb(groupShare, 'groupShare');
  requireProb(testShare, 'testShare');
  if (groupShare <= testShare) return 0;
  return Math.min(groupShare - testShare, testShare);
}

/**
 * Labels look horizonDays ahead. Train rows whose label window crosses the
 * test boundary read test-period outcomes; an embargo of horizonDays removes
 * exactly those rows.
 */
export function embargoRows({ trainDays, horizonDays }) {
  requirePositive(trainDays, 'trainDays');
  if (!Number.isFinite(horizonDays) || horizonDays < 0) throw new RangeError('horizonDays must be >= 0');
  const leaking = Math.min(trainDays, horizonDays);
  return { leaking, usable: trainDays - leaking };
}

/**
 * Learning curve error = floor + slope/trainRows. Refitting on train+val
 * moves along the curve, so the validation estimate (of the train-only model)
 * no longer estimates the shipped model — pessimistically, by this amount.
 * An untouched test still estimates the refit honestly.
 */
export function refitGain({ floor = 0.08, slope = 12, trainRows, validationRows }) {
  requirePositive(trainRows, 'trainRows');
  requirePositive(validationRows, 'validationRows');
  const trainOnly = floor + slope / trainRows;
  const refit = floor + slope / (trainRows + validationRows);
  return { trainOnly, refit, gain: trainOnly - refit };
}

/**
 * Exact expected best test score when selecting among `candidates` equally
 * good models (true accuracy p) on n test rows: sum over the binomial max.
 */
export function expectedSelectedScore({ candidates, testRows, trueAccuracy }) {
  if (!Number.isInteger(candidates) || candidates < 1) throw new RangeError('candidates must be a positive integer');
  if (!Number.isInteger(testRows) || testRows < 1) throw new RangeError('testRows must be a positive integer');
  requireProb(trueAccuracy, 'trueAccuracy');
  let cdf = 0;
  let expected = 0;
  for (let k = 0; k <= testRows; k += 1) {
    // Binomial pmf by recurrence-free log-free product; n stays modest here.
    let choose = 1;
    for (let i = 0; i < k; i += 1) choose = (choose * (testRows - i)) / (i + 1);
    const pmf = choose * trueAccuracy ** k * (1 - trueAccuracy) ** (testRows - k);
    const next = cdf + pmf;
    expected += (k / testRows) * (next ** candidates - cdf ** candidates);
    cdf = next;
  }
  return expected;
}

/**
 * Distribution shift between test mix and deployment mix over two segments.
 * Reweighting the test rows to the deployment mix is unbiased for the
 * deployment accuracy but costs effective sample size.
 */
export function shiftReweighting({ testShareA, deployShareA, accuracyA, accuracyB, testRows }) {
  requireProb(testShareA, 'testShareA');
  requireProb(deployShareA, 'deployShareA');
  requireProb(accuracyA, 'accuracyA');
  requireProb(accuracyB, 'accuracyB');
  requirePositive(testRows, 'testRows');
  if (testShareA === 0 || testShareA === 1) {
    throw new RangeError('a segment absent from test cannot be reweighted into existence');
  }
  const testAccuracy = testShareA * accuracyA + (1 - testShareA) * accuracyB;
  const deployAccuracy = deployShareA * accuracyA + (1 - deployShareA) * accuracyB;
  const weightA = deployShareA / testShareA;
  const weightB = (1 - deployShareA) / (1 - testShareA);
  const sumW = testRows * (testShareA * weightA + (1 - testShareA) * weightB);
  const sumW2 = testRows * (testShareA * weightA ** 2 + (1 - testShareA) * weightB ** 2);
  const effective = (sumW * sumW) / sumW2;
  return { testAccuracy, deployAccuracy, weightA, weightB, effectiveRows: effective };
}
