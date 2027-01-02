// False discovery rate and Benjamini-Hochberg, exact procedures on
// planted toys with known ground truth. Conventions: one-sided
// p-values in [0, 1]; level q in (0, 1); BH rejects ranks 1..k* where
// k* is the largest rank with p_(k) <= k q / m (step-up, ties at the
// line reject); FDP is defined as 0 when nothing is rejected, so
// FDR = E[FDP]. Ground truth (isNull) is used only by the labelled
// evaluation function, never by any procedure. Invalid inputs throw
// RangeError; the only caps are the disclosed adjusted-p-value cap at
// 1 and the Storey pi0 cap at 1, both reported, never silent.

export const SHIPPED = Object.freeze({
  q: 0.1, m0: 900, m1: 100, altPower: 6, seed: 47, lambda: 0.5,
});

function checkPValues(pValues) {
  if (!Array.isArray(pValues) || pValues.length === 0) {
    throw new RangeError('pValues must be a non-empty array');
  }
  for (const p of pValues) {
    if (!Number.isFinite(p) || p < 0 || p > 1) {
      throw new RangeError(`every p-value must lie in [0, 1], got ${p}`);
    }
  }
}
function checkLevel(q) {
  if (!Number.isFinite(q) || q <= 0 || q >= 1) {
    throw new RangeError(`level q must lie in (0, 1), got ${q}`);
  }
}
function checkCount(name, v, min = 0) {
  if (!Number.isInteger(v) || v < min) {
    throw new RangeError(`${name} must be an integer >= ${min}, got ${v}`);
  }
}

export function harmonic(m) {
  checkCount('m', m, 1);
  let h = 0;
  for (let i = 1; i <= m; i += 1) h += 1 / i;
  return h;
}

// The BH critical line at a rank: threshold grows with rank, which is
// the whole mechanism. Rank 1 faces Bonferroni; rank k faces k times
// that, because k discoveries can afford k times the false budget.
export function bhThreshold(rank, m, q) {
  checkCount('rank', rank, 1); checkCount('m', m, 1); checkLevel(q);
  if (rank > m) throw new RangeError(`rank ${rank} exceeds m ${m}`);
  return (rank / m) * q;
}

function sortedEntries(pValues) {
  return pValues
    .map((p, index) => ({ p, index }))
    .sort((a, b) => (a.p - b.p) || (a.index - b.index))
    .map((entry, i) => ({ ...entry, rank: i + 1 }));
}

// Step-up core shared by BH and BY (BY is BH at level q / H_m).
function stepUp(pValues, level) {
  const m = pValues.length;
  const sorted = sortedEntries(pValues).map((entry) => ({
    ...entry,
    threshold: (entry.rank / m) * level,
    passesOwn: entry.p <= (entry.rank / m) * level + 1e-12,
  }));
  let kStar = 0;
  for (const entry of sorted) if (entry.passesOwn) kStar = entry.rank;
  const rejected = sorted.slice(0, kStar);
  return {
    m,
    level,
    sorted,
    kStar,
    rejections: kStar,
    cutoff: kStar > 0 ? sorted[kStar - 1].p : 0,
    thresholdAtKStar: kStar > 0 ? (kStar / m) * level : 0,
    rejectedIndices: rejected.map((e) => e.index).sort((a, b) => a - b),
  };
}

export function benjaminiHochberg(pValues, q = SHIPPED.q) {
  checkPValues(pValues); checkLevel(q);
  return { ...stepUp(pValues, q), q };
}

export function benjaminiYekutieli(pValues, q = SHIPPED.q) {
  checkPValues(pValues); checkLevel(q);
  const factor = harmonic(pValues.length);
  return { ...stepUp(pValues, q / factor), q, factor, effectiveLevel: q / factor };
}

// FWER procedures. Bonferroni: one flat threshold q / m. Holm:
// step-down, thresholds q / (m - rank + 1), stop at first failure.
// Holm rejects a superset of Bonferroni at the same FWER guarantee.
export function bonferroni(pValues, q = SHIPPED.q) {
  checkPValues(pValues); checkLevel(q);
  const m = pValues.length;
  const threshold = q / m;
  const rejectedIndices = pValues
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => p <= threshold + 1e-12)
    .map(({ index }) => index);
  return { m, q, threshold, rejections: rejectedIndices.length, rejectedIndices };
}

export function holm(pValues, q = SHIPPED.q) {
  checkPValues(pValues); checkLevel(q);
  const m = pValues.length;
  const sorted = sortedEntries(pValues).map((entry) => ({
    ...entry,
    threshold: q / (m - entry.rank + 1),
  }));
  let rejections = 0;
  for (const entry of sorted) {
    if (entry.p <= entry.threshold + 1e-12) rejections += 1;
    else break;
  }
  return {
    m, q, sorted, rejections,
    rejectedIndices: sorted.slice(0, rejections).map((e) => e.index).sort((a, b) => a - b),
  };
}

// Adjusted p-values (q-values for BH), returned in original order.
// BH: q_(i) = min_{k >= i} m p_(k) / k, capped at 1 (disclosed cap).
// The right-to-left minimum enforces monotonicity, so equal p-values
// get equal q-values and q_(i) <= q exactly when BH at level q
// rejects rank i. BY multiplies by H_m; Bonferroni is m p; Holm is
// the step-down analogue max_{k <= i} (m - k + 1) p_(k).
export function adjustedPValues(pValues, method = 'bh') {
  checkPValues(pValues);
  if (!['bh', 'by', 'bonferroni', 'holm'].includes(method)) {
    throw new RangeError(`unknown method ${method}`);
  }
  const m = pValues.length;
  const sorted = sortedEntries(pValues);
  const adjustedSorted = new Array(m);
  if (method === 'bonferroni') {
    sorted.forEach((e, i) => { adjustedSorted[i] = Math.min(1, m * e.p); });
  } else if (method === 'holm') {
    let running = 0;
    sorted.forEach((e, i) => {
      running = Math.max(running, (m - e.rank + 1) * e.p);
      adjustedSorted[i] = Math.min(1, running);
    });
  } else {
    const factor = method === 'by' ? harmonic(m) : 1;
    let running = Infinity;
    for (let i = m - 1; i >= 0; i -= 1) {
      running = Math.min(running, (factor * m * sorted[i].p) / sorted[i].rank);
      adjustedSorted[i] = Math.min(1, running);
    }
  }
  const out = new Array(m);
  sorted.forEach((e, i) => { out[e.index] = adjustedSorted[i]; });
  return out;
}

export function qValues(pValues) {
  return adjustedPValues(pValues, 'bh');
}

// Storey pi0 estimate at tuning lambda: null p-values are uniform,
// so the fraction above lambda estimates pi0 (1 - lambda) / (1 -
// lambda) = pi0, inflated by any alternatives hiding above lambda.
// The cap at 1 is part of the estimator definition and is reported.
export function storeyPi0(pValues, lambda = SHIPPED.lambda) {
  checkPValues(pValues);
  if (!Number.isFinite(lambda) || lambda < 0 || lambda >= 1) {
    throw new RangeError(`lambda must lie in [0, 1), got ${lambda}`);
  }
  const m = pValues.length;
  const countAbove = pValues.filter((p) => p > lambda).length;
  const raw = countAbove / (m * (1 - lambda));
  return {
    m, lambda, countAbove, raw,
    estimate: Math.min(1, raw),
    capped: raw > 1,
  };
}

// Adaptive BH: BH at level q / pi0hat. If pi0hat is 0 the level is
// undefined, so this throws rather than silently rejecting all.
export function adaptiveBH(pValues, q = SHIPPED.q, lambda = SHIPPED.lambda) {
  checkPValues(pValues); checkLevel(q);
  const pi0 = storeyPi0(pValues, lambda);
  if (pi0.estimate <= 0) {
    throw new RangeError('pi0 estimate is 0: adaptive level q / pi0hat is undefined');
  }
  const level = Math.min(1, q / pi0.estimate);
  return { ...stepUp(pValues, level), q, pi0, level, levelCapped: q / pi0.estimate > 1 };
}

// Labelled evaluation against planted ground truth. This is the only
// function that sees isNull; procedures above never do.
export function evaluateRejections(rejectedIndices, isNull) {
  if (!Array.isArray(isNull) || isNull.length === 0) {
    throw new RangeError('isNull must be a non-empty array');
  }
  if (!Array.isArray(rejectedIndices)) throw new RangeError('rejectedIndices must be an array');
  const seen = new Set();
  let falseDiscoveries = 0;
  for (const index of rejectedIndices) {
    checkCount('index', index);
    if (index >= isNull.length) throw new RangeError(`index ${index} out of range`);
    if (seen.has(index)) throw new RangeError(`duplicate rejected index ${index}`);
    seen.add(index);
    if (isNull[index]) falseDiscoveries += 1;
  }
  const rejections = rejectedIndices.length;
  const trueDiscoveries = rejections - falseDiscoveries;
  const alternatives = isNull.filter((v) => !v).length;
  return {
    rejections,
    falseDiscoveries,
    trueDiscoveries,
    alternatives,
    fdp: rejections > 0 ? falseDiscoveries / rejections : 0,
    power: alternatives > 0 ? trueDiscoveries / alternatives : 0,
  };
}

// Per-comparison error priced: m independent true-null tests each at
// alpha. Expectation needs no independence; the at-least-one
// probability does, and says so.
export function perComparisonFacts(m, alpha) {
  checkCount('m', m, 1); checkLevel(alpha);
  return {
    m, alpha,
    expectedFalsePositives: m * alpha,
    probNoneIndependent: (1 - alpha) ** m,
    probAtLeastOneIndependent: 1 - (1 - alpha) ** m,
  };
}

// Hand-planted m = 20 set, listed sorted for teaching: 15 nulls,
// 5 alternatives (pi0 = 0.75). Ranks 4 and 5 sit above their own BH
// line at q = 0.1 yet are rejected because rank 6 passes: step-up
// reaches back. One of the six rejections is false, so this single
// run's FDP = 1/6 > q, which FDR control permits.
export function plantedHandToy() {
  const entries = [
    [0.0005, false], [0.002, false], [0.0055, false], [0.024, true],
    [0.026, false], [0.029, false], [0.06, true], [0.09, true],
    [0.15, true], [0.22, true], [0.31, true], [0.4, true],
    [0.48, true], [0.55, true], [0.63, true], [0.71, true],
    [0.78, true], [0.85, true], [0.92, true], [0.97, true],
  ];
  return {
    pValues: entries.map(([p]) => p),
    isNull: entries.map(([, isNull]) => isNull),
  };
}

// Deterministic seeded RNG (mulberry32). No Math.random anywhere:
// every simulated number on the page replays exactly.
export function createSeededRandom(seed) {
  checkCount('seed', seed);
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Planted large toy: m0 nulls with uniform p-values, m1 alternatives
// with p = U^altPower (small p-values, known truth). Dependence is a
// common-shock mixture on the nulls only: with probability
// `dependence` a null copies one shared uniform, else draws its own.
// Marginals stay exactly uniform; dependence is positive.
export function generatePlanted({
  m0 = SHIPPED.m0, m1 = SHIPPED.m1, altPower = SHIPPED.altPower,
  seed = SHIPPED.seed, dependence = 0,
} = {}) {
  checkCount('m0', m0); checkCount('m1', m1);
  if (m0 + m1 === 0) throw new RangeError('need at least one hypothesis');
  if (!Number.isFinite(altPower) || altPower <= 0) {
    throw new RangeError(`altPower must be positive, got ${altPower}`);
  }
  if (!Number.isFinite(dependence) || dependence < 0 || dependence >= 1) {
    throw new RangeError(`dependence must lie in [0, 1), got ${dependence}`);
  }
  const random = createSeededRandom(seed);
  const shared = random();
  const pValues = [];
  const isNull = [];
  for (let i = 0; i < m0; i += 1) {
    pValues.push(random() < dependence ? shared : random());
    isNull.push(true);
  }
  for (let i = 0; i < m1; i += 1) {
    pValues.push(random() ** altPower);
    isNull.push(false);
  }
  return { pValues, isNull, m0, m1, pi0: m0 / (m0 + m1) };
}

function procedureSummary(pValues, isNull, q, lambda) {
  const bh = benjaminiHochberg(pValues, q);
  const by = benjaminiYekutieli(pValues, q);
  const bonf = bonferroni(pValues, q);
  const holmResult = holm(pValues, q);
  const adaptive = adaptiveBH(pValues, q, lambda);
  const score = (result) => evaluateRejections(result.rejectedIndices, isNull);
  return {
    bh, by, bonferroni: bonf, holm: holmResult, adaptive,
    bhScore: score(bh), byScore: score(by),
    bonferroniScore: score(bonf), holmScore: score(holmResult),
    adaptiveScore: score(adaptive),
    pi0Estimate: adaptive.pi0,
  };
}

// FDP variability across seeded replicates: FDR is the mean of FDP,
// and this measures how far a single run's FDP strays from it.
export function fdpVariability({
  m0, m1, altPower = SHIPPED.altPower, q = SHIPPED.q,
  replicates = 2000, seed = 1000, dependence = 0,
} = {}) {
  checkCount('replicates', replicates, 1);
  const fdps = [];
  let rejectionTotal = 0;
  let zeroRejections = 0;
  for (let r = 0; r < replicates; r += 1) {
    const { pValues, isNull } = generatePlanted({
      m0, m1, altPower, seed: seed + r, dependence,
    });
    const bh = benjaminiHochberg(pValues, q);
    const score = evaluateRejections(bh.rejectedIndices, isNull);
    fdps.push(score.fdp);
    rejectionTotal += score.rejections;
    if (score.rejections === 0) zeroRejections += 1;
  }
  const meanFdp = fdps.reduce((a, b) => a + b, 0) / replicates;
  const sdFdp = Math.sqrt(
    fdps.reduce((a, b) => a + (b - meanFdp) ** 2, 0) / replicates,
  );
  const sorted = [...fdps].sort((a, b) => a - b);
  const quantile = (prob) => sorted[Math.min(replicates - 1, Math.floor(prob * replicates))];
  return {
    m0, m1, q, replicates, dependence,
    meanFdp, sdFdp,
    p90Fdp: quantile(0.9),
    p99Fdp: quantile(0.99),
    probFdpAbove2q: fdps.filter((v) => v > 2 * q).length / replicates,
    meanRejections: rejectionTotal / replicates,
    probZeroRejections: zeroRejections / replicates,
  };
}

// Exact arbitrary-dependence counterexample. All m hypotheses null.
// For each nonempty subset S, with probability q / (m C(m-1, |S|-1))
// the p-values in S equal |S| q / m and the rest equal 1; remaining
// probability sits on all-ones. Marginals are exactly uniform at the
// grid points (P(p_i <= k q / m) = k q / m), yet BH rejects in every
// nonempty state, so FDR = q H_m > q. BY at q / H_m rejects in no
// state here. This is the dependence BH does not survive, and the
// H_m price BY pays to survive it.
export function arbitraryDependenceCounterexample(m = 3, q = 0.1) {
  checkCount('m', m, 1); checkLevel(q);
  if (m > 10) throw new RangeError(`m must be <= 10 for exact subset enumeration, got ${m}`);
  const factor = harmonic(m);
  if (q * factor >= 1) {
    throw new RangeError(`need q * H_m < 1 for the construction, got ${q * factor}`);
  }
  const choose = (n, k) => {
    let out = 1;
    for (let i = 1; i <= k; i += 1) out = (out * (n - k + i)) / i;
    return out;
  };
  const states = [];
  for (let mask = 1; mask < 2 ** m; mask += 1) {
    const size = [...Array(m).keys()].filter((i) => mask & (1 << i)).length;
    const prob = q / (m * choose(m - 1, size - 1));
    const pValues = [...Array(m).keys()].map(
      (i) => (mask & (1 << i) ? (size * q) / m : 1),
    );
    states.push({ prob, pValues });
  }
  const restProb = 1 - states.reduce((a, s) => a + s.prob, 0);
  states.push({ prob: restProb, pValues: Array(m).fill(1) });
  // All null, so FDP is 1 exactly when the procedure rejects.
  const fdrOf = (run) => states.reduce(
    (a, s) => a + (run(s.pValues).rejections > 0 ? s.prob : 0), 0,
  );
  return {
    m, q, factor, states,
    bhFdr: fdrOf((p) => benjaminiHochberg(p, q)),
    byFdr: fdrOf((p) => benjaminiYekutieli(p, q)),
    bonferroniFwer: fdrOf((p) => bonferroni(p, q)),
  };
}

// Perfect positive dependence, exact: all m nulls share one uniform
// p-value U. BH rejects all m when U <= q and none otherwise, so FDP
// is 1 with probability q and 0 otherwise: FDR = q exactly, and the
// realised FDP is never anywhere near q.
export function commonShockFacts(m = 100, q = SHIPPED.q) {
  checkCount('m', m, 1); checkLevel(q);
  return {
    m, q,
    fdr: q,
    fdpWhenReject: 1,
    probRejectAll: q,
    sdFdp: Math.sqrt(q * (1 - q)),
  };
}

let cachedLab = null;
export function buildFdrLab() {
  if (cachedLab) return cachedLab;
  const hand = plantedHandToy();
  const handSummary = procedureSummary(hand.pValues, hand.isNull, SHIPPED.q, SHIPPED.lambda);
  const large = generatePlanted();
  const largeSummary = procedureSummary(large.pValues, large.isNull, SHIPPED.q, SHIPPED.lambda);
  const manySignals = generatePlanted({ m0: 500, m1: 500, seed: SHIPPED.seed });
  const manySummary = procedureSummary(
    manySignals.pValues, manySignals.isNull, SHIPPED.q, SHIPPED.lambda,
  );
  const lab = {
    shipped: SHIPPED,
    hand: { ...hand, ...handSummary, qValues: qValues(hand.pValues) },
    large: { pi0: large.pi0, ...largeSummary },
    manySignals: { pi0: manySignals.pi0, ...manySummary },
    perComparison: perComparisonFacts(1000, 0.05),
    variabilityLarge: fdpVariability({ m0: 900, m1: 100, seed: 1000 }),
    variabilityFew: fdpVariability({ m0: 45, m1: 5, altPower: 3, seed: 3000 }),
    variabilityIndependent200: fdpVariability({ m0: 180, m1: 20, seed: 5000 }),
    variabilityDependent200: fdpVariability({
      m0: 180, m1: 20, seed: 5000, dependence: 0.5,
    }),
    counterexample2: arbitraryDependenceCounterexample(2, 0.1),
    counterexample3: arbitraryDependenceCounterexample(3, 0.1),
    commonShock: commonShockFacts(100, SHIPPED.q),
    harmonic20: harmonic(20),
    harmonic1000: harmonic(1000),
  };
  cachedLab = lab;
  return lab;
}
