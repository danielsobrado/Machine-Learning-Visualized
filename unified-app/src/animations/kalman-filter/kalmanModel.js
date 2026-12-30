// Kalman filter on an exact linear-Gaussian tracking toy with known truth.
//
// State x = [position, velocity], dt = 1, F = [[1, 1], [0, 1]], H = [1, 0].
// Process noise is continuous white-noise acceleration with spectral density
// q, so Q = q * [[1/3, 1/2], [1/2, 1]]. Observations are position plus
// Gaussian noise of variance R. The filter and the Rauch-Tung-Striebel
// smoother are the exact recursions for this model; the truth is planted and
// seeded, so RMSE, interval coverage and innovation autocorrelation are
// measured against ground truth, not asserted.
//
// The experiments price the ways the filter can be wrong while looking
// right: assumed Q or R off by a factor (gain, coverage and innovation
// whiteness all move, in different directions), a gap with no observations
// (the estimate coasts and the stated band must grow), one outlier
// observation (pulled in by the gain, recovered from over several steps,
// optionally rejected by innovation gating), and the smoother, which beats
// the filter by using future observations the filter cannot have online.
//
// Disclosed simplifications: linear dynamics, Gaussian noises, known F and H,
// and known true q/R except in the misspecification experiments where the
// assumed values are deliberately wrong. Nonlinear or non-Gaussian tracking
// needs EKF/UKF/particle machinery this toy does not pretend to cover.

export const TRUE_Q = 0.05;
export const TRUE_R = 1;
export const TRACK_LENGTH = 60;
export const BURN_IN = 10;
export const GAP_START = 25;
export const OUTLIER_AT = 30;
export const PRIOR_MEAN = [0, 0];
export const PRIOR_COV = [[1, 0], [0, 0.25]];
export const TRUE_START = [0, 0.8];

export function createRandom(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0; let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Cholesky factor of Q = q * [[1/3, 1/2], [1/2, 1]] so simulated process
// noise has exactly the covariance the filter assumes when q is correct.
export function processNoiseFactor(q) {
  const a = Math.sqrt(q / 3);
  const b = (q / 2) / a;
  const c = Math.sqrt(Math.max(q - b * b, 0));
  return [[a, 0], [b, c]];
}

export function predict(mean, cov, q) {
  return {
    mean: [mean[0] + mean[1], mean[1]],
    cov: [
      [cov[0][0] + 2 * cov[0][1] + cov[1][1] + q / 3, cov[0][1] + cov[1][1] + q / 2],
      [cov[1][0] + cov[1][1] + q / 2, cov[1][1] + q],
    ],
  };
}

// One exact update. Returns the gain and the innovation so callers can
// measure whiteness and gating instead of trusting the estimate.
export function update(mean, cov, observation, r) {
  const innovationVariance = cov[0][0] + r;
  const innovation = observation - mean[0];
  const gain = [cov[0][0] / innovationVariance, cov[1][0] / innovationVariance];
  return {
    mean: [mean[0] + gain[0] * innovation, mean[1] + gain[1] * innovation],
    cov: [
      [(1 - gain[0]) * cov[0][0], (1 - gain[0]) * cov[0][1]],
      [cov[1][0] - gain[1] * cov[0][0], cov[1][1] - gain[1] * cov[0][1]],
    ],
    gain,
    innovation,
    innovationVariance,
    standardizedInnovation: innovation / Math.sqrt(innovationVariance),
  };
}

// Steady-state gain and posterior covariance from iterating the Riccati
// recursion to convergence. Only the ratio q/R sets the gain; scaling both
// scales the covariance and leaves every estimate unchanged.
export function steadyState(q, r, iterations = 2000) {
  let cov = PRIOR_COV.map((row) => [...row]);
  let gain = [0, 0];
  let converged = false;
  for (let i = 0; i < iterations; i += 1) {
    const predicted = predict([0, 0], cov, q).cov;
    const step = update([0, 0], predicted, 0, r);
    const delta = Math.abs(step.cov[0][0] - cov[0][0]) + Math.abs(step.cov[1][1] - cov[1][1]);
    cov = step.cov;
    gain = step.gain;
    if (delta < 1e-14) { converged = true; break; }
  }
  return { gain, cov, positionSd: Math.sqrt(cov[0][0]), converged };
}

// One seeded track: planted truth, observations (null where missing), exact
// filter, exact RTS smoother. gateSigma > 0 rejects observations whose
// standardized innovation exceeds it (after burn-in); rejections are
// reported, never silent.
export function simulateTrack({
  seed = 7,
  qTrue = TRUE_Q,
  rTrue = TRUE_R,
  qAssumed = TRUE_Q,
  rAssumed = TRUE_R,
  length = TRACK_LENGTH,
  gapStart = GAP_START,
  gapLength = 0,
  outlierAt = OUTLIER_AT,
  outlierSigma = 0,
  gateSigma = 0,
} = {}) {
  const random = createRandom(seed);
  const factor = processNoiseFactor(qTrue);
  const truth = [];
  const observations = [];
  let state = [...TRUE_START];
  for (let t = 0; t < length; t += 1) {
    if (t > 0) {
      const w0 = gaussian(random);
      const w1 = gaussian(random);
      state = [
        state[0] + state[1] + factor[0][0] * w0,
        state[1] + factor[1][0] * w0 + factor[1][1] * w1,
      ];
    }
    truth.push(state[0]);
    let y = state[0] + Math.sqrt(rTrue) * gaussian(random);
    if (outlierSigma !== 0 && t === outlierAt) y += outlierSigma * Math.sqrt(rTrue);
    observations.push(gapLength > 0 && t >= gapStart && t < gapStart + gapLength ? null : y);
  }

  let mean = [...PRIOR_MEAN];
  let cov = PRIOR_COV.map((row) => [...row]);
  const predictedMeans = [];
  const predictedCovs = [];
  const filteredMeans = [];
  const filteredCovs = [];
  const gains = [];
  const innovations = [];
  const rejected = [];
  for (let t = 0; t < length; t += 1) {
    if (t > 0) ({ mean, cov } = predict(mean, cov, qAssumed));
    predictedMeans.push([...mean]);
    predictedCovs.push(cov.map((row) => [...row]));
    let gain = null;
    if (observations[t] !== null) {
      const step = update(mean, cov, observations[t], rAssumed);
      if (gateSigma > 0 && t >= BURN_IN && Math.abs(step.standardizedInnovation) > gateSigma) {
        rejected.push(t);
      } else {
        mean = step.mean;
        cov = step.cov;
        gain = step.gain;
        innovations.push({ t, standardized: step.standardizedInnovation });
      }
    }
    gains.push(gain);
    filteredMeans.push([...mean]);
    filteredCovs.push(cov.map((row) => [...row]));
  }

  // Rauch-Tung-Striebel smoother: backward pass using every observation,
  // including ones after t. That is its whole advantage and its price.
  const smoothedMeans = new Array(length);
  const smoothedCovs = new Array(length);
  smoothedMeans[length - 1] = filteredMeans[length - 1];
  smoothedCovs[length - 1] = filteredCovs[length - 1];
  for (let t = length - 2; t >= 0; t -= 1) {
    const a = filteredCovs[t];
    const b = predictedCovs[t + 1];
    const det = b[0][0] * b[1][1] - b[0][1] * b[1][0];
    const inv = [[b[1][1] / det, -b[0][1] / det], [-b[1][0] / det, b[0][0] / det]];
    // G = P_f F^T P_pred^-1 with F = [[1, 1], [0, 1]].
    const aft = [[a[0][0] + a[0][1], a[0][1]], [a[1][0] + a[1][1], a[1][1]]];
    const g = [
      [aft[0][0] * inv[0][0] + aft[0][1] * inv[1][0], aft[0][0] * inv[0][1] + aft[0][1] * inv[1][1]],
      [aft[1][0] * inv[0][0] + aft[1][1] * inv[1][0], aft[1][0] * inv[0][1] + aft[1][1] * inv[1][1]],
    ];
    const dMean = [
      smoothedMeans[t + 1][0] - predictedMeans[t + 1][0],
      smoothedMeans[t + 1][1] - predictedMeans[t + 1][1],
    ];
    smoothedMeans[t] = [
      filteredMeans[t][0] + g[0][0] * dMean[0] + g[0][1] * dMean[1],
      filteredMeans[t][1] + g[1][0] * dMean[0] + g[1][1] * dMean[1],
    ];
    const dCov = [
      [smoothedCovs[t + 1][0][0] - b[0][0], smoothedCovs[t + 1][0][1] - b[0][1]],
      [smoothedCovs[t + 1][1][0] - b[1][0], smoothedCovs[t + 1][1][1] - b[1][1]],
    ];
    const gd = [
      [g[0][0] * dCov[0][0] + g[0][1] * dCov[1][0], g[0][0] * dCov[0][1] + g[0][1] * dCov[1][1]],
      [g[1][0] * dCov[0][0] + g[1][1] * dCov[1][0], g[1][0] * dCov[0][1] + g[1][1] * dCov[1][1]],
    ];
    smoothedCovs[t] = [
      [a[0][0] + gd[0][0] * g[0][0] + gd[0][1] * g[0][1], a[0][1] + gd[0][0] * g[1][0] + gd[0][1] * g[1][1]],
      [a[1][0] + gd[1][0] * g[0][0] + gd[1][1] * g[0][1], a[1][1] + gd[1][0] * g[1][0] + gd[1][1] * g[1][1]],
    ];
  }

  return {
    truth,
    observations,
    filtered: filteredMeans.map((m) => m[0]),
    filteredVelocity: filteredMeans.map((m) => m[1]),
    filteredSd: filteredCovs.map((c) => Math.sqrt(Math.max(c[0][0], 0))),
    smoothed: smoothedMeans.map((m) => m[0]),
    smoothedSd: smoothedCovs.map((c) => Math.sqrt(Math.max(c[0][0], 0))),
    gains,
    innovations,
    rejected,
  };
}

const rmse = (sumSquares, n) => Math.sqrt(sumSquares / n);

// Monte Carlo over seeded tracks, scored after burn-in against planted
// truth. Innovation autocorrelation is lag-1, pooled within tracks: a
// correctly specified filter leaves white innovations, so a clear sign is
// a diagnosis, not noise.
export function evaluate({
  reps = 300,
  seed = 7,
  qAssumed = TRUE_Q,
  rAssumed = TRUE_R,
  gapLength = 0,
  outlierSigma = 0,
  gateSigma = 0,
} = {}) {
  let seFilter = 0; let seSmoother = 0; let seObs = 0; let n = 0; let nObs = 0;
  let coverFilter = 0; let coverSmoother = 0;
  let gapSe = 0; let gapN = 0; let gapCover = 0; let gapSdSum = 0;
  let gapSmootherSe = 0;
  let innovNum = 0; let innovDen = 0; let innovCount = 0;
  let rejectedTotal = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const track = simulateTrack({
      seed: seed * 100003 + rep,
      qAssumed, rAssumed, gapLength, outlierSigma, gateSigma,
    });
    rejectedTotal += track.rejected.length;
    for (let t = BURN_IN; t < TRACK_LENGTH; t += 1) {
      seFilter += (track.filtered[t] - track.truth[t]) ** 2;
      seSmoother += (track.smoothed[t] - track.truth[t]) ** 2;
      if (track.observations[t] !== null) {
        seObs += (track.observations[t] - track.truth[t]) ** 2;
        nObs += 1;
      }
      if (Math.abs(track.filtered[t] - track.truth[t]) <= 1.96 * track.filteredSd[t]) coverFilter += 1;
      if (Math.abs(track.smoothed[t] - track.truth[t]) <= 1.96 * track.smoothedSd[t]) coverSmoother += 1;
      n += 1;
      if (gapLength > 0 && t >= GAP_START && t < GAP_START + gapLength) {
        gapSe += (track.filtered[t] - track.truth[t]) ** 2;
        gapSmootherSe += (track.smoothed[t] - track.truth[t]) ** 2;
        if (Math.abs(track.filtered[t] - track.truth[t]) <= 1.96 * track.filteredSd[t]) gapCover += 1;
        gapSdSum += track.filteredSd[t];
        gapN += 1;
      }
    }
    const std = track.innovations.filter((i) => i.t >= BURN_IN).map((i) => i.standardized);
    const mu = std.reduce((s, v) => s + v, 0) / std.length;
    for (let i = 1; i < std.length; i += 1) innovNum += (std[i] - mu) * (std[i - 1] - mu);
    for (const v of std) innovDen += (v - mu) ** 2;
    innovCount += std.length;
  }
  return {
    reps,
    rmseFilter: rmse(seFilter, n),
    rmseSmoother: rmse(seSmoother, n),
    rmseObs: rmse(seObs, nObs),
    coverageFilter: coverFilter / n,
    coverageSmoother: coverSmoother / n,
    innovationAutocorr: innovNum / innovDen,
    innovationCount: innovCount,
    rejectedPerTrack: rejectedTotal / reps,
    gap: gapN > 0 ? {
      rmseFilter: rmse(gapSe, gapN),
      rmseSmoother: rmse(gapSmootherSe, gapN),
      coverageFilter: gapCover / gapN,
      meanStatedSd: gapSdSum / gapN,
    } : null,
  };
}

// Paired outlier experiment: same seeds with and without one bad
// observation, so the pull and the recovery are differences, not luck.
// Recovery is steps until the paired estimate difference falls below a
// tenth of its peak.
export function outlierExperiment({ reps = 300, seed = 7, outlierSigma = 6, gateSigma = 3 } = {}) {
  let pullSum = 0; let gatedPullSum = 0; let recoverySum = 0; let gatedRejected = 0;
  let lockouts = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const s = seed * 100003 + rep;
    const clean = simulateTrack({ seed: s });
    const hit = simulateTrack({ seed: s, outlierSigma });
    const gated = simulateTrack({ seed: s, outlierSigma, gateSigma });
    const pull = Math.abs(hit.filtered[OUTLIER_AT] - clean.filtered[OUTLIER_AT]);
    pullSum += pull;
    gatedPullSum += Math.abs(gated.filtered[OUTLIER_AT] - clean.filtered[OUTLIER_AT]);
    gatedRejected += gated.rejected.includes(OUTLIER_AT) ? 1 : 0;
    // Gate lockout: the outlier slips through, corrupts velocity, and the
    // gate then rejects the truthful observations that would repair it.
    if (gated.rejected.filter((t) => t > OUTLIER_AT).length >= 5) lockouts += 1;
    let recovery = TRACK_LENGTH - OUTLIER_AT;
    for (let t = OUTLIER_AT + 1; t < TRACK_LENGTH; t += 1) {
      if (Math.abs(hit.filtered[t] - clean.filtered[t]) < 0.1 * pull) { recovery = t - OUTLIER_AT; break; }
    }
    recoverySum += recovery;
  }
  const ungated = evaluate({ reps, seed, outlierSigma });
  const gatedEval = evaluate({ reps, seed, outlierSigma, gateSigma });
  const wideGateEval = evaluate({ reps, seed, outlierSigma, gateSigma: 4 });
  return {
    outlierSigma,
    gateSigma,
    meanPull: pullSum / reps,
    meanGatedPull: gatedPullSum / reps,
    meanRecoverySteps: recoverySum / reps,
    gatedRejectionRate: gatedRejected / reps,
    rmseUngated: ungated.rmseFilter,
    rmseGated: gatedEval.rmseFilter,
    rmseWideGate: wideGateEval.rmseFilter,
    lockoutRate: lockouts / reps,
    rejectedPerTrack: gatedEval.rejectedPerTrack,
  };
}

// Misspecification priced three ways. The both-scaled row is the identity
// worth remembering: same steady gain and (after the prior transient) the
// same estimates and RMSE, with a band scaled by the square root of the
// factor and coverage destroyed.
export function misspecificationSweep({ reps = 200, seed = 7 } = {}) {
  const ratios = [0.01, 0.1, 1, 10, 100];
  const qSweep = ratios.map((ratio) => ({
    ratio,
    ...evaluate({ reps, seed, qAssumed: TRUE_Q * ratio }),
  }));
  const rSweep = ratios.map((ratio) => ({
    ratio,
    ...evaluate({ reps, seed, rAssumed: TRUE_R * ratio }),
  }));
  const bothScaled = [0.1, 10].map((ratio) => ({
    ratio,
    ...evaluate({ reps, seed, qAssumed: TRUE_Q * ratio, rAssumed: TRUE_R * ratio }),
  }));
  return { qSweep, rSweep, bothScaled };
}

export function buildKalmanLab({
  qRatioExp = -1,
  rRatioExp = 0,
  gapLength = 8,
  outlierSigma = 6,
  seed = 7,
} = {}) {
  const qAssumed = TRUE_Q * 10 ** qRatioExp;
  const rAssumed = TRUE_R * 10 ** rRatioExp;
  const track = simulateTrack({ seed, qAssumed, rAssumed, gapLength, outlierSigma });
  const current = evaluate({ reps: 300, seed, qAssumed, rAssumed });
  const optimal = evaluate({ reps: 300, seed });
  const gap = evaluate({ reps: 300, seed, gapLength });
  const outlier = outlierExperiment({ reps: 300, seed, outlierSigma });
  const sweep = misspecificationSweep({ reps: 200, seed });
  return {
    qAssumed,
    rAssumed,
    track,
    current,
    optimal,
    gap,
    outlier,
    sweep,
    steadyAssumed: steadyState(qAssumed, rAssumed),
    steadyOptimal: steadyState(TRUE_Q, TRUE_R),
  };
}
