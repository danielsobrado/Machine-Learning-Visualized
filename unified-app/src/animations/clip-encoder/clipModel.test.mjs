import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  calibration,
  compositionality,
  contrastiveLoss,
  evaluateClip,
  falseNegativeStats,
  initialProjections,
  lossAndGradients,
  makePairs,
  makeWorld,
  planClipSphere,
  trainClip,
} from './clipModel.js';

const world = makeWorld();
const trained = trainClip({ world });
const metrics = evaluateClip(world, trained.projections);

test('symmetric InfoNCE gradients match finite differences', () => {
  const projections = initialProjections();
  const batch = makePairs(world, 6, 77);
  const { gradImage, gradText } = lossAndGradients(projections, batch, { scale: 7 });
  const eps = 1e-6;
  const check = (side, grad) => {
    const [d, j] = [2, 5];
    const plus = structuredClone(projections);
    const minus = structuredClone(projections);
    plus[side][d][j] += eps;
    minus[side][d][j] -= eps;
    const numeric = (contrastiveLoss(plus, batch, { scale: 7 })
      - contrastiveLoss(minus, batch, { scale: 7 })) / (2 * eps);
    assert.ok(Math.abs(numeric - grad[d][j]) < 1e-6, `${side}: ${numeric} vs ${grad[d][j]}`);
  };
  check('image', gradImage);
  check('text', gradText);
});

test('chance loss is log batch and training beats it by a wide margin', () => {
  assert.ok(Math.abs(falseNegativeStats(64, 0).chanceLoss - Math.log(64)) < 1e-12);
  assert.ok(trained.lastLoss < trained.firstLoss / 4);
  assert.ok(metrics.imageToText > 0.7, `R@1 ${metrics.imageToText}`);
  assert.ok(metrics.matchedCosine > 0.9);
  const initial = evaluateClip(world, initialProjections());
  assert.ok(initial.imageToText < 0.05);
  assert.ok(initial.modalityGap > 1);
  assert.ok(metrics.modalityGap < initial.modalityGap / 5);
});

test('prompt ensembling lifts zero-shot accuracy', () => {
  assert.ok(metrics.zeroShot[16] > metrics.zeroShot[1] + 0.08,
    `${metrics.zeroShot[1]} -> ${metrics.zeroShot[16]}`);
  assert.ok(metrics.zeroShot[80] >= metrics.zeroShot[16] - 0.02);
});

test('duplicate captions trade exact retrieval for class semantics', () => {
  const dup = trainClip({ world, duplicateRate: 0.5 });
  const dupMetrics = evaluateClip(world, dup.projections);
  assert.ok(dupMetrics.imageToText < metrics.imageToText - 0.15,
    `${metrics.imageToText} -> ${dupMetrics.imageToText}`);
  assert.ok(dupMetrics.zeroShot[16] > metrics.zeroShot[16]);
  const masked = trainClip({ world, duplicateRate: 0.5, maskFalseNegatives: true });
  const maskedMetrics = evaluateClip(world, masked.projections);
  assert.ok(maskedMetrics.imageToText >= dupMetrics.imageToText - 0.02);
});

test('false negatives are near-certain at CLIP batch sizes', () => {
  // A class with 1% prevalence in a 32,768 batch.
  const stats = falseNegativeStats(32768, 0.01);
  assert.ok(stats.expected > 300);
  assert.ok(stats.atLeastOne > 0.999999);
  assert.ok(falseNegativeStats(64, 1 / 12).atLeastOne > 0.99);
});

test('softmax confidence is set by scale, not by accuracy', () => {
  const low = calibration(world, trained.projections, { scale: 1 });
  const mid = calibration(world, trained.projections, { scale: 7 });
  const high = calibration(world, trained.projections, { scale: 100 });
  assert.equal(low.accuracy, high.accuracy);
  assert.ok(low.meanConfidence < 0.25);
  assert.ok(high.meanConfidence > 0.95);
  assert.ok(mid.ece < low.ece && mid.ece < high.ece);
});

test('bag-of-concepts cannot tell who bites whom', () => {
  const { dogBitesMan, manBitesDog } = compositionality();
  assert.ok(Math.abs(dogBitesMan - manBitesDog) < 1e-12);
});

test('showpiece claim at shipped YAML settings', () => {
  const config = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = config['clip-encoder'];
  const params = Object.fromEntries(
    entry.controls.map(({ id, value }) => [id, value]),
  );
  const plan = planClipSphere({
    batch: Number(params.batch),
    scale: params.scale,
    duplicateRate: params.duplicates,
  });
  assert.ok(plan.metrics.imageToText > 0.7, `R@1 ${plan.metrics.imageToText}`);
  assert.ok(plan.metrics.matchedCosine > 0.9);
  assert.ok(plan.initial.imageToText < 0.05);
  assert.ok(plan.metrics.zeroShot[16] > plan.metrics.zeroShot[1] + 0.08);
  // Every frame lies on the sphere.
  plan.frames.forEach((frame) => {
    [...frame.images, ...frame.texts].forEach((point) => {
      assert.ok(Math.abs(Math.hypot(...point) - 1) < 1e-9);
    });
  });
});
