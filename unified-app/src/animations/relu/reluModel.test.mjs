import assert from 'node:assert/strict';
import test from 'node:test';

import { recoveryProbe, relu, reluDerivative, reluTrainingStep, simulateReluTraining } from './reluModel.js';

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('ReLU forward and local derivative use the expected active and dead branches', () => {
  assert.equal(relu(-2), 0);
  assert.equal(relu(3), 3);
  assert.equal(reluDerivative(-2), 0);
  assert.equal(reluDerivative(3), 1);
});

test('an oversized first step can push an active neuron into the dead half-space', () => {
  const run = simulateReluTraining({ input: 1, target: 0.2, weight: 1, bias: 0, learningRate: 1, steps: 4 });
  assert.equal(run.history[0].dead, false);
  close(run.history[0].nextWeight, 0.2);
  close(run.history[0].nextBias, -0.8);
  assert.equal(run.history[1].dead, true);
  assert.equal(run.firstDeadStep, 2);
});

test('once dead for the repeated example, the neuron receives zero parameter gradients', () => {
  const run = simulateReluTraining({ input: 1, target: 0.2, weight: 1, bias: 0, learningRate: 1, steps: 4 });
  const deadSteps = run.history.slice(1);
  assert.ok(deadSteps.every((entry) => entry.weightGradient === 0 && entry.biasGradient === 0));
  assert.ok(deadSteps.every((entry) => Math.abs(entry.weight - 0.2) < 1e-12 && entry.bias === -0.8));
});

test('a smaller learning rate keeps the same neuron active and continues reducing loss', () => {
  const run = simulateReluTraining({ input: 1, target: 0.2, weight: 1, bias: 0, learningRate: 0.2, steps: 4 });
  assert.equal(run.firstDeadStep, null);
  assert.ok(run.history.at(-1).loss < run.history[0].loss);
});

test('an external bias nudge can revive a dead ReLU even though its own gradient cannot', () => {
  const probe = recoveryProbe({ input: 1, target: 0.2, weight: 0.2, bias: -0.8, learningRate: 0.2, biasNudge: 1 });
  assert.equal(probe.before.dead, true);
  assert.equal(probe.before.biasGradient, 0);
  assert.equal(probe.revived, true);
  assert.equal(probe.after.localSlope, 1);
});

test('invalid inputs fail explicitly', () => {
  assert.throws(() => relu(Number.NaN), RangeError);
  assert.throws(() => reluTrainingStep({ input: 1, target: 0, weight: 1, bias: 0, learningRate: 0 }), RangeError);
  assert.throws(() => simulateReluTraining({ input: 1, target: 0, weight: 1, bias: 0, learningRate: 0.1, steps: 0 }), RangeError);
});

import {
  deadFraction,
  deadOnDataset,
  gaussianMoments,
  gridPatternCount,
  negativeDip,
  regionBound,
  signalPropagation,
} from './reluModel.js';

test('region bound is n+1 in 1-D and 1+n+n(n-1)/2 in 2-D; seeded grid realises fewer', () => {
  assert.equal(regionBound(16, 1), 17);
  assert.equal(regionBound(16, 2), 137);
  const grid = gridPatternCount({ units: 16 });
  assert.equal(grid.bound, 137);
  assert.ok(grid.patterns < grid.bound && grid.patterns > 50, `patterns ${grid.patterns}`);
  assert.equal(gridPatternCount({ units: 16 }).patterns, grid.patterns);
});

test('dead means max z <= 0 over the dataset; shifting data revives without gradient', () => {
  const dataset = [[1, 0], [0, 1], [-1, 2]];
  const dead = deadOnDataset({ weights: [1, 1], bias: -3, dataset });
  assert.equal(dead.dead, true);
  assert.equal(dead.activeCount, 0);
  const shifted = dataset.map(([x, y]) => [x + 3, y]);
  assert.equal(deadOnDataset({ weights: [1, 1], bias: -3, dataset: shifted }).dead, false);
  assert.equal(deadFraction({ bias: 0 }).fraction, 0);
  assert.ok(deadFraction({ bias: -3 }).fraction > 0.25);
});

test('He gain holds E[x^2] roughly steady; gain 1 halves it per layer', () => {
  const he = signalPropagation({ gain: Math.SQRT2 });
  close(he.predictedPerLayer, 1, 1e-12);
  assert.ok(he.secondMoments[20] > 0.5 && he.secondMoments[20] < 2.5, `he ${he.secondMoments[20]}`);
  const unit = signalPropagation({ gain: 1 });
  close(unit.predictedPerLayer, 0.5, 1e-12);
  assert.ok(unit.secondMoments[10] < 0.01, `unit ${unit.secondMoments[10]}`);
});

test('Gaussian moments: ReLU mean shift is exact; GELU/SiLU dip below zero', () => {
  const relu = gaussianMoments('relu');
  close(relu.mean, 1 / Math.sqrt(2 * Math.PI), 1e-6);
  close(relu.variance, 0.5 - 1 / (2 * Math.PI), 1e-6);
  close(relu.secondMoment, 0.5, 1e-6);
  assert.ok(gaussianMoments('gelu').mean < relu.mean);
  assert.ok(gaussianMoments('silu').mean < gaussianMoments('gelu').mean);
  close(negativeDip('gelu').min, -0.17, 0.01);
  close(negativeDip('silu').min, -0.278, 0.01);
  assert.equal(negativeDip('relu').min, 0);
});
