import { runVectorSearchExperiment } from './ragVectorSearch.js';

// Exact pricing for the audit plate. Every function states its convention;
// bandwidth and link sizes are assumptions passed in, never measured latency.

export function exactScanCost({ count, dimension, bytesPerValue = 4, bandwidthBytesPerSecond = 20e9 }) {
  if (!(count > 0) || !(dimension > 0) || !(bandwidthBytesPerSecond > 0)) {
    throw new RangeError('count, dimension and bandwidth must be positive');
  }
  const bytes = count * dimension * bytesPerValue;
  return {
    bytes,
    multiplyAdds: count * dimension,
    // Lower bound from reading the vectors once; compute and overhead add to it.
    readSeconds: bytes / bandwidthBytesPerSecond,
  };
}

export function memoryFootprint({ count, dimension, bytesPerValue = 4, graphDegree = 32, linkBytes = 4, pqSubquantizers = 64 }) {
  const rawPerVector = dimension * bytesPerValue;
  const linkPerVector = graphDegree * linkBytes;
  // PQ: one byte code per subquantizer; codebook is 256 centroids of full
  // dimension split across subquantizers, so 256 * dimension values total.
  const pqPerVector = pqSubquantizers;
  const codebookBytes = 256 * dimension * bytesPerValue;
  return {
    rawBytes: count * rawPerVector,
    graphLinkBytes: count * linkPerVector,
    linkOverheadFraction: linkPerVector / rawPerVector,
    pqBytes: count * pqPerVector + codebookBytes,
    codebookBytes,
    pqCompressionRatio: rawPerVector / pqPerVector,
  };
}

export function scalarQuantizationError({ dimension, rangeWidth = 2, bits = 8 }) {
  const levels = 2 ** bits;
  const step = rangeWidth / (levels - 1);
  // Uniform input, round-to-nearest: error is uniform on [-step/2, step/2].
  const msePerDimension = (step * step) / 12;
  return {
    step,
    msePerDimension,
    totalMse: dimension * msePerDimension,
    rmsDistanceError: Math.sqrt(dimension * msePerDimension),
    bytesPerVector: dimension * (bits / 8),
  };
}

export function ivfImbalance(clusterFractions) {
  const total = clusterFractions.reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 1) > 1e-9) throw new RangeError('cluster fractions must sum to 1');
  return {
    equalShare: 1 / clusterFractions.length,
    largestShare: Math.max(...clusterFractions),
    // A query lands in a cluster with probability proportional to its size
    // (stated convention), so expected scanned fraction is sum of squares.
    expectedScannedFraction: clusterFractions.reduce((sum, value) => sum + value * value, 0),
  };
}

function binomialProbabilityAtLeast(trials, probability, atLeast) {
  let term = (1 - probability) ** trials;
  let cumulativeBelow = 0;
  for (let hits = 0; hits < atLeast; hits += 1) {
    cumulativeBelow += term;
    term *= ((trials - hits) / (hits + 1)) * (probability / (1 - probability));
  }
  return 1 - cumulativeBelow;
}

export function filterStarvation({ selectivity, fetched, wanted }) {
  if (!(selectivity > 0 && selectivity <= 1)) throw new RangeError('selectivity must be in (0, 1]');
  return {
    expectedEligible: fetched * selectivity,
    probabilityNoneEligible: (1 - selectivity) ** fetched,
    fetchForExpectedWanted: wanted / selectivity,
    probabilityAtLeastWanted: binomialProbabilityAtLeast(fetched, selectivity, wanted),
  };
}

export function filteredGraphIsolation({ degree, selectivity }) {
  // Independence convention: each neighbour is eligible with probability
  // equal to the filter selectivity.
  return {
    expectedEligibleNeighbours: degree * selectivity,
    probabilityNoEligibleNeighbour: (1 - selectivity) ** degree,
  };
}

export function freshnessCap({ unindexedRelevantFraction, tombstoneFraction, fetched }) {
  return {
    // Relevant documents the index has never seen cannot be returned at all.
    recallCeiling: 1 - unindexedRelevantFraction,
    expectedLiveFetched: fetched * (1 - tombstoneFraction),
  };
}

export function toyMeasured() {
  const exact = runVectorSearchExperiment({ method: 'exact' });
  const ivfFull = runVectorSearchExperiment({ method: 'ivf', breadth: 1 });
  const graphDefault = runVectorSearchExperiment({ method: 'hnsw' });
  const filteredExact = runVectorSearchExperiment({ method: 'exact', filterGroup: 'access' });
  const filteredGraph = runVectorSearchExperiment({ method: 'hnsw', breadth: 0, filterGroup: 'access' });
  const mismatch = runVectorSearchExperiment({ method: 'exact', embeddingMode: 'mismatch-v2-query' });
  return { exact, ivfFull, graphDefault, filteredExact, filteredGraph, mismatch };
}
