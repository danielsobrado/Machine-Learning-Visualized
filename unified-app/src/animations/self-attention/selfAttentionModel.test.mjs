import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';

import {
  attentionMatrix,
  attentionRow,
  buildTokenProjections,
  dilution,
  duplicateKeys,
  entropy,
  multiHeadAccounting,
  permutationCheck,
  planSelfAttention,
  rankAndHull,
  retrievalSweep,
  roleAsymmetry,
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

test('planted retrieval: argmax survives length, softmax mass does not', () => {
  const sweep = retrievalSweep({ dimension: 16 });
  assert.ok(sweep[0].targetMass > 0.7);
  assert.ok(sweep[3].argmaxAccuracy > 0.8, `argmax ${sweep[3].argmaxAccuracy}`);
  assert.ok(sweep[3].targetMass < 0.15, `mass ${sweep[3].targetMass}`);
  assert.ok(sweep[3].relativeValueError > sweep[0].relativeValueError);
  const small = retrievalSweep({ dimension: 4 });
  assert.ok(small[3].argmaxAccuracy < sweep[3].argmaxAccuracy);
  assert.deepEqual(retrievalSweep({ dimension: 16 }), sweep);
});

test('permutation equivariance is exact until positions are added', () => {
  const check = permutationCheck();
  assert.ok(check.plainMaxDiff < 1e-12);
  assert.ok(check.positionedMaxDiff > 0.01);
});

test('dilution and duplicate keys are exact softmax arithmetic', () => {
  assert.ok(Math.abs(dilution({ n: 128, gap: Math.log(127) }).targetWeight - 0.5) < 1e-12);
  assert.ok(dilution({ n: 8192, gap: 2 }).targetWeight < dilution({ n: 128, gap: 2 }).targetWeight);
  const dup = duplicateKeys({ copies: 4, others: 4, gap: 1 });
  assert.ok(Math.abs(dup.perCopy * 4 - dup.total) < 1e-12);
  assert.ok(Math.abs(duplicateKeys({ copies: 3 }).perCopy - 1 / 3) < 1e-12);
});

test('score rank is bounded by head dimension; outputs stay in the hull', () => {
  const check = rankAndHull();
  assert.equal(check.scoreRank, check.dimension);
  assert.ok(Math.abs(check.permutationBestRelativeError - Math.sqrt(5 / 8)) < 1e-12);
  assert.ok(check.maxOutputNorm <= check.maxValueNorm + 1e-12);
});

test('multi-head cost is invariant at fixed width; two sources need two mixes', () => {
  const account = multiHeadAccounting();
  assert.ok(account.rows.every((row) => row.projectionParams === 4 * 64 * 64));
  assert.ok(account.rows.every((row) => row.attentionMacs === account.rows[0].attentionMacs));
  assert.ok(Math.abs(account.singleHeadError - Math.SQRT1_2) < 1e-12);
  assert.equal(account.twoHeadError, 0);
});

test('Q/K/V roles: asymmetry, query scale is temperature, V cannot move weights', () => {
  const roles = roleAsymmetry();
  assert.ok(roles.matrixAsymmetry > 0.01);
  assert.ok(roles.swapMaxWeightDiff > 0);
  assert.ok(roles.scaleQueryVsTemperatureDiff < 1e-12);
  assert.equal(roles.valueChangeWeightDiff, 0);
});

test('showpiece claim at shipped YAML settings', () => {
  const doc = load(readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = doc['self-attention'];
  assert.ok(entry, 'self-attention showpiece entry exists');
  const temperature = entry.controls.find((c) => c.id === 'temperature').value;
  const rows = attentionMatrix({ projections, temperature });
  // The claim: every mix adds up to one, at the shipped (sharpened) temperature.
  for (const row of rows) {
    assert.ok(Math.abs(row.weights.reduce((sum, w) => sum + w, 0) - 1) < 1e-12);
  }
  const shipped = Math.max(...rows.flatMap((row) => row.weights));
  const standard = Math.max(...attentionMatrix({ projections }).flatMap((row) => row.weights));
  assert.ok(shipped > standard, 'shipped temperature sharpens the mix, as the caption now discloses');
  assert.match(entry.caption, /hand-set/);
  assert.ok(planSelfAttention().retrieval16[3].targetMass < 0.15);
});
