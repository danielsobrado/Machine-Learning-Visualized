// Conditional random field (linear-chain CRF) for BIO sequence labelling.
//
// Exact toy, honestly disclosed: five labels (O, B-PER, I-PER, B-LOC,
// I-LOC), hand-planted emission scores for one hero sentence, and a seeded
// synthetic corpus whose gold label sequences come from six planted
// templates. Emission scores stand in for an encoder's per-token output
// (the BERT-CRF pattern): they are given, not trained here. Transition and
// start scores are planted, then optionally fitted by exact gradient
// ascent. Everything else is exact: forward-backward in log space,
// Viterbi, marginal decoding, and a brute-force enumeration over all
// 5^n label sequences that the dynamic programs are checked against.
//
// Conventions: score(y) = start[y0] + sum_t emission[t][y_t]
//   + sum_t transition[y_{t-1}][y_t];  P(y|x) = exp(score(y)) / Z(x),
// Z the sum over every label sequence, valid BIO or not. Invalid BIO
// transitions carry a large negative planted score (-3.5), not a hard
// mask: a CRF learns soft constraints unless you mask them, so validity
// is measured, never assumed.

export const LABELS = ['O', 'B-PER', 'I-PER', 'B-LOC', 'I-LOC'];
export const K = LABELS.length;

export const TOY = {
  seed: 20261231,
  heldOutSeed: 777,
  corpusSize: 400,
  trainSteps: 40,
  trainLearningRate: 0.5,
  trainL2: 0.01,
};

// Planted start and transition scores. Continuations (B-PER -> I-PER,
// B-LOC -> I-LOC) are rewarded; BIO-invalid moves (anything -> I-PER
// except B/I-PER, anything -> I-LOC except B/I-LOC, I-* at position 0)
// are penalised by -3.5, strongly but finitely.
export const START = [0.1, 0.4, -3.5, 0.15, -3.5];
export const TRANSITIONS = [
  [0.3, 0.2, -3.5, 0.2, -3.5], // O ->
  [-0.1, 0.0, 0.9, -0.1, -3.5], // B-PER ->
  [0.25, 0.15, 0.7, 0.15, -3.5], // I-PER ->
  [0.2, 0.1, -3.5, -0.2, 0.9], // B-LOC ->
  [0.3, 0.15, -3.5, 0.1, 0.6], // I-LOC ->
];

// Hero sentence with hand-planted emission scores (encoder stand-in).
// "with" scores I-PER highest and "Joao" scores I-PER above B-PER, so
// per-token argmax produces I-PER after B-LOC: invalid BIO. Marginal
// decoding also picks I-PER at "with", because much of the probability
// mass there comes from paths where "Lisbon" is B-PER, making I-PER
// legal; the marginal mixes incompatible worlds. Viterbi, scoring whole
// sequences, recovers the gold labelling exactly.
export const TOKENS = ['Maria', 'Santos', 'flew', 'to', 'Lisbon', 'with', 'Joao', 'Reyes'];
export const GOLD = [1, 2, 0, 0, 3, 0, 1, 2]; // B-PER I-PER O O B-LOC O B-PER I-PER
export const HERO_EMISSIONS = [
  [0.1, 2.2, 0.4, -0.5, -1.0], // Maria
  [-0.2, 0.3, 2.0, -0.6, -0.8], // Santos
  [1.8, -0.4, 0.9, -0.5, -0.6], // flew
  [1.6, -0.6, -0.8, 0.2, -0.4], // to
  [-0.3, 0.2, -0.5, 2.1, 0.5], // Lisbon
  [1.7, -0.5, 2.15, -0.4, -0.7], // with: I-PER argmax, invalid after B-LOC
  [0.0, 1.4, 1.7, -0.5, -0.8], // Joao: I-PER above B-PER
  [-0.2, 0.1, 2.0, -0.6, -0.9], // Reyes
];

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function logSumExp(values) {
  let m = -Infinity;
  for (const v of values) if (v > m) m = v;
  if (!Number.isFinite(m)) return m;
  let s = 0;
  for (const v of values) s += Math.exp(v - m);
  return m + Math.log(s);
}

function resolveParams(options = {}) {
  const scale = options.transitionScale ?? 1;
  const baseT = options.transitions ?? TRANSITIONS;
  const baseS = options.start ?? START;
  if (scale === 1) return { transitions: baseT, start: baseS };
  return {
    transitions: baseT.map((row) => row.map((v) => v * scale)),
    start: baseS.map((v) => v * scale),
  };
}

export function sequenceScore(emissions, path, options = {}) {
  const { transitions, start } = resolveParams(options);
  let s = start[path[0]] + emissions[0][path[0]];
  for (let t = 1; t < path.length; t += 1) {
    s += transitions[path[t - 1]][path[t]] + emissions[t][path[t]];
  }
  return s;
}

// Exact forward-backward in log space. Returns logZ (log partition),
// per-token label marginals and adjacent-pair marginals.
export function forwardBackward(emissions, options = {}) {
  const { transitions: T, start: S } = resolveParams(options);
  const n = emissions.length;
  const alpha = [emissions[0].map((e, j) => S[j] + e)];
  for (let t = 1; t < n; t += 1) {
    const row = new Array(K);
    for (let j = 0; j < K; j += 1) {
      const terms = new Array(K);
      for (let i = 0; i < K; i += 1) terms[i] = alpha[t - 1][i] + T[i][j];
      row[j] = emissions[t][j] + logSumExp(terms);
    }
    alpha.push(row);
  }
  const logZ = logSumExp(alpha[n - 1]);
  const beta = Array.from({ length: n }, () => new Array(K).fill(0));
  for (let t = n - 2; t >= 0; t -= 1) {
    for (let i = 0; i < K; i += 1) {
      const terms = new Array(K);
      for (let j = 0; j < K; j += 1) terms[j] = T[i][j] + emissions[t + 1][j] + beta[t + 1][j];
      beta[t][i] = logSumExp(terms);
    }
  }
  const marginals = alpha.map((row, t) => row.map((a, j) => Math.exp(a + beta[t][j] - logZ)));
  const pairMarginals = [];
  for (let t = 0; t < n - 1; t += 1) {
    const pair = [];
    for (let i = 0; i < K; i += 1) {
      const row = new Array(K);
      for (let j = 0; j < K; j += 1) {
        row[j] = Math.exp(alpha[t][i] + T[i][j] + emissions[t + 1][j] + beta[t + 1][j] - logZ);
      }
      pair.push(row);
    }
    pairMarginals.push(pair);
  }
  return { alpha, beta, logZ, marginals, pairMarginals };
}

export function viterbi(emissions, options = {}) {
  const { transitions: T, start: S } = resolveParams(options);
  const n = emissions.length;
  let delta = emissions[0].map((e, j) => S[j] + e);
  const psi = [];
  for (let t = 1; t < n; t += 1) {
    const next = new Array(K);
    const back = new Array(K);
    for (let j = 0; j < K; j += 1) {
      let bestI = 0;
      let bestV = -Infinity;
      for (let i = 0; i < K; i += 1) {
        const v = delta[i] + T[i][j];
        if (v > bestV) { bestV = v; bestI = i; }
      }
      next[j] = bestV + emissions[t][j];
      back[j] = bestI;
    }
    delta = next;
    psi.push(back);
  }
  let last = delta.indexOf(Math.max(...delta));
  const score = delta[last];
  const path = [last];
  for (let t = n - 2; t >= 0; t -= 1) {
    last = psi[t][last];
    path.unshift(last);
  }
  return { path, score };
}

const argmax = (row) => row.indexOf(Math.max(...row));

// Per-token argmax of the emission scores: what a token classifier with
// no sequence structure outputs. Nothing enforces BIO validity.
export function independentDecode(emissions) {
  return emissions.map(argmax);
}

// Per-token argmax of the exact marginals: maximises expected per-token
// accuracy, but the assembled sequence need not be valid or even likely.
export function marginalDecode(emissions, options = {}) {
  return forwardBackward(emissions, options).marginals.map(argmax);
}

export function isValidBIO(path) {
  return path.every((y, t) => {
    if (y === 2) return t > 0 && (path[t - 1] === 1 || path[t - 1] === 2);
    if (y === 4) return t > 0 && (path[t - 1] === 3 || path[t - 1] === 4);
    return true;
  });
}

export function invalidPositions(path) {
  const out = [];
  path.forEach((y, t) => {
    const ok = y === 2
      ? t > 0 && (path[t - 1] === 1 || path[t - 1] === 2)
      : y === 4
        ? t > 0 && (path[t - 1] === 3 || path[t - 1] === 4)
        : true;
    if (!ok) out.push(t);
  });
  return out;
}

// Brute-force enumeration of all K^n sequences: the ground truth the
// dynamic programs are verified against. Guarded to short sequences.
export function bruteForce(emissions, options = {}) {
  const n = emissions.length;
  if (n > 9) throw new Error(`bruteForce refuses n=${n} (5^${n} sequences)`);
  const { transitions: T, start: S } = resolveParams(options);
  const total = K ** n;
  const scores = new Float64Array(total);
  const path = new Array(n);
  let leaf = 0;
  const walk = (t, scoreSoFar) => {
    if (t === n) {
      scores[leaf] = scoreSoFar;
      leaf += 1;
      return;
    }
    for (let y = 0; y < K; y += 1) {
      path[t] = y;
      const add = emissions[t][y] + (t === 0 ? S[y] : T[path[t - 1]][y]);
      walk(t + 1, scoreSoFar + add);
    }
  };
  walk(0, 0);
  const logZ = logSumExp(scores);
  const marginals = Array.from({ length: n }, () => new Array(K).fill(0));
  let best = 0;
  let probabilitySum = 0;
  for (let code = 0; code < total; code += 1) {
    if (scores[code] > scores[best]) best = code;
    const p = Math.exp(scores[code] - logZ);
    probabilitySum += p;
    let rest = code;
    for (let t = n - 1; t >= 0; t -= 1) {
      marginals[t][rest % K] += p;
      rest = Math.floor(rest / K);
    }
  }
  const bestPath = new Array(n);
  let rest = best;
  for (let t = n - 1; t >= 0; t -= 1) { bestPath[t] = rest % K; rest = Math.floor(rest / K); }
  return {
    logZ,
    marginals,
    bestPath,
    bestScore: scores[best],
    probabilitySum,
  };
}

// Gradient of log P(gold | x): empirical feature counts minus expected
// counts under the model. Expected transition counts come from the pair
// marginals, expected emission/start counts from the node marginals.
export function gradient(emissions, gold, options = {}) {
  const { logZ, marginals, pairMarginals } = forwardBackward(emissions, options);
  const goldScore = sequenceScore(emissions, gold, options);
  const transition = Array.from({ length: K }, () => new Array(K).fill(0));
  for (let t = 0; t < gold.length - 1; t += 1) {
    transition[gold[t]][gold[t + 1]] += 1;
    for (let i = 0; i < K; i += 1) {
      for (let j = 0; j < K; j += 1) transition[i][j] -= pairMarginals[t][i][j];
    }
  }
  const start = marginals[0].map((p, j) => (gold[0] === j ? 1 : 0) - p);
  const emission = marginals.map((row, t) => row.map((p, j) => (gold[t] === j ? 1 : 0) - p));
  return {
    transition,
    start,
    emission,
    logLikelihood: goldScore - logZ,
    goldProbability: Math.exp(goldScore - logZ),
    logZ,
    goldScore,
  };
}

// --- Seeded synthetic corpus -------------------------------------------
// Gold sequences from six planted BIO templates; emission scores are
// seeded noise plus a gold bonus, plus a standing bonus on the I-*
// labels (capitalised continuation-looking tokens), which is what makes
// independent argmax emit invalid BIO so often.
export const TEMPLATES = [
  [1, 2, 0, 0, 3, 0],
  [0, 0, 1, 2, 0, 3, 4],
  [1, 0, 0, 3, 4, 0, 1, 2],
  [0, 3, 4, 0, 0, 1],
  [1, 2, 2, 0, 3],
  [0, 0, 3, 0, 1, 2, 0],
];

export function generateCorpus(seed = TOY.seed, count = TOY.corpusSize, emissionStrength = 1) {
  const random = createRandom(seed);
  const sequences = [];
  for (let s = 0; s < count; s += 1) {
    const gold = TEMPLATES[Math.floor(random() * TEMPLATES.length)];
    const emissions = gold.map((g) => {
      const row = LABELS.map(() => (random() * 2 - 1) * 1.1);
      row[g] += 2.0 * emissionStrength;
      row[2] += 0.9 * emissionStrength; // I-PER looks attractive everywhere
      row[4] += 0.7 * emissionStrength; // I-LOC likewise
      if (g === 1) row[2] += 0.5;
      if (g === 3) row[4] += 0.5;
      return row;
    });
    sequences.push({ gold: [...gold], emissions });
  }
  return sequences;
}

export function entitySpans(path) {
  const spans = [];
  let open = null;
  path.forEach((y, t) => {
    const type = y === 1 || y === 2 ? 'PER' : y === 3 || y === 4 ? 'LOC' : null;
    const isBegin = y === 1 || y === 3;
    if (isBegin || (type && (!open || open.type !== type))) {
      if (open) spans.push(open);
      open = { type, start: t, end: t };
    } else if (type && open) {
      open.end = t;
    } else if (open) {
      spans.push(open);
      open = null;
    }
  });
  if (open) spans.push(open);
  return spans;
}

function spanKey(span) {
  return `${span.type}:${span.start}-${span.end}`;
}

export function evaluateCorpus(sequences, options = {}) {
  const names = ['independent', 'viterbi', 'marginal'];
  const acc = Object.fromEntries(names.map((name) => [name, {
    invalid: 0, exact: 0, correct: 0, tokens: 0, tp: 0, predicted: 0, goldSpans: 0,
  }]));
  let diverge = 0;
  for (const { gold, emissions } of sequences) {
    const paths = {
      independent: independentDecode(emissions),
      viterbi: viterbi(emissions, options).path,
      marginal: marginalDecode(emissions, options),
    };
    if (paths.viterbi.join() !== paths.marginal.join()) diverge += 1;
    const goldKeys = new Set(entitySpans(gold).map(spanKey));
    for (const name of names) {
      const a = acc[name];
      const path = paths[name];
      if (!isValidBIO(path)) a.invalid += 1;
      if (path.join() === gold.join()) a.exact += 1;
      gold.forEach((g, t) => { a.tokens += 1; if (path[t] === g) a.correct += 1; });
      const predSpans = entitySpans(path);
      a.predicted += predSpans.length;
      a.goldSpans += goldKeys.size;
      predSpans.forEach((span) => { if (goldKeys.has(spanKey(span))) a.tp += 1; });
    }
  }
  const stats = {};
  for (const name of names) {
    const a = acc[name];
    const precision = a.predicted ? a.tp / a.predicted : 0;
    const recall = a.goldSpans ? a.tp / a.goldSpans : 0;
    stats[name] = {
      invalidRate: a.invalid / sequences.length,
      exactMatch: a.exact / sequences.length,
      tokenAccuracy: a.correct / a.tokens,
      entityF1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    };
  }
  stats.marginalViterbiDivergence = diverge / sequences.length;
  return stats;
}

export function meanLogLikelihood(sequences, options = {}) {
  let total = 0;
  for (const { gold, emissions } of sequences) {
    total += sequenceScore(emissions, gold, options)
      - forwardBackward(emissions, options).logZ;
  }
  return total / sequences.length;
}

// Fit start + transition scores by full-batch gradient ascent on the
// seeded corpus (emissions fixed, as in a CRF layer over an encoder).
// Gradient is empirical minus expected counts, averaged, with L2 pull.
export function trainTransitions(sequences, {
  steps = TOY.trainSteps,
  learningRate = TOY.trainLearningRate,
  l2 = TOY.trainL2,
} = {}) {
  let transitions = TRANSITIONS.map((row) => [...row]);
  let start = [...START];
  const snapshot = (step) => {
    let correct = 0;
    let tokens = 0;
    let exact = 0;
    let invalid = 0;
    for (const { gold, emissions } of sequences) {
      const path = viterbi(emissions, { transitions, start }).path;
      if (path.join() === gold.join()) exact += 1;
      if (!isValidBIO(path)) invalid += 1;
      gold.forEach((g, t) => { tokens += 1; if (path[t] === g) correct += 1; });
    }
    return {
      step,
      logLikelihood: meanLogLikelihood(sequences, { transitions, start }),
      tokenAccuracy: correct / tokens,
      exactMatch: exact / sequences.length,
      invalidRate: invalid / sequences.length,
    };
  };
  const history = [snapshot(0)];
  for (let step = 1; step <= steps; step += 1) {
    const gT = Array.from({ length: K }, () => new Array(K).fill(0));
    const gS = new Array(K).fill(0);
    for (const { gold, emissions } of sequences) {
      const { marginals, pairMarginals } = forwardBackward(emissions, { transitions, start });
      gS[gold[0]] += 1;
      marginals[0].forEach((p, j) => { gS[j] -= p; });
      for (let t = 0; t < gold.length - 1; t += 1) {
        gT[gold[t]][gold[t + 1]] += 1;
        for (let i = 0; i < K; i += 1) {
          for (let j = 0; j < K; j += 1) gT[i][j] -= pairMarginals[t][i][j];
        }
      }
    }
    const n = sequences.length;
    transitions = transitions.map((row, i) => row.map(
      (v, j) => v + learningRate * (gT[i][j] / n - l2 * v),
    ));
    start = start.map((v, j) => v + learningRate * (gS[j] / n - l2 * v));
    if (step % 10 === 0 || step === steps) history.push(snapshot(step));
  }
  return { transitions, start, history };
}

// Label bias, priced exactly. Two positions; from state A only A2 can
// follow, from B either B2 or C2. The observation strongly matches B2
// (score +3) and mismatches A2 (score -3); C2 scores 0; start is 50/50.
// A locally normalised MEMM must spend all of A's mass on A2 however bad
// the observation is, so the A path keeps probability 0.5 and beats
// B -> B2 at 0.476. The CRF normalises once over whole sequences, so
// the observation counts: B -> B2 gets 0.950, A -> A2 gets 0.002.
// Honest scope: this is the MEMM failure the CRF was designed to fix.
// An HMM does not have label bias in this sense either (it normalises
// the joint), but it must model P(x | y) generatively, so it cannot use
// arbitrary overlapping features of x the way a discriminative CRF can.
export function labelBiasDemo() {
  const memmA = 0.5 * 1; // only successor: local normaliser eats the evidence
  const memmB = 0.5 * (Math.exp(3) / (Math.exp(3) + Math.exp(0)));
  const z = Math.exp(-3) + Math.exp(3) + Math.exp(0);
  return {
    memm: { aPath: memmA, bPath: memmB, picks: memmA > memmB ? 'A' : 'B' },
    crf: { aPath: Math.exp(-3) / z, bPath: Math.exp(3) / z, picks: 'B' },
  };
}

let labCache = null;
export function buildCrfLab() {
  if (labCache) return labCache;
  const heroFb = forwardBackward(HERO_EMISSIONS);
  const hero = {
    logZ: heroFb.logZ,
    marginals: heroFb.marginals,
    pairMarginals: heroFb.pairMarginals,
    viterbi: viterbi(HERO_EMISSIONS),
    independent: independentDecode(HERO_EMISSIONS),
    marginal: heroFb.marginals.map(argmax),
    goldScore: sequenceScore(HERO_EMISSIONS, GOLD),
    gradient: gradient(HERO_EMISSIONS, GOLD),
    brute: bruteForce(HERO_EMISSIONS),
  };
  const corpus = generateCorpus();
  const heldOut = generateCorpus(TOY.heldOutSeed);
  const corpusStats = evaluateCorpus(corpus);
  const heldOutStats = evaluateCorpus(heldOut);
  const sweep = [0, 0.5, 1, 1.5, 2.5].map((transitionScale) => ({
    transitionScale,
    ...evaluateCorpus(corpus, { transitionScale }).viterbi,
  }));
  const emissionSweep = [0.7, 1, 1.3].map((strength) => ({
    strength,
    ...evaluateCorpus(generateCorpus(TOY.seed, TOY.corpusSize, strength)),
  }));
  const trained = trainTransitions(corpus);
  const trainedHeldOut = {
    logLikelihood: meanLogLikelihood(heldOut, trained),
    ...evaluateCorpus(heldOut, trained).viterbi,
  };
  const plantedHeldOut = {
    logLikelihood: meanLogLikelihood(heldOut),
    ...heldOutStats.viterbi,
  };
  labCache = {
    hero,
    corpusStats,
    heldOutStats,
    sweep,
    emissionSweep,
    trained,
    trainedHeldOut,
    plantedHeldOut,
    labelBias: labelBiasDemo(),
  };
  return labCache;
}
