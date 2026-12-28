// Toy decision model in the shape of TypeSafe's Jev: a state plus typed
// questions with declared options, scored in parallel, probabilities out,
// no text generated. This is NOT Jev — TypeSafe has not published Jev's
// architecture, weights or parameter count. The scorer below is a small
// pointer-style model (question vector dotted with option vectors) of the
// kind open Jev clones use, trained here on seeded synthetic decisions so
// every readout is measured against known ground truth.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function softmax(logits, temperature = 1) {
  const scaled = logits.map((z) => z / temperature);
  const m = Math.max(...scaled);
  const exps = scaled.map((z) => Math.exp(z - m));
  const total = exps.reduce((s, v) => s + v, 0);
  return exps.map((v) => v / total);
}

// Proper scoring rules: the RLCD idea in miniature. Log loss rewards
// honest confidence — confident and wrong is punished without bound,
// which accuracy alone never does.
export function logLoss(probabilities, label) {
  return -Math.log(probabilities[label]);
}

export function brierScore(probabilities, label) {
  return probabilities.reduce((s, p, i) => s + (p - (i === label ? 1 : 0)) ** 2, 0);
}

// Adding an option always steals probability mass from the others, even
// an irrelevant one, because softmax shares one fixed budget.
export function dilution(logits, extraLogit) {
  const before = softmax(logits);
  const after = softmax([...logits, extraLogit]);
  return { before, after, topBefore: Math.max(...before), topAfter: Math.max(...after.slice(0, logits.length)) };
}

// Synthetic decisions: each state is a vector, each option has a true
// direction, and the label is sampled from the true softmax — so the
// Bayes-optimal probabilities are known exactly.
export function makeDecisions({ seed = 7, count = 600, dim = 6, options = 4, signal = 1.6 } = {}) {
  const rand = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const trueOptions = Array.from({ length: options }, () =>
    Array.from({ length: dim }, () => gauss()));
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    const state = Array.from({ length: dim }, () => gauss());
    const trueLogits = trueOptions.map(
      (opt) => signal * opt.reduce((s, v, d) => s + v * state[d], 0) / Math.sqrt(dim),
    );
    const trueProbs = softmax(trueLogits);
    let draw = rand();
    let label = 0;
    while (label < options - 1 && draw > trueProbs[label]) { draw -= trueProbs[label]; label += 1; }
    rows.push({ state, label, trueProbs });
  }
  return { rows, trueOptions };
}

// Train the pointer scorer: score(option) = (W·state) · optionVector.
// Full-batch gradient descent on log loss, deterministic given the seed.
export function trainPointerScorer(rows, { dim = 6, options = 4, epochs = 300, lr = 0.5, seed = 11 } = {}) {
  const rand = mulberry32(seed);
  const W = Array.from({ length: dim }, () => Array.from({ length: dim }, () => (rand() - 0.5) * 0.2));
  const optionVecs = Array.from({ length: options }, () =>
    Array.from({ length: dim }, () => (rand() - 0.5) * 0.2));
  const forward = (state) => {
    const q = W.map((row) => row.reduce((s, v, d) => s + v * state[d], 0));
    return { q, logits: optionVecs.map((opt) => opt.reduce((s, v, d) => s + v * q[d], 0)) };
  };
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const gradW = W.map((row) => row.map(() => 0));
    const gradOpt = optionVecs.map((row) => row.map(() => 0));
    for (const { state, label } of rows) {
      const { q, logits } = forward(state);
      const probs = softmax(logits);
      probs.forEach((p, k) => {
        const g = (p - (k === label ? 1 : 0)) / rows.length;
        for (let d = 0; d < dim; d += 1) {
          gradOpt[k][d] += g * q[d];
          for (let e = 0; e < dim; e += 1) gradW[d][e] += g * optionVecs[k][d] * state[e];
        }
      });
    }
    for (let d = 0; d < dim; d += 1) {
      for (let e = 0; e < dim; e += 1) W[d][e] -= lr * gradW[d][e];
      for (let k = 0; k < options; k += 1) optionVecs[k][d] -= lr * gradOpt[k][d];
    }
  }
  return { W, optionVecs, logitsFor: (state) => forward(state).logits };
}

export function evaluate(rows, logitsFor, { temperature = 1, extraOptions = 0, extraLogit = -1 } = {}) {
  let correct = 0;
  let loss = 0;
  let brier = 0;
  const scored = rows.map(({ state, label }) => {
    const logits = [...logitsFor(state), ...Array(extraOptions).fill(extraLogit)];
    const probs = softmax(logits, temperature);
    const top = probs.indexOf(Math.max(...probs));
    if (top === label) correct += 1;
    loss += logLoss(probs, label);
    brier += brierScore(probs, label);
    return { confidence: probs[top], correct: top === label, labelProb: probs[label] };
  });
  return {
    accuracy: correct / rows.length,
    logLoss: loss / rows.length,
    brier: brier / rows.length,
    scored,
  };
}

export function calibrationBins(scored, bins = 5) {
  const out = Array.from({ length: bins }, (_, i) => ({
    lo: i / bins, hi: (i + 1) / bins, count: 0, confidence: 0, accuracy: 0,
  }));
  for (const row of scored) {
    const idx = Math.min(bins - 1, Math.floor(row.confidence * bins));
    out[idx].count += 1;
    out[idx].confidence += row.confidence;
    out[idx].accuracy += row.correct ? 1 : 0;
  }
  let ece = 0;
  for (const bin of out) {
    if (bin.count > 0) {
      bin.confidence /= bin.count;
      bin.accuracy /= bin.count;
      ece += (bin.count / scored.length) * Math.abs(bin.confidence - bin.accuracy);
    }
  }
  return { bins: out, ece };
}

// Abstain/escalate: act only when confidence clears the threshold.
export function thresholdMetrics(scored, threshold, { errorCost = 10, escalateCost = 1 } = {}) {
  const acted = scored.filter((r) => r.confidence >= threshold);
  const errors = acted.filter((r) => !r.correct).length;
  const escalated = scored.length - acted.length;
  return {
    coverage: acted.length / scored.length,
    selectiveAccuracy: acted.length ? (acted.length - errors) / acted.length : null,
    errors,
    escalated,
    expectedCost: (errors * errorCost + escalated * escalateCost) / scored.length,
  };
}

// Illustrative latency shape only (not a TypeSafe measurement): an LLM
// pays per generated token sequentially; a decision model pays one
// scoring pass whose cost grows slowly with the number of questions.
export function latencyModel({ questions = 10, tokensPerAnswer = 40 } = {}) {
  const llmMs = questions * tokensPerAnswer * 25;
  const decisionMs = 60 + questions * 4;
  return { llmMs, decisionMs, ratio: llmMs / decisionMs };
}

let cachedLab = null;
export function buildJevLab({ temperature = 1, threshold = 0.7, extraOptions = 0, questions = 10 } = {}) {
  if (!cachedLab) {
    const { rows } = makeDecisions({});
    cachedLab = { train: rows.slice(0, 400), test: rows.slice(400) };
    cachedLab.scorer = trainPointerScorer(cachedLab.train, {});
  }
  const { train, test, scorer } = cachedLab;
  const base = evaluate(test, scorer.logitsFor, { temperature: 1 });
  const current = evaluate(test, scorer.logitsFor, { temperature, extraOptions });
  const calibration = calibrationBins(current.scored);
  const abstain = thresholdMetrics(current.scored, threshold);
  const actAll = thresholdMetrics(current.scored, 0);
  const dilutionExample = dilution([2, 1, 0], -1);
  return {
    trainSize: train.length,
    testSize: test.length,
    base,
    current,
    calibration,
    abstain,
    actAll,
    dilutionExample,
    latency: latencyModel({ questions }),
  };
}
