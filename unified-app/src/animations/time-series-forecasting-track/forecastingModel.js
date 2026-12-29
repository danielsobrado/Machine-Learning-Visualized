import {
  MIN_TRAIN_POINTS,
  MODEL_DEFINITIONS,
  NORMAL_80_Z,
  PREDICTION_INTERVAL_LEVEL,
  RESIDUAL_WINDOW,
  SEASON_PERIOD,
  SERIES_LENGTH,
  UPPER_QUANTILE,
} from './forecastingConfig.js';

const BASE_LEVEL = 50;
const REGIME_SHIFT_INDEX = SERIES_LENGTH - 24;
const EPSILON = 1e-9;

function mean(values) {
  if (values.length === 0) throw new RangeError('mean requires at least one value.');
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

// Mean of fold metrics, or null when any fold metric is undefined: an
// undefined MAPE/MASE must not average away into a plausible number.
function meanOrNull(values) {
  return values.some((value) => value === null || !Number.isFinite(value))
    ? null
    : round(mean(values));
}

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function generateSeries({ seasonality, trend, noise, regimeShift }) {
  return Array.from({ length: SERIES_LENGTH }, (_, index) => {
    const seasonal = seasonality * Math.sin((2 * Math.PI * index) / SEASON_PERIOD);
    const deterministicNoise = noise * (
      0.62 * Math.sin(index * 1.73 + 0.4)
      + 0.38 * Math.sin(index * 0.47 + 1.1)
    );
    const shiftProgress = index < REGIME_SHIFT_INDEX
      ? 0
      : 1 - Math.exp(-(index - REGIME_SHIFT_INDEX + 1) / 5);

    return {
      index,
      value: BASE_LEVEL + trend * index + seasonal + deterministicNoise + regimeShift * shiftProgress,
    };
  });
}

function fitLinearTrend(history) {
  const xMean = mean(history.map((point) => point.index));
  const yMean = mean(history.map((point) => point.value));
  const numerator = history.reduce(
    (sum, point) => sum + (point.index - xMean) * (point.value - yMean),
    0,
  );
  const denominator = history.reduce(
    (sum, point) => sum + (point.index - xMean) ** 2,
    0,
  );
  const slope = denominator <= EPSILON ? 0 : numerator / denominator;
  return { slope, intercept: yMean - slope * xMean };
}

function fitSeasonalOffsets(history, trendModel) {
  const buckets = Array.from({ length: SEASON_PERIOD }, () => []);
  history.forEach((point) => {
    const trendValue = trendModel.intercept + trendModel.slope * point.index;
    buckets[point.index % SEASON_PERIOD].push(point.value - trendValue);
  });
  return buckets.map((bucket) => mean(bucket));
}

export function forecastAtOrigin(series, origin, horizon, modelId) {
  if (origin < MIN_TRAIN_POINTS || origin + horizon > series.length) {
    throw new RangeError('Forecast origin or horizon is outside the supported series window.');
  }

  const history = series.slice(0, origin);
  const trendModel = modelId === 'trend-seasonal' ? fitLinearTrend(history) : null;
  const seasonalOffsets = trendModel ? fitSeasonalOffsets(history, trendModel) : null;

  return Array.from({ length: horizon }, (_, step) => {
    const targetIndex = origin + step;
    let value;

    if (modelId === 'naive') {
      value = history.at(-1).value;
    } else if (modelId === 'seasonal-naive') {
      const sourceIndex = targetIndex - SEASON_PERIOD;
      value = sourceIndex < origin
        ? series[sourceIndex].value
        : series[origin - SEASON_PERIOD + (step % SEASON_PERIOD)].value;
    } else if (modelId === 'trend-seasonal') {
      value = trendModel.intercept
        + trendModel.slope * targetIndex
        + seasonalOffsets[targetIndex % SEASON_PERIOD];
    } else {
      throw new RangeError(`Unknown forecasting model: ${modelId}`);
    }

    return { index: targetIndex, value };
  });
}

// MASE scale: in-sample seasonal-naive MAE (one-season differences), the
// seasonal convention. Null when there is no full season to difference or
// the training series is constant at seasonal lag: MASE is then undefined,
// not an epsilon-inflated huge number.
function scaleError(training) {
  if (training.length <= SEASON_PERIOD) return null;
  const differences = training.slice(SEASON_PERIOD).map(
    (point, index) => Math.abs(point.value - training[index].value),
  );
  const scale = mean(differences);
  return scale <= EPSILON ? null : scale;
}

export function pinballLoss(actual, quantileForecast, quantile) {
  const error = actual - quantileForecast;
  return error >= 0 ? quantile * error : (1 - quantile) * -error;
}

export function calculateMetrics(actual, predicted, training) {
  if (actual.length !== predicted.length || actual.length === 0) {
    throw new RangeError('Actual and predicted series must have the same non-zero length.');
  }

  const errors = actual.map((point, index) => point.value - predicted[index].value);
  const absoluteErrors = errors.map(Math.abs);
  const squaredErrors = errors.map((error) => error ** 2);
  // MAPE is undefined if any actual is zero; dropping those points silently
  // would bias the metric toward the surviving points.
  const mape = actual.some((point) => Math.abs(point.value) <= EPSILON)
    ? null
    : round(mean(actual.map((point, index) => Math.abs(errors[index] / point.value) * 100)));
  const mae = mean(absoluteErrors);
  const scale = scaleError(training);

  return {
    mae: round(mae),
    rmse: round(Math.sqrt(mean(squaredErrors))),
    mape,
    mase: scale === null ? null : round(mae / scale),
    bias: round(mean(errors)),
  };
}

function residualScaleAtOrigin(series, origin, modelId) {
  const firstOrigin = Math.max(MIN_TRAIN_POINTS, origin - RESIDUAL_WINDOW);
  const errors = [];
  for (let pastOrigin = firstOrigin; pastOrigin < origin; pastOrigin += 1) {
    const prediction = forecastAtOrigin(series, pastOrigin, 1, modelId)[0].value;
    errors.push(series[pastOrigin].value - prediction);
  }
  if (errors.length === 0) return 1;
  return Math.max(EPSILON, Math.sqrt(mean(errors.map((error) => error ** 2))));
}

function buildPredictionDiagnostics(series, origin, forecast, modelId) {
  const actual = series.slice(origin, origin + forecast.length);
  const residualScale = residualScaleAtOrigin(series, origin, modelId);
  const intervals = forecast.map((point, step) => {
    const horizonScale = residualScale * Math.sqrt(step + 1);
    const halfWidth = NORMAL_80_Z * horizonScale;
    return {
      index: point.index,
      lower: point.value - halfWidth,
      upper: point.value + halfWidth,
      q90: point.value + halfWidth,
      halfWidth,
    };
  });
  const covered = intervals.filter((interval, index) => (
    actual[index].value >= interval.lower && actual[index].value <= interval.upper
  )).length;
  const pinball90 = mean(intervals.map((interval, index) => (
    pinballLoss(actual[index].value, interval.q90, UPPER_QUANTILE)
  )));

  return {
    intervals,
    residualScale: round(residualScale),
    intervalCoverage: round(covered / actual.length),
    pinball90: round(pinball90),
  };
}

export function evaluateAtOrigin(series, origin, horizon) {
  const actual = series.slice(origin, origin + horizon);
  const training = series.slice(0, origin);
  return MODEL_DEFINITIONS.map((model) => {
    const forecast = forecastAtOrigin(series, origin, horizon, model.id);
    const diagnostics = buildPredictionDiagnostics(series, origin, forecast, model.id);
    return {
      ...model,
      forecast,
      intervals: diagnostics.intervals,
      metrics: {
        ...calculateMetrics(actual, forecast, training),
        pinball90: diagnostics.pinball90,
        intervalCoverage: diagnostics.intervalCoverage,
      },
    };
  });
}

export function rollingBacktest(series, horizon, folds) {
  return Array.from({ length: folds }, (_, foldIndex) => {
    const origin = series.length - horizon * (folds - foldIndex);
    if (origin < MIN_TRAIN_POINTS) {
      throw new RangeError('Too many folds for the selected forecast horizon.');
    }

    return {
      fold: foldIndex + 1,
      origin,
      testStart: origin,
      testEnd: origin + horizon - 1,
      actual: series.slice(origin, origin + horizon),
      models: evaluateAtOrigin(series, origin, horizon),
    };
  });
}

export function summarizeBacktests(backtests) {
  return MODEL_DEFINITIONS.map((model) => {
    const foldMetrics = backtests.map(
      (fold) => fold.models.find((candidate) => candidate.id === model.id).metrics,
    );
    const maes = foldMetrics.map((metrics) => metrics.mae);
    return {
      ...model,
      mae: round(mean(maes)),
      rmse: round(mean(foldMetrics.map((metrics) => metrics.rmse))),
      mape: meanOrNull(foldMetrics.map((metrics) => metrics.mape)),
      mase: meanOrNull(foldMetrics.map((metrics) => metrics.mase)),
      pinball90: round(mean(foldMetrics.map((metrics) => metrics.pinball90))),
      intervalCoverage: round(mean(foldMetrics.map((metrics) => metrics.intervalCoverage))),
      bestMae: round(Math.min(...maes)),
      worstMae: round(Math.max(...maes)),
      spread: round(Math.max(...maes) - Math.min(...maes)),
    };
  });
}

function summarizeHorizon(backtests, modelId, horizon) {
  return Array.from({ length: horizon }, (_, step) => {
    const observations = backtests.map((fold) => {
      const model = fold.models.find((candidate) => candidate.id === modelId);
      return {
        actual: fold.actual[step].value,
        predicted: model.forecast[step].value,
        interval: model.intervals[step],
      };
    });
    const errors = observations.map((item) => item.actual - item.predicted);
    const absoluteErrors = errors.map(Math.abs);
    const mape = observations.some((item) => Math.abs(item.actual) <= EPSILON)
      ? null
      : round(mean(observations.map((item, index) => Math.abs(errors[index] / item.actual) * 100)));
    const coverage = observations.filter((item) => (
      item.actual >= item.interval.lower && item.actual <= item.interval.upper
    )).length / observations.length;
    const pinball90 = mean(observations.map((item) => (
      pinballLoss(item.actual, item.interval.q90, UPPER_QUANTILE)
    )));

    return {
      horizon: step + 1,
      mae: round(mean(absoluteErrors)),
      rmse: round(Math.sqrt(mean(errors.map((error) => error ** 2)))),
      mape,
      pinball90: round(pinball90),
      intervalCoverage: round(coverage),
    };
  });
}

export function calculateLeakageTrap(series, origin, horizon) {
  const usableEnd = Math.min(series.length - 1, origin + horizon);
  const actual = series.slice(origin, usableEnd);
  const predictions = actual.map((point) => ({
    index: point.index,
    value: (series[point.index - 1].value + series[point.index + 1].value) / 2,
  }));

  return {
    ...calculateMetrics(actual, predictions, series.slice(0, origin)),
    observations: actual.length,
  };
}

export function buildForecastLab(scenario) {
  const series = generateSeries(scenario);
  const origin = series.length - scenario.horizon;
  const holdout = evaluateAtOrigin(series, origin, scenario.horizon);
  const backtests = rollingBacktest(series, scenario.horizon, scenario.folds);
  const backtestSummary = summarizeBacktests(backtests);
  const selected = holdout.find((model) => model.id === scenario.modelId) || holdout[0];
  const selectedBacktest = backtestSummary.find((model) => model.id === selected.id);
  const winner = [...backtestSummary].sort((a, b) => a.mae - b.mae)[0];

  return {
    series,
    origin,
    actual: series.slice(origin),
    holdout,
    backtests,
    backtestSummary,
    selected,
    selectedBacktest,
    horizonSummary: summarizeHorizon(backtests, selected.id, scenario.horizon),
    intervalLevel: PREDICTION_INTERVAL_LEVEL,
    upperQuantile: UPPER_QUANTILE,
    winner,
    leakage: calculateLeakageTrap(series, origin, scenario.horizon),
  };
}
