import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alignment, buildContrastiveLab, candidateWeights, falseNegativeFloor,
  infoNce, trainContrastive, uniformity,
} from './contrastiveModel.js';

test('InfoNCE: identical positive and negatives gives log(K+1)', () => {
  assert.ok(Math.abs(infoNce(0.5, [0.5, 0.5, 0.5], 0.2) - Math.log(4)) < 1e-12);
  assert.ok(infoNce(1, [-1, -1], 0.1) < 1e-6);
});

test('temperature concentrates gradient weight on the hardest negative', () => {
  const sims = [0.8, 0.7, 0.0];
  const cold = candidateWeights(sims, 0.05);
  const warm = candidateWeights(sims, 1);
  assert.ok(cold[1] / cold[2] > 100 * (warm[1] / warm[2]));
  assert.ok(Math.abs(cold.reduce((a, b) => a + b, 0) - 1) < 1e-12);
});

test('false negatives floor the loss at shipped settings', () => {
  const { expectedSameClass, lossFloor } = falseNegativeFloor(64);
  assert.equal(expectedSameClass, 10.5);
  assert.ok(Math.abs(lossFloor - Math.log(11.5)) < 1e-12);
  const lab = buildContrastiveLab({});
  assert.ok(lab.main.loss > lossFloor, `loss ${lab.main.loss}`);
  // Oracle-masking same-class negatives removes most of the floor.
  assert.ok(lab.masked.loss < lab.main.loss - 0.8, `${lab.masked.loss} vs ${lab.main.loss}`);
});

test('augmentation strength: shortcut, sweet spot, destroyed label', () => {
  const lab = buildContrastiveLab({});
  assert.ok(lab.weak.probeAccuracy < 0.6, `weak ${lab.weak.probeAccuracy}`);
  assert.ok(lab.strong.probeAccuracy > 0.85, `strong ${lab.strong.probeAccuracy}`);
  assert.ok(lab.destroyed.probeAccuracy < lab.strong.probeAccuracy - 0.1);
  assert.equal(lab.weak.alignment, 0);
});

test('alignment without negatives loses uniformity and rank', () => {
  const lab = buildContrastiveLab({});
  assert.ok(lab.alignOnly.uniformity > lab.main.uniformity + 0.5);
  assert.ok(lab.alignOnly.effectiveRank < lab.main.effectiveRank - 1);
  assert.ok(lab.alignOnly.probeAccuracy < lab.main.probeAccuracy - 0.15);
});

test('larger batch raises the loss floor, not comparable across batches', () => {
  const small = trainContrastive({ batch: 8 });
  const large = trainContrastive({ batch: 128 });
  assert.ok(large.loss > small.loss + 1.5, `${large.loss} vs ${small.loss}`);
  assert.ok(Math.abs(large.probeAccuracy - small.probeAccuracy) < 0.05);
});

test('temperature extremes hurt the probe', () => {
  const mid = trainContrastive({ tau: 0.2 });
  const hot = trainContrastive({ tau: 1 });
  assert.ok(hot.probeAccuracy < mid.probeAccuracy - 0.03);
});

test('alignment and uniformity identities', () => {
  const z = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  assert.equal(alignment(z, z), 0);
  assert.ok(uniformity(z) < uniformity([[1, 0], [1, 0], [1, 0], [1, 0]]));
});

test('invalid parameters throw instead of clamping', () => {
  assert.throws(() => trainContrastive({ tau: 0 }));
  assert.throws(() => trainContrastive({ batch: 1 }));
  assert.throws(() => trainContrastive({ strength: 3 }));
  assert.throws(() => trainContrastive({ mode: 'byol' }));
});
