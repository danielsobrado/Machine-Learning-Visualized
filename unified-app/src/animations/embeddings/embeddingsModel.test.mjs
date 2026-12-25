import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';

import asset from '../../components/showpieces/assets/glove.json' with { type: 'json' };
import { createLexicon } from '../../components/showpieces/sims/embeddingModel.js';
import {
  analogyAccuracy, analogyMargin, cooccurrence, cosine, createRandom,
  factorizeEmbeddings, generateCorpus, jacobiEigen, lookupSparsity, nearest,
  neighbourPurity, planEmbeddings, pmiMatrix, poolingLab, sgnsOptimum,
  tableCost, trainSgns,
} from './embeddingsModel.js';

const plan = planEmbeddings();

test('corpus and training are seeded and reproducible', () => {
  assert.deepEqual(generateCorpus({ seed: 7 }).slice(0, 5), generateCorpus({ seed: 7 }).slice(0, 5));
  assert.notDeepEqual(generateCorpus({ seed: 7 }).slice(0, 5), generateCorpus({ seed: 8 }).slice(0, 5));
  const again = planEmbeddings();
  assert.equal(again.factorPurity, plan.factorPurity);
  assert.equal(again.sgnsPurity, plan.sgnsPurity);
});

test('Jacobi eigendecomposition reconstructs a symmetric matrix', () => {
  const random = createRandom(3);
  const n = 12;
  const b = Array.from({ length: n }, () => Array.from({ length: n }, () => random() - 0.5));
  const m = b.map((row, i) => row.map((_, j) => b.reduce((s, r) => s + r[i] * r[j], 0)));
  const eigen = jacobiEigen(m);
  let err = 0; let norm = 0;
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
    const approx = eigen.reduce((s, e) => s + e.value * e.vector[i] * e.vector[j], 0);
    err += (m[i][j] - approx) ** 2;
    norm += m[i][j] ** 2;
  }
  assert.ok(Math.sqrt(err / norm) < 1e-12);
});

test('PMI is zero for unseen pairs and shift only lowers it', () => {
  const stats = cooccurrence(generateCorpus());
  const plain = pmiMatrix(stats, { shift: 0 });
  const shifted = pmiMatrix(stats, { shift: Math.log(5) });
  for (let i = 0; i < plain.length; i += 1) for (let j = 0; j < plain.length; j += 1) {
    assert.ok(shifted[i][j] <= plain[i][j] + 1e-12);
    if (!stats.counts[i][j]) assert.equal(plain[i][j], 0);
  }
});

test('factorised and SGNS neighbours beat chance purity on planted categories', () => {
  assert.ok(plan.factorPurity > 0.6, plan.factorPurity);
  assert.ok(plan.sgnsPurity > 0.6, plan.sgnsPurity);
  assert.ok(nearest(plan.factor.vectors, 'dog', { count: 3 })
    .some(({ word }) => ['cat', 'horse', 'cow', 'zebra'].includes(word)));
});

test('dimension sweep: reconstruction improves monotonically, purity need not', () => {
  const errors = plan.dims.map((d) => d.relativeError);
  for (let i = 1; i < errors.length; i += 1) assert.ok(errors[i] < errors[i - 1]);
  const purities = plan.dims.map((d) => d.purity);
  assert.ok(Math.max(...purities) > purities[0]);
  assert.ok(plan.dims.at(-1).energyShare > plan.dims[0].energyShare);
});

test('analogy grading: exclusion helps and accuracy is far from the demo', () => {
  assert.ok(plan.factorAnalogy > plan.factorAnalogyNoExclude);
  assert.ok(plan.factorAnalogy < 0.75);
  assert.ok(plan.sgnsAnalogy < 0.75);
  assert.equal(analogyAccuracy(plan.factor.vectors).results.length, 16);
});

test('SGNS optimum identity is PMI minus log k', () => {
  const value = sgnsOptimum({ joint: 0.01, marginalA: 0.05, marginalB: 0.04, negatives: 5 });
  assert.ok(Math.abs(value - (Math.log(0.01 / 0.002) - Math.log(5))) < 1e-12);
  const trained = trainSgns(generateCorpus(), { epochs: 2 });
  assert.ok(Number.isFinite(trained.meanLoss) && trained.meanLoss > 0);
});

test('static bank mixes senses; pooled context separates them', () => {
  const pool = poolingLab(plan.factor.vectors);
  const neighbours = pool.staticBankNeighbours.join(' ');
  assert.ok(/river|water|shore/.test(neighbours) && /money|loan|account/.test(neighbours));
  assert.equal(pool.riverSense, 'river');
  assert.equal(pool.moneySense, 'money');
  assert.ok(Math.abs(pool.orderCosine - 1) < 1e-9);
  assert.ok(pool.padCosine < 0.9);
});

test('table cost and lookup sparsity arithmetic', () => {
  const bert = tableCost({ vocab: 30522, dim: 768, tied: true });
  assert.equal(bert.params, 30522 * 768);
  assert.ok(Math.abs(bert.megabytes - (30522 * 768 * 2) / 1e6) < 1e-9);
  assert.equal(bert.untiedMegabytes, 2 * bert.megabytes);
  const sparse = lookupSparsity({ vocab: 128000, batchTokens: 8192, uniqueTokens: 3000 });
  assert.equal(sparse.untouchedRows, 125000);
  assert.ok(sparse.touchedShare < 0.03);
});

test('cosine of a zero vector is undefined, not zero', () => {
  assert.equal(cosine([0, 0], [1, 0]), null);
  assert.equal(analogyMargin([{ similarity: 0.8 }]), null);
  assert.ok(Math.abs(analogyMargin([{ similarity: 0.8 }, { similarity: 0.5 }]) - 0.3) < 1e-12);
});

test('showpiece claim at shipped YAML settings: real GloVe analogies and neighbours', () => {
  const config = load(readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const shipped = config.embeddings;
  assert.ok(shipped, 'embeddings showpiece config exists');
  const lexicon = createLexicon(asset);
  assert.equal(lexicon.words.length, 310);
  const expected = { royal: 'queen', capital: 'tokyo', tense: 'swam', compare: 'smaller' };
  for (const [view, relation] of Object.entries(shipped.sim.analogies)) {
    const { ranked } = lexicon.analogy(relation);
    assert.equal(ranked[0].word, expected[view], view);
    assert.ok(analogyMargin(ranked) > 0.05, `${view} margin`);
    assert.ok(![relation.from, relation.to, relation.other].includes(ranked[0].word));
  }
  const word = shipped.controls.find((c) => c.id === 'word').value;
  const near = lexicon.neighbours(lexicon.indexOf(word), shipped.sim.neighbours);
  assert.equal(near[0].word, 'tea');
  assert.ok(near[0].similarity > 0.7);
});

test('neighbour purity helper agrees with the plan', () => {
  assert.equal(neighbourPurity(plan.factor.vectors), plan.factorPurity);
  const wider = factorizeEmbeddings(plan.stats, { dim: 32, negatives: 1 });
  assert.ok(wider.relativeError < plan.factor.relativeError);
});
