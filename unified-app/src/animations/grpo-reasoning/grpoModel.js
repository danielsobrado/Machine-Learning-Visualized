/*
 * GRPO estimator anatomy on an exact Bernoulli toy.
 *
 * One prompt succeeds with probability p = sigmoid(theta). A group of G
 * sampled answers gets binary rewards, and each estimator below forms a
 * gradient estimate for theta from the same group:
 *   raw   REINFORCE, advantage = r
 *   mean  Dr. GRPO advantage, r - group mean
 *   loo   RLOO advantage, r - mean of the other G-1 rewards
 *   grpo  (r - group mean) / group population std, 0 when std = 0
 * The score of a sampled answer wrt theta is r - p, and the true gradient
 * of expected reward is p(1-p). Because only the count of successes
 * matters, every estimator's mean, variance and bias are enumerated
 * exactly over k = 0..G successes — no Monte Carlo error anywhere except
 * the seeded training run, which is labelled as one draw.
 */

const EPSILON = 1e-12;

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function populationStd(values) {
  const center = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - center) ** 2)));
}

function validateRewards(rewards) {
  if (!Array.isArray(rewards) || rewards.length < 2 || rewards.some((value) => !Number.isFinite(value))) {
    throw new TypeError('rewards must contain at least two finite values');
  }
}

function validateProbability(value, name) {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new RangeError(`${name} must be strictly between zero and one`);
  }
}

export function createSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/*
 * Advantages under the three group rules. `grpo` is the shipped default
 * (the showpiece policy model imports it); zero-variance groups return
 * exact zeros, never NaN from 0/0.
 */
export function groupAdvantages(rewards, mode = 'grpo') {
  validateRewards(rewards);
  const rewardMean = mean(rewards);
  const rewardStd = populationStd(rewards);
  const groupSize = rewards.length;
  let advantages;
  if (mode === 'mean') {
    advantages = rewards.map((reward) => reward - rewardMean);
  } else if (mode === 'loo') {
    const total = rewards.reduce((sum, value) => sum + value, 0);
    advantages = rewards.map((reward) => reward - (total - reward) / (groupSize - 1));
  } else if (mode === 'grpo') {
    advantages = rewardStd <= EPSILON
      ? rewards.map(() => 0)
      : rewards.map((reward) => (reward - rewardMean) / rewardStd);
  } else {
    throw new RangeError(`unknown advantage mode ${mode}`);
  }
  return { rewardMean, rewardStd, advantages, usefulSignal: rewardStd > EPSILON };
}

export function advantageVariants(rewards) {
  return {
    raw: { advantages: [...rewards] },
    mean: groupAdvantages(rewards, 'mean'),
    loo: groupAdvantages(rewards, 'loo'),
    grpo: groupAdvantages(rewards, 'grpo'),
  };
}

export function importanceRatio(oldProbability, newProbability) {
  validateProbability(oldProbability, 'oldProbability');
  validateProbability(newProbability, 'newProbability');
  return newProbability / oldProbability;
}

export function clippedSurrogate(ratio, advantage, clipEpsilon) {
  if (![ratio, advantage, clipEpsilon].every(Number.isFinite)) throw new TypeError('surrogate inputs must be finite');
  if (ratio <= 0) throw new RangeError('ratio must be positive');
  if (clipEpsilon <= 0 || clipEpsilon >= 1) throw new RangeError('clipEpsilon must be in (0, 1)');
  const clippedRatio = Math.min(Math.max(ratio, 1 - clipEpsilon), 1 + clipEpsilon);
  const unclipped = ratio * advantage;
  const clipped = clippedRatio * advantage;
  const objective = Math.min(unclipped, clipped);
  return { ratio, clippedRatio, unclipped, clipped, objective, clippedActive: Math.abs(objective - unclipped) > 1e-12 };
}

function binomialPmf(groupSize, successes, p) {
  let coefficient = 1;
  for (let i = 0; i < successes; i += 1) coefficient = (coefficient * (groupSize - i)) / (i + 1);
  return coefficient * p ** successes * (1 - p) ** (groupSize - successes);
}

/*
 * Gradient estimate from one group with k successes, per estimator.
 * Scores: success 1-p, failure -p. Advantages by symmetry depend only
 * on k. `rewardOffset` shifts every reward by a constant, which raw
 * REINFORCE feels and every centred rule cancels exactly.
 */
export function groupGradient({ p, groupSize, successes, rewardOffset = 0 }) {
  validateProbability(p, 'p');
  if (!Number.isInteger(groupSize) || groupSize < 2) throw new RangeError('groupSize must be an integer >= 2');
  if (!Number.isInteger(successes) || successes < 0 || successes > groupSize) {
    throw new RangeError('successes must be an integer in [0, groupSize]');
  }
  const k = successes;
  const failures = groupSize - k;
  const rBar = k / groupSize;
  const scoreSuccess = 1 - p;
  const scoreFailure = -p;
  const combine = (advSuccess, advFailure) => (
    k * advSuccess * scoreSuccess + failures * advFailure * scoreFailure
  ) / groupSize;
  const std = Math.sqrt(rBar * (1 - rBar));
  return {
    raw: combine(1 + rewardOffset, rewardOffset),
    mean: combine(1 - rBar, -rBar),
    loo: combine(1 - rBar, -rBar) * (groupSize / (groupSize - 1)),
    grpo: std <= EPSILON ? 0 : combine((1 - rBar) / std, -rBar / std),
  };
}

export const ESTIMATOR_IDS = ['raw', 'mean', 'loo', 'grpo'];

/* Exact mean / sd / bias of each estimator over all group outcomes. */
export function estimatorStats({ p, groupSize, rewardOffset = 0 }) {
  validateProbability(p, 'p');
  if (!Number.isInteger(groupSize) || groupSize < 2) throw new RangeError('groupSize must be an integer >= 2');
  const truth = p * (1 - p);
  const zeroSignalProb = p ** groupSize + (1 - p) ** groupSize;
  const moments = Object.fromEntries(ESTIMATOR_IDS.map((id) => [id, { mean: 0, second: 0 }]));
  for (let k = 0; k <= groupSize; k += 1) {
    const probability = binomialPmf(groupSize, k, p);
    const values = groupGradient({ p, groupSize, successes: k, rewardOffset });
    for (const id of ESTIMATOR_IDS) {
      moments[id].mean += probability * values[id];
      moments[id].second += probability * values[id] ** 2;
    }
  }
  const estimators = {};
  for (const id of ESTIMATOR_IDS) {
    const { mean: expected, second } = moments[id];
    const variance = Math.max(0, second - expected ** 2);
    estimators[id] = {
      mean: expected,
      sd: Math.sqrt(variance),
      bias: expected - truth,
      ratioToTruth: expected / truth,
      snr: variance > 0 ? expected / Math.sqrt(variance) : Infinity,
      mse: variance + (expected - truth) ** 2,
    };
  }
  return { p, groupSize, truth, zeroSignalProb, estimators };
}

export function difficultySweep(groupSize, probabilities = [0.02, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.98]) {
  return probabilities.map((p) => estimatorStats({ p, groupSize }));
}

/*
 * Fixed rollout budget split into groups: budget/G prompts, each with a
 * group of G. Reports expected useful (mixed) groups and the sd of the
 * average gradient across prompts at one difficulty.
 */
export function budgetSweep({ p, budget = 64, groupSizes = [2, 4, 8, 16, 32] }) {
  return groupSizes.map((groupSize) => {
    const stats = estimatorStats({ p, groupSize });
    const prompts = budget / groupSize;
    return {
      groupSize,
      prompts,
      zeroSignalProb: stats.zeroSignalProb,
      usefulGroups: prompts * (1 - stats.zeroSignalProb),
      looSdOfAverage: stats.estimators.loo.sd / Math.sqrt(prompts),
      grpoSdOfAverage: stats.estimators.grpo.sd / Math.sqrt(prompts),
      grpoRatioToTruth: stats.estimators.grpo.ratioToTruth,
    };
  });
}

/*
 * Per-token and per-sequence gradient weights under three aggregations
 * of the same advantages: GRPO's sequence mean (divide each response by
 * its own length), DAPO's token mean (divide by batch tokens) and
 * Dr. GRPO's constant (divide by a fixed generation budget).
 */
export function lengthWeights({ lengths, advantages, constant = 512 }) {
  if (!Array.isArray(lengths) || lengths.length === 0
    || lengths.some((length) => !Number.isInteger(length) || length <= 0)) {
    throw new RangeError('lengths must be positive integers');
  }
  if (!Array.isArray(advantages) || advantages.length !== lengths.length) {
    throw new RangeError('advantages must align with lengths');
  }
  const totalTokens = lengths.reduce((sum, length) => sum + length, 0);
  const groupSize = lengths.length;
  return lengths.map((length, index) => {
    const advantage = advantages[index];
    return {
      length,
      advantage,
      sequenceMean: {
        perToken: advantage / (groupSize * length),
        sequenceTotal: advantage / groupSize,
      },
      tokenMean: {
        perToken: advantage / totalTokens,
        sequenceTotal: (advantage * length) / totalTokens,
      },
      constantBudget: {
        perToken: advantage / (groupSize * constant),
        sequenceTotal: (advantage * length) / (groupSize * constant),
      },
    };
  });
}

/*
 * Schulman KL estimators at one sampled token, enumerated exactly over
 * a Bernoulli token distribution: policy p, reference q, sample from p,
 * r = q(x)/p(x). k1 = -log r, k2 = (log r)^2 / 2, k3 = r - log r - 1.
 */
export function klEstimatorStats({ p, q }) {
  validateProbability(p, 'p');
  validateProbability(q, 'q');
  const trueKl = p * Math.log(p / q) + (1 - p) * Math.log((1 - p) / (1 - q));
  const outcomes = [
    { probability: p, r: q / p },
    { probability: 1 - p, r: (1 - q) / (1 - p) },
  ];
  const definitions = {
    k1: (r) => -Math.log(r),
    k2: (r) => 0.5 * Math.log(r) ** 2,
    k3: (r) => r - Math.log(r) - 1,
  };
  const estimators = {};
  for (const [id, fn] of Object.entries(definitions)) {
    const expected = outcomes.reduce((sum, o) => sum + o.probability * fn(o.r), 0);
    const variance = outcomes.reduce((sum, o) => sum + o.probability * (fn(o.r) - expected) ** 2, 0);
    estimators[id] = {
      mean: expected,
      sd: Math.sqrt(variance),
      bias: expected - trueKl,
      negativeShare: outcomes.filter((o) => fn(o.r) < 0).reduce((sum, o) => sum + o.probability, 0),
    };
  }
  return { p, q, trueKl, estimators };
}

/*
 * Token ratios multiply into a sequence ratio. A steady per-token drift
 * that sits inside the clip band token by token leaves it quickly when
 * the whole sequence carries one ratio.
 */
export function sequenceRatio({ perTokenLogRatio, length, clipEpsilon = 0.2 }) {
  if (!Number.isFinite(perTokenLogRatio)) throw new TypeError('perTokenLogRatio must be finite');
  if (!Number.isInteger(length) || length <= 0) throw new RangeError('length must be a positive integer');
  const tokenRatio = Math.exp(perTokenLogRatio);
  const seqRatio = Math.exp(perTokenLogRatio * length);
  const inBand = (ratio) => ratio >= 1 - clipEpsilon && ratio <= 1 + clipEpsilon;
  return {
    tokenRatio,
    sequenceRatio: seqRatio,
    tokenInBand: inBand(tokenRatio),
    sequenceInBand: inBand(seqRatio),
    maxLengthInBand: perTokenLogRatio === 0
      ? Infinity
      : Math.floor(Math.log(perTokenLogRatio > 0 ? 1 + clipEpsilon : 1 - clipEpsilon) / perTokenLogRatio),
  };
}

const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const logit = (p) => Math.log(p / (1 - p));

/*
 * Seeded paired training: 24 prompts with planted starting success
 * rates, one logit each, G samples per prompt per step. All methods see
 * the same uniform draws; only the advantage rule differs. On-policy
 * first-epoch update (ratio 1, no clip, no KL) so the estimator is the
 * only moving part. One seeded draw, labelled as such on the page.
 */
export function trainPrompts({ seed = 11, groupSize = 8, steps = 20, learningRate = 0.5 } = {}) {
  const promptCount = 24;
  const startP = Array.from({ length: promptCount }, (_, i) => (
    0.03 * (0.9 / 0.03) ** (i / (promptCount - 1))
  ));
  const random = createSeededRandom(seed);
  const uniforms = Array.from({ length: steps }, () => (
    Array.from({ length: promptCount }, () => Array.from({ length: groupSize }, () => random()))
  ));
  const methods = ['grpo', 'grpoHalf', 'mean', 'loo'];
  const runs = {};
  for (const method of methods) {
    const logits = startP.map(logit);
    let zeroGroups = 0;
    let totalGroups = 0;
    for (let step = 0; step < steps; step += 1) {
      for (let prompt = 0; prompt < promptCount; prompt += 1) {
        const p = sigmoid(logits[prompt]);
        const rewards = uniforms[step][prompt].map((u) => (u < p ? 1 : 0));
        const successes = rewards.reduce((sum, value) => sum + value, 0);
        totalGroups += 1;
        if (successes === 0 || successes === groupSize) zeroGroups += 1;
        const gradient = groupGradient({ p, groupSize, successes })[method === 'grpoHalf' ? 'grpo' : method];
        logits[prompt] += learningRate * (method === 'grpoHalf' ? 0.5 : 1) * gradient;
      }
    }
    const finalP = logits.map(sigmoid);
    const band = (test) => {
      const rows = startP.map((p0, i) => ({ p0, p1: finalP[i] })).filter(({ p0 }) => test(p0));
      return {
        start: mean(rows.map((row) => row.p0)),
        final: mean(rows.map((row) => row.p1)),
        count: rows.length,
      };
    };
    runs[method] = {
      finalMeanP: mean(finalP),
      hard: band((p0) => p0 < 0.2),
      middle: band((p0) => p0 >= 0.2 && p0 <= 0.7),
      easy: band((p0) => p0 > 0.7),
      zeroGroupShare: zeroGroups / totalGroups,
    };
  }
  return { startMeanP: mean(startP), promptCount, groupSize, steps, runs };
}

/*
 * Showpiece plan: seeded groups at one difficulty, advantages under the
 * chosen rule, plus exact population readouts for the same settings so
 * the plate never reports only its own draw.
 */
export function planGroup({ groupSize = 8, p = 0.15, estimator = 'grpo', seed = 5, rows = 10 } = {}) {
  validateProbability(p, 'p');
  if (!ESTIMATOR_IDS.includes(estimator)) throw new RangeError(`unknown estimator ${estimator}`);
  const random = createSeededRandom(seed);
  const cells = [];
  let zeroGroups = 0;
  for (let row = 0; row < rows; row += 1) {
    const rewards = Array.from({ length: groupSize }, () => (random() < p ? 1 : 0));
    const variants = advantageVariants(rewards);
    const advantages = variants[estimator].advantages;
    const zeroGroup = rewards.every((reward) => reward === rewards[0]);
    if (zeroGroup) zeroGroups += 1;
    rewards.forEach((reward, col) => {
      cells.push({ row, col, reward, advantage: advantages[col], zeroGroup });
    });
  }
  const stats = estimatorStats({ p, groupSize });
  return {
    cells,
    rows,
    groupSize,
    p,
    estimator,
    drawnZeroShare: zeroGroups / rows,
    zeroSignalProb: stats.zeroSignalProb,
    ratioToTruth: stats.estimators[estimator].ratioToTruth,
    estimatorSd: stats.estimators[estimator].sd,
    truth: stats.truth,
  };
}
