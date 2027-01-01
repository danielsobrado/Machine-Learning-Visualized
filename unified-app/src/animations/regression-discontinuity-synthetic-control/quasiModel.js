// Regression discontinuity and synthetic control on exact planted toys.
//
// Everything here is computed, nothing is decorative, and every
// comparison is paired: the same seeded draws feed each bandwidth,
// each polynomial degree, the clean and manipulated RD samples, and
// the clean / hull / contaminated synthetic-control panels. Scorers
// (bias, RMSE, gap error) read the planted ground truth only in the
// labelled evaluation fields; the estimators themselves never see it.
//
// RD toy: running variable x ~ Uniform[-1, 1], cutoff 0, treatment
// x >= 0, planted jump RD_TAU at the cutoff on top of a smooth mean
// whose curvature differs by side (that asymmetry is what makes wide
// bandwidths biased). Noise is N(0, 0.6^2). Manipulation: units in
// [-0.08, 0) sort just above the cutoff with the stated probability
// and carry +1.2 of unobserved quality, so the treated side near the
// cutoff is selected and the control side is depleted of exactly
// those units.
//
// Synthetic-control toy: 19 donors, 36 periods, treatment from period
// 24. Donor means are alpha_j + lambda_j * f_t for one common factor;
// the treated unit's untreated mean is exactly the planted convex
// combination 0.5 / 0.3 / 0.2 of three donor means, so it sits inside
// the donor convex hull by construction. The hull scenario adds extra
// factor loading no convex combination can reach; contamination gives
// the heaviest true donor the same post-period effect. Weights are
// fitted on pre-periods only, on the simplex, by projected gradient
// (FISTA) with a stated convergence check.
//
// Disclosed simplifications: one running variable, sharp RD, uniform
// x, one factor, no covariates, no staggered adoption. Real RD/SC
// work adds fuzzy take-up, covariate balance, predictor weighting
// (the V matrix), and inference refinements; the failure modes priced
// here do not depend on those details.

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
const sd = (xs) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

// ------------------------------------------------------------------ RD
export const RD_TAU = 2;
export const RD_NOISE_SD = 0.6;
export const MANIP_WINDOW = 0.08;
export const MOVER_QUALITY = 1.2;

// Smooth untreated mean; curvature 0.6 below the cutoff, 4.8 above,
// so a local-linear fit over a wide window bends differently on the
// two sides and the jump estimate inherits the difference.
export function rdMean(x) {
  return 1 + 0.6 * x + (x < 0 ? 0.3 * x * x : 2.4 * x * x + 1.2 * x ** 3);
}

export function generateRd({ seed = 7, n = 900, manipulation = 0 } = {}) {
  if (!(manipulation >= 0 && manipulation <= 1)) {
    throw new RangeError(`manipulation must be in [0, 1], got ${manipulation}`);
  }
  const random = createRandom(seed);
  const points = [];
  for (let i = 0; i < n; i += 1) {
    let x = random() * 2 - 1;
    // Drawn for every unit, manipulated or not, so clean and
    // manipulated samples from one seed are paired unit by unit.
    const sortDraw = random();
    const noise = gaussian(random) * RD_NOISE_SD;
    let quality = 0;
    let moved = false;
    if (x >= -MANIP_WINDOW && x < 0 && sortDraw < manipulation) {
      x = -0.8 * x; // lands in (0, 0.064], just above the cutoff
      quality = MOVER_QUALITY;
      moved = true;
    }
    const y = rdMean(x) + (x >= 0 ? RD_TAU : 0) + quality + noise;
    points.push({ x, y, treated: x >= 0, moved });
  }
  return points;
}

// Triangular-kernel local linear fit on one side of `cutoff`, using
// points with donut <= |x - cutoff| <= h. Returns intercept null
// (honestly undefined) when the side has too few points or the design
// is singular, instead of inventing a number.
export function localLinearSide(points, side, h, { donut = 0, cutoff = 0 } = {}) {
  if (!(h > 0)) throw new RangeError(`bandwidth must be positive, got ${h}`);
  if (!(donut >= 0 && donut < h)) {
    throw new RangeError(`donut radius must be in [0, h), got ${donut} with h=${h}`);
  }
  let s0 = 0; let s1 = 0; let s2 = 0; let b0 = 0; let b1 = 0; let count = 0;
  for (const p of points) {
    const d = p.x - cutoff;
    if (side < 0 ? !(d >= -h && d < 0) : !(d >= 0 && d <= h)) continue;
    if (Math.abs(d) < donut) continue;
    const w = 1 - Math.abs(d) / h;
    s0 += w; s1 += w * d; s2 += w * d * d; b0 += w * p.y; b1 += w * d * p.y;
    count += 1;
  }
  const det = s0 * s2 - s1 * s1;
  if (count < 3 || Math.abs(det) < 1e-12) {
    return { intercept: null, slope: null, n: count };
  }
  return {
    intercept: (b0 * s2 - b1 * s1) / det,
    slope: (s0 * b1 - s1 * b0) / det,
    n: count,
  };
}

export function rdEstimate(points, h, options = {}) {
  const left = localLinearSide(points, -1, h, options);
  const right = localLinearSide(points, 1, h, options);
  return {
    estimate: left.intercept === null || right.intercept === null
      ? null
      : right.intercept - left.intercept,
    left,
    right,
  };
}

function solveLinear(matrix, vector) {
  const k = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let c = 0; c < k; c += 1) {
    let pivot = c;
    for (let r = c + 1; r < k; r += 1) {
      if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    }
    if (Math.abs(a[pivot][c]) < 1e-12) throw new Error('singular design matrix');
    [a[c], a[pivot]] = [a[pivot], a[c]];
    for (let r = 0; r < k; r += 1) {
      if (r === c) continue;
      const factor = a[r][c] / a[c][c];
      for (let j = c; j <= k; j += 1) a[r][j] -= factor * a[c][j];
    }
  }
  return a.map((row, i) => row[k] / row[i]);
}

// Global polynomial RD: one OLS over the whole support, degree-p
// polynomial in x fully interacted with treatment. The jump is the
// treatment coefficient. This is the specification Gelman & Imbens
// warn against at high degree: far-away points steer the boundary fit.
export function globalPolynomial(points, degree) {
  if (!Number.isInteger(degree) || degree < 1) {
    throw new RangeError(`degree must be a positive integer, got ${degree}`);
  }
  const rows = points.map((p) => {
    const d = p.x >= 0 ? 1 : 0;
    const row = [d];
    for (let k = 0; k <= degree; k += 1) row.push(p.x ** k);
    for (let k = 1; k <= degree; k += 1) row.push(d * p.x ** k);
    return row;
  });
  const k = rows[0].length;
  const xtx = Array.from({ length: k }, () => new Array(k).fill(0));
  const xty = new Array(k).fill(0);
  rows.forEach((row, i) => {
    for (let a = 0; a < k; a += 1) {
      xty[a] += row[a] * points[i].y;
      for (let b = 0; b < k; b += 1) xtx[a][b] += row[a] * row[b];
    }
  });
  return solveLinear(xtx, xty)[0];
}

// Counts in the bins just below and just above the cutoff: the
// density-discontinuity (McCrary-style) diagnostic in its rawest form.
export function densityCounts(points, bin = 0.05) {
  let below = 0; let above = 0;
  for (const p of points) {
    if (p.x >= -bin && p.x < 0) below += 1;
    else if (p.x >= 0 && p.x < bin) above += 1;
  }
  return { below, above, ratio: below === 0 ? null : above / below };
}

function summarise(estimates, truth) {
  return {
    mean: mean(estimates),
    bias: mean(estimates) - truth,
    sd: sd(estimates),
    rmse: Math.sqrt(mean(estimates.map((e) => (e - truth) ** 2))),
  };
}

// Paired replication: every bandwidth, degree and the placebo cutoff
// see the identical dataset in each replication.
export function bandwidthSweep({ reps = 300, n = 600, seed = 1000 } = {}) {
  const bandwidths = [0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.0];
  const degrees = [2, 4, 6];
  const byH = new Map(bandwidths.map((h) => [h, []]));
  const byDegree = new Map(degrees.map((d) => [d, []]));
  const placebo = [];
  for (let r = 0; r < reps; r += 1) {
    const points = generateRd({ seed: seed + r, n });
    for (const h of bandwidths) byH.get(h).push(rdEstimate(points, h).estimate);
    for (const d of degrees) byDegree.get(d).push(globalPolynomial(points, d));
    placebo.push(rdEstimate(points, 0.2, { cutoff: -0.4 }).estimate);
  }
  return {
    reps,
    n,
    local: bandwidths.map((h) => ({ h, ...summarise(byH.get(h), RD_TAU) })),
    global: degrees.map((degree) => ({ degree, ...summarise(byDegree.get(degree), RD_TAU) })),
    placebo: { cutoff: -0.4, h: 0.2, ...summarise(placebo, 0) },
  };
}

// Paired manipulation lab: clean and manipulated samples share seeds
// (and, by construction, unit-level draws). Donut excludes
// |x| < 0.1, wider than the sorting window, at a wider bandwidth.
export function manipulationLab({ reps = 300, n = 600, seed = 1000, manipulation = 0.35 } = {}) {
  const clean = []; const naive = []; const donut = [];
  const ratiosClean = []; const ratiosManip = [];
  for (let r = 0; r < reps; r += 1) {
    const cleanPoints = generateRd({ seed: seed + r, n });
    const manipPoints = generateRd({ seed: seed + r, n, manipulation });
    clean.push(rdEstimate(cleanPoints, 0.2).estimate);
    naive.push(rdEstimate(manipPoints, 0.2).estimate);
    donut.push(rdEstimate(manipPoints, 0.35, { donut: 0.1 }).estimate);
    ratiosClean.push(densityCounts(cleanPoints).ratio);
    ratiosManip.push(densityCounts(manipPoints).ratio);
  }
  return {
    reps,
    n,
    manipulation,
    clean: summarise(clean, RD_TAU),
    naive: summarise(naive, RD_TAU),
    donut: summarise(donut, RD_TAU),
    densityRatioClean: mean(ratiosClean),
    densityRatioManip: mean(ratiosManip),
  };
}

// ------------------------------------------------------- synthetic control
export const SC_PERIODS = 36;
export const SC_PRE = 24;
export const SC_DONORS = 19;
export const SC_TRUE_WEIGHTS = Object.freeze({ 2: 0.5, 7: 0.3, 13: 0.2 });
export const SC_EFFECT = 2;

// Planted effect path: 2 at adoption, growing 10% of base per period.
export const scEffectAt = (t, effect = SC_EFFECT) => (
  t < SC_PRE ? 0 : effect * (1 + 0.1 * (t - SC_PRE))
);
export const scMeanEffect = (effect = SC_EFFECT) => mean(
  Array.from({ length: SC_PERIODS - SC_PRE }, (_, i) => scEffectAt(SC_PRE + i, effect)),
);

export function generateSc({
  seed = 7, effect = SC_EFFECT, hullLambda = 0, contamination = 0,
} = {}) {
  const random = createRandom(seed);
  const alpha = Array.from({ length: SC_DONORS }, () => random() * 4);
  const lambda = Array.from({ length: SC_DONORS }, () => 0.4 + random() * 1.2);
  const factor = Array.from(
    { length: SC_PERIODS },
    (_, t) => 0.05 * t + 1.2 * Math.sin(t / 3.5),
  );
  const donorMean = (j, t) => alpha[j] + lambda[j] * factor[t];
  const donors = Array.from({ length: SC_DONORS }, (_, j) => (
    Array.from({ length: SC_PERIODS }, (_, t) => donorMean(j, t) + gaussian(random) * 0.2)
  ));
  const trueWeights = new Array(SC_DONORS).fill(0);
  for (const [j, w] of Object.entries(SC_TRUE_WEIGHTS)) trueWeights[Number(j)] = w;
  const treated = Array.from({ length: SC_PERIODS }, (_, t) => {
    let y = hullLambda * factor[t] + gaussian(random) * 0.2 + scEffectAt(t, effect);
    for (let j = 0; j < SC_DONORS; j += 1) y += trueWeights[j] * donorMean(j, t);
    return y;
  });
  // Contamination is applied after generation so the paired clean
  // panel differs only in the contaminated donor's post periods.
  if (contamination !== 0) {
    for (let t = SC_PRE; t < SC_PERIODS; t += 1) {
      donors[2][t] += contamination * scEffectAt(t, effect);
    }
  }
  return { donors, treated, trueWeights, alpha, lambda, factor };
}

export function projectSimplex(vector) {
  const sorted = [...vector].sort((a, b) => b - a);
  let cumulative = 0;
  let rho = 0;
  sorted.forEach((value, i) => {
    cumulative += value;
    if (value - (cumulative - 1) / (i + 1) > 0) rho = i;
  });
  const theta = (sorted.slice(0, rho + 1).reduce((s, x) => s + x, 0) - 1) / (rho + 1);
  return vector.map((value) => Math.max(value - theta, 0));
}

// Simplex-constrained least squares on pre-periods only:
//   min_w (1/T0) sum_t (y_t - sum_j w_j donor_jt)^2,  w >= 0, sum w = 1.
// FISTA with step 1/L, L from the Hessian top eigenvalue (power iteration).
// eigenvalue. Convergence is checked by the gradient mapping and
// reported, never assumed.
export function fitSynthetic(donors, y, prePeriods = SC_PRE, { maxIterations = 6000 } = {}) {
  const j = donors.length;
  if (j === 0) throw new RangeError('donor pool is empty');
  // Top eigenvalue of D'D by deterministic power iteration, with a 2%
  // safety factor because power iteration approaches it from below.
  let vector = new Array(j).fill(1 / Math.sqrt(j));
  let topEigenvalue = 0;
  for (let i = 0; i < 200; i += 1) {
    const projected = Array.from({ length: prePeriods }, (_, t) => (
      vector.reduce((sum, v, a) => sum + v * donors[a][t], 0)
    ));
    const next = donors.map((donor) => (
      donor.slice(0, prePeriods).reduce((sum, value, t) => sum + value * projected[t], 0)
    ));
    topEigenvalue = Math.sqrt(next.reduce((sum, v) => sum + v * v, 0));
    if (topEigenvalue === 0) throw new Error('donor pre-periods are all zero');
    vector = next.map((v) => v / topEigenvalue);
  }
  const lipschitz = (2 * topEigenvalue * 1.02) / prePeriods;
  const gradient = (w) => {
    const grad = new Array(j).fill(0);
    for (let t = 0; t < prePeriods; t += 1) {
      let residual = -y[t];
      for (let a = 0; a < j; a += 1) residual += w[a] * donors[a][t];
      for (let a = 0; a < j; a += 1) grad[a] += (2 * residual * donors[a][t]) / prePeriods;
    }
    return grad;
  };
  let w = new Array(j).fill(1 / j);
  let momentumPoint = [...w];
  let momentum = 1;
  let gradientMapping = Infinity;
  let iterations = 0;
  for (; iterations < maxIterations; iterations += 1) {
    const grad = gradient(momentumPoint);
    const next = projectSimplex(momentumPoint.map((v, a) => v - grad[a] / lipschitz));
    gradientMapping = Math.max(...next.map((v, a) => Math.abs(v - momentumPoint[a]))) * lipschitz;
    const nextMomentum = (1 + Math.sqrt(1 + 4 * momentum * momentum)) / 2;
    momentumPoint = next.map(
      (v, a) => v + ((momentum - 1) / nextMomentum) * (v - w[a]),
    );
    w = next;
    momentum = nextMomentum;
    if (gradientMapping < 1e-5) break;
  }
  return { weights: w, converged: gradientMapping < 1e-5, gradientMapping, iterations };
}

export function syntheticSeries(donors, weights) {
  return donors[0].map((_, t) => (
    weights.reduce((sum, w, j) => sum + w * donors[j][t], 0)
  ));
}

export function rmspe(actual, fitted, from, to) {
  const slice = actual.slice(from, to);
  return Math.sqrt(mean(slice.map((y, i) => (y - fitted[from + i]) ** 2)));
}

export function scEstimate(panel) {
  const fit = fitSynthetic(panel.donors, panel.treated);
  const synthetic = syntheticSeries(panel.donors, fit.weights);
  const gap = panel.treated.map((y, t) => y - synthetic[t]);
  const preRmspe = rmspe(panel.treated, synthetic, 0, SC_PRE);
  const postRmspe = rmspe(panel.treated, synthetic, SC_PRE, SC_PERIODS);
  return {
    ...fit,
    synthetic,
    gap,
    preRmspe,
    postRmspe,
    ratio: preRmspe === 0 ? null : postRmspe / preRmspe,
    meanGap: mean(gap.slice(SC_PRE)),
    effectiveDonors: 1 / fit.weights.reduce((s, w) => s + w * w, 0),
    topWeights: fit.weights
      .map((w, j) => ({ donor: j, weight: w }))
      .filter(({ weight }) => weight > 0.01)
      .sort((a, b) => b.weight - a.weight),
  };
}

// In-space placebos: each donor in turn is pretend-treated, fitted
// from the remaining donors (the real treated unit is never in a
// placebo donor pool). Rank p-value counts the treated unit itself,
// so with 19 donors the smallest attainable p is 1/20 = 0.05.
export function placeboSc(panel) {
  const treated = scEstimate(panel);
  const ratios = panel.donors.map((donor, j) => {
    const pool = panel.donors.filter((_, k) => k !== j);
    const fit = fitSynthetic(pool, donor);
    const synthetic = syntheticSeries(pool, fit.weights);
    const pre = rmspe(donor, synthetic, 0, SC_PRE);
    const post = rmspe(donor, synthetic, SC_PRE, SC_PERIODS);
    return pre === 0 ? null : post / pre;
  });
  const rank = 1 + ratios.filter((r) => r !== null && r >= treated.ratio).length;
  return {
    treatedRatio: treated.ratio,
    ratios,
    rank,
    pValue: rank / (panel.donors.length + 1),
    minPValue: 1 / (panel.donors.length + 1),
    maxPlaceboRatio: Math.max(...ratios.filter((r) => r !== null)),
  };
}

// Headline lab shared by the page and the showpiece. One seed, paired
// scenarios; evaluation fields compare against planted truth.
export function buildQuasiLab() {
  const cleanPoints = generateRd({ seed: 7, n: 900 });
  const manipPoints = generateRd({ seed: 7, n: 900, manipulation: 0.35 });
  const sweep = bandwidthSweep();
  const manip = manipulationLab();
  const cleanPanel = generateSc({ seed: 7 });
  const hullPanel = generateSc({ seed: 7, hullLambda: 0.9 });
  const contamPanel = generateSc({ seed: 7, contamination: 1 });
  const nullPanel = generateSc({ seed: 7, effect: 0 });
  return {
    rd: {
      cleanPoints,
      manipPoints,
      cleanAt02: rdEstimate(cleanPoints, 0.2),
      cleanAt08: rdEstimate(cleanPoints, 0.8),
      global4: globalPolynomial(cleanPoints, 4),
      global6: globalPolynomial(cleanPoints, 6),
      manipNaive: rdEstimate(manipPoints, 0.2),
      manipDonut: rdEstimate(manipPoints, 0.35, { donut: 0.1 }),
      densityClean: densityCounts(cleanPoints),
      densityManip: densityCounts(manipPoints),
      sweep,
      manip,
    },
    sc: {
      cleanPanel,
      clean: scEstimate(cleanPanel),
      hull: scEstimate(hullPanel),
      contaminated: scEstimate(contamPanel),
      null: scEstimate(nullPanel),
      placebo: placeboSc(cleanPanel),
      meanEffect: scMeanEffect(),
    },
  };
}
