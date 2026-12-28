import { binomialPmf, normalCdf, normalPdf, poissonPmf } from './distributionModel.js';

// Exact audit quantities: total-variation distance is a finite sum over the
// support, tails are exact PMF sums, and the Pareto / mixture /
// parameterization numbers are closed forms. No simulation anywhere.

function binomialTail(n, p, threshold) {
  let total = 0;
  for (let k = threshold; k <= n; k += 1) total += binomialPmf(k, n, p);
  return total;
}

function poissonTail(rate, threshold) {
  // Sum the complement when the tail is the larger side is unnecessary here:
  // thresholds sit in the upper tail, and terms decay superexponentially.
  let total = 0;
  for (let k = threshold; k < threshold + 10000; k += 1) {
    const term = poissonPmf(k, rate);
    total += term;
    if (term < 1e-18 && k > rate) break;
  }
  return total;
}

export function binomialPoissonTv(n, p) {
  const rate = n * p;
  let total = 0;
  const upper = Math.max(n, Math.ceil(rate + 12 * Math.sqrt(rate + 1)));
  for (let k = 0; k <= upper; k += 1) {
    total += Math.abs(binomialPmf(k, n, p) - poissonPmf(k, rate));
  }
  return total / 2;
}

export function paretoSummary(alpha, scale = 1) {
  if (!Number.isFinite(alpha) || alpha <= 0) throw new RangeError('alpha must be positive');
  return {
    alpha,
    mean: alpha > 1 ? (alpha * scale) / (alpha - 1) : Infinity,
    variance: alpha > 2 ? (alpha * scale ** 2) / ((alpha - 1) ** 2 * (alpha - 2)) : Infinity,
    median: scale * 2 ** (1 / alpha),
    tail10: 10 ** -alpha,
    tail100: 100 ** -alpha,
  };
}

export function buildDistributionAudit({ trials, probabilityPercent, paretoAlpha }) {
  const n = trials;
  const p = probabilityPercent / 100;
  const mean = n * p;
  const sd = Math.sqrt(n * p * (1 - p));
  const threshold = Math.max(1, Math.ceil(mean + 2.5 * sd));

  const exactTail = binomialTail(n, p, threshold);
  const poissonApproxTail = poissonTail(mean, threshold);
  const normalNoCorrection = 1 - normalCdf(threshold, mean, sd);
  const normalCorrected = 1 - normalCdf(threshold - 0.5, mean, sd);

  return {
    trials: n,
    probability: p,
    mean,
    threshold,
    tvDistance: binomialPoissonTv(n, p),
    // Barbour's bound: dTV(Bin(n,p), Poisson(np)) <= (1 - e^-np) * p.
    tvBound: (1 - Math.exp(-mean)) * p,
    exactTail,
    poissonTailRatio: exactTail > 0 ? poissonApproxTail / exactTail : Infinity,
    normalTailRatio: exactTail > 0 ? normalNoCorrection / exactTail : Infinity,
    normalCorrectedTailRatio: exactTail > 0 ? normalCorrected / exactTail : Infinity,
    // Mass the normal approximation puts on impossible negative counts.
    negativeMass: normalCdf(0, mean, sd),
    parameterization: {
      // Exponential: rate 2 (mean 1/2) read as scale 2 (mean 2).
      exponentialRateMean: 0.5,
      exponentialScaleMean: 2,
      exponentialRateTail: Math.exp(-2),
      exponentialScaleTail: Math.exp(-0.5),
      // Normal: N(0, 0.25) with 0.25 as variance (sd 0.5) vs as sd.
      normalVarianceTail: 2 * (1 - normalCdf(0.5, 0, 0.5)),
      normalSdTail: 2 * (1 - normalCdf(0.5, 0, 0.25)),
      normalVariancePeak: normalPdf(0, 0, 0.5),
      normalSdPeak: normalPdf(0, 0, 0.25),
    },
    pareto: paretoSummary(paretoAlpha),
    mixture: {
      // Equal mixture of N(-2, 1) and N(2, 1): marginal mean 0, but the
      // density at the mean sits in the valley between the modes.
      variance: 1 + 4,
      withinVariance: 1,
      densityAtMean: normalPdf(2, 0, 1),
      densityAtComponentMean: 0.5 * normalPdf(0, 0, 1) + 0.5 * normalPdf(4, 0, 1),
    },
  };
}
