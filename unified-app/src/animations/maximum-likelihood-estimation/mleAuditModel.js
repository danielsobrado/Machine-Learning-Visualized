// Exact finite-sample facts about MLE. No simulation: every number is a
// closed form (chi-square / beta moments, truncated exponentials, normal CDF).

function logGamma(x) {
  // Lanczos approximation, g = 7.
  const coefficients = [
    0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.507343278686905,
    -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let sum = coefficients[0];
  for (let i = 1; i < coefficients.length; i += 1) sum += coefficients[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

function normalCdf(z) {
  // Via erfc (Numerical Recipes erfcc, fractional error below 1.2e-7),
  // accurate in the tails where a plain erf approximation is not.
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * x);
  const erfc = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196
    + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398
    + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z >= 0 ? 1 - 0.5 * erfc : 0.5 * erfc;
}

// Gaussian sample of size n, true sigma = 1.
export function gaussianBias(n) {
  if (!Number.isInteger(n) || n < 2) throw new RangeError('n must be an integer >= 2');
  const varianceRatio = (n - 1) / n; // E[sigma2_MLE] / sigma^2
  // E[sigma_MLE] = sqrt(2/n) * Gamma(n/2) / Gamma((n-1)/2)
  const sdRatio = Math.sqrt(2 / n) * Math.exp(logGamma(n / 2) - logGamma((n - 1) / 2));
  // Invariance: sqrt of the unbiased variance is still biased (Jensen).
  const sqrtUnbiasedRatio = Math.sqrt(2 / (n - 1)) * Math.exp(logGamma(n / 2) - logGamma((n - 1) / 2));
  // Var(sigma2_MLE) = 2(n-1)/n^2 * sigma^4; CRLB for unbiased is 2/n * sigma^4.
  const varianceOfVarianceRatioToCrlb = (n - 1) / n;
  // Profile log-likelihood drop one standard error from mu_MLE:
  // (n/2) * log(1 + 1/n), approaching the asymptotic 0.5 from below.
  const profileDropOneSe = (n / 2) * Math.log(1 + 1 / n);
  return { n, varianceRatio, sdRatio, sqrtUnbiasedRatio, varianceOfVarianceRatioToCrlb, profileDropOneSe };
}

// Uniform(0, theta), theta = 1: MLE is the sample maximum.
export function uniformMax(n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
  const expectation = n / (n + 1);
  const mseMle = 2 / ((n + 1) * (n + 2));
  const mseUnbiased = 1 / (n * (n + 2)); // ((n+1)/n) * max
  return { n, expectation, bias: expectation - 1, mseMle, mseUnbiased, mseRatio: mseMle / mseUnbiased };
}

// Neyman-Scott: m strata, 2 observations each, own mean per stratum,
// one common variance (true sigma^2 = 1). MLE divides by 2m, not m.
export function neymanScott(strata) {
  if (!Number.isInteger(strata) || strata < 1) throw new RangeError('strata must be a positive integer');
  return {
    strata,
    expectation: 0.5,
    sd: Math.sqrt(1 / (2 * strata)),
    parameters: strata + 1,
    observations: 2 * strata,
  };
}

// Perfectly separable logistic data: x = -2,-1 (y=0), 1,2 (y=1), no intercept.
// log L(w) increases toward 0 as w -> infinity; no finite MLE exists.
export function logisticSeparation(slope) {
  if (!(slope > 0)) throw new RangeError('slope must be positive');
  const magnitudes = [1, 1, 2, 2];
  const logLikelihood = magnitudes.reduce((sum, x) => sum - Math.log1p(Math.exp(-slope * x)), 0);
  const gradient = magnitudes.reduce((sum, x) => sum + x / (1 + Math.exp(slope * x)), 0);
  return { slope, logLikelihood, gradient, finiteMleExists: false };
}

// Misspecification: truth is Exponential(1) (mean 1, variance 1, support x>=0).
// The Gaussian pseudo-true parameter matches mean and variance exactly.
export function misspecifiedGaussian() {
  const negativeMass = normalCdf(-1);
  const trueTail4 = Math.exp(-4);
  const modelTail4 = 1 - normalCdf(3);
  return {
    pseudoTrueMu: 1,
    pseudoTrueSigma: 1,
    negativeMass,
    trueTail4,
    modelTail4,
    tailRatio: trueTail4 / modelTail4,
  };
}

export function buildMleAudit({ sampleSize, strata, slope }) {
  return {
    gaussian: gaussianBias(sampleSize),
    uniform: uniformMax(sampleSize),
    neymanScott: neymanScott(strata),
    separation: logisticSeparation(slope),
    misspecified: misspecifiedGaussian(),
  };
}
