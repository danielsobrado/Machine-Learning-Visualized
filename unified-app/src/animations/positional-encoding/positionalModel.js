/*
 * Positional encoding, exact toy.
 *
 * Everything here computes: permutation equivariance of unmasked attention,
 * sinusoidal geometry (norm, dot-product offset identity, wavelengths),
 * a seeded learned-table stand-in, ALiBi distance bias, and an
 * exact-position retrieval task with paired noise shared across schemes.
 * The retrieval query is constructed from the scheme's own position code,
 * so it measures how discriminable positions are under that code — it is
 * not a trained model and its accuracies are not model accuracies.
 */

export function createRandom(seed) {
  let a = seed >>> 0;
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

export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));

/* ---- sinusoidal absolute encoding ---- */

export function pairFrequency(pair, dimension, base = 10000) {
  return Math.pow(base, (-2 * pair) / dimension);
}

export function wavelength(pair, dimension, base = 10000) {
  return (2 * Math.PI) / pairFrequency(pair, dimension, base);
}

export function sinusoidal(position, dimension, base = 10000) {
  const vector = [];
  for (let pair = 0; pair < dimension / 2; pair += 1) {
    const angle = position * pairFrequency(pair, dimension, base);
    vector.push(Math.sin(angle), Math.cos(angle));
  }
  return vector;
}

/* PE(m)·PE(n) = sum_i cos((m-n) theta_i): depends on the offset only. */
export function offsetDot(offset, dimension, base = 10000) {
  let sum = 0;
  for (let pair = 0; pair < dimension / 2; pair += 1) {
    sum += Math.cos(offset * pairFrequency(pair, dimension, base));
  }
  return sum;
}

export const offsetCosine = (offset, dimension, base = 10000) =>
  offsetDot(offset, dimension, base) / (dimension / 2);

/* Largest cosine similarity at any offset >= minOffset: the near-alias revival. */
export function aliasRevival(dimension, { base = 10000, minOffset = 10, maxOffset = 20000 } = {}) {
  let best = { offset: minOffset, cosine: -Infinity };
  for (let offset = minOffset; offset <= maxOffset; offset += 1) {
    const cosine = offsetCosine(offset, dimension, base);
    if (cosine > best.cosine) best = { offset, cosine };
  }
  return best;
}

/* ---- permutation equivariance ---- */

function attentionRows(x, { causal = false } = {}) {
  const d = x[0].length;
  return x.map((query, i) => {
    const scores = x.map((key, j) => (causal && j > i ? -Infinity : dot(query, key) / Math.sqrt(d)));
    const max = Math.max(...scores.filter(Number.isFinite));
    const weights = scores.map((s) => (Number.isFinite(s) ? Math.exp(s - max) : 0));
    const total = weights.reduce((a, b) => a + b, 0);
    return x[0].map((_, k) => x.reduce((sum, row, j) => sum + (weights[j] / total) * row[k], 0));
  });
}

/*
 * Max |output(permuted) - permute(output)| for one exact attention layer.
 * mode: 'none' | 'sinusoidal'; causal mask optionally on.
 */
export function equivarianceError({ mode = 'none', causal = false, seed = 11, tokens = 6, dimension = 16 } = {}) {
  const random = createRandom(seed);
  const embeddings = Array.from({ length: tokens }, () =>
    Array.from({ length: dimension }, () => gaussian(random)));
  const permutation = [2, 0, 5, 1, 4, 3].slice(0, tokens);
  const withPosition = (rows) => (mode === 'sinusoidal'
    ? rows.map((row, i) => row.map((v, k) => v + sinusoidal(i, dimension)[k]))
    : rows);
  const original = attentionRows(withPosition(embeddings), { causal });
  const shuffledInput = permutation.map((i) => embeddings[i]);
  const shuffled = attentionRows(withPosition(shuffledInput), { causal });
  let error = 0;
  permutation.forEach((source, i) => {
    shuffled[i].forEach((v, k) => { error = Math.max(error, Math.abs(v - original[source][k])); });
  });
  return error;
}

/* ---- learned absolute table (seeded stand-in for trained rows) ---- */

export function learnedTable(trainLength, dimension, seed = 7) {
  const random = createRandom(seed);
  return Array.from({ length: trainLength }, () =>
    Array.from({ length: dimension }, () => gaussian(random) / Math.sqrt(dimension)));
}

/* Rows past the trained length do not exist: null, not a plausible vector. */
export function learnedRow(table, position) {
  return position < table.length ? table[position] : null;
}

/* ---- ALiBi ---- */

/* Slopes for head h of H (power-of-two head count form): 2^(-8(h+1)/H). */
export const alibiSlope = (head, heads) => Math.pow(2, (-8 * (head + 1)) / heads);
export const alibiBias = (slope, distance) => -slope * distance;

/*
 * Softmax mass on a content needle `distance` back from the query, against
 * `distractors` local tokens with no content signal. Exact, no noise.
 */
export function alibiNeedleMass({ slope, distance, content = 2.5, distractors = 512 }) {
  const needle = Math.exp(content - slope * distance);
  let total = needle;
  for (let d = 0; d < distractors; d += 1) {
    if (d !== distance) total += Math.exp(-slope * d);
  }
  return needle / total;
}

/* ---- context extension: position interpolation vs NTK-aware base ---- */

export const ntkBase = (base, scale, dimension) => base * Math.pow(scale, dimension / (dimension - 2));

/* Per-pair frequency ratio theta'/theta under each extension rule. */
export function frequencyRatio(pair, dimension, scale, method) {
  if (method === 'pi') return 1 / scale;
  if (method === 'ntk') return Math.pow(scale, (-2 * pair) / (dimension - 2));
  return 1;
}

/* ---- exact-position retrieval, paired noise ---- */

export const SCHEMES = ['none', 'learned', 'sinusoidal', 'pi', 'ntk'];

/*
 * Target position t uniform in [0, length); score is the scheme's positional
 * match to t plus the same seeded noise for every scheme. Learned rows past
 * trainLength clamp to the last trained row (one common failure shape; the
 * row itself is undefined — see learnedRow). PI divides positions by
 * scale = length/trainLength; NTK raises the base instead.
 */
export function retrieval({
  length, trainLength = 64, dimension = 64, base = 10000,
  noise = 0.35, beta = 6, trials = 300, seed = 1000,
} = {}) {
  const scale = Math.max(1, length / trainLength);
  const table = learnedTable(trainLength, dimension);
  const wins = Object.fromEntries(SCHEMES.map((s) => [s, 0]));
  const learnedKeys = Array.from({ length }, (_, i) => table[Math.min(i, trainLength - 1)]);
  const ntkB = ntkBase(base, scale, dimension);
  for (let trial = 0; trial < trials; trial += 1) {
    const random = createRandom(seed + trial);
    const target = Math.floor(random() * length);
    const noiseRow = Array.from({ length }, () => gaussian(random) * noise);
    const learnedQuery = table[Math.min(target, trainLength - 1)];
    const scores = { none: noiseRow.slice(), learned: [], sinusoidal: [], pi: [], ntk: [] };
    for (let i = 0; i < length; i += 1) {
      scores.learned.push(beta * dot(learnedQuery, learnedKeys[i]) + noiseRow[i]);
      scores.sinusoidal.push(beta * offsetCosine(target - i, dimension, base) + noiseRow[i]);
      scores.pi.push(beta * offsetCosine((target - i) / scale, dimension, base) + noiseRow[i]);
      scores.ntk.push(beta * offsetCosine(target - i, dimension, ntkB) + noiseRow[i]);
    }
    for (const scheme of SCHEMES) {
      const row = scores[scheme];
      let argmax = 0;
      for (let i = 1; i < length; i += 1) if (row[i] > row[argmax]) argmax = i;
      if (argmax === target) wins[scheme] += 1;
    }
  }
  return {
    length, scale, trials,
    accuracy: Object.fromEntries(SCHEMES.map((s) => [s, wins[s] / trials])),
  };
}

/* Softmax mass on the exact target under sinusoidal scores, no noise. */
export function targetMass({ length, dimension = 64, base = 10000, beta = 6 }) {
  const target = Math.floor(length / 2);
  let denominator = 0;
  for (let i = 0; i < length; i += 1) {
    denominator += Math.exp(beta * (offsetCosine(target - i, dimension, base) - 1));
  }
  return 1 / denominator;
}

/* ---- showpiece plan: frequency dials ---- */

export function planDials({ length = 256, trainLength = 64, dimension = 64, base = 10000, method = 'none', pairs = 6 } = {}) {
  const scale = Math.max(1, length / trainLength);
  const effectiveBase = method === 'ntk' ? ntkBase(base, scale, dimension) : base;
  const positionScale = method === 'pi' ? 1 / scale : 1;
  const pairIds = Array.from({ length: pairs }, (_, k) =>
    Math.round((k * (dimension / 2 - 1)) / Math.max(1, pairs - 1)));
  const dials = pairIds.map((pair) => ({
    pair,
    frequency: pairFrequency(pair, dimension, effectiveBase) * positionScale,
    wavelength: wavelength(pair, dimension, effectiveBase) / positionScale,
    turnsInTrain: (trainLength * pairFrequency(pair, dimension, base)) / (2 * Math.PI),
  }));
  const neighbourCosine = method === 'pi'
    ? offsetCosine(1 / scale, dimension, base)
    : method === 'ntk'
      ? offsetCosine(1, dimension, effectiveBase)
      : offsetCosine(1, dimension, base);
  const result = retrieval({ length, trainLength, dimension, base, trials: 200 });
  return {
    length, trainLength, scale, method, dials, neighbourCosine,
    beyondTrain: Math.max(0, length - trainLength),
    retrieval: result.accuracy,
    positionOf: (p) => p * positionScale,
    angleOf: (dial, p) => p * positionScale * pairFrequency(dial.pair, dimension, effectiveBase),
  };
}
