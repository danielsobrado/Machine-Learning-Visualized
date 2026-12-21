// Exact Gaussian score model for group fairness metrics.
//
// Convention (stated on the page): within group g, the score X satisfies
//   X | Y=0 ~ N(shift_g, 1),  X | Y=1 ~ N(d_g + shift_g, 1),
// with prevalence p_g = P(Y=1 | g). A decision selects when X >= t_g.
// shift_g models a proxy feature: the group label is never an input, but a
// correlated feature moves both class-conditional score distributions.
// Every metric below is a closed form in Phi, so gaps are exact, not sampled.

// Regularized lower incomplete gamma P(1/2, x) = erf(sqrt(x)), via the
// series / continued-fraction pair (Numerical Recipes gser/gcf). Accurate
// far into the tails, which threshold solving for PPV targets needs.
function gammaQ(a, x) { // upper tail Q(a, x) = 1 - P(a, x)
  if (x === 0) return 1;
  const gln = 0.5 * Math.log(Math.PI); // lgamma(1/2), the only a used here
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 500; n += 1) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

export function normalSf(x) {
  if (x < 0) return 1 - normalSf(-x);
  return 0.5 * gammaQ(0.5, 0.5 * x * x);
}

export function normalCdf(x) {
  return normalSf(-x);
}

export function normalQuantile(p) {
  // Acklam's rational approximation, refined by one Newton step.
  if (!(p > 0 && p < 1)) throw new Error('quantile needs 0 < p < 1');
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];
  const plow = 0.02425;
  let x;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p > 1 - plow) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else {
    const q = p - 0.5;
    const r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
      / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const pdf = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  return x - (normalCdf(x) - p) / pdf;
}

function checkGroup({ prevalence, separation }) {
  if (!(prevalence > 0 && prevalence < 1)) throw new Error('prevalence must be in (0, 1)');
  if (!(separation >= 0)) throw new Error('separation must be >= 0');
}

// All rates for one group at one threshold. PPV/NPV are null when the
// conditioning set is empty (nobody selected / nobody rejected).
export function groupMetrics({ prevalence: p, separation: d, shift = 0, threshold: t }) {
  checkGroup({ prevalence: p, separation: d });
  const tpr = normalSf(t - shift - d);
  const fpr = normalSf(t - shift);
  const selectionRate = p * tpr + (1 - p) * fpr;
  const ppv = selectionRate > 0 ? (p * tpr) / selectionRate : null;
  const rejectionRate = 1 - selectionRate;
  const npv = rejectionRate > 0 ? ((1 - p) * (1 - fpr)) / rejectionRate : null;
  const accuracy = p * tpr + (1 - p) * (1 - fpr);
  return { prevalence: p, separation: d, shift, threshold: t, tpr, fpr, selectionRate, ppv, npv, accuracy };
}

// Expected cost per person when a false negative costs fnCost and a false
// positive costs 1 (utility is the negative of this).
export function expectedCost(metrics, fnCost) {
  const { prevalence: p, tpr, fpr } = metrics;
  return p * (1 - tpr) * fnCost + (1 - p) * fpr;
}

// PPV written through prevalence and the error-rate ratio. This identity is
// the whole impossibility result: fix TPR and FPR (equalized odds) and PPV
// is forced to move with prevalence.
export function ppvFromRates({ prevalence: p, tpr, fpr }) {
  if (tpr === 0) return fpr === 0 ? null : 0;
  return 1 / (1 + ((1 - p) / p) * (fpr / tpr));
}

// Calibrated posterior at an exact score x. Same score, different group
// prevalence => different calibrated probability, so a pooled calibration
// curve cannot be calibrated within both groups at once.
export function calibratedPosterior({ prevalence: p, separation: d, shift = 0, score: x }) {
  checkGroup({ prevalence: p, separation: d });
  const logOdds = Math.log(p / (1 - p)) + d * (x - shift) - 0.5 * d * d;
  return 1 / (1 + Math.exp(-logOdds));
}

// Solve for the threshold in group B that matches a target value of one
// metric. All four metrics decrease monotonically in t, so bisection is exact.
const SOLVABLE = {
  selectionRate: (m) => m.selectionRate,
  tpr: (m) => m.tpr,
  fpr: (m) => m.fpr,
  ppv: (m) => m.ppv,
};

export function solveThreshold(group, metric, target) {
  const read = SOLVABLE[metric];
  if (!read) throw new Error(`cannot solve for ${metric}`);
  let lo = -8;
  let hi = 8 + group.separation;
  const atLo = read(groupMetrics({ ...group, threshold: lo }));
  const atHi = read(groupMetrics({ ...group, threshold: hi }));
  // Selection/TPR/FPR decrease in t; PPV increases. Either way monotone.
  const increasing = atHi > atLo;
  if (target > Math.max(atLo, atHi) || target < Math.min(atLo, atHi)) return null;
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    const value = read(groupMetrics({ ...group, threshold: mid }));
    if ((value > target) === increasing) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

// The five threshold policies a decision maker actually chooses between.
// Group A keeps the reference threshold; group B's threshold is solved to
// satisfy the named constraint exactly (when reachable).
export function thresholdPolicies({ groupA, groupB, referenceThreshold, fnCost = 1 }) {
  const a = groupMetrics({ ...groupA, threshold: referenceThreshold });
  const definitions = [
    { id: 'shared', label: 'One shared threshold', thresholdB: referenceThreshold },
    { id: 'demographic-parity', label: 'Demographic parity (equal selection)', metric: 'selectionRate' },
    { id: 'equal-opportunity', label: 'Equal opportunity (equal TPR)', metric: 'tpr' },
    { id: 'fpr-parity', label: 'Equal FPR', metric: 'fpr' },
    { id: 'predictive-parity', label: 'Predictive parity (equal PPV)', metric: 'ppv' },
  ];
  return definitions.map((def) => {
    const thresholdB = def.metric
      ? solveThreshold(groupB, def.metric, SOLVABLE[def.metric](a))
      : def.thresholdB;
    if (thresholdB === null) return { ...def, thresholdB: null, a, b: null, gaps: null };
    const b = groupMetrics({ ...groupB, threshold: thresholdB });
    return {
      ...def,
      thresholdB,
      a,
      b,
      gaps: {
        selectionRate: b.selectionRate - a.selectionRate,
        tpr: b.tpr - a.tpr,
        fpr: b.fpr - a.fpr,
        ppv: b.ppv === null || a.ppv === null ? null : b.ppv - a.ppv,
      },
      // Population-weighted with equal group sizes, stated on the page.
      accuracy: 0.5 * (a.accuracy + b.accuracy),
      cost: 0.5 * (expectedCost(a, fnCost) + expectedCost(b, fnCost)),
    };
  });
}

// Sweep group B's threshold and record every gap plus accuracy: the Pareto
// frontier of the constraint choice. No row zeroes all gaps unless
// prevalences match or separation is perfect.
export function thresholdSweep({ groupA, groupB, referenceThreshold, points = 25 }) {
  const a = groupMetrics({ ...groupA, threshold: referenceThreshold });
  const rows = [];
  for (let i = 0; i < points; i += 1) {
    const t = -1 + (4 * i) / (points - 1);
    const b = groupMetrics({ ...groupB, threshold: t });
    rows.push({
      thresholdB: t,
      selectionGap: b.selectionRate - a.selectionRate,
      tprGap: b.tpr - a.tpr,
      fprGap: b.fpr - a.fpr,
      ppvGap: b.ppv === null || a.ppv === null ? null : b.ppv - a.ppv,
      accuracy: 0.5 * (a.accuracy + b.accuracy),
    });
  }
  return rows;
}

// Label bias: positives in group B are recorded with probability `recordRate`
// (arrests vs offences, treated vs ill). Metrics computed against recorded
// labels then misstate the true ones in a computable direction.
export function labelBias({ prevalence: p, separation: d, threshold: t, recordRate }) {
  if (!(recordRate > 0 && recordRate <= 1)) throw new Error('recordRate must be in (0, 1]');
  const truth = groupMetrics({ prevalence: p, separation: d, threshold: t });
  // Recorded label Y~ = 1 only for recorded true positives; everyone else is 0.
  const recordedPrevalence = p * recordRate;
  const measuredTpr = truth.tpr; // recording is independent of score given Y=1
  const measuredFpr = (truth.selectionRate - recordedPrevalence * measuredTpr) / (1 - recordedPrevalence);
  const measuredPpv = (recordedPrevalence * measuredTpr) / truth.selectionRate;
  return { truth, recordedPrevalence, measuredTpr, measuredFpr, measuredPpv };
}

// Selective labels: outcomes are observed only for selected people (loans
// granted, patients treated). The observed positive rate is PPV, not
// prevalence, and the rejected group's outcomes are simply missing.
export function selectiveLabels(metrics) {
  return {
    observedShare: metrics.selectionRate,
    observedPositiveRate: metrics.ppv,
    truePrevalence: metrics.prevalence,
    missingShare: 1 - metrics.selectionRate,
    // Positive rate among the rejected, which no outcome data ever shows.
    hiddenPositiveRate: metrics.npv === null ? null : 1 - metrics.npv,
  };
}

// Sampling uncertainty of an estimated gap: normal-approximation standard
// error for a difference of two proportions, each estimated on its own
// denominator (positives for TPR, negatives for FPR, everyone for selection).
export function gapStandardError({ rateA, denomA, rateB, denomB }) {
  if (denomA <= 0 || denomB <= 0) return null;
  return Math.sqrt((rateA * (1 - rateA)) / denomA + (rateB * (1 - rateB)) / denomB);
}

export function tprGapUncertainty({ a, b, nA, nB }) {
  const se = gapStandardError({
    rateA: a.tpr, denomA: nA * a.prevalence,
    rateB: b.tpr, denomB: nB * b.prevalence,
  });
  return se === null ? null : { gap: b.tpr - a.tpr, se, halfWidth95: 1.96 * se, positivesA: nA * a.prevalence, positivesB: nB * b.prevalence };
}
