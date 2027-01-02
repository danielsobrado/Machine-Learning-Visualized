import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  SHIPPED, neighbourOverlap, rollArcLength, rollEuclidean, rollGeodesic,
  rollPcaReport, seededRoll,
} from '../animations/manifolds/manifoldsModel.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config.manifolds.controls.map((c) => [c.id, c.value]),
);
test('showpiece claim: seeded roll unrolls exactly, PCA and neighbours cannot follow', () => {
  assert.equal(controls.b, 0.08);
  assert.equal(config.manifolds.sim.seed, 71);
  const samples = seededRoll(SHIPPED.rollN, 71, controls.b);
  assert.ok(Math.abs(rollArcLength(2 * Math.PI * SHIPPED.rollTurns, controls.b)
    - 33.09853825471004) < 1e-9);
  const theta = 2 * Math.PI;
  assert.ok(Math.abs(rollEuclidean(theta, 1.5, theta + 2 * Math.PI, 1.5, controls.b)
    - 0.5026548245743669) < 1e-12);
  assert.ok(Math.abs(rollGeodesic(theta, 1.5, theta + 2 * Math.PI, 1.5, controls.b)
    - 11.032131814670013) < 1e-9);
  const pca = rollPcaReport(samples);
  assert.ok(Math.abs(pca.varianceExplained[2] - 0.18470572532673668) < 1e-9,
    'a 2D sheet still needs a third PC for 18.47% of variance');
  assert.ok(Math.abs(neighbourOverlap(samples) - 0.6893333333333329) < 1e-9);
});
test('showpiece failure mode: tighter layers worsen shortcut contamination', () => {
  const shipped = neighbourOverlap(seededRoll(SHIPPED.rollN, 71, 0.08));
  const tighter = neighbourOverlap(seededRoll(SHIPPED.rollN, 71, 0.04));
  assert.ok(tighter < shipped,
    'halving b halves the layer gap and lets more shortcuts into neighbour lists');
  assert.throws(() => seededRoll(10, 71, 0), RangeError);
});
