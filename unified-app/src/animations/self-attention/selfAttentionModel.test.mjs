import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attentionMatrix,
  attentionRow,
  buildTokenProjections,
  entropy,
  scalingSimulation,
} from './selfAttentionModel.js';

const projections = buildTokenProjections();

test('projects embeddings into explicit Q, K, and V spaces', () => {
  assert.equal(projections.length, 5);
  assert.equal(projections[0].embedding.length, 4);
  assert.equal(projections[0].q.length, 3);
  assert.equal(projections[0].k.length, 3);
  assert.equal(projections[0].v.length, 2);
});

test('attention weights form a probability distribution and produce a value-sized output', () => {
  const row = attentionRow({ projections, queryIndex: 4 });
  assert.ok(Math.abs(row.weights.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
  assert.equal(row.output.length, 2);
});

test('causal masking removes all future-token probability before softmax', () => {
  const row = attentionRow({ projections, queryIndex: 1, causal: true });
  assert.deepEqual(row.weights.slice(2), [0, 0, 0]);
  assert.ok(Math.abs(row.weights[0] + row.weights[1] - 1) < 1e-12);
});

test('lower temperature makes the same attention row sharper', () => {
  const warm = attentionRow({ projections, queryIndex: 4, temperature: 1.6 });
  const cool = attentionRow({ projections, queryIndex: 4, temperature: 0.5 });
  assert.ok(entropy(cool.weights) < entropy(warm.weights));
});

test('query feature intervention changes only the selected matrix row', () => {
  const base = attentionMatrix({ projections, selectedQueryIndex: 2 });
  const changed = attentionMatrix({ projections, selectedQueryIndex: 2, queryFeatureOffset: 0.5 });
  assert.deepEqual(changed[0].weights, base[0].weights);
  assert.notDeepEqual(changed[2].weights, base[2].weights);
  assert.deepEqual(changed[4].weights, base[4].weights);
});

test('disabling sqrt(d_k) scaling sharpens the row and reports effectiveScale 1', () => {
  const scaled = attentionRow({ projections, queryIndex: 4 });
  const unscaled = attentionRow({ projections, queryIndex: 4, useScaling: false });
  assert.equal(unscaled.effectiveScale, 1);
  assert.deepEqual(unscaled.scaledScores, unscaled.dotProducts);
  assert.ok(entropy(unscaled.weights) < entropy(scaled.weights));
  assert.ok(Math.abs(unscaled.weights.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
});

test('scaling simulation keeps scaled score spread near 1 as dimension grows', () => {
  for (const dimension of [4, 16, 64, 256]) {
    const sim = scalingSimulation({ dimension });
    assert.ok(sim.scaledStdDev > 0.5 && sim.scaledStdDev < 1.6, `d=${dimension} scaled std ${sim.scaledStdDev}`);
    assert.ok(Math.abs(sim.scaledWeights.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
    assert.ok(Math.abs(sim.rawWeights.reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
  }
  const small = scalingSimulation({ dimension: 4 });
  const large = scalingSimulation({ dimension: 256 });
  assert.ok(large.rawStdDev > small.rawStdDev * 3);
  // Without scaling, softmax saturates at large d_k: one key takes ~all weight.
  assert.ok(large.rawMaxWeight > 0.99);
  assert.ok(large.rawEntropy < large.scaledEntropy);
});

test('scaling simulation is deterministic for a fixed seed', () => {
  assert.deepEqual(scalingSimulation({ dimension: 64 }), scalingSimulation({ dimension: 64 }));
});
