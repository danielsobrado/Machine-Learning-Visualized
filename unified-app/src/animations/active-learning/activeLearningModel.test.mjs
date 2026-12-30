import assert from 'node:assert/strict';
import test from 'node:test';
import {
  baldScore, binaryEntropy, diverseBatch, evaluate, marginGap, runStrategy,
} from './activeLearningModel.js';

test('binary entropy and margin rank identically; multiclass they separate', () => {
  assert.ok(Math.abs(binaryEntropy(0.5) - Math.LN2) < 1e-12);
  assert.ok(binaryEntropy(1) < 1e-9);
  // Same margin, different entropy: entropy prefers the spread row.
  assert.equal(marginGap([0.5, 0.5, 0]), 0);
  assert.equal(marginGap([0.5, 0.25, 0.25]), 0.25);
  const h1 = -[0.5, 0.5, 0].reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0);
  const h2 = -[0.5, 0.25, 0.25].reduce((s, p) => s + p * Math.log(p), 0);
  assert.ok(h2 > h1);
});

test('BALD is zero when members agree and positive when they split', () => {
  assert.ok(Math.abs(baldScore([0.8, 0.8, 0.8])) < 1e-12);
  assert.ok(baldScore([0.05, 0.95]) > 0.4);
  // Pure aleatoric noise: every member says coin flip, BALD stays zero
  // while predictive entropy is maximal.
  assert.ok(Math.abs(baldScore([0.5, 0.5, 0.5])) < 1e-12);
  assert.ok(binaryEntropy(0.5) > 0.69);
});

test('margin sampling buys 95% accuracy with far fewer labels than random', () => {
  const e = evaluate();
  assert.ok(e.clean.margin.labelsTo(0.95) <= 20, `margin ${e.clean.margin.labelsTo(0.95)}`);
  assert.ok(e.clean.random.labelsTo(0.95) >= 40, `random ${e.clean.random.labelsTo(0.95)}`);
  assert.ok(e.clean.margin.final > e.clean.random.final);
  // Same start: first curve point identical across strategies.
  assert.equal(e.clean.margin.curve[0].acc, e.clean.random.curve[0].acc);
});

test('BALD chases outliers; margin does not', () => {
  const e = evaluate();
  assert.ok(e.noisy.bald.outlierShareQueried > 0.5, `share ${e.noisy.bald.outlierShareQueried}`);
  assert.ok(e.noisy.margin.outlierShareQueried < 0.2);
  assert.ok(e.noisy.bald.final < e.noisy.margin.final - 0.04);
});

test('batch top-uncertain clusters; diversity spreads the batch', () => {
  const e = evaluate();
  assert.ok(e.batches.diverse.meanBatchSpacing > e.batches.top.meanBatchSpacing + 0.05);
  // Sequential retraining is at least as good at 40 labels.
  assert.ok(e.clean.margin.at(40) >= e.batches.top.at(40) - 0.01);
});

test('diverseBatch respects the distance bonus', () => {
  const candidates = [
    { x: 0, y: 0, score: 0 },
    { x: 0.01, y: 0, score: -0.001 },
    { x: 1.5, y: 0, score: -0.05 },
  ];
  const picked = diverseBatch(candidates, 2, 0.1);
  assert.equal(picked[0].x, 0);
  assert.equal(picked[1].x, 1.5);
});

test('queried-set accuracy understates test accuracy for margin', () => {
  const e = evaluate();
  assert.ok(e.clean.margin.queriedAccuracy < e.clean.margin.final - 0.08);
  assert.ok(Math.abs(e.clean.random.queriedAccuracy - e.clean.random.final) < 0.05);
});

test('cold start: margin ahead of random even from four seed labels', () => {
  const e = evaluate();
  assert.ok(e.cold[4].margin.mean > e.cold[4].random.mean + 0.02);
  assert.ok(e.cold[4].margin.sd < e.cold[4].random.sd);
});

test('runs are deterministic under the shipped seed', () => {
  const a = runStrategy('margin', {});
  const b = runStrategy('margin', {});
  assert.equal(a.final, b.final);
  assert.deepEqual(
    a.queried.map((p) => [p.x, p.y]),
    b.queried.map((p) => [p.x, p.y]),
  );
});
