const EPSILON = 1e-12;

function assertVector(vector, name) {
  if (!Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a finite numeric vector.`);
  }
}

function assertNonNegativeInteger(value, name) {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer.`);
  }
}

export function dot(a, b) {
  assertVector(a, 'a');
  assertVector(b, 'b');
  if (a.length !== b.length) throw new RangeError('Vectors must have the same dimensionality.');
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

export function norm(vector) {
  assertVector(vector, 'vector');
  return Math.sqrt(dot(vector, vector));
}

export function cosineSimilarity(a, b) {
  const denominator = norm(a) * norm(b);
  if (denominator <= EPSILON) return 0;
  return dot(a, b) / denominator;
}

export function normalizeVector(vector) {
  const length = norm(vector);
  if (length <= EPSILON) return vector.map(() => 0);
  return vector.map((value) => value / length);
}

export function mixVectors(a, b, weight) {
  assertVector(a, 'a');
  assertVector(b, 'b');
  if (a.length !== b.length) throw new RangeError('Vectors must have the same dimensionality.');
  if (!Number.isFinite(weight) || weight < 0 || weight > 1) {
    throw new RangeError('weight must be between 0 and 1.');
  }
  return normalizeVector(a.map((value, index) => (weight * value) + ((1 - weight) * b[index])));
}

export function nearestToken(hiddenState, vocabulary) {
  assertVector(hiddenState, 'hiddenState');
  if (!Array.isArray(vocabulary) || vocabulary.length === 0) {
    throw new RangeError('vocabulary must contain at least one token embedding.');
  }

  return vocabulary
    .map((item) => ({ ...item, similarity: cosineSimilarity(hiddenState, item.vector) }))
    .sort((a, b) => b.similarity - a.similarity)[0];
}

export function projectionError(hiddenState, tokenVector) {
  assertVector(hiddenState, 'hiddenState');
  assertVector(tokenVector, 'tokenVector');
  if (hiddenState.length !== tokenVector.length) throw new RangeError('Vectors must have the same dimensionality.');
  const hidden = normalizeVector(hiddenState);
  const token = normalizeVector(tokenVector);
  return Math.sqrt(hidden.reduce((sum, value, index) => sum + ((value - token[index]) ** 2), 0));
}

export function binaryEntropy(probability) {
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new RangeError('probability must be between 0 and 1.');
  }
  if (probability <= EPSILON || probability >= 1 - EPSILON) return 0;
  return -(probability * Math.log2(probability)) - ((1 - probability) * Math.log2(1 - probability));
}

export function curriculumLayout({ reasoningSteps, latentSteps, answerTokens, thoughtsPerStep = 2 }) {
  assertNonNegativeInteger(reasoningSteps, 'reasoningSteps');
  assertNonNegativeInteger(latentSteps, 'latentSteps');
  assertNonNegativeInteger(answerTokens, 'answerTokens');
  if (latentSteps > reasoningSteps) {
    throw new RangeError('latentSteps cannot exceed reasoningSteps in this curriculum toy model.');
  }

  // Paper curriculum: stage k replaces the first k written steps with
  // k * c continuous thoughts (c = 2 in the paper), wrapped in <bot>/<eot>.
  const positions = [
    ...(latentSteps > 0 ? [{ type: 'special', label: '<bot>', supervised: false }] : []),
    ...Array.from({ length: latentSteps * thoughtsPerStep }, (_, index) => ({
      type: 'latent',
      label: `h${index + 1}`,
      supervised: false,
    })),
    ...(latentSteps > 0 ? [{ type: 'special', label: '<eot>', supervised: false }] : []),
    ...Array.from({ length: reasoningSteps - latentSteps }, (_, index) => ({
      type: 'reasoning-token',
      label: `r${latentSteps + index + 1}`,
      supervised: true,
    })),
    ...Array.from({ length: answerTokens }, (_, index) => ({
      type: 'answer-token',
      label: `a${index + 1}`,
      supervised: true,
    })),
  ];

  return {
    positions,
    latentCount: latentSteps * thoughtsPerStep,
    supervisedCount: positions.filter((position) => position.supervised).length,
    visibleReasoningCount: reasoningSteps - latentSteps,
    totalReasoningComputeSteps: latentSteps * thoughtsPerStep + (reasoningSteps - latentSteps) + (latentSteps > 0 ? 2 : 0),
  };
}

export function buildCoconutLab({
  branchA,
  branchB,
  vocabulary,
  branchWeight,
  latentSteps,
  reasoningSteps,
  answerTokens,
  commitmentThreshold = 0.85,
}) {
  const hiddenState = mixVectors(branchA.vector, branchB.vector, branchWeight);
  const decoded = nearestToken(hiddenState, vocabulary);
  const layout = curriculumLayout({ reasoningSteps, latentSteps, answerTokens });
  const entropy = binaryEntropy(branchWeight);
  const maxBranchProbability = Math.max(branchWeight, 1 - branchWeight);

  return {
    hiddenState,
    decoded,
    projectionError: projectionError(hiddenState, decoded.vector),
    routeASimilarity: cosineSimilarity(hiddenState, branchA.vector),
    routeBSimilarity: cosineSimilarity(hiddenState, branchB.vector),
    branchEntropyBits: entropy,
    delayedCommitment: maxBranchProbability < commitmentThreshold,
    layout,
    latentFeedbackInput: hiddenState,
    decodedFeedbackInput: normalizeVector(decoded.vector),
  };
}

// --- Exact graph-search toy -------------------------------------------------
// A depth-d, branching-b tree with one correct root-to-leaf path. At each
// branching on the correct path, the model's value signal weights the correct
// child q and splits 1-q over the wrong children; off the correct path the
// signal is uninformative (uniform). Discrete CoT commits to one child per
// step; the latent state carries the full frontier distribution (superposition),
// optionally truncated to `capacity` components and mixed toward uniform by
// per-step noise epsilon (error accumulation). Terminal evidence multiplies
// the correct leaf's weight by L (answer consistency / verifier signal that
// only exists at the end) — usable only if the correct leaf is still carried.
export function searchLab({ depth, branching, signal, noise = 0, capacity = Infinity, terminalEvidence = 1, latentDepth = depth }) {
  if (!Number.isInteger(depth) || depth < 1 || depth > 10) throw new RangeError('depth must be an integer in 1..10');
  if (!Number.isInteger(branching) || branching < 2 || branching > 6) throw new RangeError('branching must be an integer in 2..6');
  if (!(signal > 0 && signal < 1)) throw new RangeError('signal must be in (0,1)');
  if (!(noise >= 0 && noise <= 1)) throw new RangeError('noise must be in [0,1]');
  if (!(terminalEvidence >= 1)) throw new RangeError('terminalEvidence must be >= 1');
  if (!Number.isInteger(latentDepth) || latentDepth < 0 || latentDepth > depth) throw new RangeError('latentDepth must be in 0..depth');

  let dist = new Map([['', 1]]);
  const correctKey = (steps) => '0'.repeat(steps);
  let correctDroppedAt = null;
  for (let step = 1; step <= latentDepth; step += 1) {
    const next = new Map();
    for (const [path, p] of dist) {
      const onCorrect = path === correctKey(step - 1);
      for (let c = 0; c < branching; c += 1) {
        const w = onCorrect ? (c === 0 ? signal : (1 - signal) / (branching - 1)) : 1 / branching;
        const key = path + c;
        next.set(key, (next.get(key) ?? 0) + p * w);
      }
    }
    const uniform = 1 / next.size;
    for (const [key, p] of next) next.set(key, (1 - noise) * p + noise * uniform);
    if (Number.isFinite(capacity) && next.size > capacity) {
      const kept = [...next.entries()].sort((a, b) => b[1] - a[1]).slice(0, capacity);
      const total = kept.reduce((s, [, p]) => s + p, 0);
      dist = new Map(kept.map(([k, p]) => [k, p / total]));
    } else {
      dist = next;
    }
    if (correctDroppedAt === null && !dist.has(correctKey(step))) correctDroppedAt = step;
  }

  const carriedMass = dist.get(correctKey(latentDepth)) ?? 0;
  const entropyBits = [...dist.values()].reduce((s, p) => (p > 0 ? s - p * Math.log2(p) : s), 0);
  const remaining = depth - latentDepth;
  // After latentDepth thoughts the model must commit for the remaining steps;
  // terminal evidence can only reweight a fully carried leaf distribution.
  const latentSuccess = remaining === 0
    ? (carriedMass * terminalEvidence) / (carriedMass * terminalEvidence + (1 - carriedMass))
    : carriedMass * signal ** remaining;
  const greedySuccess = signal ** depth;
  return {
    leaves: branching ** depth,
    frontierSize: dist.size,
    carriedMass,
    entropyBits,
    maxEntropyBits: latentDepth * Math.log2(branching),
    latentSuccess,
    greedySuccess,
    correctDroppedAt,
    sampleK: (k) => 1 - (1 - greedySuccess) ** k,
  };
}

// Serial-position accounting. A latent thought is still a forward pass and a
// KV position; Coconut saves generated tokens, not serial compute per step.
export function computeAccounting({ depth, tokensPerStep = 8, thoughtsPerStep = 2, answerTokens = 4, samples = 8 }) {
  const cotPositions = depth * tokensPerStep + answerTokens;
  const latentPositions = depth * thoughtsPerStep + 2 + answerTokens; // <bot> + thoughts + <eot>
  return {
    cot: { positions: cotPositions, generatedTokens: cotPositions, serialSteps: cotPositions },
    latent: { positions: latentPositions, generatedTokens: answerTokens + 2, serialSteps: latentPositions },
    sampledCot: { positions: samples * cotPositions, generatedTokens: samples * cotPositions, serialSteps: cotPositions },
  };
}
