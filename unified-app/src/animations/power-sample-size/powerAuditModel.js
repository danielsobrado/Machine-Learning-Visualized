import { inverseNormalCdf, normalCdf } from './powerModel.js';

// Exact normal-theory audit quantities. The estimate is scaled by its own
// standard error, so the true effect is lambda = effect / SE and the
// two-sided rejection boundary is c = z(1 - alpha/2). Everything below is
// closed form; there is no simulation and no sampling noise.

function normalPdf(value) {
  return Math.exp(-(value ** 2) / 2) / Math.sqrt(2 * Math.PI);
}

export function powerAtLambda(lambda, alpha = 0.05) {
  const critical = inverseNormalCdf(1 - alpha / 2);
  return normalCdf(lambda - critical) + normalCdf(-lambda - critical);
}

export function lambdaForPower(power, alpha = 0.05) {
  if (!(power > alpha && power < 1)) throw new RangeError('power must exceed alpha and be below 1');
  let low = 0;
  let high = 10;
  for (let step = 0; step < 80; step += 1) {
    const mid = (low + high) / 2;
    if (powerAtLambda(mid, alpha) >= power) high = mid;
    else low = mid;
  }
  return (low + high) / 2;
}

// Gelman & Carlin Type M (exaggeration ratio) and Type S (sign error),
// conditional on reaching two-sided significance.
export function typeMTypeS(power, alpha = 0.05) {
  const lambda = lambdaForPower(power, alpha);
  const critical = inverseNormalCdf(1 - alpha / 2);
  const wrongSignMass = normalCdf(-lambda - critical);
  // E|X| over the rejection region for X ~ N(lambda, 1), truncated-normal moment.
  const absMass = lambda * normalCdf(lambda - critical) + normalPdf(critical - lambda)
    - lambda * wrongSignMass + normalPdf(critical + lambda);
  const conditionalMeanAbs = absMass / power;
  return {
    lambda,
    critical,
    typeM: conditionalMeanAbs / lambda,
    typeS: wrongSignMass / power,
    conditionalMeanAbs,
  };
}

// Post-hoc ("observed") power: plugging the observed effect back in as if it
// were the truth. It is a deterministic, monotone transform of the p-value,
// so it can never add information the p-value did not already carry.
export function observedPower(pValue, alpha = 0.05) {
  if (!(pValue > 0 && pValue < 1)) throw new RangeError('pValue must be between 0 and 1');
  const zObserved = inverseNormalCdf(1 - pValue / 2);
  const critical = inverseNormalCdf(1 - alpha / 2);
  return normalCdf(zObserved - critical) + normalCdf(-zObserved - critical);
}

// Noncompliance dilutes the intention-to-treat effect by the take-up
// difference c, and sample size scales with 1 / effect^2.
export function dilutionMultiplier(compliance) {
  if (!(compliance > 0 && compliance <= 1)) throw new RangeError('compliance must be in (0, 1]');
  return 1 / (compliance ** 2);
}

// Random attrition at rate a only costs headcount; differential attrition
// biases the contrast and no multiplier repairs it.
export function attritionMultiplier(attrition) {
  if (!(attrition >= 0 && attrition < 1)) throw new RangeError('attrition must be in [0, 1)');
  return 1 / (1 - attrition);
}

export function designEffect(clusterSize, icc) {
  return 1 + (clusterSize - 1) * icc;
}

// Variance of a two-arm contrast relative to a 50/50 split, equal variances.
export function allocationVarianceRatio(treatmentShare) {
  return (1 / treatmentShare + 1 / (1 - treatmentShare)) / 4;
}

// Sample-size ratio bought by switching to a one-sided test at the same
// nominal alpha and power. Chosen after seeing the direction, the real
// false-positive rate is 2 * alpha, not alpha.
export function oneSidedSampleRatio(alpha = 0.05, power = 0.8) {
  const twoSided = inverseNormalCdf(1 - alpha / 2) + inverseNormalCdf(power);
  const oneSided = inverseNormalCdf(1 - alpha) + inverseNormalCdf(power);
  return (oneSided / twoSided) ** 2;
}

export function buildPowerAudit({ designPower, compliance, observedP }) {
  const filter = typeMTypeS(designPower / 100);
  return {
    ...filter,
    dilution: dilutionMultiplier(compliance / 100),
    observed: observedPower(observedP / 100),
    oneSidedRatio: oneSidedSampleRatio(),
    allocation8020: allocationVarianceRatio(0.8),
    clusteredDesignEffect: designEffect(50, 0.05),
  };
}
