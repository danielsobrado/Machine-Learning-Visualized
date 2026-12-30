import assert from 'node:assert/strict';
import test from 'node:test';
import {
  demoSequence, dot, equivalenceCheck, evaluate, exactMse, gdStep,
  linearAttentionPredict, measure, orderExperiment, taskPosterior,
} from './inContextLearningModel.js';

test('constructed linear attention equals one GD step to machine precision', () => {
  const eq = equivalenceCheck();
  assert.ok(eq.maxStepGap < 1e-10, `step gap ${eq.maxStepGap}`);
  assert.ok(eq.iteratedGap < 1e-10, `iterated gap ${eq.iteratedGap}`);
  // Iterated GD (stacked heads) converges to the ridge closed form.
  assert.ok(eq.ridgeGap < 1e-6, `ridge gap ${eq.ridgeGap}`);
});

test('attention step matches GD on a hand-checkable case', () => {
  const w = [0, 0];
  const examples = [{ x: [1, 0], y: 2 }, { x: [0, 1], y: -1 }];
  const eta = 0.1;
  // GD: w' = eta * sum y_i x_i = [0.2, -0.1]; query [1, 1] predicts 0.1.
  assert.ok(Math.abs(dot(gdStep(w, examples, eta), [1, 1]) - 0.1) < 1e-12);
  assert.ok(Math.abs(linearAttentionPredict(w, examples, [1, 1], eta) - 0.1) < 1e-12);
  // No examples, no update: prediction is the prior prediction.
  assert.equal(linearAttentionPredict([3, 4], [], [1, 2], eta), 11);
});

test('posterior concentrates and MSE falls with shots', () => {
  const e = evaluate();
  const curve = e.shotsCurve;
  for (let i = 1; i < curve.length; i += 1) {
    assert.ok(curve[i].mse < curve[i - 1].mse, `mse at ${curve[i].shots}`);
    assert.ok(curve[i].postTrue > curve[i - 1].postTrue, `postTrue at ${curve[i].shots}`);
  }
  assert.ok(Math.abs(curve[0].postTrue - 1 / 16) < 1e-9);
  assert.ok(curve.at(-1).postTrue > 0.98);
  assert.ok(curve.at(-1).mse < curve[0].mse / 100);
});

test('label flips degrade monotonically; random labels keep only the input channel', () => {
  const { atShots } = evaluate();
  assert.ok(atShots.clean.mse < atShots.flipped.mse);
  assert.ok(atShots.flipped.mse < atShots.halfFlipped.mse);
  assert.ok(atShots.halfFlipped.mse < atShots.allFlipped.mse);
  assert.ok(atShots.allFlipped.mse > atShots.zeroShot.mse);
  // Random labels: far worse than true labels, still slightly better
  // than zero-shot, and much better than random labels with the input
  // distribution also destroyed. The rescue is the planted input
  // channel, measured by the inputs-only ablation.
  assert.ok(atShots.randomLabels.mse > 10 * atShots.clean.mse);
  assert.ok(atShots.randomLabels.mse < atShots.zeroShot.mse);
  assert.ok(atShots.randomLabels.mse < atShots.randomLabelsCentred.mse - 0.5);
  assert.ok(atShots.inputsOnly.mse < atShots.randomLabels.mse);
  assert.ok(atShots.labelsOnly.mse < atShots.randomLabels.mse);
});

test('exact Bayes is order-invariant; recency weighting is not', () => {
  const order = orderExperiment();
  assert.ok(order.exactOrderGap < 1e-12, `exact gap ${order.exactOrderGap}`);
  assert.ok(order.recencyOrderGap > 0.1, `recency gap ${order.recencyOrderGap}`);
  // Recency weighting costs accuracy on clean demos and makes a flipped
  // demo at the end far more damaging than the same flip at the start.
  assert.ok(order.recencyClean > order.exactClean);
  assert.ok(order.recencyFlipEnd > order.recencyFlipStart + 0.2);
  assert.ok(order.exactOneFlip < order.recencyFlipEnd);
});

test('posterior is a distribution and exact MSE is zero at the truth', () => {
  const seq = demoSequence({});
  for (const frame of seq.frames) {
    const total = frame.posterior.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-12);
  }
  const certain = Array(16).fill(0);
  certain[seq.trueTask] = 1;
  assert.equal(exactMse(certain, seq.trueTask), 0);
  assert.deepEqual(taskPosterior([]), Array(16).fill(1 / 16));
});

test('measurements are deterministic under the shipped seeds', () => {
  assert.deepEqual(measure({ shots: 8 }), measure({ shots: 8 }));
  assert.deepEqual(demoSequence({}).frames.at(-1), demoSequence({}).frames.at(-1));
});
