function validateVector(vector, name) {
  if (!Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty finite vector`);
  }
}

function assertSameLength(a, b) {
  if (a.length !== b.length) throw new RangeError('vectors must have equal length');
}

export function dotProduct(a, b) {
  validateVector(a, 'a');
  validateVector(b, 'b');
  assertSameLength(a, b);
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

export function vectorNorm(vector) {
  validateVector(vector, 'vector');
  return Math.sqrt(vector.reduce((sum, value) => sum + value ** 2, 0));
}

export function cosineSimilarity(a, b) {
  validateVector(a, 'a');
  validateVector(b, 'b');
  assertSameLength(a, b);
  const normA = vectorNorm(a);
  const normB = vectorNorm(b);
  if (normA === 0 || normB === 0) return null;
  const value = dotProduct(a, b) / (normA * normB);
  return Math.max(-1, Math.min(1, value));
}

export function angleDegrees(a, b) {
  const cosine = cosineSimilarity(a, b);
  if (cosine === null) return null;
  return Math.acos(cosine) * 180 / Math.PI;
}

export function scaleVector(vector, scale) {
  validateVector(vector, 'vector');
  if (!Number.isFinite(scale)) throw new TypeError('scale must be finite');
  return vector.map((value) => value * scale);
}

export function normalizeVector(vector) {
  const norm = vectorNorm(vector);
  if (norm === 0) return null;
  return vector.map((value) => value / norm);
}

export function euclideanDistance(a, b) {
  validateVector(a, 'a');
  validateVector(b, 'b');
  assertSameLength(a, b);
  return Math.sqrt(a.reduce((sum, value, index) => sum + (value - b[index]) ** 2, 0));
}

export function rankItems(query, items, metric = 'cosine') {
  validateVector(query, 'query');
  if (!Array.isArray(items) || items.length === 0) throw new TypeError('items must be non-empty');
  const rows = items.map((item) => {
    const cosine = cosineSimilarity(query, item.vector);
    const dot = dotProduct(query, item.vector);
    const euclidean = euclideanDistance(query, item.vector);
    return { ...item, cosine, dot, euclidean };
  });

  if (metric === 'cosine') return rows.sort((a, b) => (b.cosine ?? -Infinity) - (a.cosine ?? -Infinity));
  if (metric === 'dot') return rows.sort((a, b) => b.dot - a.dot);
  if (metric === 'euclidean') return rows.sort((a, b) => a.euclidean - b.euclidean);
  throw new RangeError(`unsupported metric: ${metric}`);
}

export function buildCosineLab({ a, b, scaleA, scaleB, query, items }) {
  const scaledA = scaleVector(a, scaleA);
  const scaledB = scaleVector(b, scaleB);
  const cosine = cosineSimilarity(scaledA, scaledB);
  const normalizedA = normalizeVector(scaledA);
  const normalizedB = normalizeVector(scaledB);
  const normalizedDot = normalizedA && normalizedB ? dotProduct(normalizedA, normalizedB) : null;

  return {
    a: scaledA,
    b: scaledB,
    dot: dotProduct(scaledA, scaledB),
    normA: vectorNorm(scaledA),
    normB: vectorNorm(scaledB),
    cosine,
    angle: angleDegrees(scaledA, scaledB),
    normalizedA,
    normalizedB,
    normalizedDot,
    cosineRanking: rankItems(query, items, 'cosine'),
    dotRanking: rankItems(query, items, 'dot'),
    euclideanRanking: rankItems(query, items, 'euclidean'),
  };
}

// --- Pearson: cosine after mean-centering each vector ---
export function centerVector(vector) {
  validateVector(vector, 'vector');
  const mean = vector.reduce((sum, value) => sum + value, 0) / vector.length;
  return vector.map((value) => value - mean);
}

export function pearsonCorrelation(a, b) {
  validateVector(a, 'a');
  validateVector(b, 'b');
  assertSameLength(a, b);
  // A constant vector centers to zero: correlation undefined, like cosine.
  return cosineSimilarity(centerVector(a), centerVector(b));
}

// Distance between the directions on the unit sphere: ||u - v|| = sqrt(2 - 2cos).
export function unitSphereDistance(a, b) {
  const cosine = cosineSimilarity(a, b);
  if (cosine === null) return null;
  return Math.sqrt(Math.max(0, 2 - 2 * cosine));
}

// --- Seeded random vectors: concentration of cosine in high dimensions ---
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianSampler(rng) {
  let spare = null;
  return function gaussian() {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = rng() * 2 - 1;
      v = rng() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const scale = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * scale;
    return u * scale;
  };
}

function randomUnitVector(dimension, gaussian) {
  const vector = Array.from({ length: dimension }, () => gaussian());
  return normalizeVector(vector);
}

function quantile(sorted, q) {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[index];
}

export function randomCosineStats({ dimension, pairs = 4000, seed = 20261221 } = {}) {
  if (!Number.isInteger(dimension) || dimension < 1) throw new RangeError('dimension must be a positive integer');
  if (!Number.isInteger(pairs) || pairs < 10) throw new RangeError('pairs must be an integer >= 10');
  const gaussian = gaussianSampler(mulberry32(seed));
  const cosines = [];
  for (let i = 0; i < pairs; i += 1) {
    const a = randomUnitVector(dimension, gaussian);
    const b = randomUnitVector(dimension, gaussian);
    cosines.push(dotProduct(a, b));
  }
  const mean = cosines.reduce((sum, value) => sum + value, 0) / pairs;
  const variance = cosines.reduce((sum, value) => sum + (value - mean) ** 2, 0) / pairs;
  const sorted = [...cosines].sort((x, y) => x - y);
  return {
    dimension,
    pairs,
    mean,
    sd: Math.sqrt(variance),
    exactSd: 1 / Math.sqrt(dimension),
    q01: quantile(sorted, 0.01),
    q99: quantile(sorted, 0.99),
    maxAbs: Math.max(...cosines.map(Math.abs)),
    fractionAbove03: cosines.filter((value) => Math.abs(value) > 0.3).length / pairs,
    // How many null standard deviations a fixed 0.8 threshold sits away.
    zOf08: 0.8 * Math.sqrt(dimension),
  };
}

// --- Anisotropy: a shared common component inflates every cosine ---
// Each item is signal + alpha * c, c a fixed unit vector. The query's relevant
// item shares the query signal (plus noise); distractors have random signals.
// Raw cosine vs cosine after subtracting the corpus mean from items and query.
export function anisotropyLab({ dimension = 64, alpha = 2, distractors = 49, trials = 300, noiseNorm = 1.2, seed = 20261221 } = {}) {
  if (!Number.isInteger(dimension) || dimension < 2) throw new RangeError('dimension must be an integer >= 2');
  if (!Number.isFinite(alpha) || alpha < 0) throw new RangeError('alpha must be >= 0');
  const gaussian = gaussianSampler(mulberry32(seed));
  const common = randomUnitVector(dimension, gaussian);
  let rawTop1 = 0;
  let centeredTop1 = 0;
  let rawRelevantCos = 0;
  let rawDistractorCos = 0;
  let centeredRelevantCos = 0;
  let centeredDistractorCos = 0;
  let rawRelevantRank = 0;
  let centeredRelevantRank = 0;

  for (let trial = 0; trial < trials; trial += 1) {
    const querySignal = randomUnitVector(dimension, gaussian);
    const relevantSignal = normalizeVector(querySignal.map((value) => value + (noiseNorm / Math.sqrt(dimension)) * gaussian()));
    const signals = [relevantSignal];
    for (let i = 0; i < distractors; i += 1) signals.push(randomUnitVector(dimension, gaussian));
    const items = signals.map((signal) => signal.map((value, j) => value + alpha * common[j]));
    const query = querySignal.map((value, j) => value + alpha * common[j]);

    const corpusMean = Array.from({ length: dimension }, (_, j) =>
      items.reduce((sum, item) => sum + item[j], 0) / items.length);
    const centeredItems = items.map((item) => item.map((value, j) => value - corpusMean[j]));
    const centeredQuery = query.map((value, j) => value - corpusMean[j]);

    const rankOf = (scores) => 1 + scores.slice(1).filter((score) => score > scores[0]).length;
    const rawScores = items.map((item) => cosineSimilarity(query, item));
    const centeredScores = centeredItems.map((item) => cosineSimilarity(centeredQuery, item));
    if (rankOf(rawScores) === 1) rawTop1 += 1;
    if (rankOf(centeredScores) === 1) centeredTop1 += 1;
    rawRelevantRank += rankOf(rawScores);
    centeredRelevantRank += rankOf(centeredScores);
    rawRelevantCos += rawScores[0];
    centeredRelevantCos += centeredScores[0];
    rawDistractorCos += rawScores.slice(1).reduce((sum, value) => sum + value, 0) / distractors;
    centeredDistractorCos += centeredScores.slice(1).reduce((sum, value) => sum + value, 0) / distractors;
  }

  return {
    dimension,
    alpha,
    trials,
    rawTop1: rawTop1 / trials,
    centeredTop1: centeredTop1 / trials,
    rawMeanRank: rawRelevantRank / trials,
    centeredMeanRank: centeredRelevantRank / trials,
    rawRelevantCos: rawRelevantCos / trials,
    rawDistractorCos: rawDistractorCos / trials,
    centeredRelevantCos: centeredRelevantCos / trials,
    centeredDistractorCos: centeredDistractorCos / trials,
    rawGap: (rawRelevantCos - rawDistractorCos) / trials,
    centeredGap: (centeredRelevantCos - centeredDistractorCos) / trials,
  };
}

// Hubness: in one seeded corpus, how often each item appears in others' top-k
// neighbour lists. A few hubs can dominate even when no item is "popular".
export function hubnessLab({ dimension = 64, alpha = 2, items = 200, k = 10, seed = 20261222 } = {}) {
  const gaussian = gaussianSampler(mulberry32(seed));
  const common = randomUnitVector(dimension, gaussian);
  const corpus = Array.from({ length: items }, () => {
    const signal = randomUnitVector(dimension, gaussian);
    return signal.map((value, j) => value + alpha * common[j]);
  });
  const counts = new Array(items).fill(0);
  for (let i = 0; i < items; i += 1) {
    const scores = corpus
      .map((item, j) => ({ j, score: i === j ? -Infinity : cosineSimilarity(corpus[i], item) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
    scores.forEach(({ j }) => { counts[j] += 1; });
  }
  const sorted = [...counts].sort((a, b) => b - a);
  return {
    items,
    k,
    alpha,
    meanOccurrences: k,
    maxOccurrences: sorted[0],
    top5Share: sorted.slice(0, 5).reduce((sum, value) => sum + value, 0) / (items * k),
    neverChosen: counts.filter((value) => value === 0).length / items,
  };
}

// Dot-product ranking flips on norm alone: A has cosine cosA at norm 1,
// B has cosine cosB at norm m, both against a unit query.
export function normFlipLab({ cosA = 0.98, cosB = 0.8, normB = 2 } = {}) {
  if (!(cosA > 0 && cosA <= 1 && cosB > 0 && cosB <= 1)) throw new RangeError('cosines must be in (0, 1]');
  if (!Number.isFinite(normB) || normB < 0) throw new RangeError('normB must be >= 0');
  return {
    cosA,
    cosB,
    normB,
    dotA: cosA,
    dotB: cosB * normB,
    flipNorm: cosA / cosB,
    dotWinner: cosB * normB > cosA ? 'B' : 'A',
    cosineWinner: cosA > cosB ? 'A' : 'B',
  };
}
