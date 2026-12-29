// Exact audit quantities for the forecasting lesson. Every function is a
// closed form under its stated convention; undefined results return null
// rather than a plausible-looking stand-in.

const Z80 = 1.2815515655446004;

// Standard normal CDF by Simpson integration of the density. Deterministic
// and accurate far beyond the three decimals the page displays.
export function normalCdf(x) {
  if (!Number.isFinite(x)) throw new TypeError('x must be finite.');
  if (x === 0) return 0.5;
  const sign = x < 0 ? -1 : 1;
  const limit = Math.abs(x);
  const steps = 2000;
  const h = limit / steps;
  const density = (t) => Math.exp(-(t * t) / 2) / Math.sqrt(2 * Math.PI);
  let sum = density(0) + density(limit);
  for (let i = 1; i < steps; i += 1) {
    sum += (i % 2 === 0 ? 2 : 4) * density(i * h);
  }
  return 0.5 + sign * ((sum * h) / 3);
}

// Pure linear trend, slope b per step, no seasonality or noise.
// Naive repeats the last value: error at horizon h is b*h.
// Seasonal naive repeats one period ago: error is b*period at every horizon.
// So under trend alone seasonal naive is the worse baseline until h = period,
// and a drift (trend-adjusted) forecast is exact.
export function trendBaselineErrors({ slope = 0.25, period = 12, horizon = 12 } = {}) {
  const naiveMae = (slope * (horizon + 1)) / 2;
  const seasonalNaiveMae = slope * period;
  return {
    naiveMae,
    seasonalNaiveMae,
    driftMae: 0,
    crossoverHorizon: period,
    seasonalNaiveBias: -slope * period, // forecast minus actual
  };
}

// h-step forecast-error sd for AR(1) with innovation sd sigma, in units of
// sigma. phi = 1 is the random walk: sqrt(h), unbounded. Any |phi| < 1 is
// bounded by 1/sqrt(1-phi^2) however far ahead you forecast.
export function horizonSdFactor(phi, horizon) {
  if (!(phi >= 0 && phi <= 1)) throw new RangeError('phi must be in [0, 1].');
  if (!Number.isInteger(horizon) || horizon < 1) throw new RangeError('horizon must be a positive integer.');
  if (phi === 1) return Math.sqrt(horizon);
  return Math.sqrt((1 - phi ** (2 * horizon)) / (1 - phi * phi));
}

// Coverage of an 80% interval whose half-width grows as z80*sqrt(h)*sigma
// (the random-walk rule this page's workbench uses) when the truth is AR(1).
// For a stationary series the interval is far too wide at long horizons.
export function randomWalkWidthCoverage(phi, horizon) {
  const trueSd = horizonSdFactor(phi, horizon);
  const halfWidth = Z80 * Math.sqrt(horizon);
  return 2 * normalCdf(halfWidth / trueSd) - 1;
}

// MAPE is undefined at a zero actual, bounded at 100% for underforecasts
// (forecast 0) and unbounded for overforecasts, so minimising it pulls the
// forecast down. Two equiprobable outcomes 50/150: the mean (100) is not
// MAPE-optimal; the low outcome is.
export function mape(actual, predicted) {
  if (actual.length !== predicted.length || actual.length === 0) {
    throw new RangeError('actual and predicted must have the same non-zero length.');
  }
  if (actual.some((value) => value === 0)) return null;
  return (100 / actual.length) * actual.reduce(
    (sum, value, index) => sum + Math.abs((value - predicted[index]) / value),
    0,
  );
}

export function mapeTrap() {
  const outcomes = [50, 150];
  return {
    atMean: mape(outcomes, [100, 100]),
    atLowOutcome: mape(outcomes, [50, 50]),
    atHighOutcome: mape(outcomes, [150, 150]),
    underforecastCap: mape([100], [0]),
    overforecast: mape([100], [300]),
    zeroActual: mape([0, 100], [10, 100]),
  };
}

// MASE divides out-of-sample MAE by the in-sample seasonal-naive scale.
// MASE < 1 therefore does not prove the model beat seasonal naive out of
// sample at the same horizon, and a constant training series makes the
// scale zero and MASE undefined, not enormous.
export function maseTrap() {
  const scale = 4;
  const modelMae = 3;
  const seasonalNaiveOosMae = 2;
  return {
    scale,
    modelMae,
    mase: modelMae / scale,
    seasonalNaiveOosMae,
    beatsSeasonalNaiveOutOfSample: modelMae < seasonalNaiveOosMae,
    constantSeriesMase: null,
  };
}

// What a rolling backtest can actually resolve about interval coverage.
// Per horizon there are only `folds` points, so coverage moves in steps of
// 1/folds; pooled points are correlated across horizons and folds.
export function coverageResolution({ folds = 5, horizon = 12, level = 0.8 } = {}) {
  const pooledPoints = folds * horizon;
  return {
    pooledPoints,
    perHorizonPoints: folds,
    perHorizonStep: 1 / folds,
    pooledBinomialSe: Math.sqrt((level * (1 - level)) / pooledPoints),
    probabilityAllCoveredAtOneHorizon: level ** folds,
  };
}

// Rolling origins one step apart with horizon h share h-1 of h test points:
// nominal test points overstate the independent evidence by that overlap.
export function overlappingOrigins({ horizon = 12, step = 1, folds = 5 } = {}) {
  const nominalPoints = folds * horizon;
  const uniquePoints = horizon + step * (folds - 1);
  return {
    nominalPoints,
    uniquePoints,
    sharedFractionBetweenNeighbours: Math.max(0, horizon - step) / horizon,
  };
}

// Level/seasonal decomposition is not identified without a constraint:
// adding a constant to the level and subtracting it from every seasonal
// offset leaves every forecast unchanged. Only a convention (seasonal
// offsets summing to zero) pins the split.
export function decompositionShift({ level = 50, seasonal = [6, -2, -4], shift = 7 } = {}) {
  const before = seasonal.map((offset) => level + offset);
  const after = seasonal.map((offset) => level + shift + (offset - shift));
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    maxForecastDifference: Math.max(...before.map((value, index) => Math.abs(value - after[index]))),
    seasonalMeanBefore: mean(seasonal),
    seasonalMeanAfter: mean(seasonal.map((offset) => offset - shift)),
  };
}
