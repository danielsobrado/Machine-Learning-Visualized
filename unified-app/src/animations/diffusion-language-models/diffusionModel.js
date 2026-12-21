function validateProbability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be in [0, 1]`);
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

export function corruptWithMasks(tokens, maskProbability, seed) {
  if (!Array.isArray(tokens) || tokens.length === 0) throw new TypeError('tokens must be non-empty');
  validateProbability(maskProbability, 'maskProbability');
  const random = mulberry32(seed);
  const maskedIndices = [];
  const corrupted = tokens.map((token, index) => {
    if (random() < maskProbability) {
      maskedIndices.push(index);
      return '[MASK]';
    }
    return token;
  });
  return { corrupted, maskedIndices, maskedFraction: maskedIndices.length / tokens.length };
}

export function expectedMaskedCount(tokenCount, maskProbability) {
  if (!Number.isInteger(tokenCount) || tokenCount < 0) throw new RangeError('tokenCount must be non-negative');
  validateProbability(maskProbability, 'maskProbability');
  return tokenCount * maskProbability;
}

export function denoisingSchedule(tokenCount, steps) {
  if (!Number.isInteger(tokenCount) || tokenCount < 0) throw new RangeError('tokenCount must be non-negative');
  if (!Number.isInteger(steps) || steps <= 0) throw new RangeError('steps must be positive');
  let remaining = tokenCount;
  const rows = [];
  for (let step = 1; step <= steps; step += 1) {
    const stepsLeft = steps - step + 1;
    const reveal = Math.ceil(remaining / stepsLeft);
    remaining -= reveal;
    rows.push({ step, reveal, remaining });
  }
  return rows;
}

export function generationPasses({ mode, sequenceLength, diffusionSteps, blockSize, blockSteps }) {
  if (!Number.isInteger(sequenceLength) || sequenceLength <= 0) throw new RangeError('sequenceLength must be positive');
  if (mode === 'autoregressive') return sequenceLength;
  if (mode === 'full-diffusion') return diffusionSteps;
  if (mode === 'block-diffusion') return Math.ceil(sequenceLength / blockSize) * blockSteps;
  throw new RangeError(`unknown generation mode: ${mode}`);
}

export function averagePositionsFinalizedPerPass(sequenceLength, passes) {
  if (!Number.isInteger(sequenceLength) || sequenceLength <= 0 || !Number.isInteger(passes) || passes <= 0) {
    throw new RangeError('sequenceLength and passes must be positive integers');
  }
  return sequenceLength / passes;
}

export function maskedCrossEntropy(trueTokenProbabilities, maskedIndices) {
  if (!Array.isArray(trueTokenProbabilities) || trueTokenProbabilities.some((value) => !Number.isFinite(value) || value <= 0 || value > 1)) {
    throw new RangeError('trueTokenProbabilities must be in (0, 1]');
  }
  if (!Array.isArray(maskedIndices)) throw new TypeError('maskedIndices must be an array');
  if (maskedIndices.length === 0) return 0;
  let loss = 0;
  for (const index of maskedIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= trueTokenProbabilities.length) throw new RangeError('masked index out of range');
    loss -= Math.log(trueTokenProbabilities[index]);
  }
  return loss / maskedIndices.length;
}

export function revealHighestConfidence(maskedIndices, confidences, count) {
  if (!Array.isArray(maskedIndices) || !Array.isArray(confidences)) throw new TypeError('inputs must be arrays');
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be non-negative');
  return [...maskedIndices]
    .sort((left, right) => confidences[right] - confidences[left] || left - right)
    .slice(0, count);
}

export function buildDiffusionLab({ sequenceLength, diffusionSteps, blockSize, blockSteps, corruptionProbability, seed, sampleTokens }) {
  const fullPasses = generationPasses({ mode: 'full-diffusion', sequenceLength, diffusionSteps, blockSize, blockSteps });
  const blockPasses = generationPasses({ mode: 'block-diffusion', sequenceLength, diffusionSteps, blockSize, blockSteps });
  const arPasses = generationPasses({ mode: 'autoregressive', sequenceLength, diffusionSteps, blockSize, blockSteps });
  const corruption = corruptWithMasks(sampleTokens, corruptionProbability, seed);
  const schedule = denoisingSchedule(sequenceLength, diffusionSteps);
  return {
    arPasses,
    fullPasses,
    blockPasses,
    fullParallelism: averagePositionsFinalizedPerPass(sequenceLength, fullPasses),
    blockParallelism: averagePositionsFinalizedPerPass(sequenceLength, blockPasses),
    passReductionVsAr: arPasses / fullPasses,
    corruption,
    expectedMasked: expectedMaskedCount(sampleTokens.length, corruptionProbability),
    schedule,
    totalRevealed: schedule.reduce((sum, row) => sum + row.reveal, 0),
  };
}

// ---------------------------------------------------------------------------
// Exact correlated-token toy: binary chain p(x) ∝ exp(J Σ x_i x_{i+1}), x=±1.
// The "model" predicts exact conditional marginals of masked positions given
// revealed ones (forward-backward). Committing several positions in one step
// samples them independently from those marginals — the factorisation error
// that real parallel decoding also makes, isolated from model error.
// ---------------------------------------------------------------------------

function validateChain(length, coupling) {
  if (!Number.isInteger(length) || length < 2 || length > 14) throw new RangeError('length must be an integer in [2, 14]');
  if (!Number.isFinite(coupling) || coupling < 0) throw new RangeError('coupling must be non-negative');
}

export function chainJoint(length, coupling) {
  validateChain(length, coupling);
  const states = [];
  let partition = 0;
  for (let mask = 0; mask < 2 ** length; mask += 1) {
    const x = [];
    for (let i = 0; i < length; i += 1) x.push((mask >> i) & 1 ? 1 : -1);
    let energy = 0;
    for (let i = 0; i < length - 1; i += 1) energy += coupling * x[i] * x[i + 1];
    const weight = Math.exp(energy);
    states.push({ x, weight });
    partition += weight;
  }
  for (const state of states) state.probability = state.weight / partition;
  return states;
}

export function chainLogProbability(length, coupling, x) {
  validateChain(length, coupling);
  if (!Array.isArray(x) || x.length !== length || x.some((v) => v !== 1 && v !== -1)) {
    throw new RangeError('x must be ±1 tokens of the chain length');
  }
  let energy = 0;
  for (let i = 0; i < length - 1; i += 1) energy += coupling * x[i] * x[i + 1];
  const partition = chainJoint(length, coupling).reduce((sum, s) => sum + s.weight, 0);
  return energy - Math.log(partition);
}

// Exact P(x_i = +1 | revealed) for every position, by forward-backward.
export function conditionalMarginals(length, coupling, revealed) {
  validateChain(length, coupling);
  if (!Array.isArray(revealed) || revealed.length !== length
    || revealed.some((v) => v !== null && v !== 1 && v !== -1)) {
    throw new RangeError('revealed must be null/±1 per position');
  }
  const nodeWeight = (i, s) => (revealed[i] === null || revealed[i] === s ? 1 : 0);
  const trans = (a, b) => Math.exp(coupling * a * b);
  const signs = [1, -1];
  const alpha = [];
  const beta = [];
  for (let i = 0; i < length; i += 1) {
    alpha.push(signs.map((s) => nodeWeight(i, s) * (i === 0
      ? 1
      : signs.reduce((sum, prev, pi) => sum + alpha[i - 1][pi] * trans(prev, s), 0))));
  }
  for (let i = length - 1; i >= 0; i -= 1) {
    beta[i] = signs.map((s) => (i === length - 1
      ? 1
      : signs.reduce((sum, next, ni) => sum + trans(s, next) * nodeWeight(i + 1, next) * beta[i + 1][ni], 0)));
  }
  return Array.from({ length }, (_, i) => {
    const plus = alpha[i][0] * beta[i][0];
    const minus = alpha[i][1] * beta[i][1];
    return plus / (plus + minus);
  });
}

// Conditional entropy H(x_1.. | x_0 = +1): exact expected log-probability of
// any exact sampler (e.g. one-at-a-time AR) under the joint, prompt included.
export function promptConditionalEntropy(length, coupling) {
  const states = chainJoint(length, coupling).filter((s) => s.x[0] === 1);
  const total = states.reduce((sum, s) => sum + s.probability, 0);
  return states.reduce((sum, s) => {
    const conditional = s.probability / total;
    return sum - conditional * Math.log(s.probability);
  }, 0);
}

// policies: 'ar' (leftmost one per step), 'fixed' (commitPerStep most
// confident), 'confidence' (all with confidence ≥ threshold, at least one),
// 'remask' (sample all masked, keep confident, remask the rest, repeat).
export function simulateDecoding({
  length, coupling, policy, commitPerStep = 2, threshold = 0.9, trials = 3000, seed = 7,
}) {
  validateChain(length, coupling);
  if (!['ar', 'fixed', 'confidence', 'remask'].includes(policy)) throw new RangeError(`unknown policy: ${policy}`);
  if (!Number.isInteger(commitPerStep) || commitPerStep < 1) throw new RangeError('commitPerStep must be positive');
  validateProbability(threshold, 'threshold');
  if (!Number.isInteger(trials) || trials <= 0) throw new RangeError('trials must be positive');
  const random = mulberry32(seed);
  const logPartition = Math.log(chainJoint(length, coupling).reduce((sum, s) => sum + s.weight, 0));
  let logProbabilitySum = 0;
  let wallSum = 0;
  let stepSum = 0;
  let coherent = 0;
  for (let trial = 0; trial < trials; trial += 1) {
    const revealed = Array(length).fill(null);
    revealed[0] = 1; // prompt token, given
    let steps = 0;
    while (revealed.some((v) => v === null)) {
      steps += 1;
      if (steps > 200) throw new Error('decoding did not terminate');
      const marginals = conditionalMarginals(length, coupling, revealed);
      const masked = [];
      for (let i = 0; i < length; i += 1) if (revealed[i] === null) masked.push(i);
      const confidence = (i) => Math.max(marginals[i], 1 - marginals[i]);
      let chosen;
      if (policy === 'ar') chosen = [masked[0]];
      else if (policy === 'fixed') {
        chosen = [...masked].sort((a, b) => confidence(b) - confidence(a) || a - b).slice(0, commitPerStep);
      } else if (policy === 'confidence') {
        chosen = masked.filter((i) => confidence(i) >= threshold);
        if (chosen.length === 0) chosen = [masked.reduce((a, b) => (confidence(a) >= confidence(b) ? a : b))];
      } else { // remask: sample everything, keep only confident samples
        const sampled = masked.map((i) => (random() < marginals[i] ? 1 : -1));
        const keep = masked.filter((i, k) => {
          const pSampled = sampled[k] === 1 ? marginals[i] : 1 - marginals[i];
          return pSampled >= threshold;
        });
        const finalStep = keep.length === 0;
        masked.forEach((i, k) => { if (finalStep || keep.includes(i)) revealed[i] = sampled[k]; });
        continue;
      }
      // Independent sampling from marginals: the factorisation step.
      for (const i of chosen) revealed[i] = random() < marginals[i] ? 1 : -1;
    }
    let energy = 0;
    for (let i = 0; i < length - 1; i += 1) energy += coupling * revealed[i] * revealed[i + 1];
    logProbabilitySum += energy - logPartition;
    let walls = 0;
    for (let i = 0; i < length - 1; i += 1) if (revealed[i] !== revealed[i + 1]) walls += 1;
    wallSum += walls;
    stepSum += steps;
    if (walls === 0) coherent += 1;
  }
  return {
    meanLogProbability: logProbabilitySum / trials,
    meanWalls: wallSum / trials,
    meanSteps: stepSum / trials,
    coherentRate: coherent / trials,
  };
}

// Absorbing forward process: mask rate at diffusion time t in [0, 1].
export function maskRateAt(t, schedule = 'linear') {
  validateProbability(t, 't');
  if (schedule === 'linear') return t;
  if (schedule === 'cosine') return 1 - Math.cos((t * Math.PI) / 2);
  throw new RangeError(`unknown schedule: ${schedule}`);
}

// LLaDA/MDLM-style objective weight for masked-token loss at mask rate t.
export function objectiveWeight(t) {
  if (!Number.isFinite(t) || t <= 0 || t > 1) throw new RangeError('t must be in (0, 1]');
  return 1 / t;
}

// Position-forwards: AR with a KV cache forwards 1 new position per pass;
// a diffusion pass forwards the whole sequence (bidirectional attention
// invalidates cached representations when any token changes).
export function positionForwards({ mode, sequenceLength, passes }) {
  if (!Number.isInteger(sequenceLength) || sequenceLength <= 0
    || !Number.isInteger(passes) || passes <= 0) {
    throw new RangeError('sequenceLength and passes must be positive integers');
  }
  if (mode === 'autoregressive') return passes;
  if (mode === 'diffusion') return passes * sequenceLength;
  throw new RangeError(`unknown mode: ${mode}`);
}
