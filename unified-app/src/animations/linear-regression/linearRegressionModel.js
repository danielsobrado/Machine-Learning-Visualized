import { LINEAR_REGRESSION_DIAGNOSTIC_THRESHOLDS } from './linearRegressionConstants.js';

export const LINEAR_REGRESSION_DEMO_DATA = Object.freeze([
  { x: 1, y: 2 },
  { x: 2, y: 3 },
  { x: 3, y: 5 },
  { x: 4, y: 4 },
  { x: 5, y: 6 },
]);

export function predict({ slope, intercept }, x) {
  return slope * x + intercept;
}

export function calculateResiduals(data, model) {
  let totalSquaredError = 0;
  const residuals = data.map((point) => {
    const predictedY = predict(model, point.x);
    const error = point.y - predictedY;
    totalSquaredError += error * error;
    return { ...point, predictedY, error };
  });

  return {
    residuals,
    mse: data.length ? totalSquaredError / data.length : 0,
    sse: totalSquaredError,
  };
}

export function calculateMSE(data, model) {
  return calculateResiduals(data, model).mse;
}

export function calculateOLS(points) {
  if (points.length < 2) return null;

  const n = points.length;
  const meanX = mean(points.map((point) => point.x));
  const meanY = mean(points.map((point) => point.y));
  const sxx = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (sxx < 1e-12) return null;

  const sxy = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0);
  const slope = sxy / sxx;
  return { slope, intercept: meanY - slope * meanX };
}

export function calculateFitMetrics(data, model = calculateOLS(data)) {
  if (!model || !data.length) return null;
  const { residuals, mse, sse } = calculateResiduals(data, model);
  const meanY = mean(data.map((point) => point.y));
  const totalSumSquares = data.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0);
  const mae = mean(residuals.map((point) => Math.abs(point.error)));

  return {
    model,
    residuals,
    mse,
    rmse: Math.sqrt(mse),
    mae,
    r2: totalSumSquares < 1e-12 ? null : 1 - sse / totalSumSquares,
  };
}

export function calculateResidualSpreadBins(data, model = calculateOLS(data), binCount = 3) {
  if (!model || !data.length) return [];
  const residuals = calculateResiduals(data, model).residuals.sort((a, b) => a.x - b.x);
  const bins = [];

  for (let index = 0; index < binCount; index += 1) {
    const start = Math.floor((index * residuals.length) / binCount);
    const end = Math.floor(((index + 1) * residuals.length) / binCount);
    const rows = residuals.slice(start, end);
    if (!rows.length) continue;
    const rmse = Math.sqrt(mean(rows.map((row) => row.error ** 2)));
    bins.push({
      index,
      count: rows.length,
      minX: rows[0].x,
      maxX: rows[rows.length - 1].x,
      rmse,
      meanAbsoluteResidual: mean(rows.map((row) => Math.abs(row.error))),
    });
  }

  return bins;
}

export function diagnoseResidualPattern(data, model = calculateOLS(data)) {
  const fit = calculateFitMetrics(data, model);
  if (!fit) return null;
  const spreadBins = calculateResidualSpreadBins(data, model, 3);
  const spreads = spreadBins.map((bin) => bin.rmse).filter((value) => value > 1e-12);
  const spreadRatio = spreads.length ? Math.max(...spreads) / Math.min(...spreads) : 1;
  const meanX = mean(data.map((point) => point.x));
  const curvatureBasis = fit.residuals.map((point) => (point.x - meanX) ** 2);
  const curvatureCorrelation = correlation(fit.residuals.map((point) => point.error), curvatureBasis);

  let status = 'well-behaved';
  if (Math.abs(curvatureCorrelation) >= LINEAR_REGRESSION_DIAGNOSTIC_THRESHOLDS.nonlinearCorrelation) {
    status = 'nonlinear';
  } else if (spreadRatio >= LINEAR_REGRESSION_DIAGNOSTIC_THRESHOLDS.heteroscedasticSpreadRatio) {
    status = 'heteroscedastic';
  }

  return { ...fit, spreadBins, spreadRatio, curvatureCorrelation, status };
}

export function calculateInfluence(points, model = calculateOLS(points)) {
  if (!model || points.length <= 2) return [];
  const n = points.length;
  const parameterCount = 2;
  const meanX = mean(points.map((point) => point.x));
  const sxx = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (sxx < 1e-12) return [];

  const { residuals, sse } = calculateResiduals(points, model);
  const residualVariance = sse / (n - parameterCount);

  return residuals.map((point, index) => {
    const leverage = 1 / n + ((point.x - meanX) ** 2) / sxx;
    const residualScale = residualVariance > 0 ? Math.sqrt(residualVariance * Math.max(1 - leverage, 1e-12)) : 0;
    const standardizedResidual = residualScale > 0 ? point.error / residualScale : 0;
    const cooksDistance = residualVariance > 0
      ? ((point.error ** 2) / (parameterCount * residualVariance)) * (leverage / Math.max((1 - leverage) ** 2, 1e-12))
      : 0;
    const withoutPoint = points.filter((_, rowIndex) => rowIndex !== index);
    const leaveOneOutModel = calculateOLS(withoutPoint);

    return {
      ...point,
      leverage,
      standardizedResidual,
      cooksDistance,
      leaveOneOutModel,
      slopeShift: leaveOneOutModel ? model.slope - leaveOneOutModel.slope : 0,
      interceptShift: leaveOneOutModel ? model.intercept - leaveOneOutModel.intercept : 0,
    };
  });
}

export function influenceThresholds(sampleSize) {
  const parameterCount = 2;
  return {
    standardizedResidual: LINEAR_REGRESSION_DIAGNOSTIC_THRESHOLDS.standardizedResidual,
    leverage: (LINEAR_REGRESSION_DIAGNOSTIC_THRESHOLDS.leverageMultiplier * parameterCount) / sampleSize,
    cooksDistance: LINEAR_REGRESSION_DIAGNOSTIC_THRESHOLDS.cooksDistanceMultiplier / sampleSize,
  };
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function correlation(left, right) {
  if (left.length !== right.length || left.length < 2) return 0;
  const leftMean = mean(left);
  const rightMean = mean(right);
  const numerator = left.reduce((sum, value, index) => sum + (value - leftMean) * (right[index] - rightMean), 0);
  const leftSumSquares = left.reduce((sum, value) => sum + (value - leftMean) ** 2, 0);
  const rightSumSquares = right.reduce((sum, value) => sum + (value - rightMean) ** 2, 0);
  const denominator = Math.sqrt(leftSumSquares * rightSumSquares);
  return denominator < 1e-12 ? 0 : numerator / denominator;
}

// --- Assumptions audit additions: seeded, exact where stated ---

export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function sampleSd(values) {
  const m = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - m) ** 2)));
}

// Fixed design x = 0..4 (41 points), true line y = 1 + 2x. With fan = 0 the
// errors are homoscedastic (Gauss-Markov holds: OLS is BLUE). With fan = 1 the
// error sd grows 0.2 -> 2.2 with x: OLS stays unbiased, classical SEs are
// wrong, and WLS with the true weights is more efficient.
export function simulateAssumptionViolation({ fan = 1, reps = 2000, seed = 7 } = {}) {
  const random = createSeededRandom(seed);
  const xs = Array.from({ length: 41 }, (_, i) => i / 10);
  const errorSds = xs.map((x) => (fan ? 0.2 + 0.5 * x : 1));
  const meanX = mean(xs);
  const sxx = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  const olsSlopes = [];
  const wlsSlopes = [];
  const classicalSes = [];
  const robustSes = [];
  for (let rep = 0; rep < reps; rep += 1) {
    const ys = xs.map((x, i) => 1 + 2 * x + errorSds[i] * gaussian(random));
    const meanY = mean(ys);
    const slope = xs.reduce((sum, x, i) => sum + (x - meanX) * (ys[i] - meanY), 0) / sxx;
    const intercept = meanY - slope * meanX;
    const residuals = ys.map((y, i) => y - intercept - slope * xs[i]);
    const residualVariance = residuals.reduce((sum, e) => sum + e * e, 0) / (xs.length - 2);
    classicalSes.push(Math.sqrt(residualVariance / sxx));
    robustSes.push(Math.sqrt(xs.reduce((sum, x, i) => sum + ((x - meanX) ** 2) * residuals[i] ** 2, 0)) / sxx);
    const weights = errorSds.map((sd) => 1 / (sd * sd));
    const weightSum = weights.reduce((sum, w) => sum + w, 0);
    const weightedMeanX = xs.reduce((sum, x, i) => sum + weights[i] * x, 0) / weightSum;
    const weightedMeanY = ys.reduce((sum, y, i) => sum + weights[i] * y, 0) / weightSum;
    const wlsSlope = xs.reduce((sum, x, i) => sum + weights[i] * (x - weightedMeanX) * (ys[i] - weightedMeanY), 0)
      / xs.reduce((sum, x, i) => sum + weights[i] * (x - weightedMeanX) ** 2, 0);
    olsSlopes.push(slope);
    wlsSlopes.push(wlsSlope);
  }
  return {
    olsMean: mean(olsSlopes),
    olsSd: sampleSd(olsSlopes),
    wlsSd: sampleSd(wlsSlopes),
    classicalSe: mean(classicalSes),
    robustSe: mean(robustSes),
    // Exact homoscedastic variances at sigma = 1: OLS sigma^2/Sxx vs the
    // unbiased endpoints-only slope, 2*sigma^2/(range^2).
    olsVarianceExact: 1 / sxx,
    endpointsVarianceExact: 2 / ((xs[xs.length - 1] - xs[0]) ** 2),
  };
}

// Errors in variables: observing x = x* + u attenuates the slope by the
// reliability ratio Var(x*) / (Var(x*) + Var(u)). Exact in expectation.
export function attenuationFactor(signalVariance, noiseVariance) {
  return signalVariance / (signalVariance + noiseVariance);
}

export function simulateErrorsInVariables({ noiseSd = 1, reps = 1000, n = 200, seed = 11 } = {}) {
  const random = createSeededRandom(seed);
  const slopes = [];
  for (let rep = 0; rep < reps; rep += 1) {
    const points = [];
    for (let i = 0; i < n; i += 1) {
      const trueX = gaussian(random);
      points.push({ x: trueX + noiseSd * gaussian(random), y: 2 * trueX + gaussian(random) });
    }
    slopes.push(calculateOLS(points).slope);
  }
  return { meanSlope: mean(slopes), lambda: attenuationFactor(1, noiseSd ** 2), expectedSlope: 2 * attenuationFactor(1, noiseSd ** 2) };
}

// Collinearity: two regressors with correlation rho inflate each coefficient
// variance by VIF = 1/(1-rho^2). Predictions along the observed direction do not.
export function varianceInflationFactor(rho) {
  return 1 / (1 - rho * rho);
}

// Prediction standard error at x0 for the fixed design above (sigma = 1):
// grows quadratically in distance from the centre, before any model bias.
export function predictionStandardError(x0, { n = 41, meanX = 2, sxx = 57.4, sigma = 1 } = {}) {
  const meanSe = sigma * Math.sqrt(1 / n + ((x0 - meanX) ** 2) / sxx);
  return { meanSe, predictionSe: sigma * Math.sqrt(1 + 1 / n + ((x0 - meanX) ** 2) / sxx) };
}

// In-sample R^2 never falls when regressors are added, even pure noise ones.
// y and every regressor here are seeded noise, so the true R^2 is 0.
export function noiseRegressorR2({ n = 50, maxRegressors = 20, seed = 3 } = {}) {
  const random = createSeededRandom(seed);
  const y = Array.from({ length: n }, () => gaussian(random));
  const centeredY = y.map((value) => value - mean(y));
  const totalSumSquares = centeredY.reduce((sum, value) => sum + value * value, 0);
  const basis = [Array.from({ length: n }, () => 1 / Math.sqrt(n))];
  let explained = 0;
  const rows = [];
  for (let k = 1; k <= maxRegressors; k += 1) {
    let vector = Array.from({ length: n }, () => gaussian(random));
    for (const q of basis) {
      const dot = vector.reduce((sum, value, i) => sum + value * q[i], 0);
      vector = vector.map((value, i) => value - dot * q[i]);
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    const q = vector.map((value) => value / norm);
    basis.push(q);
    const dot = centeredY.reduce((sum, value, i) => sum + value * q[i], 0);
    explained += dot * dot;
    const r2 = explained / totalSumSquares;
    rows.push({ regressors: k, r2, adjustedR2: 1 - (1 - r2) * ((n - 1) / (n - k - 1)) });
  }
  return rows;
}
