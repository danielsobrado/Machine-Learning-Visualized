const EPSILON = 1e-12;

function mean(values) { return values.reduce((sum, value) => sum + value, 0) / values.length; }

export function normalizedAdvantages(rewards) {
  if (!Array.isArray(rewards) || rewards.length < 2 || rewards.some((value) => !Number.isFinite(value))) throw new TypeError('rewards must contain at least two finite values');
  const center = mean(rewards);
  const std = Math.sqrt(mean(rewards.map((value) => (value - center) ** 2)));
  return std <= EPSILON ? rewards.map(() => 0) : rewards.map((value) => (value - center) / std);
}

export function isDynamicSamplingGroup(rewards) {
  // DAPO filters on accuracy (all correct / all wrong), not on the sign of a
  // shaped reward. The fixed examples use 0/1 rewards, where the two coincide.
  const positives = rewards.filter((reward) => reward > 0).length;
  return positives > 0 && positives < rewards.length;
}

export function isUsefulAccuracyGroup(correctCount, groupSize) {
  if (!Number.isInteger(correctCount) || !Number.isInteger(groupSize) || groupSize < 2 || correctCount < 0 || correctCount > groupSize) throw new RangeError('correctCount must be an integer between 0 and groupSize');
  return correctCount > 0 && correctCount < groupSize;
}

export function usefulGroupProbability(successProbability, groupSize) {
  if (!Number.isFinite(successProbability) || successProbability < 0 || successProbability > 1) throw new RangeError('successProbability must be between 0 and 1');
  if (!Number.isInteger(groupSize) || groupSize < 2) throw new RangeError('groupSize must be an integer of at least 2');
  return 1 - successProbability ** groupSize - (1 - successProbability) ** groupSize;
}

export function dynamicSamplingStats({ successProbability, groupSize, targetGroups = 64 }) {
  const usefulProbability = usefulGroupProbability(successProbability, groupSize);
  if (!Number.isInteger(targetGroups) || targetGroups <= 0) throw new RangeError('targetGroups must be a positive integer');
  if (usefulProbability <= 0) {
    return { usefulProbability, zeroSignalProbability: 1, targetGroups, expectedCandidateGroups: Infinity, expectedDiscardedGroups: Infinity, expectedRollouts: Infinity, oversamplingFactor: Infinity, candidateStdDev: Infinity };
  }
  const expectedCandidateGroups = targetGroups / usefulProbability;
  return {
    usefulProbability,
    zeroSignalProbability: 1 - usefulProbability,
    targetGroups,
    expectedCandidateGroups,
    expectedDiscardedGroups: expectedCandidateGroups - targetGroups,
    expectedRollouts: expectedCandidateGroups * groupSize,
    oversamplingFactor: 1 / usefulProbability,
    // Negative-binomial count of candidate groups needed for targetGroups successes.
    candidateStdDev: Math.sqrt(targetGroups * (1 - usefulProbability)) / usefulProbability,
  };
}

export function retainedDifficultyMix(buckets, groupSize) {
  if (!Array.isArray(buckets) || buckets.length === 0) throw new TypeError('buckets must be a non-empty array');
  const rows = buckets.map((bucket) => {
    const prior = bucket.prior ?? 1 / buckets.length;
    const usefulProbability = usefulGroupProbability(bucket.successProbability, groupSize);
    return { ...bucket, prior, usefulProbability, retainedMass: prior * usefulProbability };
  });
  const retainedTotal = rows.reduce((sum, row) => sum + row.retainedMass, 0);
  return rows.map((row) => ({ ...row, retainedShare: retainedTotal > 0 ? row.retainedMass / retainedTotal : 0 }));
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateDynamicSampling({ successProbability, groupSize, targetGroups = 64, batches = 1000, seed = 20261221 }) {
  const usefulProbability = usefulGroupProbability(successProbability, groupSize);
  if (!Number.isInteger(batches) || batches <= 0) throw new RangeError('batches must be a positive integer');
  if (usefulProbability <= 0) return { batches, meanCandidateGroups: Infinity, p95CandidateGroups: Infinity, meanRollouts: Infinity };
  const random = seededRandom(seed);
  const candidates = [];
  for (let batch = 0; batch < batches; batch += 1) {
    let retained = 0;
    let sampled = 0;
    while (retained < targetGroups) {
      sampled += 1;
      if (random() < usefulProbability) retained += 1;
    }
    candidates.push(sampled);
  }
  candidates.sort((a, b) => a - b);
  const meanCandidateGroups = mean(candidates);
  return {
    batches,
    meanCandidateGroups,
    p95CandidateGroups: candidates[Math.min(batches - 1, Math.floor(0.95 * batches))],
    meanRollouts: meanCandidateGroups * groupSize,
  };
}

export function clipGradientState(ratio, advantage, lowerEpsilon, upperEpsilon) {
  const surrogate = asymmetricClippedSurrogate(ratio, advantage, lowerEpsilon, upperEpsilon);
  // d objective / d log(ratio). The min() makes the blocked side exactly flat:
  // A > 0 is blocked only above 1+eps_high; A < 0 only below 1-eps_low.
  const gradientWrtLogRatio = surrogate.clippedActive ? 0 : ratio * advantage;
  const region = advantage > 0
    ? (ratio > 1 + upperEpsilon ? 'positive advantage, above upper clip: flat' : 'positive advantage, gradient active')
    : advantage < 0
      ? (ratio < 1 - lowerEpsilon ? 'negative advantage, below lower clip: flat' : 'negative advantage, gradient active')
      : 'zero advantage: no gradient';
  return { ...surrogate, gradientWrtLogRatio, region };
}

export function probabilityCeiling(oldProbability, upperEpsilon) {
  if (!Number.isFinite(oldProbability) || oldProbability <= 0 || oldProbability > 1) throw new RangeError('oldProbability must be in (0, 1]');
  if (!Number.isFinite(upperEpsilon) || upperEpsilon <= 0) throw new RangeError('upperEpsilon must be positive');
  const uncapped = oldProbability * (1 + upperEpsilon);
  const ceiling = Math.min(1, uncapped);
  return { oldProbability, uncapped, ceiling, absoluteHeadroom: ceiling - oldProbability, relativeHeadroom: ceiling / oldProbability - 1, probabilityCapBinds: uncapped > 1 };
}

export function lossWeights(lengths) {
  if (!Array.isArray(lengths) || lengths.length === 0 || lengths.some((length) => !Number.isInteger(length) || length <= 0)) throw new RangeError('lengths must be positive integers');
  const totalTokens = lengths.reduce((sum, length) => sum + length, 0);
  const rows = lengths.map((length) => ({
    length,
    sampleTokenWeight: 1 / (lengths.length * length),
    tokenTokenWeight: 1 / totalTokens,
    sampleSequenceWeight: 1 / lengths.length,
    tokenSequenceWeight: length / totalTokens,
  }));
  return { totalTokens, rows };
}

export function overlongReward(length, maxLength, cacheLength, correct = true) {
  const penalty = overlongPenalty(length, maxLength, cacheLength);
  const correctnessReward = correct ? 1 : -1;
  const safeLength = maxLength - cacheLength;
  const marginalPenaltyPerToken = length > safeLength && length < maxLength ? -1 / cacheLength : 0;
  return { length, safeLength, penalty, correctnessReward, totalReward: correctnessReward + penalty, marginalPenaltyPerToken };
}

export function asymmetricClippedSurrogate(ratio, advantage, lowerEpsilon, upperEpsilon) {
  if (![ratio, advantage, lowerEpsilon, upperEpsilon].every(Number.isFinite)) throw new TypeError('inputs must be finite');
  if (ratio <= 0) throw new RangeError('ratio must be positive');
  if (lowerEpsilon <= 0 || upperEpsilon <= 0) throw new RangeError('clip epsilons must be positive');
  const clippedRatio = Math.min(Math.max(ratio, 1 - lowerEpsilon), 1 + upperEpsilon);
  const raw = ratio * advantage;
  const clipped = clippedRatio * advantage;
  const objective = Math.min(raw, clipped);
  return { ratio, clippedRatio, raw, clipped, objective, clippedActive: Math.abs(raw - objective) > 1e-12 };
}

export function sequenceLevelObjective(sequences, advantages, lowerEpsilon, upperEpsilon) {
  if (sequences.length !== advantages.length) throw new RangeError('sequences and advantages must align');
  const sequenceMeans = sequences.map((ratios, index) => mean(ratios.map((ratio) => asymmetricClippedSurrogate(ratio, advantages[index], lowerEpsilon, upperEpsilon).objective)));
  return mean(sequenceMeans);
}

export function tokenLevelObjective(sequences, advantages, lowerEpsilon, upperEpsilon) {
  if (sequences.length !== advantages.length) throw new RangeError('sequences and advantages must align');
  const tokenTerms = sequences.flatMap((ratios, index) => ratios.map((ratio) => asymmetricClippedSurrogate(ratio, advantages[index], lowerEpsilon, upperEpsilon).objective));
  return mean(tokenTerms);
}

export function overlongPenalty(length, maxLength, cacheLength) {
  if (![length, maxLength, cacheLength].every(Number.isFinite)) throw new TypeError('length inputs must be finite');
  if (length < 0 || maxLength <= 0 || cacheLength <= 0 || cacheLength > maxLength) throw new RangeError('invalid length settings');
  const safeLength = maxLength - cacheLength;
  if (length <= safeLength) return 0;
  if (length > maxLength) return -1;
  return (safeLength - length) / cacheLength;
}

export function buildDapoLab({ groups, lowerEpsilon, upperEpsilon, maxLength, cacheLength, successProbability = 0.1, groupSize = 16, shortLength = 20, longLength = 200, selectedLength = 90, correct = true }) {
  const rows = groups.map((group) => {
    const advantages = normalizedAdvantages(group.rewards);
    const sampleObjective = sequenceLevelObjective(group.sequences, advantages, lowerEpsilon, upperEpsilon);
    const tokenObjective = tokenLevelObjective(group.sequences, advantages, lowerEpsilon, upperEpsilon);
    const tokenCount = group.sequences.reduce((sum, sequence) => sum + sequence.length, 0);
    const clippedTokens = group.sequences.flatMap((sequence, index) => sequence.map((ratio) => asymmetricClippedSurrogate(ratio, advantages[index], lowerEpsilon, upperEpsilon).clippedActive)).filter(Boolean).length;
    return { ...group, advantages, useful: isDynamicSamplingGroup(group.rewards), sampleObjective, tokenObjective, tokenCount, clippedTokens, clipFraction: tokenCount ? clippedTokens / tokenCount : 0 };
  });
  const usefulGroups = rows.filter((row) => row.useful).length;
  return {
    rows,
    usefulGroups,
    totalGroups: rows.length,
    retainedFraction: usefulGroups / rows.length,
    lengthExamples: [maxLength - cacheLength, maxLength - cacheLength / 2, maxLength, maxLength + 1].map((length) => overlongReward(length, maxLength, cacheLength, correct)),
    dynamic: dynamicSamplingStats({ successProbability, groupSize }),
    dynamicSimulation: simulateDynamicSampling({ successProbability, groupSize }),
    difficultySweep: [0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99].map((p) => ({ successProbability: p, ...dynamicSamplingStats({ successProbability: p, groupSize }) })),
    retainedMix: retainedDifficultyMix([
      { label: 'very hard', successProbability: 0.02 },
      { label: 'hard', successProbability: 0.2 },
      { label: 'frontier', successProbability: 0.5 },
      { label: 'easy', successProbability: 0.8 },
      { label: 'very easy', successProbability: 0.98 },
    ], groupSize),
    probabilityCeilings: [0.01, 0.1, 0.5, 0.9].map((oldProbability) => ({
      oldProbability,
      symmetric: probabilityCeiling(oldProbability, 0.2),
      clipHigher: probabilityCeiling(oldProbability, upperEpsilon),
    })),
    gradientStates: [
      { label: 'rare good token, ratio 1.24', ...clipGradientState(1.24, 1, lowerEpsilon, upperEpsilon) },
      { label: 'rare good token, ratio 1.40', ...clipGradientState(1.4, 1, lowerEpsilon, upperEpsilon) },
      { label: 'bad token, ratio 0.70', ...clipGradientState(0.7, -1, lowerEpsilon, upperEpsilon) },
      { label: 'bad token, ratio 1.40', ...clipGradientState(1.4, -1, lowerEpsilon, upperEpsilon) },
    ],
    weights: lossWeights([shortLength, longLength]),
    selectedOverlong: overlongReward(selectedLength, maxLength, cacheLength, correct),
  };
}
