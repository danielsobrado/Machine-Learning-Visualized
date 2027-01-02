import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  graphShapes, modeCost, transposeTrap,
} from '../animations/matrix-calculus/matrixCalculusModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['matrix-calculus'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped graph shapes and pass counts', () => {
  assert.equal(controls.inputs, 4);
  assert.equal(controls.hidden, 6);
  assert.equal(controls.outputs, 3);
  assert.equal(config['matrix-calculus'].sim.seed, 37);
  const graph = graphShapes(controls.inputs, controls.hidden, controls.outputs);
  assert.equal(graph.parameters, 42);
  assert.deepEqual(graph.backward[1].shape, [3, 6]);
  assert.deepEqual(graph.backward[3].shape, [6, 4]);
  const cost = modeCost(controls.inputs, controls.outputs);
  assert.equal(cost.forwardPasses, 4);
  assert.equal(cost.reversePasses, 3);
  assert.equal(graph.cost.reversePasses, 1);
  assert.equal(graph.cost.forwardPasses, 4);
});

test('showpiece failure mode: transposed gradient is orthogonal', () => {
  const trap = transposeTrap();
  assert.equal(trap.cosine, 0);
  assert.ok(Math.abs(trap.differenceNorm - Math.sqrt(60)) < 1e-12);
  assert.deepEqual(trap.shape, [3, 3]);
});
