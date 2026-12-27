import {
  CONFIDENCE_Z,
  SIGNIFICANCE_ALPHA,
} from './abTestingConstants.js';

const UINT32_RANGE = 4294967296;
const MIN_RANDOM = 1e-12;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalCdf(x) {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

export function twoSidedPValue(z) {
  return Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
}

export function sampleRatioMismatch({ total, plannedTreatmentShare, observedTreatment }) {
  if (!Number.isInteger(total) || total < 2) throw new RangeError('total must be an integer >= 2');
  if (!Number.isFinite(plannedTreatmentShare) || plannedTreatmentShare <= 0 || plannedTreatmentShare >= 1) {
    throw new RangeError('plannedTreatmentShare must be in (0, 1)');
  }
  if (!Number.isInteger(observedTreatment) || observedTreatment < 0 || observedTreatment > total) {
    throw new RangeError('observedTreatment must be an integer between 0 and total');
  }

  const expectedTreatment = total * plannedTreatmentShare;
  const expectedControl = total - expectedTreatment;
  const observedControl = total - observedTreatment;
  const standardDeviation = Math.sqrt(total * plannedTreatmentShare * (1 - plannedTreatmentShare));
  const z = standardDeviation === 0 ? 0 : (observedTreatment - expectedTreatment) / standardDeviation;
  const pValue = twoSidedPValue(z);

  return {
    expectedTreatment,
    expectedControl,
    observedTreatment,
    observedControl,
    observedTreatmentShare: observedTreatment / total,
    z,
    pValue,
    flagged: pValue < 0.001,
  };
}

export function planningMetrics({
  baselinePct,
  liftPct,
  sampleSize,
  treatmentShare,
  mdePct,
  guardrailImpactPct,
  guardrailThresholdPct,
}) {
  const treatmentN = Math.round(sampleSize * (treatmentShare / 100));
  const controlN = sampleSize - treatmentN;
  const controlRate = baselinePct / 100;
  const treatmentRate = clamp(controlRate * (1 + liftPct / 100), 0.001, 0.999);
  const diff = treatmentRate - controlRate;
  const pooled = (controlRate * controlN + treatmentRate * treatmentN) / sampleSize;
  const se = Math.sqrt(
    pooled * (1 - pooled) * ((1 / Math.max(1, controlN)) + (1 / Math.max(1, treatmentN))),
  );
  const z = se === 0 ? 0 : diff / se;
  const pValue = twoSidedPValue(z);
  const ciLow = diff - CONFIDENCE_Z * se;
  const ciHigh = diff + CONFIDENCE_Z * se;
  const relativeLift = controlRate === 0 ? 0 : diff / controlRate;
  const practical = Math.abs(relativeLift) * 100 >= mdePct;
  const significant = pValue < SIGNIFICANCE_ALPHA;
  const guardrailPass = guardrailImpactPct >= guardrailThresholdPct;
  const allocationRisk = Math.min(treatmentN, controlN) / Math.max(treatmentN, controlN) < 0.35;

  return {
    treatmentN,
    controlN,
    controlRate,
    treatmentRate,
    diff,
    se,
    z,
    pValue,
    ciLow,
    ciHigh,
    relativeLift,
    practical,
    significant,
    guardrailPass,
    allocationRisk,
    decisionReady: significant && practical && guardrailPass && !allocationRisk,
  };
}

export function simulateOptionalStopping({
  looks,
  simulations,
  seed,
  alpha = SIGNIFICANCE_ALPHA,
}) {
  if (!Number.isInteger(looks) || looks < 2) {
    throw new RangeError('Optional-stopping simulation requires at least two looks.');
  }
  if (!Number.isInteger(simulations) || simulations < 100) {
    throw new RangeError('Optional-stopping simulation requires at least 100 experiments.');
  }
  if (!(alpha > 0 && alpha < 1)) {
    throw new RangeError('Alpha must be between zero and one.');
  }

  const random = seededRandom(seed);
  const standardNormal = normalSampler(random);
  const firstCrossings = Array.from({ length: looks }, () => 0);
  let fixedHorizonFalsePositives = 0;
  let naivePeekingFalsePositives = 0;
  let adjustedMonitoringFalsePositives = 0;
  let examplePath = null;

  for (let simulation = 0; simulation < simulations; simulation += 1) {
    let cumulativeEvidence = 0;
    let firstCrossing = -1;
    let adjustedCrossing = false;
    const path = [];

    for (let look = 1; look <= looks; look += 1) {
      cumulativeEvidence += standardNormal();
      const z = cumulativeEvidence / Math.sqrt(look);
      const pValue = twoSidedPValue(z);
      path.push({ look, z, pValue });

      if (firstCrossing < 0 && pValue < alpha) {
        firstCrossing = look - 1;
      }
      if (pValue < alpha / looks) {
        adjustedCrossing = true;
      }
    }

    const finalSignificant = path.at(-1).pValue < alpha;
    if (finalSignificant) fixedHorizonFalsePositives += 1;
    if (firstCrossing >= 0) {
      naivePeekingFalsePositives += 1;
      firstCrossings[firstCrossing] += 1;
    }
    if (adjustedCrossing) adjustedMonitoringFalsePositives += 1;

    if (!examplePath && firstCrossing >= 0 && !finalSignificant) {
      examplePath = path;
    }
  }

  let cumulativeCrossings = 0;
  const falsePositiveByLook = firstCrossings.map((count, index) => {
    cumulativeCrossings += count;
    return {
      look: index + 1,
      rate: cumulativeCrossings / simulations,
    };
  });

  const fixedHorizonRate = fixedHorizonFalsePositives / simulations;
  const naivePeekingRate = naivePeekingFalsePositives / simulations;
  const adjustedMonitoringRate = adjustedMonitoringFalsePositives / simulations;

  return {
    looks,
    simulations,
    alpha,
    fixedHorizonRate,
    naivePeekingRate,
    adjustedMonitoringRate,
    inflationMultiple: fixedHorizonRate === 0 ? 0 : naivePeekingRate / fixedHorizonRate,
    falsePositiveByLook,
    examplePath: examplePath ?? [],
  };
}

function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return sign * y;
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / UINT32_RANGE;
  };
}

function normalSampler(random) {
  let spare = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }

    const u1 = Math.max(MIN_RANDOM, random());
    const u2 = random();
    const radius = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    spare = radius * Math.sin(angle);
    return radius * Math.cos(angle);
  };
}

// --- Experiment audit plate: exact quantities the planning calculator omits ---

// Interference (SUTVA failure): every user's outcome also moves with the
// treated share, e.g. marketplace congestion or network benefit. The
// experiment contrast then estimates the direct effect only, while full
// rollout also collects the spillover term.
export function interference({ base = 10, direct = 2, spill, treatedShare = 0.5 }) {
  if (!Number.isFinite(spill)) throw new RangeError('spill must be finite');
  if (!(treatedShare > 0 && treatedShare < 1)) throw new RangeError('treatedShare must be in (0, 1)');
  const control = base + spill * treatedShare;
  const treatment = base + direct + spill * treatedShare;
  const difference = treatment - control;
  const rolloutEffect = direct + spill;
  return { control, treatment, difference, rolloutEffect, bias: difference - rolloutEffect };
}

// Novelty / primacy: a transient term decaying with time constant tauDays on
// top of the steady effect. Positive amplitude is novelty, negative is
// primacy (change aversion). Averages are exact integrals over the window.
export function transientEffect({ steady = 1, amplitude, tauDays = 3, days }) {
  if (!Number.isFinite(amplitude)) throw new RangeError('amplitude must be finite');
  if (!(tauDays > 0) || !(days > 0)) throw new RangeError('tauDays and days must be positive');
  const transientAverage = amplitude * (tauDays / days) * (1 - Math.exp(-days / tauDays));
  return { steady, transientAverage, averageEffect: steady + transientAverage };
}

// Ratio metric R = sum(Y) / sum(X) over users (clicks per session, revenue
// per visitor). The delta method prices the denominator's randomness and
// its correlation with the numerator through the residual Y - R*X; the
// naive standard error treats the denominator as fixed.
export function ratioMetricDelta({ users = 10000, meanX = 4, sdX = 3, meanY = 0.4, sdY = 0.8, correlation }) {
  if (!(users > 0) || !(meanX > 0) || !(sdX >= 0) || !(sdY >= 0)) throw new RangeError('invalid ratio inputs');
  if (!(correlation >= -1 && correlation <= 1)) throw new RangeError('correlation must be in [-1, 1]');
  const ratio = meanY / meanX;
  const residualVariance = sdY ** 2 + ratio ** 2 * sdX ** 2 - 2 * ratio * correlation * sdX * sdY;
  const deltaSe = Math.sqrt(Math.max(0, residualVariance) / (users * meanX ** 2));
  const naiveSe = sdY / (Math.sqrt(users) * meanX);
  return { ratio, residualVariance, deltaSe, naiveSe, seRatio: naiveSe === 0 ? 0 : deltaSe / naiveSe };
}

// Segment fishing: scanning m null segments at 5% each, plus the classic
// non-interaction — one segment significant, the other not, yet their
// difference nowhere near significant.
export function segmentFishing({ segments, alpha = SIGNIFICANCE_ALPHA }) {
  if (!Number.isInteger(segments) || segments < 1) throw new RangeError('segments must be a positive integer');
  const effectA = 2.0;
  const effectB = 0.5;
  const seEach = 1.0;
  const interactionZ = (effectA - effectB) / Math.sqrt(2 * seEach ** 2);
  return {
    familyWiseError: 1 - (1 - alpha) ** segments,
    expectedFalsePositives: segments * alpha,
    effectA,
    effectB,
    pA: twoSidedPValue(effectA / seEach),
    pB: twoSidedPValue(effectB / seEach),
    interactionZ,
    interactionP: twoSidedPValue(interactionZ),
  };
}

// CUPED variance factor for a pre-treatment covariate correlated rho with
// the outcome (the cuped-variance-reduction lesson owns the full method).
export function cupedVariance({ correlation }) {
  if (!(correlation >= -1 && correlation <= 1)) throw new RangeError('correlation must be in [-1, 1]');
  const varianceFactor = 1 - correlation ** 2;
  return {
    varianceFactor,
    seFactor: Math.sqrt(varianceFactor),
    sampleEquivalent: varianceFactor === 0 ? Infinity : 1 / varianceFactor,
  };
}
