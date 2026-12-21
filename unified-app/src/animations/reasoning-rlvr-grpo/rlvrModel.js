const EPSILON = 1e-12;
function mean(values) { return values.reduce((sum, value) => sum + value, 0) / values.length; }

export function standardizedBinaryRewards(rewards) {
  if (!Array.isArray(rewards) || rewards.length < 2 || rewards.some((value) => value !== 0 && value !== 1)) throw new TypeError('rewards must contain at least two binary values');
  const center = mean(rewards);
  const std = Math.sqrt(mean(rewards.map((value) => (value - center) ** 2)));
  return { mean: center, std, advantages: std <= EPSILON ? rewards.map(() => 0) : rewards.map((value) => (value - center) / std) };
}

export function passAtK(successProbability, k) {
  if (!Number.isFinite(successProbability) || successProbability < 0 || successProbability > 1) throw new RangeError('successProbability must be in [0,1]');
  if (!Number.isInteger(k) || k <= 0) throw new RangeError('k must be a positive integer');
  return 1 - (1 - successProbability) ** k;
}

export function usefulBinaryGroupProbability(successProbability, groupSize) {
  if (!Number.isFinite(successProbability) || successProbability < 0 || successProbability > 1) throw new RangeError('successProbability must be in [0,1]');
  if (!Number.isInteger(groupSize) || groupSize < 2) throw new RangeError('groupSize must be at least two');
  return 1 - successProbability ** groupSize - (1 - successProbability) ** groupSize;
}

export function buildRlvrLab({ candidates, independentSuccessProbability, samplesK, groupSize }) {
  if (!Array.isArray(candidates) || candidates.length < 2) throw new TypeError('candidates are required');
  const rewards = candidates.map((candidate) => candidate.verifierPass ? 1 : 0);
  const normalized = standardizedBinaryRewards(rewards);
  const rows = candidates.map((candidate, index) => ({ ...candidate, reward: rewards[index], advantage: normalized.advantages[index], alignedSignal: normalized.advantages[index] === 0 ? null : (normalized.advantages[index] > 0) === candidate.correct }));
  const directionalRows = rows.filter((row) => row.advantage !== 0);
  const alignedCount = directionalRows.filter((row) => row.alignedSignal).length;
  return {
    rows,
    rewardMean: normalized.mean,
    rewardStd: normalized.std,
    usefulSignal: normalized.std > EPSILON,
    signalAlignment: directionalRows.length ? alignedCount / directionalRows.length : null,
    falsePositiveCount: rows.filter((row) => !row.correct && row.verifierPass).length,
    falseNegativeCount: rows.filter((row) => row.correct && !row.verifierPass).length,
    passAtK: passAtK(independentSuccessProbability, samplesK),
    usefulGroupProbability: usefulBinaryGroupProbability(independentSuccessProbability, groupSize),
  };
}

// --- Training toy: categorical policy over answer strategies ---
// Each strategy has a true success probability and a proxy-reward probability.
// Verifier mode rewards true success; proxy mode rewards the proxy (hackable).
export function seededRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((value) => Math.exp(value - max));
  const total = exps.reduce((sum, value) => sum + value, 0);
  return exps.map((value) => value / total);
}
export function groupAdvantages(rewards, { normalizeByStd = true } = {}) {
  if (!Array.isArray(rewards) || rewards.length < 2 || rewards.some((v) => !Number.isFinite(v))) throw new TypeError('rewards must be at least two finite numbers');
  const center = mean(rewards);
  const std = Math.sqrt(mean(rewards.map((v) => (v - center) ** 2)));
  if (std <= EPSILON) return { mean: center, std, advantages: rewards.map(() => 0) };
  const scale = normalizeByStd ? std : 1;
  return { mean: center, std, advantages: rewards.map((v) => (v - center) / scale) };
}
export function clippedSurrogate(ratio, advantage, clipEpsilon) {
  if (!(ratio >= 0) || !Number.isFinite(advantage) || !(clipEpsilon > 0)) throw new RangeError('invalid clipped surrogate inputs');
  const clipped = Math.min(1 + clipEpsilon, Math.max(1 - clipEpsilon, ratio));
  return Math.min(ratio * advantage, clipped * advantage);
}
// Gradient of clipped surrogate wrt log-ratio is zero once clipped in the
// direction that would improve the objective further.
export function clipGradientActive(ratio, advantage, clipEpsilon) {
  if (advantage > 0) return ratio < 1 + clipEpsilon;
  if (advantage < 0) return ratio > 1 - clipEpsilon;
  return false;
}
// Schulman KL estimators for r = pi_ref / pi (sampled from pi).
export function klEstimators(r) {
  if (!(r > 0)) throw new RangeError('r must be positive');
  return { k1: -Math.log(r), k3: r - 1 - Math.log(r) };
}
export function categoricalKl(policy, reference) {
  return policy.reduce((sum, p, i) => sum + (p > 0 ? p * Math.log(p / reference[i]) : 0), 0);
}
function sampleIndex(probabilities, rng) {
  let draw = rng();
  for (let i = 0; i < probabilities.length; i += 1) { draw -= probabilities[i]; if (draw <= 0) return i; }
  return probabilities.length - 1;
}
export function trainToyPolicy({ strategies, groupSize = 8, iterations = 120, epochs = 2, learningRate = 0.35, normalizeByStd = true, clipEpsilon = 0.2, klBeta = 0, rewardMode = 'verifier', seed = 7 } = {}) {
  if (!Array.isArray(strategies) || strategies.length < 2) throw new TypeError('strategies required');
  if (!['verifier', 'proxy'].includes(rewardMode)) throw new RangeError('rewardMode must be verifier or proxy');
  const rng = seededRng(seed);
  let logits = strategies.map(() => 0);
  const reference = softmax(logits);
  const history = [];
  let zeroSignalGroups = 0;
  const snapshot = (iteration) => {
    const policy = softmax(logits);
    return {
      iteration,
      policy,
      truePassRate: policy.reduce((sum, p, i) => sum + p * strategies[i].trueSuccess, 0),
      proxyRate: policy.reduce((sum, p, i) => sum + p * strategies[i].proxyReward, 0),
      entropy: -policy.reduce((sum, p) => sum + (p > 0 ? p * Math.log(p) : 0), 0),
      klToReference: categoricalKl(policy, reference),
    };
  };
  history.push(snapshot(0));
  for (let iteration = 1; iteration <= iterations; iteration += 1) {
    const behavior = softmax(logits);
    const samples = [];
    for (let g = 0; g < groupSize; g += 1) {
      const strategy = sampleIndex(behavior, rng);
      const prob = rewardMode === 'verifier' ? strategies[strategy].trueSuccess : strategies[strategy].proxyReward;
      samples.push({ strategy, reward: rng() < prob ? 1 : 0 });
    }
    const { std, advantages } = groupAdvantages(samples.map((s) => s.reward), { normalizeByStd });
    if (std <= EPSILON) zeroSignalGroups += 1;
    for (let epoch = 0; epoch < epochs; epoch += 1) {
      const policy = softmax(logits);
      const gradient = logits.map(() => 0);
      samples.forEach((sample, index) => {
        const ratio = policy[sample.strategy] / behavior[sample.strategy];
        if (!clipGradientActive(ratio, advantages[index], clipEpsilon)) return;
        // d/dlogit_j [ratio * A] at current policy = A * ratio * (onehot_j - pi_j)
        for (let j = 0; j < logits.length; j += 1) {
          gradient[j] += (advantages[index] * ratio * ((j === sample.strategy ? 1 : 0) - policy[j])) / groupSize;
        }
      });
      if (klBeta > 0) {
        const kl = categoricalKl(policy, reference);
        for (let j = 0; j < logits.length; j += 1) {
          gradient[j] -= klBeta * policy[j] * (Math.log(policy[j] / reference[j]) - kl);
        }
      }
      logits = logits.map((value, j) => value + learningRate * gradient[j]);
    }
    history.push(snapshot(iteration));
  }
  return { history, final: history[history.length - 1], zeroSignalGroups, zeroSignalFraction: zeroSignalGroups / iterations };
}
// Exact expected |advantage| for a binary-reward group, by binomial sum.
export function expectedAbsAdvantage(p, groupSize, { normalizeByStd = true } = {}) {
  if (!(p >= 0 && p <= 1) || !Number.isInteger(groupSize) || groupSize < 2) throw new RangeError('invalid p or groupSize');
  let total = 0;
  for (let successes = 1; successes < groupSize; successes += 1) {
    let logChoose = 0;
    for (let i = 1; i <= successes; i += 1) logChoose += Math.log((groupSize - successes + i) / i);
    const prob = Math.exp(logChoose) * p ** successes * (1 - p) ** (groupSize - successes);
    const rewards = [...Array(successes).fill(1), ...Array(groupSize - successes).fill(0)];
    const { advantages } = groupAdvantages(rewards, { normalizeByStd });
    total += prob * mean(advantages.map(Math.abs));
  }
  return total;
}
