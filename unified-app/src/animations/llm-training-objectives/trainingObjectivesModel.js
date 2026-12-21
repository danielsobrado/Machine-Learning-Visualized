// Exact toy for LLM training objectives.
// Data: a known 6-token Markov chain, so the entropy floor of each objective
// is computable exactly. Models are softmax tables trained by full-batch
// gradient descent on a seeded sampled corpus. Nothing here is a transformer;
// the point is that the losses, target counts and floors are real.

export const VOCAB = ['the', 'cat', 'sat', 'dog', 'ran', 'fast'];
export const V = VOCAB.length;

// True transition matrix P(next | current). Rows sum to 1.
export const TRANSITION = [
  [0.05, 0.45, 0.05, 0.35, 0.05, 0.05], // the -> cat/dog
  [0.05, 0.05, 0.55, 0.05, 0.25, 0.05], // cat -> sat/ran
  [0.45, 0.05, 0.05, 0.25, 0.05, 0.15], // sat -> the/dog/fast
  [0.05, 0.05, 0.25, 0.05, 0.55, 0.05], // dog -> ran/sat
  [0.35, 0.15, 0.05, 0.05, 0.05, 0.35], // ran -> the/fast
  [0.55, 0.05, 0.15, 0.15, 0.05, 0.05], // fast -> the
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleFrom(probs, rng) {
  let r = rng();
  for (let i = 0; i < probs.length; i += 1) {
    r -= probs[i];
    if (r <= 0) return i;
  }
  return probs.length - 1;
}

export function stationaryDistribution(P = TRANSITION, iterations = 500) {
  let pi = Array(P.length).fill(1 / P.length);
  for (let it = 0; it < iterations; it += 1) {
    const next = Array(P.length).fill(0);
    for (let i = 0; i < P.length; i += 1) {
      for (let j = 0; j < P.length; j += 1) next[j] += pi[i] * P[i][j];
    }
    pi = next;
  }
  return pi;
}

export function entropy(probs) {
  return -probs.reduce((s, p) => (p > 0 ? s + p * Math.log(p) : s), 0);
}

// Exact CLM floor: H(next | current) under the stationary distribution.
export function clmEntropyFloor(P = TRANSITION) {
  const pi = stationaryDistribution(P);
  return pi.reduce((s, w, i) => s + w * entropy(P[i]), 0);
}

// Exact MLM floor: H(token | left neighbour, right neighbour).
// Posterior over the middle token of a triple, averaged over triples.
export function mlmEntropyFloor(P = TRANSITION) {
  const pi = stationaryDistribution(P);
  const n = P.length;
  let total = 0;
  for (let a = 0; a < n; a += 1) {
    for (let c = 0; c < n; c += 1) {
      const unnorm = Array.from({ length: n }, (_, b) => pi[a] * P[a][b] * P[b][c]);
      const z = unnorm.reduce((s, x) => s + x, 0);
      if (z > 0) total += z * entropy(unnorm.map((x) => x / z));
    }
  }
  return total;
}

export function sampleCorpus(length, seed = 7, P = TRANSITION) {
  if (!Number.isInteger(length) || length < 2) throw new RangeError('length must be an integer >= 2');
  const rng = mulberry32(seed);
  const seq = [sampleFrom(stationaryDistribution(P), rng)];
  for (let i = 1; i < length; i += 1) seq.push(sampleFrom(P[seq[i - 1]], rng));
  return seq;
}

export function softmax(logits) {
  const m = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - m));
  const z = exps.reduce((s, x) => s + x, 0);
  return exps.map((x) => x / z);
}

export function crossEntropy(probs, target, smoothing = 0) {
  if (!(smoothing >= 0 && smoothing < 1)) throw new RangeError('smoothing must be in [0, 1)');
  const v = probs.length;
  let loss = 0;
  for (let i = 0; i < v; i += 1) {
    const y = (i === target ? 1 - smoothing : 0) + smoothing / v;
    loss -= y * Math.log(Math.max(probs[i], 1e-300));
  }
  return loss;
}

export const perplexity = (lossNats) => Math.exp(lossNats);

// Gradient of smoothed CE wrt logits for one example: q - y.
export function ceGradient(probs, target, smoothing = 0) {
  const v = probs.length;
  return probs.map((q, i) => q - ((i === target ? 1 - smoothing : 0) + smoothing / v));
}

// CLM examples: context = previous token, target = next token. n-1 targets.
export function clmExamples(seq) {
  const out = [];
  for (let i = 1; i < seq.length; i += 1) out.push({ context: seq[i - 1], target: seq[i] });
  return out;
}

// MLM examples: interior positions selected with prob `rate` (seeded);
// context = (left, right) neighbour pair, target = original token.
// Also returns BERT-style 80/10/10 corruption counts for selected positions.
export function mlmExamples(seq, rate, seed = 11) {
  if (!(rate >= 0 && rate <= 1)) throw new RangeError('rate must be in [0, 1]');
  const rng = mulberry32(seed);
  const examples = [];
  const corruption = { mask: 0, random: 0, keep: 0 };
  for (let i = 1; i < seq.length - 1; i += 1) {
    if (rng() < rate) {
      examples.push({ context: seq[i - 1] * V + seq[i + 1], target: seq[i], position: i });
      const r = rng();
      if (r < 0.8) corruption.mask += 1;
      else if (r < 0.9) corruption.random += 1;
      else corruption.keep += 1;
    }
  }
  return { examples, corruption };
}

// Train a softmax table (numContexts x V logits) by full-batch gradient
// descent on mean smoothed CE. Returns loss history (unsmoothed CE, so it is
// comparable to the entropy floor) and final probabilities per context.
export function trainSoftmaxTable(examples, numContexts, { steps = 300, lr = 0.5, smoothing = 0 } = {}) {
  if (!examples.length) return { history: [], probs: null, finalLoss: null };
  const logits = Array.from({ length: numContexts }, () => Array(V).fill(0));
  const history = [];
  for (let step = 0; step <= steps; step += 1) {
    const probs = logits.map(softmax);
    let loss = 0;
    const grad = Array.from({ length: numContexts }, () => Array(V).fill(0));
    for (const ex of examples) {
      loss += crossEntropy(probs[ex.context], ex.target, 0);
      const g = ceGradient(probs[ex.context], ex.target, smoothing);
      for (let j = 0; j < V; j += 1) grad[ex.context][j] += g[j] / examples.length;
    }
    history.push(loss / examples.length);
    if (step === steps) return { history, probs, finalLoss: history[history.length - 1] };
    for (let c = 0; c < numContexts; c += 1) {
      for (let j = 0; j < V; j += 1) logits[c][j] -= lr * grad[c][j];
    }
  }
  return { history, probs: logits.map(softmax), finalLoss: history[history.length - 1] };
}

export function evaluateLoss(probs, examples) {
  if (!examples.length) return null;
  return examples.reduce((s, ex) => s + crossEntropy(probs[ex.context], ex.target, 0), 0) / examples.length;
}

// Optimal model under label smoothing for a true distribution p:
// q* = (1-eps) p + eps/V. Its unsmoothed CE is higher than H(p) and its
// confidence is capped below 1.
export function labelSmoothingOptimum(p, epsilon) {
  if (!(epsilon >= 0 && epsilon < 1)) throw new RangeError('epsilon must be in [0, 1)');
  const q = p.map((x) => (1 - epsilon) * x + epsilon / p.length);
  const ce = -p.reduce((s, x, i) => s + x * Math.log(q[i]), 0);
  return { q, ce, entropy: entropy(p), maxConfidence: Math.max(...q) };
}

// Masking arithmetic for a sequence of length n at rate r (interior positions
// only in this toy; BERT masks over the whole sequence).
export function maskingStats(n, rate) {
  if (!Number.isInteger(n) || n < 3) throw new RangeError('n must be an integer >= 3');
  if (!(rate >= 0 && rate <= 1)) throw new RangeError('rate must be in [0, 1]');
  const positions = n - 2;
  return {
    positions,
    expectedTargets: positions * rate,
    probNoTarget: (1 - rate) ** positions,
    clmTargets: n - 1,
  };
}

// SFT: fraction of loss-bearing tokens that are prompt vs answer.
export function sftTokenShares(promptLen, answerLen, maskPrompt) {
  if (promptLen < 0 || answerLen <= 0) throw new RangeError('answerLen must be > 0, promptLen >= 0');
  const total = maskPrompt ? answerLen : promptLen + answerLen;
  return {
    promptShare: maskPrompt ? 0 : promptLen / total,
    answerShare: answerLen / total,
    lossTokens: total,
  };
}

// Per-example gradient weight under token-mean vs sequence-mean reduction.
export function averagingWeights(lengths) {
  const totalTokens = lengths.reduce((s, x) => s + x, 0);
  return lengths.map((len) => ({
    length: len,
    tokenMeanWeight: len / totalTokens,
    sequenceMeanWeight: 1 / lengths.length,
  }));
}

// Same text, same total NLL, different tokenizers: per-token perplexity
// changes, bits-per-byte does not.
export function tokenizerPerplexity(totalNllNats, tokens, bytes) {
  if (tokens <= 0 || bytes <= 0) throw new RangeError('tokens and bytes must be > 0');
  return {
    natsPerToken: totalNllNats / tokens,
    perplexity: Math.exp(totalNllNats / tokens),
    bitsPerByte: totalNllNats / (bytes * Math.LN2),
  };
}
