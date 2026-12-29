import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyTrace, gradientDescentTrace } from './optimizationConceptModel.js';

test('well-conditioned bowl converges with a reasonable learning rate', () => {
  const trace = gradientDescentTrace({ landscapeId: 'bowl', learningRate: 0.1, steps: 20 });
  assert.equal(classifyTrace(trace), 'converging');
  assert.ok(trace.at(-1).value < trace[0].value);
});

test('ravine exposes anisotropic gradients', () => {
  const trace = gradientDescentTrace({ landscapeId: 'ravine', start: [2, 2], learningRate: 0.08, steps: 1 });
  assert.deepEqual(trace[0].gradient, [0.8, 16]);
});

test('saddle escape downhill is not divergence', () => {
  const trace = gradientDescentTrace({ landscapeId: 'saddle', start: [0.4, 0.4], learningRate: 0.1, steps: 6 });
  assert.ok(Math.abs(trace.at(-1).y) > Math.abs(trace[0].y));
  assert.equal(classifyTrace(trace), 'escaped downhill');
});

test('a too-large rate on a bowl really diverges', () => {
  const trace = gradientDescentTrace({ landscapeId: 'bowl', learningRate: 1.5, steps: 10 });
  assert.equal(classifyTrace(trace), 'diverged');
});

test('saddle run far enough is unbounded below, not diverged', () => {
  const trace = gradientDescentTrace({ landscapeId: 'saddle', learningRate: 0.35, steps: 18 });
  assert.equal(classifyTrace(trace), 'unbounded below');
});
