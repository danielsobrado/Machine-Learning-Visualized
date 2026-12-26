import { stableSoftmax } from './softmaxFailureModel.js';

export function logSumExp(logits) {
  const maximum = Math.max(...logits);
  return maximum + Math.log(logits.reduce((sum, z) => sum + Math.exp(z - maximum), 0));
}

export function naiveSoftmax(logits) {
  const exponentials = logits.map((z) => Math.exp(z));
  const denominator = exponentials.reduce((sum, value) => sum + value, 0);
  return exponentials.map((value) => value / denominator);
}

export function stabilityExperiment(logits = [2, 1, 0], shift = 1000) {
  const shifted = logits.map((z) => z + shift);
  return {
    shifted,
    naive: naiveSoftmax(shifted),
    stable: stableSoftmax(shifted),
    logSumExp: logSumExp(shifted),
    logProbabilities: shifted.map((z) => z - logSumExp(shifted)),
  };
}

// One car at logit 0 against `copies` identical bus classes, also logit 0.
export function duplicateClassExperiment(copies = 2) {
  const logits = [0, ...Array.from({ length: copies }, () => 0)];
  const probabilities = stableSoftmax(logits);
  const busTotal = probabilities.slice(1).reduce((sum, p) => sum + p, 0);
  // Subtracting ln(copies) from each duplicate restores the original split.
  const corrected = stableSoftmax([0, ...Array.from({ length: copies }, () => -Math.log(copies))]);
  return {
    copies,
    probabilities,
    car: probabilities[0],
    eachBus: probabilities[1],
    busTotal,
    correctedBusTotal: corrected.slice(1).reduce((sum, p) => sum + p, 0),
    correction: Math.log(copies),
  };
}

// Euclidean projection of z onto the probability simplex.
export function sparsemax(logits) {
  const sorted = [...logits].sort((a, b) => b - a);
  let cumulative = 0;
  let support = 1;
  for (let k = 1; k <= sorted.length; k += 1) {
    cumulative += sorted[k - 1];
    if (1 + k * sorted[k - 1] > cumulative) support = k;
  }
  const tau = (sorted.slice(0, support).reduce((sum, z) => sum + z, 0) - 1) / support;
  return logits.map((z) => Math.max(z - tau, 0));
}

export function sparseComparison(gap = 1) {
  const logits = [3 * gap, 2 * gap, gap, 0];
  const softmax = stableSoftmax(logits);
  const sparse = sparsemax(logits);
  return {
    logits,
    softmax,
    sparsemax: sparse,
    softmaxZeros: softmax.filter((p) => p === 0).length,
    sparsemaxZeros: sparse.filter((p) => p === 0).length,
  };
}
