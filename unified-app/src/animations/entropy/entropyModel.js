// Convention used throughout: log base 2 (bits) unless a base > 1 is
// passed explicitly; nats = bits * ln(2). The 0 log 0 term is 0 by the
// limit x log x -> 0, so zero-probability outcomes contribute nothing to
// entropy, while coding an outcome the model calls impossible is infinite.
function validateBase(base) {
  if (!Number.isFinite(base) || base <= 1) {
    throw new RangeError('log base must be finite and greater than one');
  }
}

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
  validateBase(base);
  if (probability === 0) return Number.POSITIVE_INFINITY;
  if (probability === 1) return 0;
  return -Math.log(probability) / Math.log(base);
}

export function entropy(probabilities, base = 2) {
  validateProbabilities(probabilities);
  validateBase(base);
  return probabilities.reduce((sum, probability) => {
    if (probability === 0) return sum;
    return sum + probability * selfInformation(probability, base);
  }, 0);
}

export function crossEntropy(target, prediction, base = 2) {
  validateBase(base);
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
  // Gibbs' inequality makes this >= 0 for valid distributions; no clamp,
  // so a negative value would expose a bug instead of being masked.
  return Number.isFinite(ce) ? ce - h : ce;
}

export function maxEntropy(outcomeCount, base = 2) {
  if (!Number.isInteger(outcomeCount) || outcomeCount <= 0) throw new RangeError('outcomeCount must be positive');
  validateBase(base);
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
    if (draw < cumulative) return index;
  }
  return probabilities.length - 1;
}

export function simulateAverageSurprise(probabilities, sampleSize, seed) {
  validateProbabilities(probabilities);
  if (!Number.isInteger(sampleSize) || sampleSize <= 0) throw new RangeError('sampleSize must be positive');
  if (!Number.isInteger(seed)) throw new RangeError('seed must be an integer');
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
    // Undefined (0/0) for a single-symbol alphabet, not silently zero.
    normalizedEntropy: maximum === 0 ? null : value / maximum,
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
    fixedLength: live <= 1 ? 0 : Math.ceil(Math.log2(live)),
    liveSymbols: live,
    perplexity: 2 ** h,
  };
}

/** KL in both directions: it is not a distance, and the gap is the point. */
export function klAsymmetry(p, q) {
  return { forward: klDivergence(p, q, 2), reverse: klDivergence(q, p, 2) };
}

/**
 * Information quantities of a general joint distribution (rows X, columns
 * Y), in bits: chain rule H(X,Y) = H(X) + H(Y|X), I(X;Y) = H(X) + H(Y) -
 * H(X,Y), with 0 <= I(X;Y) <= min(H(X), H(Y)) and H(Y|X) <= H(Y).
 */
export function jointInformation(joint) {
  if (!Array.isArray(joint) || joint.length === 0
      || joint.some((row) => !Array.isArray(row) || row.length === 0 || row.length !== joint[0].length)) {
    throw new TypeError('joint must be a non-empty rectangular array');
  }
  const flat = joint.flat();
  validateProbabilities(flat);
  const rowMarginal = joint.map((row) => row.reduce((sum, v) => sum + v, 0));
  const colMarginal = joint[0].map((_, j) => joint.reduce((sum, row) => sum + row[j], 0));
  const hX = entropy(rowMarginal, 2);
  const hY = entropy(colMarginal, 2);
  const hJoint = entropy(flat, 2);
  const hYGivenX = hJoint - hX;
  const hXGivenY = hJoint - hY;
  const mutualInformation = hX + hY - hJoint;
  return {
    joint, rowMarginal, colMarginal, hX, hY, hJoint, hYGivenX, hXGivenY,
    mutualInformation,
    mutualInformationUpperBound: Math.min(hX, hY),
    chainResidual: hJoint - hX - hYGivenX,
  };
}

/**
 * Two fair bits where Y copies X with probability (1+r)/2 and flips
 * otherwise. r = 0 is independence, r = 1 is Y = X, r = -1 is Y = not X;
 * mutual information depends on |r|, so perfect anti-correlation informs
 * exactly as much as perfect correlation.
 */
export function jointLab(correlation) {
  if (!Number.isFinite(correlation) || correlation < -1 || correlation > 1) {
    throw new RangeError('correlation must be between minus one and one');
  }
  const same = (1 + correlation) / 4;
  const different = (1 - correlation) / 4;
  return jointInformation([[same, different], [different, same]]);
}

/** Differential entropy of a Gaussian, in bits. It can go negative. */
export function gaussianDifferentialEntropy(sigma) {
  if (!Number.isFinite(sigma) || sigma <= 0) throw new RangeError('sigma must be positive');
  return 0.5 * Math.log2(2 * Math.PI * Math.E * sigma * sigma);
}

/** Rescaling a continuous variable x -> a*x shifts differential entropy
 * by log2|a| bits: it is coordinate/unit dependent, unlike discrete H. */
export function differentialEntropyShift(scale) {
  if (!Number.isFinite(scale) || scale === 0) throw new RangeError('scale must be finite and non-zero');
  return Math.log2(Math.abs(scale));
}

/** Temperature-sharpened (T<1) or flattened (T>1) distribution q ∝ p^(1/T). */
export function tempered(probabilities, temperature) {
  validateProbabilities(probabilities);
  if (!Number.isFinite(temperature) || temperature <= 0) {
    throw new RangeError('temperature must be positive');
  }
  // Log-shifted so tiny temperatures cannot underflow every weight to 0;
  // zero-probability symbols stay zero at every temperature.
  const logMax = Math.max(...probabilities.filter((p) => p > 0).map((p) => Math.log(p)));
  return normalizeWeights(probabilities.map(
    (p) => (p === 0 ? 0 : Math.exp((Math.log(p) - logMax) / temperature)),
  ));
}

/**
 * Plug-in entropy estimator bias: draw n samples from a known uniform
 * alphabet of size K, many seeded repetitions, and compare the naive
 * plug-in estimate and the Miller-Madow correction (which uses the
 * observed support, not the true K) against log2(K).
 */
export function estimatorLab({ alphabet, sampleSize, repetitions = 400, seed = 7 }) {
  if (!Number.isInteger(alphabet) || alphabet < 2) throw new RangeError('alphabet must be at least 2');
  if (!Number.isInteger(sampleSize) || sampleSize <= 0) throw new RangeError('sampleSize must be positive');
  if (!Number.isInteger(repetitions) || repetitions <= 0) throw new RangeError('repetitions must be positive');
  if (!Number.isInteger(seed)) throw new RangeError('seed must be an integer');
  const random = mulberry32(seed);
  let pluginSum = 0;
  let correctedSum = 0;
  let observedSum = 0;
  for (let rep = 0; rep < repetitions; rep += 1) {
    const counts = new Array(alphabet).fill(0);
    for (let i = 0; i < sampleSize; i += 1) counts[Math.floor(random() * alphabet)] += 1;
    const observed = counts.filter((c) => c > 0).length;
    observedSum += observed;
    const plugin = entropy(counts.map((c) => c / sampleSize), 2);
    pluginSum += plugin;
    correctedSum += plugin + (observed - 1) / (2 * sampleSize * Math.LN2);
  }
  const truth = Math.log2(alphabet);
  const plugin = pluginSum / repetitions;
  const millerMadow = correctedSum / repetitions;
  return {
    truth,
    plugin,
    millerMadow,
    pluginBias: plugin - truth,
    millerMadowBias: millerMadow - truth,
    observedSupport: observedSum / repetitions,
    // First-order asymptotic bias -(K-1)/(2n ln 2) bits, valid only when
    // n >> K. Outside that regime it can predict a bias below -truth,
    // which is impossible since the plug-in estimate is never negative.
    predictedBias: -(alphabet - 1) / (2 * sampleSize * Math.LN2),
    asymptoticRegime: sampleSize >= 10 * alphabet,
    repetitions,
  };
}
