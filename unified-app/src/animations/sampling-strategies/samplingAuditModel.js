// Exact toys for the sampling audit plate: stacked filters, penalty
// conventions, truncation bias and beam scoring. Every number shown on the
// page is computed here from stated distributions, never typed in.
import { applyTopK, applyTopP, distributionEntropy, sampleRows, softmax } from './samplingModel.js';

function rowsFromProbabilities(probabilities) {
  return probabilities
    .map((probability, index) => ({ token: `t${index}`, probability }))
    .sort((a, b) => b.probability - a.probability);
}

function renormalize(rows) {
  const mass = rows.reduce((sum, row) => sum + row.probability, 0);
  if (mass <= 0) throw new RangeError('kept mass must be positive');
  return rows.map((row) => ({ ...row, samplingProbability: row.probability / mass }));
}

// min-p: keep tokens at least minP times as probable as the best token.
// The threshold is relative, so the kept set shrinks as the model sharpens.
export function applyMinP(rows, minP) {
  if (!Number.isFinite(minP) || minP <= 0 || minP > 1) throw new RangeError('minP must be in (0, 1]');
  const threshold = minP * rows[0].probability;
  return renormalize(rows.filter((row) => row.probability >= threshold));
}

// Typical sampling: rank by |surprisal - entropy|, keep the smallest prefix
// (in that order) whose mass reaches tau. The most probable token can be
// dropped for being *too* predictable.
export function applyTypical(rows, tau) {
  if (!Number.isFinite(tau) || tau <= 0 || tau > 1) throw new RangeError('tau must be in (0, 1]');
  const entropyNats = distributionEntropy(rows.map((row) => row.probability)) * Math.LN2;
  const ranked = rows
    .map((row) => ({ ...row, deviation: Math.abs(-Math.log(row.probability) - entropyNats) }))
    .sort((a, b) => a.deviation - b.deviation);
  const kept = [];
  let mass = 0;
  for (const row of ranked) {
    kept.push(row);
    mass += row.probability;
    if (mass >= tau) break;
  }
  return renormalize(kept);
}

// CTRL repetition penalty: divide positive logits, multiply negative ones,
// so a seen token is always pushed down. Dividing every logit (the naive
// version) *raises* a negative logit toward zero and rewards repetition.
export function repetitionPenalty(logits, seen, penalty) {
  if (!Number.isFinite(penalty) || penalty <= 0) throw new RangeError('penalty must be positive');
  return logits.map((logit, index) => {
    if (!seen.includes(index)) return logit;
    return logit > 0 ? logit / penalty : logit * penalty;
  });
}

export function naiveDividePenalty(logits, seen, penalty) {
  return logits.map((logit, index) => (seen.includes(index) ? logit / penalty : logit));
}

// OpenAI-style penalties subtract from the logit: presence once per seen
// token, frequency once per occurrence. Different convention, same name
// family — settings do not transfer between APIs.
export function subtractivePenalty(logits, counts, { presence = 0, frequency = 0 } = {}) {
  return logits.map((logit, index) => logit - presence * (counts[index] > 0 ? 1 : 0) - frequency * counts[index]);
}

// What truncation costs: retained mass, the uniform inflation factor
// renormalisation applies to survivors, entropy change, and the exact
// KL(truncated || original) = -log(retained mass).
export function truncationStats(rows, kept) {
  const retainedMass = kept.reduce((sum, row) => sum + row.probability, 0);
  return {
    retainedMass,
    tailMass: 1 - retainedMass,
    inflation: 1 / retainedMass,
    klNats: -Math.log(retainedMass),
    entropyBefore: distributionEntropy(rows.map((row) => row.probability)),
    entropyAfter: distributionEntropy(kept.map((row) => row.samplingProbability)),
  };
}

// Order of operations is part of the sampler. Temperature before top-p
// changes which tokens reach the mass threshold; top-k before top-p makes
// top-p renormalise over survivors first, so it can keep fewer tokens.
export function pipelineOrders(logits, { temperature = 0.5, topP = 0.9, topK = 4 } = {}) {
  const tokens = logits.map((logit, index) => ({ token: `t${index}`, logit }));
  const atTemperature = rowsFromProbabilities(softmax(logits, temperature));
  const atUnit = rowsFromProbabilities(softmax(logits, 1));
  const tempThenTopP = applyTopP(atTemperature, topP);
  // top-p first at T=1, then temperature over the survivors only.
  const survivors = new Set(applyTopP(atUnit, topP).map((row) => row.token));
  const survivorLogits = tokens.filter((row) => survivors.has(row.token));
  const topPThenTemp = renormalize(
    rowsFromProbabilities(softmax(survivorLogits.map((row) => row.logit), temperature))
      .map((row, index) => ({ ...row, token: survivorLogits[index].token })),
  );
  const topKThenTopP = applyTopP(
    renormalize(applyTopK(atUnit, topK)).map((row) => ({ ...row, probability: row.samplingProbability })),
    topP,
  );
  const topPThenTopK = applyTopK(applyTopP(atUnit, topP), topK);
  return { tempThenTopP, topPThenTemp, topKThenTopP, topPThenTopK };
}

// Temperature limits: T -> 0 puts all mass on the argmax set (ties split
// evenly, not first-wins); T -> infinity is uniform over the vocabulary,
// however strong the logits.
export function temperatureLimits(logits) {
  const max = Math.max(...logits);
  const winners = logits.filter((logit) => logit === max).length;
  return {
    cold: logits.map((logit) => (logit === max ? 1 / winners : 0)),
    hot: logits.map(() => 1 / logits.length),
  };
}

// Beam score conventions: raw joint log-probability favours short finished
// sequences; length normalisation (score / length^alpha) can flip the winner.
export function beamLengthScores(sequences, alpha) {
  return sequences.map((sequence) => ({
    ...sequence,
    raw: sequence.logProbability,
    normalized: sequence.logProbability / (sequence.length ** alpha),
  }));
}

// Same seed, same probabilities, different candidate order: the draw lands
// in a different interval, so "seed 17" only reproduces within one exact
// pipeline, vocabulary order and implementation.
export function seedOrderDemo(probabilities, seed) {
  const rows = probabilities.map((probability, index) => ({
    token: `t${index}`, probability, samplingProbability: probability,
  }));
  const reversed = [...rows].reverse();
  return { forward: sampleRows(rows, seed).token, reversed: sampleRows(reversed, seed).token };
}

export { rowsFromProbabilities };
