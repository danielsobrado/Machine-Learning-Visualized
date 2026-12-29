import assert from 'node:assert/strict';
import test from 'node:test';

import {
  exactScanCost,
  filterStarvation,
  filteredGraphIsolation,
  freshnessCap,
  ivfImbalance,
  memoryFootprint,
  scalarQuantizationError,
  toyMeasured,
} from './vectorIndexAuditModel.js';
import { runVectorSearchExperiment } from './ragVectorSearch.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
};

test('exact scan is priced by bytes read, so small corpora are cheap', () => {
  const large = exactScanCost({ count: 1_000_000, dimension: 768 });
  close(large.bytes, 3.072e9);
  close(large.readSeconds, 0.1536);
  const small = exactScanCost({ count: 20_000, dimension: 768 });
  close(small.bytes, 61.44e6);
  close(small.readSeconds * 1000, 3.072);
});

test('graph links are cheap at high dimension and expensive at low dimension', () => {
  close(memoryFootprint({ count: 1, dimension: 768 }).linkOverheadFraction, 128 / 3072);
  close(memoryFootprint({ count: 1, dimension: 128 }).linkOverheadFraction, 0.25);
  const pq = memoryFootprint({ count: 1_000_000, dimension: 768 });
  close(pq.pqCompressionRatio, 48);
  assert.equal(pq.codebookBytes, 786_432);
  assert.ok(pq.pqBytes < pq.rawBytes / 40);
});

test('int8 scalar quantization error grows with dimension', () => {
  const error = scalarQuantizationError({ dimension: 768 });
  close(error.step, 2 / 255);
  close(error.rmsDistanceError, 0.0627, 1e-3);
  assert.equal(error.bytesPerVector, 768);
  assert.ok(scalarQuantizationError({ dimension: 3072 }).rmsDistanceError > error.rmsDistanceError);
});

test('imbalanced IVF clusters scan more than the equal-share promise', () => {
  const imbalance = ivfImbalance([0.5, 0.1, 0.1, 0.1, 0.1, 0.1]);
  close(imbalance.equalShare, 1 / 6);
  close(imbalance.largestShare, 0.5);
  close(imbalance.expectedScannedFraction, 0.3);
  assert.throws(() => ivfImbalance([0.5, 0.4]), RangeError);
});

test('post-filtering starves at low selectivity', () => {
  const starved = filterStarvation({ selectivity: 0.01, fetched: 100, wanted: 10 });
  close(starved.expectedEligible, 1);
  close(starved.probabilityNoneEligible, 0.366, 1e-3);
  close(starved.fetchForExpectedWanted, 1000);
  // Fetching the expected-value amount still misses the wanted count ~46% of the time.
  const fetched = filterStarvation({ selectivity: 0.01, fetched: 1000, wanted: 10 });
  close(fetched.probabilityAtLeastWanted, 0.543, 1e-3);
});

test('a filtered graph subgraph is mostly isolated at 1% selectivity', () => {
  const isolation = filteredGraphIsolation({ degree: 32, selectivity: 0.01 });
  close(isolation.expectedEligibleNeighbours, 0.32);
  close(isolation.probabilityNoEligibleNeighbour, 0.725, 1e-3);
});

test('unindexed relevant documents cap recall and tombstones waste fetches', () => {
  const freshness = freshnessCap({ unindexedRelevantFraction: 0.2, tombstoneFraction: 0.3, fetched: 100 });
  close(freshness.recallCeiling, 0.8);
  close(freshness.expectedLiveFetched, 70);
});

test('toy corpus: ANN at shipped defaults saves almost no work, filtered exact is cheapest', () => {
  const toy = toyMeasured();
  assert.equal(toy.exact.distanceChecks, 80);
  assert.equal(toy.exact.recall, 1);
  // Probing every IVF bucket checks every vector plus every centroid.
  assert.equal(toy.ivfFull.distanceChecks, 86);
  assert.ok(toy.graphDefault.distanceChecks > 60);
  assert.equal(toy.filteredExact.distanceChecks, 20);
  assert.equal(toy.filteredExact.recall, 1);
  assert.equal(toy.filteredGraph.recall, 0.4);
  assert.ok(toy.filteredGraph.distanceChecks > toy.filteredExact.distanceChecks);
  // Exact search cannot rescue an embedding-space mismatch.
  assert.equal(toy.mismatch.recall, 0);
});

test('invalid inputs fail loudly instead of clamping', () => {
  assert.throws(() => runVectorSearchExperiment({ breadth: 2 }), RangeError);
  assert.throws(() => runVectorSearchExperiment({ embeddingMode: 'v3' }), RangeError);
  assert.throws(() => runVectorSearchExperiment({ topK: 0 }), RangeError);
  assert.throws(() => filterStarvation({ selectivity: 0, fetched: 100, wanted: 10 }), RangeError);
});
