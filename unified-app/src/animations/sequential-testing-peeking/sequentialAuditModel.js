// Audit additions: alpha spending, always-valid inference, stopping bias
// and the max-N price of a boundary. Exact formulas where they exist
// (Lan–DeMets spending, mixture e-values / confidence sequences), seeded
// simulation only for the stopping-bias conditional means.
import { buildBoundaryProfile, inverseNormalCdf } from './sequentialTestingModel.js';

function erf(value) {
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value);
  const t = 1 / (1 + 0.3275911 * x);
  const polynomial = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - polynomial * Math.exp(-x * x));
}

export const normalCdf = (value) => 0.5 * (1 + erf(value / Math.SQRT2));

// Lan–DeMets alpha-spending functions: cumulative alpha spent by
// information fraction t. O'Brien–Fleming spending hoards alpha early;
// Pocock spending spends almost evenly. Both spend exactly alpha at t=1.
export function alphaSpent(t, alpha = 0.05, design = 'obrien-fleming') {
  if (t <= 0) return 0;
  if (design === 'pocock') return alpha * Math.log(1 + (Math.E - 1) * t);
  const z = inverseNormalCdf(1 - alpha / 2);
  return 2 - 2 * normalCdf(z / Math.sqrt(t));
}

export function spendingByLook(looks, alpha = 0.05, design = 'obrien-fleming') {
  return Array.from({ length: looks }, (_, i) => {
    const t = (i + 1) / looks;
    const previous = i === 0 ? 0 : alphaSpent(i / looks, alpha, design);
    return { look: i + 1, information: t, cumulative: alphaSpent(t, alpha, design), increment: alphaSpent(t, alpha, design) - previous };
  });
}

// Mixture e-value for a normal mean with unit variance: S_n is the sum of
// n observations, rho = 1/tau^2 the prior precision. Under the null the
// e-process is a nonnegative martingale starting at 1, so by Ville's
// inequality P(e ever reaches 1/alpha) <= alpha at ANY stopping time —
// that is what "always-valid" buys, and the price is wider intervals.
export function eValue(sum, n, rho = 100) {
  return Math.sqrt(rho / (n + rho)) * Math.exp((sum * sum) / (2 * (n + rho)));
}

export function alwaysValidP(sum, n, rho = 100) {
  return Math.min(1, 1 / eValue(sum, n, rho));
}

// Robbins mixture confidence sequence half-width for the mean, versus the
// fixed-horizon interval that is only valid at one prespecified n.
export function confidenceSequenceHalfWidth(n, alpha = 0.05, rho = 100) {
  return Math.sqrt(2 * (n + rho) * Math.log(Math.sqrt((n + rho) / rho) / alpha)) / n;
}

export function fixedHalfWidth(n, alpha = 0.05) {
  return inverseNormalCdf(1 - alpha / 2) / Math.sqrt(n);
}

// Max-N inflation: to keep the same power at the final look, sample size
// scales with the square of the final boundary over the fixed boundary.
export function maxNInflation(scenario) {
  const boundary = buildBoundaryProfile(scenario);
  return {
    finalBoundary: boundary.final,
    firstBoundary: boundary.first,
    inflation: (boundary.final / boundary.naive) ** 2,
  };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// Stopping bias: conditional on stopping early for significance, the
// observed effect overstates the truth (winner's curse). Seeded paths,
// two arms, unit variance, same look schedule as the lesson lab.
export function stoppingBias({ looks = 8, maxPerArm = 1200, effect = 0.16, runs = 4000, seed = 424242 } = {}) {
  const random = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(random(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  };
  const boundary = buildBoundaryProfile({ looks, maxPerArm, alpha: 0.05, designId: 'obrien-fleming', effect });
  let naiveStops = 0;
  let naiveEstimateSum = 0;
  let plannedStops = 0;
  let plannedEstimateSum = 0;
  let finalEstimateSum = 0;
  for (let run = 0; run < runs; run += 1) {
    let controlSum = 0;
    let treatmentSum = 0;
    let previousN = 0;
    let naiveEstimate = null;
    let plannedEstimate = null;
    for (let look = 1; look <= looks; look += 1) {
      const n = Math.max(2, Math.round((maxPerArm * look) / looks));
      const increment = n - previousN;
      controlSum += Math.sqrt(increment) * gauss();
      treatmentSum += effect * increment + Math.sqrt(increment) * gauss();
      const difference = treatmentSum / n - controlSum / n;
      const z = difference / Math.sqrt(2 / n);
      if (naiveEstimate === null && z >= boundary.naive) naiveEstimate = difference;
      if (plannedEstimate === null && z >= boundary.plannedByLook[look - 1]) plannedEstimate = difference;
      if (look === looks) finalEstimateSum += difference;
      previousN = n;
    }
    if (naiveEstimate !== null) { naiveStops += 1; naiveEstimateSum += naiveEstimate; }
    if (plannedEstimate !== null) { plannedStops += 1; plannedEstimateSum += plannedEstimate; }
  }
  return {
    effect,
    naiveStopRate: naiveStops / runs,
    naiveMeanEstimate: naiveStops ? naiveEstimateSum / naiveStops : null,
    plannedStopRate: plannedStops / runs,
    plannedMeanEstimate: plannedStops ? plannedEstimateSum / plannedStops : null,
    finalMeanEstimate: finalEstimateSum / runs,
  };
}

export function buildSequentialAudit({ looks = 5, alpha = 0.05, n = 200 } = {}) {
  const base = { looks, maxPerArm: 1200, alpha, effect: 0.16 };
  return {
    obfSpending: spendingByLook(looks, alpha, 'obrien-fleming'),
    pocockSpending: spendingByLook(looks, alpha, 'pocock'),
    pocockInflation: maxNInflation({ ...base, designId: 'pocock' }),
    obfInflation: maxNInflation({ ...base, designId: 'obrien-fleming' }),
    csHalfWidth: confidenceSequenceHalfWidth(n, alpha),
    fixedHalfWidth: fixedHalfWidth(n, alpha),
    bias: stoppingBias({}),
  };
}
