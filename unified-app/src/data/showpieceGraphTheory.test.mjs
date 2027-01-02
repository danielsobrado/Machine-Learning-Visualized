import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  N, algebraicConnectivity, mainEdges, walkCounts,
} from '../animations/graph-theory-basics/graphModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['graph-theory-basics'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped k=3 walks (2,3,4,1,1,1), lambda2 = 0.438', () => {
  assert.equal(controls.k, 3);
  assert.equal(controls.bridge, 1);
  assert.equal(config['graph-theory-basics'].sim.seed, 23);
  const edges = mainEdges(controls.bridge);
  assert.deepEqual(walkCounts(N, edges, controls.k)[0], [2, 3, 4, 1, 1, 1]);
  const spec = algebraicConnectivity(N, edges);
  assert.ok(Math.abs(spec.lambda2 - 0.438447187) < 1e-9, `${spec.lambda2}`);
  assert.equal(spec.zeroMultiplicity, 1);
});

test('showpiece contrast: removing the bridge zeroes far walks and lambda2', () => {
  const edges = mainEdges(0);
  assert.deepEqual(walkCounts(N, edges, controls.k)[0].slice(3), [0, 0, 0]);
  const spec = algebraicConnectivity(N, edges);
  assert.ok(Math.abs(spec.lambda2) < 1e-9);
  assert.equal(spec.zeroMultiplicity, 2);
});
