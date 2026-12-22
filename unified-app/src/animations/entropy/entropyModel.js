const EPSILON = 1e-12;

function validateProbabilities(probabilities) {
  if (!Array.isArray(probabilities) || probabilities.length === 0) {
    throw new TypeError('probabilities must be a non-empty array');
  }
  if (probabilities.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('probabilities must contain finite non-negative values');
  }
  const total = probabilities.reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 1) > 1e-9) throw new RangeError('probabilities must sum to one');
}

export function normalizeWeights(weights) {
  if (!Array.isArray(weights) || weights.length === 0) throw new TypeError('weights must be a non-empty array');
  if (weights.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('weights must contain finite non-negative values');
  }
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (total <= 0) throw new RangeError('at least one weight must be positive');
  return weights.map((value) => value / total);
}

export function selfInformation(probability, base = 2) {
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new RangeError('probability must be between zero and one');
  }
  if (!Number.isFinite(base) || base <= 0 || Math.abs(base - 1) < EPSILON) {
    throw new RangeError('log base must be positive and different from one');
  }
  if (probability === 0) return Number.POSITIVE_INFINITY;
  if (probability === 1) return 0;
  return -Math.log(probability) / Math.log(base);
}

export function entropy(probabilities, base = 2) {
  validateProbabilities(probabilities);
  return probabilities.reduce((sum, probability) => {
    if (probability === 0) return sum;
    return sum + probability * selfInformation(probability, base);
  }, 0);
}

export function crossEntropy(target, prediction, base = 2) {
  validateProbabilities(target);
  validateProbabilities(prediction);
  if (target.length !== prediction.length) throw new RangeError('target and prediction must have equal length');

  let total = 0;
  for (let index = 0; index < target.length; index += 1) {
    if (target[index] === 0) continue;
    if (prediction[index] === 0) return Number.POSITIVE_INFINITY;
    total += target[index] * selfInformation(prediction[index], base);
  }
  return total;
}

export function klDivergence(target, prediction, base = 2) {
  const h = entropy(target, base);
  const ce = crossEntropy(target, prediction, base);
  return Number.isFinite(ce) ? Math.max(0, ce - h) : ce;
}

export function maxEntropy(outcomeCount, base = 2) {
  if (!Number.isInteger(outcomeCount) || outcomeCount <= 0) throw new RangeError('outcomeCount must be positive');
  return Math.log(outcomeCount) / Math.log(base);
}

export function effectiveOutcomeCount(probabilities) {
  return 2 ** entropy(probabilities, 2);
}

export function buildPrediction(probabilities, transform) {
  validateProbabilities(probabilities);
  if (transform === 'matched') return [...probabilities];
  if (transform === 'uniform') return probabilities.map(() => 1 / probabilities.length);
  if (transform === 'reversed') return [...probabilities].reverse();
  if (transform === 'softened') {
    const softened = probabilities.map((value) => Math.sqrt(value));
    return normalizeWeights(softened);
  }
  throw new RangeError(`unknown transform: ${transform}`);
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function sampleIndex(probabilities, random) {
  const draw = random();
  let cumulative = 0;
  for (let index = 0; index < probabilities.length; index += 1) {
    cumulative += probabilities[index];
    if (draw <= cumulative || index === probabilities.length - 1) return index;
  }
  return probabilities.length - 1;
}

export function simulateAverageSurprise(probabilities, sampleSize, seed) {
  validateProbabilities(probabilities);
  if (!Number.isInteger(sampleSize) || sampleSize <= 0) throw new RangeError('sampleSize must be positive');
  const random = mulberry32(seed);
  let sum = 0;
  const running = [];

  for (let draw = 1; draw <= sampleSize; draw += 1) {
    const index = sampleIndex(probabilities, random);
    sum += selfInformation(probabilities[index], 2);
    if (draw <= 20 || draw % Math.max(1, Math.floor(sampleSize / 30)) === 0 || draw === sampleSize) {
      running.push({ n: draw, average: sum / draw });
    }
  }

  return { average: sum / sampleSize, running };
}

export function buildEntropyLab({ weights, modelTransform, sampleSize, seed }) {
  const probabilities = normalizeWeights(weights);
  const prediction = buildPrediction(probabilities, modelTransform);
  const value = entropy(probabilities, 2);
  const maximum = maxEntropy(probabilities.length, 2);
  const ce = crossEntropy(probabilities, prediction, 2);
  const kl = klDivergence(probabilities, prediction, 2);
  const simulation = simulateAverageSurprise(probabilities, sampleSize, seed);

  return {
    probabilities,
    prediction,
    entropy: value,
    maximum,
    normalizedEntropy: maximum === 0 ? 0 : value / maximum,
    effectiveOutcomes: effectiveOutcomeCount(probabilities),
    crossEntropy: ce,
    klDivergence: kl,
    decompositionResidual: Number.isFinite(ce) ? ce - value - kl : Number.POSITIVE_INFINITY,
    contributions: probabilities.map((probability, index) => ({
      index,
      probability,
      surprise: probability === 0 ? Number.POSITIVE_INFINITY : selfInformation(probability, 2),
      contribution: probability === 0 ? 0 : probability * selfInformation(probability, 2),
    })),
    simulation,
  };
}

/** Perplexity: the size of a uniform alphabet with the same entropy. */
export function perplexity(probabilities) {
  return 2 ** entropy(probabilities, 2);
}

/**
 * Huffman code lengths for a distribution. Zero-probability symbols get
 * length 0 (no codeword); a single live symbol still costs 1 bit in any
 * real prefix code that must also signal end-of-message, but the pure
 * Huffman tree gives it length 0, which is what we report.
 */
export function huffmanLengths(probabilities) {
  validateProbabilities(probabilities);
  const lengths = probabilities.map(() => 0);
  let nodes = probabilities
    .map((weight, index) => ({ weight, symbols: [index] }))
    .filter((node) => node.weight > 0);
  if (nodes.length <= 1) return lengths;
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.weight - b.weight);
    const [a, b] = nodes.splice(0, 2);
    for (const symbol of [...a.symbols, ...b.symbols]) lengths[symbol] += 1;
    nodes.push({ weight: a.weight + b.weight, symbols: [...a.symbols, ...b.symbols] });
  }
  return lengths;
}

export function codingLab(probabilities) {
  validateProbabilities(probabilities);
  const h = entropy(probabilities, 2);
  const lengths = huffmanLengths(probabilities);
  const expectedLength = probabilities.reduce((sum, p, i) => sum + p * lengths[i], 0);
  const kraft = lengths.reduce((sum, l, i) => (probabilities[i] > 0 ? sum + 2 ** -l : sum), 0);
  // Block coding over symbol pairs: same source, integer lengths shared
  // across two symbols, so per-symbol redundancy shrinks toward zero.
  const pairs = [];
  for (const a of probabilities) for (const b of probabilities) pairs.push(a * b);
  const pairLengths = huffmanLengths(pairs);
  const pairPerSymbol = pairs.reduce((sum, p, i) => sum + p * pairLengths[i], 0) / 2;
  const live = probabilities.filter((p) => p > 0).length;
  return {
    entropy: h,
    lengths,
    expectedLength,
    redundancy: expectedLength - h,
    kraft,
    pairPerSymbol,
    pairRedundancy: pairPerSymbol - h,
    fixedLength: Math.ceil(Math.log2(Math.max(2, live))),
    perplexity: 2 ** h,
  };
}

/** KL in both directions: it is not a distance, and the gap is the point. */
export function klAsymmetry(p, q) {
  return { forward: klDivergence(p, q, 2), reverse: klDivergence(q, p, 2) };
}

/**
 * Two fair bits where Y copies X with probability (1+r)/2 and flips
 * otherwise. r = 0 is independence, r = 1 is Y = X exactly.
 */
export function jointLab(correlation) {
  if (!Number.isFinite(correlation) || correlation < 0 || correlation > 1) {
    throw new RangeError('correlation must be between zero and one');
  }
  const same = (1 + correlation) / 4;
  const different = (1 - correlation) / 4;
  const joint = [[same, different], [different, same]];
  const flat = joint.flat();
  const hX = 1;
  const hY = 1;
  const hJoint = entropy(flat, 2);
  const hYGivenX = hJoint - hX;
  const mutualInformation = hX + hY - hJoint;
  return {
    joint,
    hX,
    hY,
    hJoint,
    hYGivenX,
    hXGivenY: hJoint - hY,
    mutualInformation,
    chainResidual: hJoint - hX - hYGivenX,
  };
}

/** Differential entropy of a Gaussian, in bits. It can go negative. */
export function gaussianDifferentialEntropy(sigma) {
  if (!Number.isFinite(sigma) || sigma <= 0) throw new RangeError('sigma must be positive');
  return 0.5 * Math.log2(2 * Math.PI * Math.E * sigma * sigma);
}

/** Temperature-sharpened (T<1) or flattened (T>1) distribution q ∝ p^(1/T). */
export function tempered(probabilities, temperature) {
  validateProbabilities(probabilities);
  if (!Number.isFinite(temperature) || temperature <= 0) {
    throw new RangeError('temperature must be positive');
  }
  return normalizeWeights(probabilities.map((p) => p ** (1 / temperature)));
}

/**
 * Plug-in entropy estimator bias: draw n samples from a known uniform
 * alphabet of size K, many seeded repetitions, and compare the naive
 * plug-in estimate and the Miller-Madow correction against log2(K).
 */
export function estimatorLab({ alphabet, sampleSize, repetitions = 400, seed = 7 }) {
  if (!Number.isInteger(alphabet) || alphabet < 2) throw new RangeError('alphabet must be at least 2');
  if (!Number.isInteger(sampleSize) || sampleSize <= 0) throw new RangeError('sampleSize must be positive');
  const random = mulberry32(seed);
  let pluginSum = 0;
  let correctedSum = 0;
  for (let rep = 0; rep < repetitions; rep += 1) {
    const counts = new Array(alphabet).fill(0);
    for (let i = 0; i < sampleSize; i += 1) counts[Math.floor(random() * alphabet)] += 1;
    const observed = counts.filter((c) => c > 0).length;
    const plugin = entropy(counts.map((c) => c / sampleSize), 2);
    pluginSum += plugin;
    correctedSum += plugin + (observed - 1) / (2 * sampleSize * Math.LN2);
  }
  const truth = Math.log2(alphabet);
  return {
    truth,
    plugin: pluginSum / repetitions,
    millerMadow: correctedSum / repetitions,
    predictedBias: -(alphabet - 1) / (2 * sampleSize * Math.LN2),
    repetitions,
  };
}
