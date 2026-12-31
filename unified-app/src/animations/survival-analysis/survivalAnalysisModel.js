// Survival analysis on planted hazards with known ground truth, seeded
// censoring, and every estimator implemented for real: Kaplan-Meier with
// Greenwood variance, the naive complete-case and count-censored-as-alive
// estimators it replaces, a Cox proportional-hazards fit by Newton-Raphson
// on the partial likelihood (Breslow ties, optional delayed entry for
// landmark analyses), Aalen-Johansen cumulative incidence for competing
// risks, and the immortal-time trap priced against its landmark fix.
//
// Planted truth (months): control hazard 0.10, treated hazard 0.06, so the
// hazard ratio is exactly 0.6 and proportional hazards holds in the main
// cohort. Administrative censoring at tau = 12 plus independent random
// censoring at a chosen rate. Three further planted scenarios break one
// assumption each: crossing hazards (PH false), a competing cause
// (1 - KM answers a hypothetical question), and treatment that starts at
// month 3 (ever-treated classification manufactures immortal time).
//
// Disclosed limits: hazards are exponential or piecewise-exponential so
// truth is closed-form; censoring is independent of event time given arm
// (informative censoring would bias KM too, and no estimator here fixes
// that); Cox uses one binary covariate so the partial likelihood is exact
// to optimise and its failure under crossing hazards is visible, not
// hidden inside a larger model.

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PLANTED = Object.freeze({
  controlHazard: 0.10,
  treatedHazard: 0.06,
  hazardRatio: 0.6,
  tau: 12,
  nPerArm: 400,
  censorRate: 0.05,
  seed: 7,
});

export const trueSurvival = (hazard, t) => Math.exp(-hazard * t);

const expDraw = (rand, rate) => -Math.log(1 - rand()) / rate;

// One subject: { time, event (1 = event observed, 0 = censored), x, entry }.
export function generateCohort({
  nPerArm = PLANTED.nPerArm, censorRate = PLANTED.censorRate,
  seed = PLANTED.seed, tau = PLANTED.tau,
} = {}) {
  const rand = createRandom(seed);
  const subjects = [];
  for (const [x, hazard] of [[0, PLANTED.controlHazard], [1, PLANTED.treatedHazard]]) {
    for (let i = 0; i < nPerArm; i += 1) {
      const eventTime = expDraw(rand, hazard);
      const censorTime = censorRate > 0 ? expDraw(rand, censorRate) : Infinity;
      const time = Math.min(eventTime, censorTime, tau);
      subjects.push({ time, event: eventTime <= Math.min(censorTime, tau) ? 1 : 0, x, entry: 0 });
    }
  }
  return subjects;
}

// Kaplan-Meier product-limit steps. At each distinct event time the risk
// set is everyone with entry <= t <= time (delayed entry supported);
// censored-at-t subjects are still at risk at t (events counted first),
// the standard convention.
export function kaplanMeier(subjects) {
  const eventTimes = [...new Set(subjects.filter((s) => s.event).map((s) => s.time))]
    .sort((a, b) => a - b);
  let survival = 1;
  let greenwood = 0;
  const steps = [{ t: 0, atRisk: subjects.length, events: 0, censored: 0, survival: 1, se: 0 }];
  for (const t of eventTimes) {
    const atRisk = subjects.filter((s) => s.entry <= t && s.time >= t).length;
    const events = subjects.filter((s) => s.event && s.time === t).length;
    const censored = subjects.filter((s) => !s.event && s.time === t).length;
    if (atRisk > 0) {
      survival *= 1 - events / atRisk;
      if (atRisk > events) greenwood += events / (atRisk * (atRisk - events));
    }
    steps.push({ t, atRisk, events, censored, survival, se: survival * Math.sqrt(greenwood) });
  }
  return steps;
}

export function survivalAt(steps, t) {
  let value = 1;
  for (const step of steps) {
    if (step.t > t) break;
    value = step.survival;
  }
  return value;
}

// The two naive replacements for KM at horizon tau, on one arm.
// completeCase drops everyone censored before tau: survivors who left
// early vanish from the denominator while every observed death stays, so
// survival is understated. censoredAsAlive counts 1 - deaths/n: deaths
// after censoring are never seen, so survival is overstated. KM sits
// between them because a censored subject contributes risk-set time
// exactly while observed.
export function naiveEstimates(subjects, tau = PLANTED.tau) {
  const deaths = subjects.filter((s) => s.event && s.time <= tau).length;
  const complete = subjects.filter((s) => s.event || s.time >= tau);
  const completeSurvivors = complete.filter((s) => !s.event).length;
  return {
    completeCase: complete.length ? completeSurvivors / complete.length : NaN,
    completeN: complete.length,
    censoredAsAlive: 1 - deaths / subjects.length,
    censoredBeforeTau: subjects.filter((s) => !s.event && s.time < tau).length,
    deaths,
  };
}

// Cox PH for one binary covariate by Newton-Raphson on the partial
// likelihood with Breslow tie handling and delayed entry. Returns the
// log hazard ratio, its standard error from observed information, and
// the maximised partial log-likelihood.
export function coxFit(subjects) {
  const eventTimes = [...new Set(subjects.filter((s) => s.event).map((s) => s.time))]
    .sort((a, b) => a - b);
  const riskSets = eventTimes.map((t) => {
    const risk = subjects.filter((s) => s.entry <= t && s.time >= t);
    const deaths = subjects.filter((s) => s.event && s.time === t);
    return {
      d: deaths.length,
      deathX: deaths.reduce((sum, s) => sum + s.x, 0),
      n0: risk.filter((s) => s.x === 0).length,
      n1: risk.filter((s) => s.x === 1).length,
    };
  });
  const logLik = (beta) => {
    const e = Math.exp(beta);
    return riskSets.reduce(
      (sum, r) => sum + beta * r.deathX - r.d * Math.log(r.n0 + r.n1 * e), 0,
    );
  };
  let beta = 0;
  for (let iter = 0; iter < 100; iter += 1) {
    const e = Math.exp(beta);
    let score = 0;
    let info = 0;
    for (const r of riskSets) {
      const denom = r.n0 + r.n1 * e;
      const p1 = (r.n1 * e) / denom;
      score += r.deathX - r.d * p1;
      info += r.d * p1 * (1 - p1);
    }
    if (info <= 0) break;
    const step = score / info;
    beta += step;
    if (Math.abs(step) < 1e-12) break;
  }
  const e = Math.exp(beta);
  let info = 0;
  for (const r of riskSets) {
    const p1 = (r.n1 * e) / (r.n0 + r.n1 * e);
    info += r.d * p1 * (1 - p1);
  }
  const se = info > 0 ? 1 / Math.sqrt(info) : NaN;
  return {
    beta, hazardRatio: Math.exp(beta), se,
    ciLow: Math.exp(beta - 1.96 * se), ciHigh: Math.exp(beta + 1.96 * se),
    logLik: logLik(beta), events: subjects.filter((s) => s.event).length,
  };
}

// ---- Crossing hazards: PH false by construction -------------------------
// Arm A: hazard 0.25 to month 4, then 0.03. Arm B: 0.05, then 0.18.
// Period hazard ratios (A vs B) are exactly 5 early and 1/6 late; the
// survival curves cross where cumulative hazards meet, at t = 9.33.
export const CROSSING = Object.freeze({
  switchAt: 4,
  armA: [0.25, 0.03],
  armB: [0.05, 0.18],
});

export function crossingSurvival(arm, t) {
  const [h1, h2] = arm === 'A' ? CROSSING.armA : CROSSING.armB;
  const early = Math.min(t, CROSSING.switchAt);
  return Math.exp(-h1 * early - h2 * Math.max(0, t - CROSSING.switchAt));
}

function piecewiseDraw(rand, [h1, h2], switchAt) {
  const u = -Math.log(1 - rand()); // unit exponential cumulative hazard
  return u <= h1 * switchAt ? u / h1 : switchAt + (u - h1 * switchAt) / h2;
}

export function generateCrossing({ nPerArm = 600, censorRate = 0.02, seed = 11 } = {}) {
  const rand = createRandom(seed);
  const subjects = [];
  for (const [x, hazards] of [[1, CROSSING.armA], [0, CROSSING.armB]]) {
    for (let i = 0; i < nPerArm; i += 1) {
      const eventTime = piecewiseDraw(rand, hazards, CROSSING.switchAt);
      const censorTime = expDraw(rand, censorRate);
      const time = Math.min(eventTime, censorTime, PLANTED.tau);
      subjects.push({ time, event: eventTime <= Math.min(censorTime, PLANTED.tau) ? 1 : 0, x, entry: 0 });
    }
  }
  return subjects;
}

// Period-specific Cox fits: early censors everyone at the switch;
// late is a landmark fit with delayed entry at the switch.
export function periodHazardRatios(subjects, switchAt = CROSSING.switchAt) {
  const early = subjects.map((s) => ({
    ...s, time: Math.min(s.time, switchAt), event: s.event && s.time <= switchAt ? 1 : 0,
  }));
  const late = subjects
    .filter((s) => s.time > switchAt)
    .map((s) => ({ ...s, entry: switchAt }));
  return { early: coxFit(early), late: coxFit(late), overall: coxFit(subjects) };
}

// ---- Competing risks -----------------------------------------------------
// Cause 1 hazard 0.08, cause 2 hazard 0.12. True cumulative incidence of
// cause 1 by tau is (0.08/0.20)(1 - exp(-0.20 tau)); 1 - KM treating
// cause 2 as censoring estimates 1 - exp(-0.08 tau), the incidence in a
// hypothetical world where cause 2 is abolished and cause 1 unchanged.
export const COMPETING = Object.freeze({ cause1: 0.08, cause2: 0.12 });

export const trueCif = (t) => (COMPETING.cause1 / (COMPETING.cause1 + COMPETING.cause2))
  * (1 - Math.exp(-(COMPETING.cause1 + COMPETING.cause2) * t));
export const hypotheticalOneMinusKm = (t) => 1 - Math.exp(-COMPETING.cause1 * t);

export function generateCompeting({ n = 800, censorRate = 0.02, seed = 13 } = {}) {
  const rand = createRandom(seed);
  const subjects = [];
  for (let i = 0; i < n; i += 1) {
    const t1 = expDraw(rand, COMPETING.cause1);
    const t2 = expDraw(rand, COMPETING.cause2);
    const censorTime = expDraw(rand, censorRate);
    const time = Math.min(t1, t2, censorTime, PLANTED.tau);
    let cause = 0;
    if (time === t1) cause = 1;
    else if (time === t2) cause = 2;
    subjects.push({ time, cause, event: cause === 1 ? 1 : 0, x: 0, entry: 0 });
  }
  return subjects;
}

// Aalen-Johansen: CIF increments are overall survival just before t
// times the cause-1 hazard increment d1/n at t.
export function aalenJohansen(subjects) {
  const times = [...new Set(subjects.filter((s) => s.cause > 0).map((s) => s.time))]
    .sort((a, b) => a - b);
  let survival = 1;
  let cif1 = 0;
  let cif2 = 0;
  const steps = [{ t: 0, survival: 1, cif1: 0, cif2: 0 }];
  for (const t of times) {
    const atRisk = subjects.filter((s) => s.time >= t).length;
    const d1 = subjects.filter((s) => s.cause === 1 && s.time === t).length;
    const d2 = subjects.filter((s) => s.cause === 2 && s.time === t).length;
    cif1 += survival * (d1 / atRisk);
    cif2 += survival * (d2 / atRisk);
    survival *= 1 - (d1 + d2) / atRisk;
    steps.push({ t, survival, cif1, cif2 });
  }
  return steps;
}

export function cifAt(steps, t, key = 'cif1') {
  let value = 0;
  for (const step of steps) {
    if (step.t > t) break;
    value = step[key];
  }
  return value;
}

// ---- Immortal time -------------------------------------------------------
// Everyone has hazard 0.10 forever; treatment (no effect) is offered at
// month 3 to survivors, half take it. Classifying by ever-treated from
// month 0 gifts the treated arm 3 immortal months: nobody in it can die
// before month 3 by construction. The landmark analysis (entry at 3,
// survivors only) recovers the true hazard ratio of 1.
export const IMMORTAL = Object.freeze({ hazard: 0.10, startAt: 3, uptake: 0.5 });

export function generateImmortal({ n = 1200, censorRate = 0.02, seed = 17 } = {}) {
  const rand = createRandom(seed);
  const subjects = [];
  for (let i = 0; i < n; i += 1) {
    const eventTime = expDraw(rand, IMMORTAL.hazard);
    const censorTime = expDraw(rand, censorRate);
    const time = Math.min(eventTime, censorTime, PLANTED.tau);
    const event = eventTime <= Math.min(censorTime, PLANTED.tau) ? 1 : 0;
    const survivedToStart = time > IMMORTAL.startAt;
    const treated = survivedToStart && rand() < IMMORTAL.uptake ? 1 : 0;
    subjects.push({ time, event, x: treated, entry: 0, survivedToStart });
  }
  return subjects;
}

export function immortalAnalyses(subjects) {
  const naive = coxFit(subjects);
  const landmarkSubjects = subjects
    .filter((s) => s.survivedToStart)
    .map((s) => ({ ...s, entry: IMMORTAL.startAt }));
  const landmark = coxFit(landmarkSubjects);
  const treated = subjects.filter((s) => s.x === 1);
  const control = subjects.filter((s) => s.x === 0);
  return {
    naive, landmark,
    treatedN: treated.length,
    treatedDeathsBeforeStart: treated.filter((s) => s.event && s.time <= IMMORTAL.startAt).length,
    controlDeathsBeforeStart: control.filter((s) => s.event && s.time <= IMMORTAL.startAt).length,
    naiveSurvivalAtStart: {
      treated: survivalAt(kaplanMeier(treated), IMMORTAL.startAt),
      control: survivalAt(kaplanMeier(control), IMMORTAL.startAt),
    },
    trueSurvivalAtStart: trueSurvival(IMMORTAL.hazard, IMMORTAL.startAt),
  };
}

// Mean KM / naive estimates at tau over seeded replicates, per censoring
// rate: the bias of dropping censored subjects grows with censoring,
// KM's does not (independent censoring is doing the work).
export function censoringStudy({ replicates = 60, nPerArm = 400 } = {}) {
  return [0, 0.05, 0.15].map((censorRate) => {
    let km = 0; let complete = 0; let alive = 0; let censored = 0;
    for (let r = 0; r < replicates; r += 1) {
      const cohort = generateCohort({ nPerArm, censorRate, seed: 5000 + r });
      const treated = cohort.filter((s) => s.x === 1);
      km += survivalAt(kaplanMeier(treated), PLANTED.tau);
      const naive = naiveEstimates(treated);
      complete += naive.completeCase;
      alive += naive.censoredAsAlive;
      censored += naive.censoredBeforeTau / treated.length;
    }
    return {
      censorRate,
      km: km / replicates,
      completeCase: complete / replicates,
      censoredAsAlive: alive / replicates,
      censoredShare: censored / replicates,
      truth: trueSurvival(PLANTED.treatedHazard, PLANTED.tau),
    };
  });
}

export function buildSurvivalLab() {
  const cohort = generateCohort({});
  const arms = [0, 1].map((x) => {
    const subjects = cohort.filter((s) => s.x === x);
    const steps = kaplanMeier(subjects);
    const hazard = x === 1 ? PLANTED.treatedHazard : PLANTED.controlHazard;
    return {
      x, subjects, steps,
      kmTau: survivalAt(steps, PLANTED.tau),
      truthTau: trueSurvival(hazard, PLANTED.tau),
      naive: naiveEstimates(subjects),
    };
  });
  const crossingSubjects = generateCrossing({});
  const competingSubjects = generateCompeting({});
  const ajSteps = aalenJohansen(competingSubjects);
  const oneMinusKmSteps = kaplanMeier(competingSubjects);
  return {
    cohort,
    arms,
    cox: coxFit(cohort),
    censoring: censoringStudy({}),
    crossing: {
      subjects: crossingSubjects,
      ...periodHazardRatios(crossingSubjects),
      survivalA: [4, 12].map((t) => crossingSurvival('A', t)),
      survivalB: [4, 12].map((t) => crossingSurvival('B', t)),
      crossAt: CROSSING.switchAt
        + ((CROSSING.armA[0] - CROSSING.armB[0]) * CROSSING.switchAt)
        / (CROSSING.armB[1] - CROSSING.armA[1]),
    },
    competing: {
      subjects: competingSubjects,
      ajSteps,
      cifTau: cifAt(ajSteps, PLANTED.tau),
      cif2Tau: cifAt(ajSteps, PLANTED.tau, 'cif2'),
      truthCifTau: trueCif(PLANTED.tau),
      oneMinusKmTau: 1 - survivalAt(oneMinusKmSteps, PLANTED.tau),
      hypotheticalTau: hypotheticalOneMinusKm(PLANTED.tau),
      causeCounts: [1, 2].map((c) => competingSubjects.filter((s) => s.cause === c).length),
    },
    immortal: immortalAnalyses(generateImmortal({})),
  };
}

export const SHIPPED = Object.freeze({
  nPerArm: PLANTED.nPerArm, censorRate: PLANTED.censorRate, seed: PLANTED.seed,
});
