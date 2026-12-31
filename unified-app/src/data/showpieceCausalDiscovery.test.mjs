import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  SCENARIOS, equivalenceClass, replicateStudy, runPc, scoreRun,
} from '../animations/causal-discovery/causalDiscoveryModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['causal-discovery'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped n=500 recovers skeleton, A-B unoriented', () => {
  assert.equal(controls.n, 500);
  const result = runPc(SCENARIOS.main, { n: controls.n, alpha: 0.01, seed: 7 });
  const score = scoreRun(SCENARIOS.main, result);
  assert.equal(score.tp, 3);
  assert.equal(score.precision, 1);
  assert.equal(score.recall, 1);
  assert.equal(score.compelledCorrect, 2);
  assert.deepEqual(result.undirected, [[0, 1]]);
  assert.equal(equivalenceClass(result.skeleton, result.vStructures, 4).length, 2);
});

test('showpiece bars: replicates exact at n=500, recall falls at n=50', () => {
  const shipped = replicateStudy(SCENARIOS.main, { n: 500, alpha: 0.01 });
  assert.equal(shipped.exactSkeletonRate, 1);
  assert.ok(Math.abs(shipped.orientationAccuracy - 2 / 3) < 1e-9);
  const small = replicateStudy(SCENARIOS.main, { n: 50, alpha: 0.01 });
  assert.ok(small.recall < 0.95, `recall ${small.recall}`);
  assert.ok(small.orientationAccuracy < shipped.orientationAccuracy);
});
