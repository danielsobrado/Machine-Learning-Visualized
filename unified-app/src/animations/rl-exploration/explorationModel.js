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

function normal(random) {
  const u1 = Math.max(Number.EPSILON, random());
  const u2 = random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function epsilonAt(step, start, end, decaySteps) {
  if (![step, start, end, decaySteps].every(Number.isFinite)) throw new TypeError('epsilon schedule inputs must be finite');
  if (start < 0 || start > 1 || end < 0 || end > 1) throw new RangeError('epsilon must be in [0, 1]');
  if (decaySteps <= 0) return end;
  const progress = Math.min(1, Math.max(0, step / decaySteps));
  return start + (end - start) * progress;
}

export function epsilonGreedyProbabilities(estimates, epsilon) {
  if (!Array.isArray(estimates) || estimates.length === 0 || estimates.some((value) => !Number.isFinite(value))) {
    throw new TypeError('estimates must be a non-empty finite array');
  }
  if (!Number.isFinite(epsilon) || epsilon < 0 || epsilon > 1) throw new RangeError('epsilon must be in [0, 1]');
  const max = Math.max(...estimates);
  const greedy = estimates.map((value, index) => value === max ? index : -1).filter((index) => index >= 0);
  const base = epsilon / estimates.length;
  return estimates.map((_, index) => base + (greedy.includes(index) ? (1 - epsilon) / greedy.length : 0));
}

export function updateEstimate(current, reward, count, mode, constantAlpha) {
  if (![current, reward, count, constantAlpha].every(Number.isFinite)) throw new TypeError('estimate inputs must be finite');
  if (count <= 0) throw new RangeError('count must be positive');
  const alpha = mode === 'constant' ? constantAlpha : 1 / count;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) throw new RangeError('step size must be in (0, 1]');
  return current + alpha * (reward - current);
}

function meansForStep(scenario, step) {
  if (scenario.meansAfter && scenario.changeStep !== null && step >= scenario.changeStep) return scenario.meansAfter;
  return scenario.meansBefore;
}

export function simulateBandit({
  scenario,
  steps,
  epsilonStart,
  epsilonEnd,
  decaySteps,
  initialValue,
  stepSizeMode,
  constantAlpha,
  seed,
}) {
  if (!scenario || !Array.isArray(scenario.meansBefore)) throw new TypeError('scenario is required');
  if (!Number.isInteger(steps) || steps <= 0) throw new RangeError('steps must be positive');
  const armCount = scenario.meansBefore.length;
  if (scenario.meansAfter && scenario.meansAfter.length !== armCount) throw new RangeError('before/after means must have equal length');
  const estimates = Array.from({ length: armCount }, () => initialValue);
  const counts = Array.from({ length: armCount }, () => 0);
  const random = mulberry32(seed);
  const history = [];
  let cumulativeReward = 0;
  let cumulativeRegret = 0;
  let optimalSelections = 0;
  let randomSelections = 0;

  for (let step = 0; step < steps; step += 1) {
    const means = meansForStep(scenario, step);
    const epsilon = epsilonAt(step, epsilonStart, epsilonEnd, decaySteps);
    const probabilities = epsilonGreedyProbabilities(estimates, epsilon);
    const greedyMax = Math.max(...estimates);
    const greedyArms = estimates.map((value, index) => value === greedyMax ? index : -1).filter((index) => index >= 0);
    const selectedViaRandomBranch = random() < epsilon;
    const arm = selectedViaRandomBranch
      ? Math.min(armCount - 1, Math.floor(random() * armCount))
      : greedyArms[Math.min(greedyArms.length - 1, Math.floor(random() * greedyArms.length))];
    const exploitationProbabilityForArm = greedyArms.includes(arm) ? (1 - epsilon) / greedyArms.length : 0;
    if (selectedViaRandomBranch) randomSelections += 1;

    const reward = means[arm] + scenario.noiseStd * normal(random);
    counts[arm] += 1;
    estimates[arm] = updateEstimate(estimates[arm], reward, counts[arm], stepSizeMode, constantAlpha);
    const bestMean = Math.max(...means);
    const bestArm = means.indexOf(bestMean);
    cumulativeReward += reward;
    cumulativeRegret += bestMean - means[arm];
    if (arm === bestArm) optimalSelections += 1;

    if (step < 20 || step % Math.max(1, Math.floor(steps / 60)) === 0 || step === steps - 1) {
      history.push({
        step: step + 1,
        epsilon,
        arm,
        reward,
        cumulativeReward,
        cumulativeRegret,
        optimalRate: optimalSelections / (step + 1),
        estimates: [...estimates],
        counts: [...counts],
        bestArm,
        selectedViaRandomBranch,
        exploitationProbabilityForArm,
        probabilities,
      });
    }
  }

  const finalMeans = meansForStep(scenario, steps - 1);
  const finalBestArm = finalMeans.indexOf(Math.max(...finalMeans));
  return {
    estimates,
    counts,
    history,
    cumulativeReward,
    cumulativeRegret,
    optimalActionRate: optimalSelections / steps,
    randomBranchRate: randomSelections / steps,
    finalBestArm,
    learnedBestArm: estimates.indexOf(Math.max(...estimates)),
    nonGreedyProbabilityWhenUnique: epsilonStart * (armCount - 1) / armCount,
  };
}

// --- Multi-strategy regret lab -------------------------------------------------
// One best arm (mean = gap), the rest mean 0, Gaussian noise with known sigma.
// Every strategy in a run faces the identical reward table: the reward for the
// k-th pull of arm a is pre-generated, so strategies differ only in which arms
// they pull, never in luck. Strategy-internal randomness uses the same seed
// stream for every strategy in a run.

export const STRATEGIES = Object.freeze([
  { id: 'greedy', label: 'Greedy (ε=0)' },
  { id: 'epsilon', label: 'ε-greedy (fixed)' },
  { id: 'epsilon-decay', label: 'ε-greedy (decaying)' },
  { id: 'optimistic', label: 'Optimistic init, greedy' },
  { id: 'ucb', label: 'UCB1' },
  { id: 'thompson', label: 'Thompson sampling' },
  { id: 'boltzmann', label: 'Boltzmann (softmax)' },
]);

export function ucbBonus(c, totalPulls, armPulls) {
  if (![c, totalPulls, armPulls].every(Number.isFinite)) throw new TypeError('ucb inputs must be finite');
  if (c < 0) throw new RangeError('c must be non-negative');
  if (armPulls <= 0) return Infinity;
  return c * Math.sqrt(Math.log(Math.max(1, totalPulls)) / armPulls);
}

export function boltzmannProbabilities(estimates, temperature) {
  if (!Array.isArray(estimates) || estimates.length === 0 || estimates.some((v) => !Number.isFinite(v))) {
    throw new TypeError('estimates must be a non-empty finite array');
  }
  if (!Number.isFinite(temperature) || temperature <= 0) throw new RangeError('temperature must be positive');
  const max = Math.max(...estimates);
  const weights = estimates.map((v) => Math.exp((v - max) / temperature));
  const total = weights.reduce((s, w) => s + w, 0);
  return weights.map((w) => w / total);
}

// Gaussian posterior with known noise sigma: prior N(priorMean, priorSd^2).
export function thompsonPosterior(priorMean, priorSd, sigma, rewards) {
  if (![priorMean, priorSd, sigma].every(Number.isFinite) || priorSd <= 0 || sigma <= 0) {
    throw new RangeError('priorSd and sigma must be positive');
  }
  const priorPrecision = 1 / (priorSd * priorSd);
  const precision = priorPrecision + rewards.length / (sigma * sigma);
  const mean = (priorPrecision * priorMean + rewards.reduce((s, r) => s + r, 0) / (sigma * sigma)) / precision;
  return { mean, sd: Math.sqrt(1 / precision), precision };
}

// Probability an epsilon-greedy agent ever takes d specific exploratory actions
// in a row (deep-exploration chain): each step needs the random branch and the
// right choice among `actions`.
export function chainDiscoveryProbability(epsilon, actions, depth) {
  if (![epsilon, actions, depth].every(Number.isFinite)) throw new TypeError('inputs must be finite');
  if (epsilon < 0 || epsilon > 1 || actions < 1 || depth < 0) throw new RangeError('invalid chain inputs');
  return (epsilon / actions) ** depth;
}

function pickWeighted(probabilities, random) {
  let draw = random();
  for (let i = 0; i < probabilities.length; i += 1) {
    draw -= probabilities[i];
    if (draw <= 0) return i;
  }
  return probabilities.length - 1;
}

function argmaxFirst(values) {
  let best = 0;
  for (let i = 1; i < values.length; i += 1) if (values[i] > values[best]) best = i;
  return best;
}

// Runs one strategy on one pre-generated reward table.
// rewardTable[arm][pullIndex] is the reward that pull returns (mean included
// for the stationary phase; nonstationary adds meanShift[arm] after changeStep
// by regenerating around the new mean with the same noise draw).
function runStrategy(strategyId, rewardNoise, options) {
  const {
    means, meansAfter, changeStep, sigma, horizon, epsilon, ucbC, temperature,
    priorSd, optimisticValue, estimator, constantAlpha, forgetting, window, seed,
  } = options;
  const armCount = means.length;
  const random = mulberry32(seed);
  const counts = new Array(armCount).fill(0);
  const estimates = new Array(armCount).fill(strategyId === 'optimistic' ? optimisticValue : 0);
  const rewardSums = new Array(armCount).fill(0);
  // Thompson state
  const priorPrecision = 1 / (priorSd * priorSd);
  const postMean = new Array(armCount).fill(0);
  const postPrecision = new Array(armCount).fill(priorPrecision);
  // Sliding-window history (for SW-UCB)
  const history = Array.from({ length: armCount }, () => []);
  const regretCurve = [];
  let cumulativeRegret = 0;
  let optimalPulls = 0;

  for (let step = 0; step < horizon; step += 1) {
    const currentMeans = meansAfter && step >= changeStep ? meansAfter : means;
    const bestMean = Math.max(...currentMeans);
    let arm;
    if (strategyId === 'greedy' || strategyId === 'optimistic') {
      arm = argmaxFirst(estimates);
    } else if (strategyId === 'epsilon' || strategyId === 'epsilon-decay') {
      const eps = strategyId === 'epsilon' ? epsilon : epsilonAt(step, epsilon, 0, horizon);
      arm = pickWeighted(epsilonGreedyProbabilities(estimates, eps), random);
    } else if (strategyId === 'ucb' || strategyId === 'ucb-sw') {
      const scores = estimates.map((estimate, i) => {
        if (strategyId === 'ucb-sw') {
          const recent = history[i].slice(-window);
          if (recent.length === 0) return Infinity;
          const mean = recent.reduce((s, r) => s + r, 0) / recent.length;
          return mean + ucbBonus(ucbC, Math.min(step + 1, window), recent.length);
        }
        return estimate + ucbBonus(ucbC, step + 1, counts[i]);
      });
      arm = argmaxFirst(scores);
    } else if (strategyId === 'thompson' || strategyId === 'thompson-forgetting') {
      const samples = postMean.map((mean, i) => mean + normal(random) / Math.sqrt(postPrecision[i]));
      arm = argmaxFirst(samples);
    } else if (strategyId === 'boltzmann') {
      arm = pickWeighted(boltzmannProbabilities(estimates, temperature), random);
    } else {
      throw new RangeError(`unknown strategy ${strategyId}`);
    }

    const reward = currentMeans[arm] + sigma * rewardNoise[arm][counts[arm]];
    counts[arm] += 1;
    rewardSums[arm] += reward;
    history[arm].push(reward);
    if (strategyId === 'optimistic') {
      // One pseudo-pull at the optimistic value: Q = (Q0 + sum r) / (1 + n).
      estimates[arm] = (optimisticValue + rewardSums[arm]) / (1 + counts[arm]);
    } else if (estimator === 'constant') {
      estimates[arm] += constantAlpha * (reward - estimates[arm]);
    } else {
      estimates[arm] = rewardSums[arm] / counts[arm];
    }
    if (strategyId === 'thompson' || strategyId === 'thompson-forgetting') {
      const precision = postPrecision[arm] + 1 / (sigma * sigma);
      postMean[arm] = (postPrecision[arm] * postMean[arm] + reward / (sigma * sigma)) / precision;
      postPrecision[arm] = precision;
      if (strategyId === 'thompson-forgetting') {
        for (let i = 0; i < armCount; i += 1) {
          postPrecision[i] = priorPrecision + forgetting * (postPrecision[i] - priorPrecision);
        }
      }
    }
    cumulativeRegret += bestMean - currentMeans[arm];
    if (currentMeans[arm] === bestMean) optimalPulls += 1;
    regretCurve.push(cumulativeRegret);
  }
  return { regretCurve, counts, optimalPulls, finalRegret: cumulativeRegret };
}

export function simulateStrategies({
  armCount = 5,
  gap = 0.5,
  sigma = 1,
  horizon = 500,
  runs = 200,
  seed = 42,
  epsilon = 0.1,
  ucbC = 1,
  temperature = 0.2,
  priorSd = 1,
  optimisticValue = 2,
  estimator = 'sample-average',
  constantAlpha = 0.1,
  forgetting = 0.99,
  window = 100,
  nonstationary = false,
  strategyIds = STRATEGIES.map((s) => s.id),
} = {}) {
  if (!Number.isInteger(armCount) || armCount < 2) throw new RangeError('armCount must be at least 2');
  if (!Number.isInteger(horizon) || horizon <= 0) throw new RangeError('horizon must be positive');
  if (!Number.isInteger(runs) || runs <= 0) throw new RangeError('runs must be positive');
  if (!(gap > 0) || !(sigma > 0)) throw new RangeError('gap and sigma must be positive');
  // Template only: each run rotates which arm is best, so tie-breaking order
  // never favours the optimum.
  const means = Array.from({ length: armCount }, (_, i) => (i === 0 ? gap : 0));
  const meansAfter = nonstationary
    ? Array.from({ length: armCount }, (_, i) => (i === armCount - 1 ? gap : 0))
    : null;
  const changeStep = Math.floor(horizon / 2);
  const checkpoints = [];
  for (let step = 10; step <= horizon; step += Math.max(10, Math.floor(horizon / 50))) checkpoints.push(step);
  if (checkpoints[checkpoints.length - 1] !== horizon) checkpoints.push(horizon);

  const perStrategy = new Map(strategyIds.map((id) => [id, {
    finalRegrets: [],
    optimalRates: [],
    pullsBest: 0,
    pullsRest: 0,
    curveSums: new Array(checkpoints.length).fill(0),
    curveSqSums: new Array(checkpoints.length).fill(0),
  }]));

  for (let run = 0; run < runs; run += 1) {
    const noiseRandom = mulberry32(seed + run * 7919);
    const bestIndex = Math.floor(noiseRandom() * armCount);
    const runMeans = Array.from({ length: armCount }, (_, i) => (i === bestIndex ? gap : 0));
    let runMeansAfter = null;
    if (nonstationary) {
      const afterIndex = (bestIndex + 1 + Math.floor(noiseRandom() * (armCount - 1))) % armCount;
      runMeansAfter = Array.from({ length: armCount }, (_, i) => (i === afterIndex ? gap : 0));
    }
    const rewardNoise = Array.from({ length: armCount }, () =>
      Array.from({ length: horizon }, () => normal(noiseRandom)));
    for (const id of strategyIds) {
      const result = runStrategy(id, rewardNoise, {
        means: runMeans, meansAfter: runMeansAfter, changeStep, sigma, horizon, epsilon, ucbC, temperature,
        priorSd, optimisticValue, estimator, constantAlpha, forgetting, window,
        seed: seed + run * 104729,
      });
      const bucket = perStrategy.get(id);
      bucket.finalRegrets.push(result.finalRegret);
      bucket.optimalRates.push(result.optimalPulls / horizon);
      bucket.pullsBest += result.counts[bestIndex] / runs;
      bucket.pullsRest += (horizon - result.counts[bestIndex]) / runs;
      checkpoints.forEach((step, i) => {
        const value = result.regretCurve[step - 1];
        bucket.curveSums[i] += value;
        bucket.curveSqSums[i] += value * value;
      });
    }
  }

  const strategies = strategyIds.map((id) => {
    const bucket = perStrategy.get(id);
    const meanFinal = bucket.finalRegrets.reduce((s, v) => s + v, 0) / runs;
    const sdFinal = Math.sqrt(bucket.finalRegrets.reduce((s, v) => s + (v - meanFinal) ** 2, 0) / runs);
    return {
      id,
      meanFinalRegret: meanFinal,
      sdFinalRegret: sdFinal,
      ciHalfWidth: 1.96 * sdFinal / Math.sqrt(runs),
      optimalRate: bucket.optimalRates.reduce((s, v) => s + v, 0) / runs,
      meanPullsBest: bucket.pullsBest,
      meanPullsRest: bucket.pullsRest,
      curve: checkpoints.map((step, i) => {
        const mean = bucket.curveSums[i] / runs;
        const sd = Math.sqrt(Math.max(0, bucket.curveSqSums[i] / runs - mean * mean));
        return { step, mean, ciHalfWidth: 1.96 * sd / Math.sqrt(runs) };
      }),
    };
  });
  return { means, meansAfter, changeStep, checkpoints, strategies };
}

// Final-regret sweep over one parameter, everything else fixed.
export function sweepParameter(parameter, values, baseOptions = {}) {
  return values.map((value) => {
    const result = simulateStrategies({ ...baseOptions, [parameter]: value });
    return {
      value,
      regrets: Object.fromEntries(result.strategies.map((s) => [s.id, s.meanFinalRegret])),
    };
  });
}
