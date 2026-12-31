import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  evaluateModel, generateWorld, trainLogisticMF,
} from '../animations/recommender-training/recommenderTrainingModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['recommender-training'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped negatives leak popularity into the ranking', () => {
  assert.equal(controls.negatives, 'unobserved');
  assert.equal(controls.exposureAlpha, 1.4);
  const world = generateWorld({ exposureAlpha: controls.exposureAlpha });
  const shipped = evaluateModel(
    trainLogisticMF(world, { negatives: controls.negatives }), world,
  );
  assert.ok(Math.abs(shipped.ndcg - 0.556) < 0.01, `ndcg ${shipped.ndcg}`);
  assert.ok(shipped.popularShare > 0.55, `share ${shipped.popularShare}`);
  assert.ok(shipped.popularitySlope > 1, `slope ${shipped.popularitySlope}`);
});

test('showpiece switch: exposed-only negatives remove the leak', () => {
  const world = generateWorld({ exposureAlpha: controls.exposureAlpha });
  const exposed = evaluateModel(
    trainLogisticMF(world, { negatives: 'exposed' }), world,
  );
  assert.ok(Math.abs(exposed.ndcg - 0.613) < 0.01, `ndcg ${exposed.ndcg}`);
  assert.ok(exposed.popularShare < 0.3, `share ${exposed.popularShare}`);
  assert.ok(Math.abs(exposed.popularitySlope) < 0.3, `slope ${exposed.popularitySlope}`);
});
