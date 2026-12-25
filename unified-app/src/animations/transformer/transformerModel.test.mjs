import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';

import {
  ORIGINAL_BASE, ORIGINAL_BIG, createToyStack, crossAttentionToy, layerMacs,
  originalTransformer, planTransformer, residualStats, stackLossAndGradient,
} from './transformerModel.js';
import { createSorter } from '../../components/showpieces/sims/sorterModel.js';

test('exact backpropagation matches finite differences in all three wirings', () => {
  for (const norm of ['pre', 'post', 'none']) {
    const stack = createToyStack({ depth: 3, width: 8, heads: 2, seq: 4, seed: 42 });
    const result = stackLossAndGradient(stack, { norm, branchScale: 0.7 });
    for (const [i, j] of [[0, 0], [1, 3], [3, 7]]) {
      const eps = 1e-6;
      const original = stack.input[i][j];
      stack.input[i][j] = original + eps;
      const plus = stackLossAndGradient(stack, { norm, branchScale: 0.7 }).loss;
      stack.input[i][j] = original - eps;
      const minus = stackLossAndGradient(stack, { norm, branchScale: 0.7 }).loss;
      stack.input[i][j] = original;
      const numeric = (plus - minus) / (2 * eps);
      assert.ok(Math.abs(numeric - result.inputGradient[i][j]) < 1e-8,
        `${norm} ${numeric} vs ${result.inputGradient[i][j]}`);
    }
  }
});

test('pre-norm stream grows, post-norm is pinned, no residual starves the input gradient', () => {
  const plan = planTransformer({ depth: 24, norm: 'pre', branchScale: 1 });
  const byNorm = Object.fromEntries(plan.variants.map((v) => [v.norm, v]));
  assert.ok(byNorm.pre.growth > 4);
  assert.ok(Math.abs(byNorm.post.finalRms - 1) < 1e-4);
  assert.ok(byNorm.post.cosineToInput < byNorm.pre.cosineToInput);
  assert.ok(byNorm.none.inputGradRms < byNorm.pre.inputGradRms / 10);
  assert.ok(byNorm.post.firstLayerGrad < byNorm.pre.firstLayerGrad);
});

test('residual branch scaling holds growth and direction', () => {
  const plan = planTransformer({ depth: 24 });
  assert.ok(plan.scaled.growth < 1.4);
  assert.ok(plan.scaled.cosineToInput > 0.7);
  assert.ok(plan.scaled.growth < plan.selected.growth / 3);
});

test('depth sweep: growth rises and input cosine falls', () => {
  const sweep = planTransformer({}).depthSweep;
  assert.ok(sweep.at(-1).growth > sweep[0].growth * 3);
  assert.ok(sweep.at(-1).cosineToInput < sweep[0].cosineToInput);
});

test('original base/big ledger under stated convention', () => {
  const base = originalTransformer(ORIGINAL_BASE);
  const big = originalTransformer(ORIGINAL_BIG);
  assert.equal(base.total, 63082496);
  assert.equal(big.total, 214245376);
  assert.equal(base.headDim, 64);
  assert.equal(big.headDim, 64);
  assert.ok(Math.abs(base.mlpShareEncoder - 2 / 3) < 1e-12);
  assert.equal(base.mlpShareDecoder, 0.5);
  assert.ok(Math.abs(base.gapShare) < 0.05);
  assert.ok(Math.abs(big.gapShare) < 0.05);
});

test('attention core crossover at T = 6d', () => {
  const at128 = layerMacs({ dModel: 512, sourceLen: 128, targetLen: 128 });
  assert.equal(at128.crossoverLen, 3072);
  assert.ok(Math.abs(at128.encoderCoreShare - 0.04) < 1e-12);
  const atCross = layerMacs({ dModel: 512, sourceLen: 3072, targetLen: 3072 });
  assert.ok(Math.abs(atCross.encoderCoreShare - 0.5) < 1e-12);
  const at4096 = layerMacs({ dModel: 512, sourceLen: 4096, targetLen: 4096 });
  assert.ok(at4096.encoderCoreShare > 0.5);
});

test('cross-attention wiring: permutation invariant, content sensitive, causal exact', () => {
  const cross = crossAttentionToy({});
  assert.equal(cross.pairs, 24);
  assert.ok(cross.permutationDiff < 1e-12);
  assert.ok(cross.sourceChangeDiff > 0.5);
  assert.equal(cross.futureTargetEarlyDiff, 0);
});

test('seeded stack is reproducible', () => {
  const a = planTransformer({ depth: 8 });
  const b = planTransformer({ depth: 8 });
  assert.equal(a.selected.finalRms, b.selected.finalRms);
  assert.equal(a.selected.gradRatio, b.selected.gradRatio);
});

test('showpiece claim at shipped YAML settings', () => {
  const config = load(readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = config.transformer;
  const word = entry.controls.find((c) => c.id === 'word').value;
  const asset = JSON.parse(readFileSync(
    new URL('../../components/showpieces/assets/sorter.json', import.meta.url), 'utf8',
  ));
  const sorter = createSorter(asset);
  const run = sorter.run(word);
  assert.equal(run.output, [...word].sort().join(''));
  const stats = residualStats(run.steps.at(-1).residuals);
  assert.equal(stats.rms.length, asset.layers + 1);
  assert.ok(stats.growth > 2, `residual growth ${stats.growth}`);
  assert.ok(run.steps.at(-1).confidence > 0.99);
});
