// Hidden Markov model on an exact discrete-state toy with planted truth.
//
// Three hidden states, three observation symbols. State k emits symbol k
// with probability `emissionMatch` and each other symbol with the rest
// split evenly; the chain stays put with probability `selfTransition` and
// switches to each other state with the rest split evenly. The prior is
// uniform, which is also the stationary distribution of this symmetric
// chain. Truth is planted and seeded, so filtering, smoothing and Viterbi
// accuracy are measured against known states, not asserted.
//
// Inference given parameters is exact: scaled forward-backward for the
// likelihood, filtered and smoothed marginals, log-space Viterbi for the
// single most likely joint path. Baum-Welch (EM) estimates parameters and
// inherits every EM caveat from the mixtures lesson, plus its own:
// state labels are arbitrary (permuted parameters have identical
// likelihood), identical emission rows make states unidentifiable
// (posterior stays at the stationary distribution whatever is observed),
// dwell times are forced geometric with mode one, and the naive unscaled
// forward recursion underflows to exactly zero on long sequences while
// the scaled/log version stays finite.
//
// Disclosed simplifications: discrete symbols, symmetric planted
// parameters, known state count, and exact inference only because the
// state space is tiny. Continuous emissions, unknown K and semi-Markov
// durations need machinery this toy names but does not build.

export const NUM_STATES = 3;
export const NUM_SYMBOLS = 3;
export const DEFAULT_EMISSION_MATCH = 0.55;
export const DEFAULT_SELF_TRANSITION = 0.85;
export const DEFAULT_LENGTH = 60;
export const DEFAULT_SEED = 7;

export function createRandom(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const normalize = (row) => {
  const sum = row.reduce((s, v) => s + v, 0);
  return row.map((v) => v / sum);
};

// Symmetric planted parameters: the whole toy in two numbers, so every
// control moves a quantity the reader can name.
export function trueParams({
  emissionMatch = DEFAULT_EMISSION_MATCH,
  selfTransition = DEFAULT_SELF_TRANSITION,
} = {}) {
  const offA = (1 - selfTransition) / (NUM_STATES - 1);
  const offB = (1 - emissionMatch) / (NUM_SYMBOLS - 1);
  return {
    pi: Array(NUM_STATES).fill(1 / NUM_STATES),
    A: Array.from({ length: NUM_STATES }, (_, i) => (
      Array.from({ length: NUM_STATES }, (_, j) => (i === j ? selfTransition : offA))
    )),
    B: Array.from({ length: NUM_STATES }, (_, i) => (
      Array.from({ length: NUM_SYMBOLS }, (_, j) => (i === j ? emissionMatch : offB))
    )),
  };
}

function draw(random, probs) {
  const u = random();
  let acc = 0;
  for (let i = 0; i < probs.length; i += 1) {
    acc += probs[i];
    if (u < acc) return i;
  }
  return probs.length - 1;
}

// One seeded sequence with planted states. With minDwell > 0 the state
// process is semi-Markov instead: a state must dwell at least minDwell
// steps, then exits with hazard `dwellHazard` per step. No HMM transition
// matrix can represent that; the duration experiment prices the mismatch.
export function simulate({
  seed = DEFAULT_SEED,
  length = DEFAULT_LENGTH,
  params = trueParams(),
  minDwell = 0,
  dwellHazard = 0.3,
} = {}) {
  const random = createRandom(seed);
  const states = [];
  const observations = [];
  let state = draw(random, params.pi);
  let dwell = 1;
  for (let t = 0; t < length; t += 1) {
    if (t > 0) {
      if (minDwell > 0) {
        if (dwell >= minDwell && random() < dwellHazard) {
          const others = [0, 1, 2].filter((s) => s !== state);
          state = others[Math.floor(random() * others.length)];
          dwell = 1;
        } else {
          dwell += 1;
        }
      } else {
        const next = draw(random, params.A[state]);
        dwell = next === state ? dwell + 1 : 1;
        state = next;
      }
    }
    states.push(state);
    observations.push(draw(random, params.B[state]));
  }
  return { states, observations };
}

// Scaled forward-backward. alpha rows are renormalised each step and the
// log-likelihood accumulates the log scale factors, so sequences of any
// length stay finite. gamma is the smoothed marginal P(z_t | all obs);
// filtered is P(z_t | obs up to t); xi holds pairwise smoothed counts.
export function forwardBackward(observations, params) {
  const T = observations.length;
  const K = params.pi.length;
  const alpha = [];
  const scales = [];
  let logLikelihood = 0;
  for (let t = 0; t < T; t += 1) {
    const row = new Array(K);
    for (let j = 0; j < K; j += 1) {
      const prior = t === 0
        ? params.pi[j]
        : alpha[t - 1].reduce((s, a, i) => s + a * params.A[i][j], 0);
      row[j] = prior * params.B[j][observations[t]];
    }
    const scale = row.reduce((s, v) => s + v, 0);
    scales.push(scale);
    logLikelihood += Math.log(scale);
    alpha.push(row.map((v) => v / scale));
  }
  const beta = new Array(T);
  beta[T - 1] = Array(K).fill(1);
  for (let t = T - 2; t >= 0; t -= 1) {
    beta[t] = Array.from({ length: K }, (_, i) => (
      params.A[i].reduce(
        (s, aij, j) => s + aij * params.B[j][observations[t + 1]] * beta[t + 1][j],
        0,
      ) / scales[t + 1]
    ));
  }
  const gamma = alpha.map((row, t) => normalize(row.map((a, i) => a * beta[t][i])));
  const xi = [];
  const xiCounts = Array.from({ length: K }, () => Array(K).fill(0));
  for (let t = 0; t < T - 1; t += 1) {
    const mat = Array.from({ length: K }, (_, i) => (
      Array.from({ length: K }, (_, j) => (
        alpha[t][i] * params.A[i][j] * params.B[j][observations[t + 1]] * beta[t + 1][j]
        / scales[t + 1]
      ))
    ));
    const total = mat.flat().reduce((s, v) => s + v, 0);
    const scaled = mat.map((row) => row.map((v) => v / total));
    xi.push(scaled);
    for (let i = 0; i < K; i += 1) {
      for (let j = 0; j < K; j += 1) xiCounts[i][j] += scaled[i][j];
    }
  }
  return { alpha, beta, gamma, xi, xiCounts, scales, logLikelihood, filtered: alpha };
}

// Log-space Viterbi: the single joint path with highest probability.
// That is a different question from the most likely state at each time,
// and the two answers disagree at a measurable rate.
export function viterbi(observations, params) {
  const T = observations.length;
  const K = params.pi.length;
  const log = (v) => Math.log(Math.max(v, 1e-300));
  let delta = params.pi.map((p, i) => log(p) + log(params.B[i][observations[0]]));
  const back = [];
  for (let t = 1; t < T; t += 1) {
    const next = new Array(K);
    const ptr = new Array(K);
    for (let j = 0; j < K; j += 1) {
      let best = -Infinity;
      let arg = 0;
      for (let i = 0; i < K; i += 1) {
        const v = delta[i] + log(params.A[i][j]);
        if (v > best) { best = v; arg = i; }
      }
      next[j] = best + log(params.B[j][observations[t]]);
      ptr[j] = arg;
    }
    delta = next;
    back.push(ptr);
  }
  let last = 0;
  for (let i = 1; i < K; i += 1) if (delta[i] > delta[last]) last = i;
  const path = new Array(T);
  path[T - 1] = last;
  for (let t = T - 2; t >= 0; t -= 1) path[t] = back[t][path[t + 1]];
  return { path, logProbability: delta[last] };
}

// Joint log-probability of one named path, for brute-force checks.
export function pathLogProbability(states, observations, params) {
  const log = (v) => Math.log(Math.max(v, 1e-300));
  let total = log(params.pi[states[0]]) + log(params.B[states[0]][observations[0]]);
  for (let t = 1; t < states.length; t += 1) {
    total += log(params.A[states[t - 1]][states[t]])
      + log(params.B[states[t]][observations[t]]);
  }
  return total;
}

// Exact enumeration over all K^T paths. Only sane for short sequences;
// it is the ground truth the recursions are tested against.
export function bruteForce(observations, params) {
  const T = observations.length;
  const K = params.pi.length;
  let likelihood = 0;
  let bestLog = -Infinity;
  let bestPath = null;
  const gamma = Array.from({ length: T }, () => Array(K).fill(0));
  const total = K ** T;
  for (let code = 0; code < total; code += 1) {
    const path = [];
    let rest = code;
    for (let t = 0; t < T; t += 1) { path.push(rest % K); rest = Math.floor(rest / K); }
    const logP = pathLogProbability(path, observations, params);
    const p = Math.exp(logP);
    likelihood += p;
    for (let t = 0; t < T; t += 1) gamma[t][path[t]] += p;
    if (logP > bestLog) { bestLog = logP; bestPath = path; }
  }
  return {
    logLikelihood: Math.log(likelihood),
    gamma: gamma.map(normalize),
    bestPath,
    bestLogProbability: bestLog,
  };
}

// The naive unscaled forward recursion, kept deliberately broken: alpha
// shrinks by roughly the per-step predictive probability each step and
// underflows to exactly zero. Returns where it died.
export function naiveForward(observations, params) {
  const K = params.pi.length;
  let alpha = params.pi.map((p, i) => p * params.B[i][observations[0]]);
  let firstZeroStep = alpha.reduce((s, v) => s + v, 0) === 0 ? 0 : -1;
  let firstDenormalStep = -1;
  for (let t = 1; t < observations.length; t += 1) {
    alpha = Array.from({ length: K }, (_, j) => (
      alpha.reduce((s, a, i) => s + a * params.A[i][j], 0)
      * params.B[j][observations[t]]
    ));
    const sum = alpha.reduce((s, v) => s + v, 0);
    if (firstDenormalStep < 0 && sum > 0 && sum < 2.2250738585072014e-308) {
      firstDenormalStep = t;
    }
    if (firstZeroStep < 0 && sum === 0) firstZeroStep = t;
  }
  return {
    finalSum: alpha.reduce((s, v) => s + v, 0),
    firstZeroStep,
    firstDenormalStep,
  };
}

// Baum-Welch EM. Log-likelihood history is returned so monotonicity is
// checked, not claimed. A tiny floor keeps logs finite without breaking
// exact symmetry of a symmetric initialisation.
export function baumWelch(observations, initParams, { iterations = 80 } = {}) {
  const K = initParams.pi.length;
  const M = initParams.B[0].length;
  let params = {
    pi: [...initParams.pi],
    A: initParams.A.map((row) => [...row]),
    B: initParams.B.map((row) => [...row]),
  };
  const logLikelihoodHistory = [];
  for (let iter = 0; iter < iterations; iter += 1) {
    const { gamma, xiCounts, logLikelihood } = forwardBackward(observations, params);
    logLikelihoodHistory.push(logLikelihood);
    const pi = normalize(gamma[0].map((v) => v + 1e-12));
    const A = xiCounts.map((row) => normalize(row.map((v) => v + 1e-12)));
    const emissionCounts = Array.from({ length: K }, () => Array(M).fill(1e-12));
    gamma.forEach((row, t) => {
      for (let i = 0; i < K; i += 1) emissionCounts[i][observations[t]] += row[i];
    });
    const B = emissionCounts.map(normalize);
    params = { pi, A, B };
  }
  const final = forwardBackward(observations, params);
  logLikelihoodHistory.push(final.logLikelihood);
  return { params, logLikelihoodHistory, logLikelihood: final.logLikelihood, gamma: final.gamma };
}

export function permuteParams(params, perm) {
  return {
    pi: perm.map((i) => params.pi[i]),
    A: perm.map((i) => perm.map((j) => params.A[i][j])),
    B: perm.map((i) => [...params.B[i]]),
  };
}

const argmax = (row) => row.indexOf(Math.max(...row));
const accuracy = (path, truth) => (
  path.reduce((s, v, t) => s + (v === truth[t] ? 1 : 0), 0) / truth.length
);

export const PERMUTATIONS = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
];

// Accuracy after the best relabelling: the only fair score for a fitted
// model, since state names carry no information.
export function bestPermutationAccuracy(path, truth) {
  return Math.max(...PERMUTATIONS.map((perm) => (
    accuracy(path.map((s) => perm[s]), truth)
  )));
}

// One sequence decoded three ways at known parameters, scored against
// planted truth. The disagreement count is the lesson in one number:
// the best joint path is not the per-step best marginal.
export function decode({ seed = DEFAULT_SEED, length = DEFAULT_LENGTH, params = trueParams() } = {}) {
  const { states, observations } = simulate({ seed, length, params });
  const fb = forwardBackward(observations, params);
  const vit = viterbi(observations, params);
  const filteredPath = fb.filtered.map(argmax);
  const smoothedPath = fb.gamma.map(argmax);
  return {
    states,
    observations,
    filtered: fb.filtered,
    smoothed: fb.gamma,
    filteredPath,
    smoothedPath,
    viterbiPath: vit.path,
    logLikelihood: fb.logLikelihood,
    filterAccuracy: accuracy(filteredPath, states),
    smoothAccuracy: accuracy(smoothedPath, states),
    viterbiAccuracy: accuracy(vit.path, states),
    disagreement: vit.path.reduce(
      (s, v, t) => s + (v !== smoothedPath[t] ? 1 : 0), 0,
    ) / length,
  };
}

// Monte Carlo over seeded sequences at known parameters: the three
// decoders priced on identical streams.
export function evaluate({
  reps = 200,
  seed = DEFAULT_SEED,
  length = DEFAULT_LENGTH,
  emissionMatch = DEFAULT_EMISSION_MATCH,
  selfTransition = DEFAULT_SELF_TRANSITION,
} = {}) {
  const params = trueParams({ emissionMatch, selfTransition });
  let filter = 0; let smooth = 0; let vit = 0; let disagree = 0;
  let logLikPerStep = 0; let switchRate = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const d = decode({ seed: seed * 100003 + rep, length, params });
    filter += d.filterAccuracy;
    smooth += d.smoothAccuracy;
    vit += d.viterbiAccuracy;
    disagree += d.disagreement;
    logLikPerStep += d.logLikelihood / length;
    switchRate += d.states.reduce(
      (s, v, t) => s + (t > 0 && v !== d.states[t - 1] ? 1 : 0), 0,
    ) / (length - 1);
  }
  return {
    reps,
    filterAccuracy: filter / reps,
    smoothAccuracy: smooth / reps,
    viterbiAccuracy: vit / reps,
    disagreementRate: disagree / reps,
    logLikelihoodPerStep: logLikPerStep / reps,
    switchRate: switchRate / reps,
  };
}

// Identical emission rows: observations carry zero information about the
// state, so filtered and smoothed posteriors sit exactly at the
// stationary distribution whatever was observed, and the likelihood is
// the same for every relabelling because there is nothing to label.
export function identifiabilityExperiment({
  seed = DEFAULT_SEED,
  length = DEFAULT_LENGTH,
  emissionMatch = DEFAULT_EMISSION_MATCH,
  selfTransition = DEFAULT_SELF_TRANSITION,
} = {}) {
  const truth = trueParams({ emissionMatch, selfTransition });
  const { states, observations } = simulate({ seed, length, params: truth });
  const meanRow = Array.from({ length: NUM_SYMBOLS }, (_, m) => (
    truth.B.reduce((s, row) => s + row[m], 0) / NUM_STATES
  ));
  const flat = {
    pi: [...truth.pi],
    A: truth.A.map((row) => [...row]),
    B: Array.from({ length: NUM_STATES }, () => [...meanRow]),
  };
  const fb = forwardBackward(observations, flat);
  const maxDeviation = Math.max(
    ...fb.gamma.flatMap((row) => row.map((v) => Math.abs(v - 1 / NUM_STATES))),
    ...fb.filtered.flatMap((row) => row.map((v) => Math.abs(v - 1 / NUM_STATES))),
  );
  // Same observations, a second sequence: likelihood per symbol depends
  // only on symbol counts through the shared row, never on states.
  const other = simulate({ seed: seed + 999, length, params: truth });
  const otherFb = forwardBackward(other.observations, flat);
  const countLogLik = (obs) => obs.reduce((s, o) => s + Math.log(meanRow[o]), 0);
  return {
    states,
    observations,
    maxDeviation,
    logLikelihood: fb.logLikelihood,
    countLogLikelihood: countLogLik(observations),
    otherLogLikelihood: otherFb.logLikelihood,
    otherCountLogLikelihood: countLogLik(other.observations),
    smoothed: fb.gamma,
  };
}

// Dwell times: an HMM implies P(dwell = d) = a^(d-1) (1-a), mode at one
// however sticky the chain. Planted semi-Markov durations with a minimum
// dwell cannot be represented; matching the mean dwell still leaves the
// short-dwell mass wildly wrong, and Baum-Welch fitted on such data
// inherits the same geometric shape.
export function durationExperiment({
  seed = DEFAULT_SEED,
  length = 900,
  minDwell = 5,
  dwellHazard = 0.3,
  emissionMatch = DEFAULT_EMISSION_MATCH,
} = {}) {
  const params = trueParams({ emissionMatch, selfTransition: 0.85 });
  const { states, observations } = simulate({
    seed, length, params, minDwell, dwellHazard,
  });
  const dwells = [];
  let run = 1;
  for (let t = 1; t < length; t += 1) {
    if (states[t] === states[t - 1]) run += 1;
    else { dwells.push(run); run = 1; }
  }
  dwells.push(run);
  const meanDwell = dwells.reduce((s, v) => s + v, 0) / dwells.length;
  const matchedA = 1 - 1 / meanDwell;
  const geometricBelowMin = 1 - matchedA ** (minDwell - 1);
  const plantedBelowMin = dwells.filter((d) => d < minDwell).length / dwells.length;
  // Total variation between empirical dwell pmf and mean-matched geometric.
  const maxD = Math.max(...dwells, 40);
  let tv = 0;
  for (let d = 1; d <= maxD; d += 1) {
    const empirical = dwells.filter((v) => v === d).length / dwells.length;
    const geometric = matchedA ** (d - 1) * (1 - matchedA);
    tv += Math.abs(empirical - geometric);
  }
  const fit = baumWelch(observations, trueParams({ emissionMatch: 0.45, selfTransition: 0.8 }), { iterations: 40 });
  const fittedA = fit.params.A.reduce((s, row, i) => s + row[i], 0) / NUM_STATES;
  return {
    dwells: dwells.length,
    meanDwell,
    matchedA,
    geometricBelowMin,
    plantedBelowMin,
    geometricModeMass: 1 - matchedA,
    totalVariation: tv / 2,
    fittedA,
    fittedBelowMin: 1 - fittedA ** (minDwell - 1),
    minDwell,
  };
}

// Underflow priced: naive forward dies at a measured step; scaled
// forward-backward returns a finite log-likelihood for the same data.
export function underflowExperiment({
  seed = DEFAULT_SEED,
  length = 2000,
  emissionMatch = DEFAULT_EMISSION_MATCH,
  selfTransition = DEFAULT_SELF_TRANSITION,
} = {}) {
  const params = trueParams({ emissionMatch, selfTransition });
  const { observations } = simulate({ seed, length, params });
  const naive = naiveForward(observations, params);
  const scaled = forwardBackward(observations, params);
  return {
    length,
    firstZeroStep: naive.firstZeroStep,
    firstDenormalStep: naive.firstDenormalStep,
    naiveFinalSum: naive.finalSum,
    scaledLogLikelihood: scaled.logLikelihood,
    logLikelihoodPerStep: scaled.logLikelihood / length,
  };
}

function randomParams(random) {
  const row = (n) => normalize(Array.from({ length: n }, () => 0.2 + random()));
  return {
    pi: row(NUM_STATES),
    A: Array.from({ length: NUM_STATES }, () => row(NUM_STATES)),
    B: Array.from({ length: NUM_STATES }, () => row(NUM_SYMBOLS)),
  };
}

// Baum-Welch from four named initialisations plus seeded random restarts,
// all on one planted sequence. Permuted init converges to the permuted
// model at identical likelihood; symmetric init never breaks symmetry and
// strands at a far worse optimum; restarts are priced by how many reach
// the best basin.
export function baumWelchExperiment({
  seed = DEFAULT_SEED,
  length = 1000,
  emissionMatch = DEFAULT_EMISSION_MATCH,
  selfTransition = DEFAULT_SELF_TRANSITION,
  iterations = 80,
  restarts = 8,
} = {}) {
  const truth = trueParams({ emissionMatch, selfTransition });
  const { states, observations } = simulate({ seed, length, params: truth });
  const goodInit = trueParams({
    emissionMatch: Math.max(emissionMatch - 0.12, 0.36),
    selfTransition: Math.max(selfTransition - 0.15, 0.4),
  });
  const perm = [1, 2, 0];
  const symmetricInit = {
    pi: Array(NUM_STATES).fill(1 / NUM_STATES),
    A: Array.from({ length: NUM_STATES }, () => Array(NUM_STATES).fill(1 / NUM_STATES)),
    B: Array.from({ length: NUM_STATES }, () => Array(NUM_SYMBOLS).fill(1 / NUM_SYMBOLS)),
  };
  const antiStickyInit = trueParams({
    emissionMatch: Math.max(emissionMatch - 0.12, 0.36),
    selfTransition: 0.34,
  });
  const run = (init) => {
    const fit = baumWelch(observations, init, { iterations });
    const path = fit.gamma.map(argmax);
    return {
      ...fit,
      rawAccuracy: accuracy(path, states),
      alignedAccuracy: bestPermutationAccuracy(path, states),
      fittedSelfTransition: fit.params.A.reduce((s, row, i) => s + row[i], 0) / NUM_STATES,
      fittedEmissionMatch: fit.params.B.reduce((s, row, i) => s + row[i], 0) / NUM_STATES,
    };
  };
  const good = run(goodInit);
  const permuted = run(permuteParams(goodInit, perm));
  const symmetric = run(symmetricInit);
  const antiSticky = run(antiStickyInit);
  const random = createRandom(seed * 7919 + 13);
  const restartFits = Array.from({ length: restarts }, () => run(randomParams(random)));
  const bestRestart = Math.max(...restartFits.map((f) => f.logLikelihood));
  const reachedBest = restartFits.filter((f) => f.logLikelihood > bestRestart - 1).length;
  const trueLogLikelihood = forwardBackward(observations, truth).logLikelihood;
  return {
    states,
    observations,
    good,
    permuted,
    symmetric,
    antiSticky,
    restarts: restartFits.map((f) => f.logLikelihood),
    bestRestartLogLikelihood: bestRestart,
    worstRestartLogLikelihood: Math.min(...restartFits.map((f) => f.logLikelihood)),
    reachedBest,
    restartCount: restarts,
    trueLogLikelihood,
    iterations,
    length,
  };
}

export function buildHmmLab({
  emissionMatch = DEFAULT_EMISSION_MATCH,
  selfTransition = DEFAULT_SELF_TRANSITION,
  length = DEFAULT_LENGTH,
  seed = DEFAULT_SEED,
} = {}) {
  const params = trueParams({ emissionMatch, selfTransition });
  return {
    params,
    decoded: decode({ seed, length, params }),
    metrics: evaluate({ reps: 200, seed, length, emissionMatch, selfTransition }),
    identifiability: identifiabilityExperiment({ seed, length, emissionMatch, selfTransition }),
    duration: durationExperiment({ seed, emissionMatch }),
    underflow: underflowExperiment({ seed, emissionMatch, selfTransition }),
    baumWelch: baumWelchExperiment({ seed, emissionMatch, selfTransition }),
  };
}
