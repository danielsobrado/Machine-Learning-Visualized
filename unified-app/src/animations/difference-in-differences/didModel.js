// Difference-in-differences on an exact toy panel with a planted ATT.
//
// Everything here is computed, nothing is decorative:
//  - group means are exact (no noise) so identification bias can be priced
//    to the last decimal against the known ATT;
//  - the staggered panel is also exact, TWFE is the real two-way-demeaned
//    OLS coefficient, and its weights on cohort-time effects are recovered
//    exactly by applying the estimator to basis panels;
//  - pretrend power and cluster inference are seeded simulations of the
//    stated data-generating process, so rejection rates are measured.
//
// Disclosed simplifications: two groups / three cohorts, linear trends,
// constant or linearly growing effects, normal noise. Real panels add
// covariates, unbalanced timing and messier effect paths; the failure
// modes below do not depend on those details.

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

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// ---------------------------------------------------------------------------
// Two-group panel: treated adopts at `adopt`, control never does.
//   control mean   = 10 + 0.3 t
//   treated mean   = 12 + (0.3 + trendViolation) t
//                    + att            for t >= adopt
//                    + anticipation * att   at t = adopt - 1 only
//                    + composition    for t >= adopt (sample mix shift)
// The level gap (12 vs 10) is exactly what DiD differences away; the slope
// gap is what it cannot.
export function panelMeans({
  att = 1.5,
  trendViolation = 0,
  anticipation = 0,
  composition = 0,
  periods = 8,
  adopt = 4,
} = {}) {
  const control = [];
  const treated = [];
  const counterfactual = []; // treated path under parallel trends, no effect
  for (let t = 0; t < periods; t += 1) {
    control.push(10 + 0.3 * t);
    counterfactual.push(12 + 0.3 * t);
    let y = 12 + (0.3 + trendViolation) * t;
    if (t >= adopt) y += att + composition;
    if (t === adopt - 1) y += anticipation * att;
    treated.push(y);
  }
  const pre = [...Array(adopt).keys()];
  const post = [...Array(periods - adopt).keys()].map((i) => i + adopt);
  const did = (mean(post.map((t) => treated[t])) - mean(pre.map((t) => treated[t])))
    - (mean(post.map((t) => control[t])) - mean(pre.map((t) => control[t])));
  const bias = {
    trend: trendViolation * (mean(post) - mean(pre)),
    anticipation: -(anticipation * att) / pre.length,
    composition,
  };
  // Event study normalised at k = -1, so anticipation in the reference
  // period shifts every coefficient, pre and post alike.
  const ref = adopt - 1;
  const eventStudy = [];
  for (let t = 0; t < periods; t += 1) {
    eventStudy.push({
      k: t - adopt,
      coef: (treated[t] - treated[ref]) - (control[t] - control[ref]),
    });
  }
  return {
    att, trendViolation, anticipation, composition, periods, adopt,
    control, treated, counterfactual, did, bias,
    totalBias: bias.trend + bias.anticipation + bias.composition,
    eventStudy,
  };
}

// Composition change in a repeated cross-section: nobody's outcome moves,
// but the treated post sample contains more high-outcome types.
export function compositionBias({ shareBefore = 0.3, shareAfter = 0.5, typeGap = 1.5 } = {}) {
  return {
    shareBefore, shareAfter, typeGap,
    bias: (shareAfter - shareBefore) * typeGap,
  };
}

// ---------------------------------------------------------------------------
// Pretrend-test power (Roth's warning, measured). Units in each group have
// a level, a common trend, an extra treated slope `delta`, the planted ATT
// after adoption, and normal noise. The test is the two-sample t on unit
// pre-period slopes. Passing it does not remove the bias it failed to see.
export function pretrendPower({
  delta = 0.15, att = 1, sigma = 1.5, nPerGroup = 30, reps = 800, seed = 7,
} = {}) {
  const random = createRandom(seed);
  const preT = [0, 1, 2, 3];
  const mt = mean(preT);
  const sxx = preT.reduce((s, t) => s + (t - mt) ** 2, 0);
  let rejections = 0;
  let didSum = 0;
  let passDidSum = 0;
  let passes = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const slopes = [[], []];
    const groupMean = [{ pre: 0, post: 0 }, { pre: 0, post: 0 }];
    for (let g = 0; g < 2; g += 1) {
      for (let i = 0; i < nPerGroup; i += 1) {
        const alpha = gaussian(random) * 0.5;
        const ys = [];
        for (let t = 0; t < 6; t += 1) {
          let y = alpha + 0.3 * t + gaussian(random) * sigma;
          if (g === 1) y += delta * t + (t >= 4 ? att : 0);
          ys.push(y);
        }
        slopes[g].push(preT.reduce((s, t) => s + (t - mt) * ys[t], 0) / sxx);
        groupMean[g].pre += mean(ys.slice(0, 4)) / nPerGroup;
        groupMean[g].post += mean(ys.slice(4)) / nPerGroup;
      }
    }
    const slopeMean = slopes.map(mean);
    const slopeVar = slopes.map((xs, g) => (
      xs.reduce((s, x) => s + (x - slopeMean[g]) ** 2, 0) / (nPerGroup - 1)
    ));
    const se = Math.sqrt(slopeVar[1] / nPerGroup + slopeVar[0] / nPerGroup);
    const did = (groupMean[1].post - groupMean[1].pre)
      - (groupMean[0].post - groupMean[0].pre);
    didSum += did;
    if (Math.abs((slopeMean[1] - slopeMean[0]) / se) > 1.96) {
      rejections += 1;
    } else {
      passes += 1;
      passDidSum += did;
    }
  }
  return {
    delta, att, sigma, nPerGroup, reps,
    // Pre mean t = 1.5, post mean t = 4.5, so slope bias is 3 * delta.
    bias: 3 * delta,
    rejectionRate: rejections / reps,
    passRate: passes / reps,
    meanDid: didSum / reps,
    meanDidAmongPass: passes ? passDidSum / passes : null,
  };
}

// ---------------------------------------------------------------------------
// Staggered adoption. Early cohort adopts at t = 2, late at t = 5, optional
// never-treated cohort of relative size `neverShare`. Effects grow with
// exposure: tau(g, t) = base + growth * (t - g), all positive. TWFE is the
// exact two-way fixed-effects coefficient on this balanced panel.
export const STAGGERED_PERIODS = 8;

function staggeredCohorts({ base = 1, growth = 1.5, neverShare = 0 }) {
  const cohorts = [
    { id: 'early', g: 2, size: 1, level: 12 },
    { id: 'late', g: 5, size: 1, level: 11 },
  ];
  if (neverShare > 0) cohorts.push({ id: 'never', g: null, size: neverShare, level: 10 });
  return cohorts.map((c) => ({
    ...c,
    tau: (t) => (c.g !== null && t >= c.g ? base + growth * (t - c.g) : 0),
    meanAt: (t) => c.level + 0.3 * t + (c.g !== null && t >= c.g ? base + growth * (t - c.g) : 0),
  }));
}

// TWFE coefficient for an arbitrary cohort-time effect surface, by exact
// two-way demeaning (balanced panel, cohort-size weights).
function twfeCoefficient(cohorts, effectAt) {
  const T = STAGGERED_PERIODS;
  const rows = [];
  cohorts.forEach((c, ci) => {
    for (let t = 0; t < T; t += 1) {
      rows.push({
        ci, t, w: c.size,
        d: c.g !== null && t >= c.g ? 1 : 0,
        y: effectAt(ci, t),
      });
    }
  });
  const totalW = rows.reduce((s, r) => s + r.w, 0);
  const grand = (f) => rows.reduce((s, r) => s + r.w * f(r), 0) / totalW;
  const cohortMean = (ci, f) => {
    const rs = rows.filter((r) => r.ci === ci);
    return rs.reduce((s, r) => s + r.w * f(r), 0) / rs.reduce((s, r) => s + r.w, 0);
  };
  const timeMean = (t, f) => {
    const rs = rows.filter((r) => r.t === t);
    return rs.reduce((s, r) => s + r.w * f(r), 0) / rs.reduce((s, r) => s + r.w, 0);
  };
  const demean = (r, f) => f(r) - cohortMean(r.ci, f) - timeMean(r.t, f) + grand(f);
  let num = 0; let den = 0;
  for (const r of rows) {
    const d = demean(r, (x) => x.d);
    num += r.w * d * demean(r, (x) => x.y);
    den += r.w * d * d;
  }
  return num / den;
}

function twoByTwo(cohortA, cohortB, preWindow, postWindow) {
  const change = (c) => mean(postWindow.map((t) => c.meanAt(t)))
    - mean(preWindow.map((t) => c.meanAt(t)));
  return change(cohortA) - change(cohortB);
}

export function staggeredPanel({ base = 1, growth = 1.5, neverShare = 0 } = {}) {
  const cohorts = staggeredCohorts({ base, growth, neverShare });
  const T = STAGGERED_PERIODS;
  const twfe = twfeCoefficient(cohorts, (ci, t) => cohorts[ci].tau(t));

  // True ATT: average effect over treated cohort-periods, size-weighted.
  let attSum = 0; let attCells = 0;
  const weights = [];
  cohorts.forEach((c, ci) => {
    for (let t = 0; t < T; t += 1) {
      if (c.g === null || t < c.g) continue;
      attSum += c.size * c.tau(t);
      attCells += c.size;
      // Exact TWFE weight on this cell: apply the estimator to a panel
      // whose only nonzero effect is 1 in this cell.
      const weight = twfeCoefficient(cohorts, (cj, tj) => (cj === ci && tj === t ? 1 : 0));
      weights.push({
        cohort: c.id, t, exposure: t - c.g, tau: c.tau(t), weight,
      });
    }
  });
  const trueAtt = attSum / attCells;

  // Clean cohort-time comparisons (Callaway-Sant'Anna style): each cohort
  // against not-yet-treated cohorts, anchored at g - 1. Cells with no
  // not-yet-treated control are unidentified and reported as such, rather
  // than silently extrapolated the way TWFE extrapolates them.
  const cleanCells = [];
  let cleanSum = 0; let cleanTrueSum = 0; let cleanWeight = 0;
  cohorts.forEach((c) => {
    if (c.g === null) return;
    for (let t = c.g; t < T; t += 1) {
      const controls = cohorts.filter((o) => o.g === null || o.g > t);
      if (!controls.length) {
        cleanCells.push({ cohort: c.id, t, identified: false, estimate: null, tau: c.tau(t) });
        continue;
      }
      const controlChange = controls.reduce(
        (s, o) => s + o.size * (o.meanAt(t) - o.meanAt(c.g - 1)), 0,
      ) / controls.reduce((s, o) => s + o.size, 0);
      const estimate = (c.meanAt(t) - c.meanAt(c.g - 1)) - controlChange;
      cleanCells.push({ cohort: c.id, t, identified: true, estimate, tau: c.tau(t) });
      cleanSum += c.size * estimate;
      cleanTrueSum += c.size * c.tau(t);
      cleanWeight += c.size;
    }
  });

  // Goodman-Bacon intuition: the 2x2 comparisons TWFE averages. The last
  // one uses the already-treated early cohort as the control, so the early
  // cohort's growing effect is subtracted from the late cohort's effect.
  const [early, late, never] = cohorts;
  const comparisons = [
    {
      id: 'early-vs-late-notyet',
      label: 'Early vs late (not yet treated)',
      value: twoByTwo(early, late, [0, 1], [2, 3, 4]),
      clean: true,
    },
    {
      id: 'late-vs-early-treated',
      label: 'Late vs early (already treated)',
      value: twoByTwo(late, early, [2, 3, 4], [5, 6, 7]),
      clean: false,
    },
  ];
  if (never) {
    comparisons.push(
      {
        id: 'early-vs-never',
        label: 'Early vs never-treated',
        value: twoByTwo(early, never, [0, 1], [2, 3, 4, 5, 6, 7]),
        clean: true,
      },
      {
        id: 'late-vs-never',
        label: 'Late vs never-treated',
        value: twoByTwo(late, never, [0, 1, 2, 3, 4], [5, 6, 7]),
        clean: true,
      },
    );
  }

  return {
    base, growth, neverShare,
    cohorts: cohorts.map((c) => ({
      id: c.id, g: c.g, size: c.size,
      means: [...Array(T).keys()].map((t) => c.meanAt(t)),
    })),
    twfe,
    trueAtt,
    weights,
    weightSum: weights.reduce((s, w) => s + w.weight, 0),
    negativeWeightSum: weights.filter((w) => w.weight < 0)
      .reduce((s, w) => s + w.weight, 0),
    weightedTau: weights.reduce((s, w) => s + w.weight * w.tau, 0),
    comparisons,
    cleanAtt: cleanWeight ? cleanSum / cleanWeight : null,
    cleanTrueAtt: cleanWeight ? cleanTrueSum / cleanWeight : null,
    identifiedShare: cleanWeight / attCells,
    cleanCells,
  };
}

// ---------------------------------------------------------------------------
// Cluster inference with few clusters. Policy is assigned to whole
// clusters; each cluster's mean change carries a cluster shock plus unit
// noise averaged over its units. The true effect is zero, so every
// rejection is a false positive. The naive SE treats units as independent
// (using the toy's known unit-level variance, the value it estimates);
// the cluster SE is estimated from cluster mean changes, read against
// both the normal 1.96 and the t critical value with G - 2 degrees of
// freedom, because few clusters make even cluster-robust z optimistic.
const T_CRIT_95 = {
  2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306,
  9: 2.262, 10: 2.228, 12: 2.179, 14: 2.145, 16: 2.120, 18: 2.101,
  20: 2.086, 24: 2.064, 28: 2.048, 30: 2.042, 38: 2.024, 40: 2.021,
};
export function tCrit95(df) {
  if (T_CRIT_95[df]) return T_CRIT_95[df];
  const keys = Object.keys(T_CRIT_95).map(Number).sort((a, b) => a - b);
  const below = keys.filter((k) => k < df).at(-1);
  return below ? T_CRIT_95[below] : 1.96;
}

export function clusterInference({
  clusters = 10, unitsPerCluster = 100, clusterSd = 0.5, unitSd = 1,
  reps = 1000, seed = 7,
} = {}) {
  const random = createRandom(seed);
  const perArm = clusters / 2;
  // Unit change variance: cluster shock plus two periods of unit noise.
  const unitChangeVar = clusterSd ** 2 + 2 * unitSd ** 2;
  const naiveSe = Math.sqrt(unitChangeVar * (2 / (perArm * unitsPerCluster)));
  const clusterMeanSd = Math.sqrt(clusterSd ** 2 + (2 * unitSd ** 2) / unitsPerCluster);
  let naiveRejections = 0;
  let clusterZRejections = 0;
  let clusterTRejections = 0;
  let clusterSeSum = 0;
  let estimateSqSum = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const changes = [[], []];
    for (let g = 0; g < clusters; g += 1) {
      changes[g < perArm ? 1 : 0].push(gaussian(random) * clusterMeanSd);
    }
    const estimate = mean(changes[1]) - mean(changes[0]);
    estimateSqSum += estimate ** 2;
    const varOf = (xs) => xs.reduce((s, x) => s + (x - mean(xs)) ** 2, 0) / (xs.length - 1);
    const clusterSe = Math.sqrt(varOf(changes[1]) / perArm + varOf(changes[0]) / perArm);
    clusterSeSum += clusterSe;
    if (Math.abs(estimate / naiveSe) > 1.96) naiveRejections += 1;
    if (Math.abs(estimate / clusterSe) > 1.96) clusterZRejections += 1;
    if (Math.abs(estimate / clusterSe) > tCrit95(clusters - 2)) clusterTRejections += 1;
  }
  return {
    clusters, unitsPerCluster, clusterSd, unitSd, reps,
    naiveSe,
    meanClusterSe: clusterSeSum / reps,
    estimatorSd: Math.sqrt(estimateSqSum / reps),
    naiveRejectionRate: naiveRejections / reps,
    clusterZRejectionRate: clusterZRejections / reps,
    clusterTRejectionRate: clusterTRejections / reps,
    tCrit: tCrit95(clusters - 2),
  };
}

// ---------------------------------------------------------------------------
export function buildDidLab({
  att = 1.5,
  trendViolation = 0.05,
  anticipation = 0,
  composition = 0,
  growth = 1.5,
  neverShare = 0,
  clusters = 10,
  seed = 7,
} = {}) {
  const panel = panelMeans({ att, trendViolation, anticipation, composition });
  return {
    panel,
    cleanPanel: panelMeans({ att }),
    trendSweep: [-0.2, -0.1, 0, 0.1, 0.2].map((delta) => {
      const p = panelMeans({ att, trendViolation: delta });
      return { delta, did: p.did, bias: p.totalBias };
    }),
    compositionExample: compositionBias({}),
    pretrend: pretrendPower({ seed }),
    pretrendNull: pretrendPower({ delta: 0, seed: seed + 100 }),
    staggered: staggeredPanel({ growth, neverShare }),
    staggeredHomogeneous: staggeredPanel({ growth: 0, neverShare: 0 }),
    staggeredWithNever: staggeredPanel({ growth, neverShare: 1 }),
    growthSweep: [0, 0.5, 1, 1.5, 2].map((g) => {
      const s = staggeredPanel({ growth: g, neverShare: 0 });
      return { growth: g, twfe: s.twfe, trueAtt: s.trueAtt };
    }),
    cluster: clusterInference({ clusters, seed }),
    clusterSweep: [6, 10, 20, 40].map((g) => clusterInference({ clusters: g, seed })),
  };
}
