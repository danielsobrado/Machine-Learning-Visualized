import {
  HOURS,
  INCIDENT_HOUR,
  PSI_BINS,
  SAMPLES_PER_HOUR,
  WINDOW_SIZES,
} from './monitoringConfig.js';

function hash01(value, salt = 0) {
  const x = Math.sin((value + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function gaussianish(index, salt) {
  const u1 = Math.max(1e-6, hash01(index, salt));
  const u2 = hash01(index, salt + 1);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1));
  return sorted[index];
}

export function populationStabilityIndex(reference, observed, bins = PSI_BINS) {
  let total = 0;
  for (let i = 0; i < bins.length - 1; i += 1) {
    const refCount = reference.filter((value) => value >= bins[i] && value < bins[i + 1]).length;
    const obsCount = observed.filter((value) => value >= bins[i] && value < bins[i + 1]).length;
    const p = Math.max(refCount / reference.length, 1e-4);
    const q = Math.max(obsCount / observed.length, 1e-4);
    total += (q - p) * Math.log(q / p);
  }
  return total;
}

function generateSample(hour, index, scenarioId) {
  const globalIndex = hour * SAMPLES_PER_HOUR + index;
  const incident = hour >= INCIDENT_HOUR;
  let featureShift = 0;
  let truthBoundary = 0;
  let labelBias = 0;
  let latencyExtra = 0;

  if (incident && scenarioId === 'covariate-shift') featureShift = 1.15;
  if (incident && scenarioId === 'concept-drift') truthBoundary = 1.05;
  if (incident && scenarioId === 'label-shift') labelBias = 0.95;
  if (incident && scenarioId === 'latency-incident') latencyExtra = 230;

  const x = gaussianish(globalIndex, 11) + featureShift;
  const modelProbability = sigmoid(1.7 * x - 0.05);
  const truthProbability = sigmoid(1.8 * x - truthBoundary + labelBias);
  const prediction = modelProbability >= 0.5 ? 1 : 0;
  const label = hash01(globalIndex, 17) < truthProbability ? 1 : 0;
  const latencyMs = 115 + Math.abs(gaussianish(globalIndex, 21)) * 34 + latencyExtra + (incident ? hash01(globalIndex, 31) * 18 : 0);
  return { x, modelProbability, prediction, label, latencyMs };
}

export function generateMonitoringSeries(scenarioId) {
  return Array.from({ length: HOURS }, (_, hour) => ({
    hour,
    samples: Array.from({ length: SAMPLES_PER_HOUR }, (_, index) => generateSample(hour, index, scenarioId)),
  }));
}

function classificationMetrics(samples) {
  const correct = samples.filter((sample) => sample.prediction === sample.label).length;
  const tp = samples.filter((sample) => sample.prediction === 1 && sample.label === 1).length;
  const fp = samples.filter((sample) => sample.prediction === 1 && sample.label === 0).length;
  const fn = samples.filter((sample) => sample.prediction === 0 && sample.label === 1).length;
  const accuracy = correct / samples.length;
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const brier = samples.reduce((sum, sample) => sum + (sample.modelProbability - sample.label) ** 2, 0) / samples.length;
  const prevalence = samples.filter((sample) => sample.label === 1).length / samples.length;
  return { accuracy, precision, recall, brier, prevalence };
}

export function buildMonitoringLab(config) {
  const series = generateMonitoringSeries(config.scenarioId);
  const baselineHours = series.slice(0, INCIDENT_HOUR);
  const baselineSamples = baselineHours.flatMap((row) => row.samples);
  const baselineFeatures = baselineSamples.map((sample) => sample.x);
  const baselineMetrics = classificationMetrics(baselineSamples);
  const baselineLatency = quantile(baselineSamples.map((sample) => sample.latencyMs), 0.95);

  const timeline = series.map((row) => {
    const metrics = classificationMetrics(row.samples);
    const labelsAvailable = row.hour <= config.currentHour - config.labelDelay;
    const psi = populationStabilityIndex(baselineFeatures, row.samples.map((sample) => sample.x));
    const p95Latency = quantile(row.samples.map((sample) => sample.latencyMs), 0.95);
    const accuracyDrop = baselineMetrics.accuracy - metrics.accuracy;
    const alerts = {
      drift: row.hour <= config.currentHour && psi >= config.psiThreshold,
      performance: row.hour <= config.currentHour && labelsAvailable && accuracyDrop >= config.accuracyDropThreshold,
      latency: row.hour <= config.currentHour && p95Latency >= config.latencyBudget,
    };
    return { hour: row.hour, labelsAvailable, psi, p95Latency, accuracyDrop, metrics, alerts };
  });

  const visible = timeline.filter((row) => row.hour <= config.currentHour);
  const firstAlert = visible.find((row) => row.alerts.drift || row.alerts.performance || row.alerts.latency) || null;
  const current = visible[visible.length - 1];
  const mature = visible.filter((row) => row.labelsAvailable);
  const latestMature = mature[mature.length - 1] || null;

  return {
    baseline: { ...baselineMetrics, p95Latency: baselineLatency },
    timeline,
    visible,
    current,
    latestMature,
    firstAlert,
    detectionDelay: firstAlert && firstAlert.hour >= INCIDENT_HOUR ? firstAlert.hour - INCIDENT_HOUR : null,
  };
}

/* ------------------------------------------------------------------ */
/* Detector lab: seeded streams, identical for every detector.        */
/* Baseline: relevant feature x ~ N(1,1), monitored feature z ~ N(0,1).*/
/* Model p = sigmoid(1.7(x-0.2)); truth sigmoid(1.8(x-0.2)) at base.  */
/* ------------------------------------------------------------------ */


export const PRE_WINDOWS = 10;
export const POST_WINDOWS = 16;
const RUNS = 120;
const MAX_WINDOW = 200;
const EWMA_LAMBDA = 0.3;
const CUSUM_K = 0.5;
export const ACCURACY_DROP_ALERT = 0.08;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const upper = 1 - Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI) * poly;
  return x >= 0 ? upper : 1 - upper;
}

export function psiFromProportions(reference, observed) {
  return reference.reduce((sum, p, i) => {
    const q = Math.max(observed[i], 1e-4);
    const pp = Math.max(p, 1e-4);
    return sum + (q - pp) * Math.log(q / pp);
  }, 0);
}

export function jsDivergence(p, q) {
  const term = (a, b) => (a <= 0 ? 0 : a * Math.log(a / b));
  return p.reduce((sum, pi, i) => {
    const m = 0.5 * (pi + q[i]);
    return sum + 0.5 * term(pi, m) + 0.5 * term(q[i], m);
  }, 0);
}

/** KS distance between N(0,1) and N(delta,1): attained at delta/2. */
export function ksNormalShift(delta) {
  return Math.abs(2 * normalCdf(Math.abs(delta) / 2) - 1);
}

/** W1 between equal-variance normals is the mean gap. */
export function wassersteinNormalShift(delta) {
  return Math.abs(delta);
}

/**
 * E[PSI] under no drift, B bins: PSI ~ sum (q-p)^2/p, so with a known
 * reference E ~ (B-1)/n; with a reference estimated from m rows,
 * E ~ (B-1)(1/n + 1/m). The famous 0.1/0.2 cutoffs ignore n.
 */
export function expectedNullPsi(bins, n, m = Infinity) {
  return (bins - 1) * (1 / n + (Number.isFinite(m) ? 1 / m : 0));
}

export function familywiseFalseAlarm(alpha, tests) {
  return 1 - (1 - alpha) ** tests;
}

/** Aggregate accuracy can rise while every slice falls (mix shift). */
export function sliceSimpsonExample() {
  const slices = [
    { name: 'Easy slice', beforeAcc: 0.9, afterAcc: 0.85, beforeShare: 0.2, afterShare: 0.8 },
    { name: 'Hard slice', beforeAcc: 0.6, afterAcc: 0.55, beforeShare: 0.8, afterShare: 0.2 },
  ];
  const aggregate = (key) => slices.reduce((s, r) => s + r[`${key}Acc`] * r[`${key}Share`], 0);
  return { slices, before: aggregate('before'), after: aggregate('after') };
}

// Quintile bins of the baseline features; expected share 0.2 each.
const X_BINS = [-Infinity, 0.16, 0.75, 1.25, 1.84, Infinity];
const Z_BINS = [-Infinity, -0.84, -0.25, 0.25, 0.84, Infinity];
// Histogram for grid-KS: edges every 0.25 from -3 to 4.
const HIST_MIN = -3;
const HIST_STEP = 0.25;
const HIST_BINS = 28;

function binIndex(value, bins) {
  for (let i = 0; i < bins.length - 1; i += 1) if (value < bins[i + 1]) return i;
  return bins.length - 2;
}

function expectedScoreMoments() {
  // E and Var of sigmoid(1.7(x-0.2)), x ~ N(1,1), by Simpson quadrature.
  let mean = 0;
  let second = 0;
  const lo = -4;
  const hi = 6;
  const steps = 400;
  const h = (hi - lo) / steps;
  for (let i = 0; i <= steps; i += 1) {
    const x = lo + i * h;
    const w = (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2) * h / 3;
    const density = Math.exp(-0.5 * (x - 1) ** 2) / Math.sqrt(2 * Math.PI);
    const score = sigmoid(1.7 * (x - 0.2));
    mean += w * density * score;
    second += w * density * score * score;
  }
  return { mean, sd: Math.sqrt(Math.max(second - mean * mean, 1e-9)) };
}
const SCORE = expectedScoreMoments();

function gridKs(hist, n, baselineMean) {
  let cumulative = 0;
  let worst = 0;
  for (let i = 0; i < HIST_BINS; i += 1) {
    cumulative += hist[i];
    const edge = HIST_MIN + (i + 1) * HIST_STEP;
    worst = Math.max(worst, Math.abs(cumulative / n - normalCdf(edge - baselineMean)));
  }
  return worst;
}

/**
 * Simulate RUNS streams. Each window generates MAX_WINDOW rows once;
 * window sizes are nested prefixes of the same rows, and every detector
 * reads the same stream, so comparisons are paired, not luck.
 */
export function simulateDetectorStreams({ driftType, shift }) {
  const totalWindows = PRE_WINDOWS + POST_WINDOWS;
  const runs = [];
  for (let run = 0; run < RUNS; run += 1) {
    const rand = mulberry32(20261221 + run * 7919);
    let spare = null;
    const gauss = () => {
      if (spare !== null) { const v = spare; spare = null; return v; }
      let u = 0;
      let v = 0;
      let s = 0;
      do { u = rand() * 2 - 1; v = rand() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
      const mul = Math.sqrt(-2 * Math.log(s) / s);
      spare = v * mul;
      return u * mul;
    };
    // Per window-size detector state: EWMA and CUSUM per feature.
    const state = WINDOW_SIZES.map(() => ({
      ewma: [1, 0], cusumPos: [0, 0], cusumNeg: [0, 0],
    }));
    const bySize = WINDOW_SIZES.map(() => []);
    for (let w = 0; w < totalWindows; w += 1) {
      const post = w >= PRE_WINDOWS;
      let xMean = 1;
      let zMean = 0;
      let truthBoundary = 0.2;
      let stuckShare = 0;
      if (post) {
        if (driftType === 'irrelevant-covariate') zMean = shift;
        if (driftType === 'relevant-covariate') xMean = 1 - shift;
        if (driftType === 'concept') truthBoundary = 0.2 + shift;
        if (driftType === 'data-quality') stuckShare = Math.min(0.9, shift / 2);
      }
      let sumX = 0;
      let sumZ = 0;
      let sumScore = 0;
      let correct = 0;
      let positives = 0;
      const xCounts = [0, 0, 0, 0, 0];
      const zCounts = [0, 0, 0, 0, 0];
      const xHist = new Array(HIST_BINS).fill(0);
      const zHist = new Array(HIST_BINS).fill(0);
      let checkpoint = 0;
      for (let i = 1; i <= MAX_WINDOW; i += 1) {
        const x = xMean + gauss();
        let z = zMean + gauss();
        if (stuckShare > 0 && rand() < stuckShare) z = 0;
        const score = sigmoid(1.7 * (x - 0.2));
        const label = rand() < sigmoid(1.8 * (x - truthBoundary)) ? 1 : 0;
        sumX += x;
        sumZ += z;
        sumScore += score;
        correct += (score >= 0.5 ? 1 : 0) === label ? 1 : 0;
        positives += label;
        xCounts[binIndex(x, X_BINS)] += 1;
        zCounts[binIndex(z, Z_BINS)] += 1;
        xHist[Math.min(HIST_BINS - 1, Math.max(0, Math.floor((x - HIST_MIN) / HIST_STEP)))] += 1;
        zHist[Math.min(HIST_BINS - 1, Math.max(0, Math.floor((z - HIST_MIN) / HIST_STEP)))] += 1;
        if (checkpoint < WINDOW_SIZES.length && i === WINDOW_SIZES[checkpoint]) {
          const n = i;
          const st = state[checkpoint];
          const means = [sumX / n, sumZ / n];
          const baselines = [1, 0];
          let meanZ = 0;
          let ewmaZ = 0;
          let cusum = 0;
          for (let f = 0; f < 2; f += 1) {
            const zScore = (means[f] - baselines[f]) * Math.sqrt(n);
            meanZ = Math.max(meanZ, Math.abs(zScore));
            st.ewma[f] += EWMA_LAMBDA * (means[f] - st.ewma[f]);
            const ewmaSd = Math.sqrt((EWMA_LAMBDA / (2 - EWMA_LAMBDA)) / n);
            ewmaZ = Math.max(ewmaZ, Math.abs(st.ewma[f] - baselines[f]) / ewmaSd);
            st.cusumPos[f] = Math.max(0, st.cusumPos[f] + zScore - CUSUM_K);
            st.cusumNeg[f] = Math.max(0, st.cusumNeg[f] - zScore - CUSUM_K);
            cusum = Math.max(cusum, st.cusumPos[f], st.cusumNeg[f]);
          }
          const reference = [0.2, 0.2, 0.2, 0.2, 0.2];
          bySize[checkpoint].push({
            meanZ,
            ewmaZ,
            cusum,
            psi: Math.max(
              psiFromProportions(reference, xCounts.map((c) => c / n)),
              psiFromProportions(reference, zCounts.map((c) => c / n)),
            ),
            ks: Math.max(gridKs(xHist, n, 1), gridKs(zHist, n, 0)),
            scoreZ: Math.abs(sumScore / n - SCORE.mean) / (SCORE.sd / Math.sqrt(n)),
            accuracy: correct / n,
            prevalence: positives / n,
          });
          checkpoint += 1;
        }
      }
    }
    runs.push(bySize);
  }
  return runs;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Evaluate one detector rule over the stored streams. */
export function evaluateDetector(runs, sizeIndex, alertAt, extraDelay = 0) {
  let falseAlarms = 0;
  let detections = 0;
  const delays = [];
  for (const run of runs) {
    const series = run[sizeIndex];
    if (series.slice(0, PRE_WINDOWS).some((row, i) => alertAt(row, i, series))) falseAlarms += 1;
    const hit = series.slice(PRE_WINDOWS).findIndex((row, i) => alertAt(row, PRE_WINDOWS + i, series));
    if (hit >= 0) {
      detections += 1;
      delays.push(hit + 1 + extraDelay);
    }
  }
  return {
    falseAlarmRate: falseAlarms / runs.length,
    detectionRate: detections / runs.length,
    medianDelay: median(delays),
  };
}

export function buildDetectorLab(config) {
  const runs = simulateDetectorStreams(config);
  const sizeIndex = config.windowIndex;
  const windowSize = WINDOW_SIZES[sizeIndex];
  const h = config.sigmaThreshold;
  const ksThreshold = (1.63 / Math.sqrt(windowSize)) * (h / 3);
  const cusumThreshold = (5 / 3) * h;

  const performanceAlert = (row, i, series) => {
    const matureIndex = i - config.labelDelay;
    if (matureIndex < 0) return false;
    if (matureIndex < 2) return false;
    const baseline = series.slice(0, PRE_WINDOWS).reduce((s, r) => s + r.accuracy, 0) / PRE_WINDOWS;
    const rolling = (series[matureIndex].accuracy + series[matureIndex - 1].accuracy + series[matureIndex - 2].accuracy) / 3;
    return baseline - rolling >= ACCURACY_DROP_ALERT;
  };

  const detectors = [
    { id: 'mean', label: 'Window mean |z|', rule: `> ${h.toFixed(2)}σ`, ...evaluateDetector(runs, sizeIndex, (row) => row.meanZ > h) },
    { id: 'ewma', label: 'EWMA (λ=0.3)', rule: `> ${h.toFixed(2)}σ`, ...evaluateDetector(runs, sizeIndex, (row) => row.ewmaZ > h) },
    { id: 'cusum', label: 'CUSUM (k=0.5)', rule: `> ${cusumThreshold.toFixed(2)}`, ...evaluateDetector(runs, sizeIndex, (row) => row.cusum > cusumThreshold) },
    { id: 'psi', label: 'PSI (5 bins, max feature)', rule: `> ${config.psiThreshold.toFixed(2)}`, ...evaluateDetector(runs, sizeIndex, (row) => row.psi > config.psiThreshold) },
    { id: 'ks', label: 'KS (grid, max feature)', rule: `> ${ksThreshold.toFixed(3)}`, ...evaluateDetector(runs, sizeIndex, (row) => row.ks > ksThreshold) },
    { id: 'score', label: 'Prediction-score mean |z|', rule: `> ${h.toFixed(2)}σ`, ...evaluateDetector(runs, sizeIndex, (row) => row.scoreZ > h) },
    {
      id: 'performance',
      label: `Delayed accuracy drop, 3-window rolling (labels +${config.labelDelay})`,
      rule: `≥ ${(ACCURACY_DROP_ALERT * 100).toFixed(0)} pts`,
      ...evaluateDetector(runs, sizeIndex, performanceAlert),
    },
  ];

  const sigmaSweep = [2, 2.5, 3, 3.5, 4].map((threshold) => ({
    threshold,
    ewma: evaluateDetector(runs, sizeIndex, (row) => row.ewmaZ > threshold),
    cusum: evaluateDetector(runs, sizeIndex, (row) => row.cusum > (5 / 3) * threshold),
  }));
  const psiSweep = [0.05, 0.1, 0.2, 0.3].map((threshold) => ({
    threshold,
    psi: evaluateDetector(runs, sizeIndex, (row) => row.psi > threshold),
  }));
  const windowSweep = WINDOW_SIZES.map((size, idx) => ({
    size,
    ewma: evaluateDetector(runs, idx, (row) => row.ewmaZ > h),
    psi: evaluateDetector(runs, idx, (row) => row.psi > config.psiThreshold),
    expectedNullPsi: expectedNullPsi(5, size),
    expectedNullPsiEstimatedRef: expectedNullPsi(5, size, size),
  }));

  const pooled = (slice) => {
    let acc = 0;
    let prev = 0;
    let psi = 0;
    let count = 0;
    for (const run of runs) {
      for (const row of slice(run[sizeIndex])) {
        acc += row.accuracy;
        prev += row.prevalence;
        psi += row.psi;
        count += 1;
      }
    }
    return { accuracy: acc / count, prevalence: prev / count, meanPsi: psi / count };
  };

  return {
    runs: RUNS,
    windowSize,
    ksThreshold,
    detectors,
    sigmaSweep,
    psiSweep,
    windowSweep,
    before: pooled((s) => s.slice(0, PRE_WINDOWS)),
    after: pooled((s) => s.slice(PRE_WINDOWS)),
    analytic: {
      ...(() => {
        const covariate = config.driftType === 'irrelevant-covariate' || config.driftType === 'relevant-covariate';
        const edges = [-Infinity, -0.84, -0.25, 0.25, 0.84, Infinity];
        const shifted = edges.slice(1).map((edge, i) => {
          const cdf = (v) => (v === Infinity ? 1 : v === -Infinity ? 0 : normalCdf(v - config.shift));
          return cdf(edge) - cdf(edges[i]);
        });
        const reference = [0.2, 0.2, 0.2, 0.2, 0.2];
        return covariate
          ? { psi: psiFromProportions(reference, shifted), js: jsDivergence(reference, shifted) }
          : { psi: 0, js: 0 };
      })(),
      ks: ksNormalShift(config.driftType === 'concept' || config.driftType === 'none' ? 0 : config.shift),
      wasserstein: wassersteinNormalShift(config.driftType === 'concept' || config.driftType === 'none' ? 0 : config.shift),
      expectedNullPsi: expectedNullPsi(5, windowSize),
      expectedNullPsiEstimatedRef: expectedNullPsi(5, windowSize, windowSize),
      familywise: familywiseFalseAlarm(0.01, 20 * 24),
    },
    simpson: sliceSimpsonExample(),
  };
}
