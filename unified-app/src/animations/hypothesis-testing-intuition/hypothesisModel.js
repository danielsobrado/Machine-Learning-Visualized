const CURVE_POINTS = 121;
const Z_RANGE = 4;

function erf(value) {
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value);
  const t = 1 / (1 + 0.3275911 * x);
  const polynomial = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - polynomial * Math.exp(-x * x));
}

export function normalCdf(value) {
  return 0.5 * (1 + erf(value / Math.SQRT2));
}

export function inverseNormalCdf(probability) {
  if (!(probability > 0 && probability < 1)) throw new RangeError('probability must be between 0 and 1');
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  const high = 1 - low;
  if (probability < low) {
    const q = Math.sqrt(-2 * Math.log(probability));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (probability <= high) {
    const q = probability - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
      / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - probability));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
    / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

export function twoSidedPValue(zScore) {
  if (zScore === 0) return 1;
  return Math.min(1, 2 * (1 - normalCdf(Math.abs(zScore))));
}

export function powerForEffect({ effect, standardError, alpha }) {
  if (standardError <= 0) return 0;
  const criticalZ = inverseNormalCdf(1 - alpha / 200);
  const criticalEffect = criticalZ * standardError;
  return normalCdf((-criticalEffect - effect) / standardError)
    + 1 - normalCdf((criticalEffect - effect) / standardError);
}

function normalDensity(z, mean = 0) {
  const residual = z - mean;
  return Math.exp(-0.5 * residual * residual) / Math.sqrt(2 * Math.PI);
}

function buildDistributionCurve(meanZ = 0) {
  return Array.from({ length: CURVE_POINTS }, (_, index) => {
    const z = -Z_RANGE + (index / (CURVE_POINTS - 1)) * Z_RANGE * 2;
    return { z, density: normalDensity(z, meanZ) };
  });
}

export function buildHypothesisLab(scenario) {
  const standardError = scenario.noiseSd / Math.sqrt(scenario.sampleSize);
  const observedZ = scenario.observedEffect / standardError;
  const alpha = scenario.alpha / 100;
  const criticalZ = inverseNormalCdf(1 - alpha / 2);
  const pValue = twoSidedPValue(observedZ);
  const margin = criticalZ * standardError;
  const designZ = scenario.designEffect / standardError;
  const power = powerForEffect({ effect: scenario.designEffect, standardError, alpha: scenario.alpha });
  const confidenceInterval = [scenario.observedEffect - margin, scenario.observedEffect + margin];
  const statisticallySignificant = pValue < alpha;
  const practicallyMeaningful = Math.abs(scenario.observedEffect) >= scenario.meaningfulThreshold;

  return {
    metrics: {
      standardError,
      observedZ,
      pValue,
      alpha,
      criticalZ,
      criticalEffect: criticalZ * standardError,
      confidenceInterval,
      statisticallySignificant,
      practicallyMeaningful,
      designPower: power,
      falseNegativeRate: 1 - power,
      designZ,
    },
    nullCurve: buildDistributionCurve(0),
    designCurve: buildDistributionCurve(designZ),
  };
}

// --- Testing audit: multiplicity, peeking, winner's curse, uniform p ---

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextGaussian(random) {
  let u = 0;
  let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Under a true null with a continuous statistic, p is exactly Uniform(0, 1):
// P(p <= t) = t for every t. The seeded run only illustrates the identity.
export function nullPValueDistribution({ draws = 4000, seed = 42 } = {}) {
  const random = createRandom(seed);
  const deciles = Array(10).fill(0);
  let belowAlpha = 0;
  for (let i = 0; i < draws; i += 1) {
    const p = twoSidedPValue(nextGaussian(random));
    deciles[Math.min(9, Math.floor(p * 10))] += 1;
    if (p < 0.05) belowAlpha += 1;
  }
  return {
    draws,
    decileShares: deciles.map((count) => count / draws),
    shareBelowAlpha: belowAlpha / draws,
    exactShareBelowAlpha: 0.05,
  };
}

// m independent true-null tests, each at level alpha.
export function multipleComparisons({ tests, alpha = 0.05 }) {
  if (!Number.isInteger(tests) || tests < 1) throw new RangeError('tests must be a positive integer');
  return {
    tests,
    familyWiseError: 1 - (1 - alpha) ** tests,
    expectedFalsePositives: tests * alpha,
    bonferroniAlpha: alpha / tests,
    sidakAlpha: 1 - (1 - alpha) ** (1 / tests),
  };
}

// Peeking: test the accumulating z at `looks` equally spaced information
// fractions and stop at the first |z| > critical. Seeded Brownian increments
// under a true null; the sequential-testing lesson owns the corrected
// boundaries, this only prices the naive habit.
export function optionalStopping({ looks, alpha = 0.05, reps = 20000, seed = 7 }) {
  if (!Number.isInteger(looks) || looks < 1) throw new RangeError('looks must be a positive integer');
  const criticalZ = inverseNormalCdf(1 - alpha / 2);
  const random = createRandom(seed);
  let everSignificant = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    let brownian = 0;
    let hit = false;
    for (let look = 1; look <= looks; look += 1) {
      brownian += nextGaussian(random) / Math.sqrt(looks);
      const z = brownian / Math.sqrt(look / looks);
      if (Math.abs(z) > criticalZ) hit = true;
    }
    if (hit) everSignificant += 1;
  }
  return { looks, reps, everSignificantShare: everSignificant / reps, nominalAlpha: alpha };
}

// Winner's curse (type M): conditional on significance, how large does the
// estimate look versus the true effect, both in standard-error units?
// Exact truncated-normal moments for X ~ N(d, 1), significant when |X| > c.
export function winnersCurse({ trueEffectSe, alpha = 0.05 }) {
  if (!(trueEffectSe > 0)) throw new RangeError('trueEffectSe must be positive');
  const criticalZ = inverseNormalCdf(1 - alpha / 2);
  const d = trueEffectSe;
  const power = normalCdf(-criticalZ - d) + 1 - normalCdf(criticalZ - d);
  const expectedAbsGivenSignificant = (
    d * (1 - normalCdf(criticalZ - d)) + normalDensity(criticalZ - d)
    - (d * normalCdf(-criticalZ - d) - normalDensity(-criticalZ - d))
  ) / power;
  return {
    trueEffectSe: d,
    power,
    expectedAbsGivenSignificant,
    exaggeration: expectedAbsGivenSignificant / d,
    signErrorShare: normalCdf(-criticalZ - d) / power,
  };
}

// Prospective sample size for a one-sample normal test, and its scaling:
// halving the effect worth detecting quadruples the required n.
export function requiredSampleSize({ effect, noiseSd, alpha = 0.05, power = 0.8 }) {
  if (!(effect > 0) || !(noiseSd > 0)) throw new RangeError('effect and noiseSd must be positive');
  const zSum = inverseNormalCdf(1 - alpha / 2) + inverseNormalCdf(power);
  return Math.ceil(((zSum * noiseSd) / effect) ** 2);
}
