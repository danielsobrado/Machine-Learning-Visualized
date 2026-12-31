import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  TOY, depthErrorPerPixel, quantizedDepthInterval, stereoPair,
} from '../animations/3d-vision-geometry/geometryModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['3d-vision-geometry'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped baseline/depth give 16 px disparity, 0.375 m/px', () => {
  assert.equal(controls.baseline, 0.12);
  assert.equal(controls.depth, 6);
  assert.equal(controls.quant, 1);
  const hero = [TOY.hero[0], TOY.hero[1], controls.depth];
  assert.equal(stereoPair(hero, controls.baseline).disparity, 16);
  assert.ok(Math.abs(depthErrorPerPixel(controls.depth, controls.baseline) - 0.375) < 1e-9);
  const quant = quantizedDepthInterval(controls.depth, controls.baseline, controls.quant);
  assert.equal(quant.estimate, 6);
  assert.ok(Math.abs(quant.near - 5.818) < 0.001);
  assert.ok(Math.abs(quant.far - 6.194) < 0.001);
});

test('showpiece extremes: zero baseline undefined, 24 m error 6 m/px', () => {
  assert.equal(quantizedDepthInterval(6, 0, 1).estimate, null);
  assert.equal(depthErrorPerPixel(6, 0), null);
  assert.ok(Math.abs(depthErrorPerPixel(24, controls.baseline) - 6) < 1e-9);
  const far = quantizedDepthInterval(24, controls.baseline, 1);
  assert.ok(Math.abs(far.near - 21.333) < 0.001);
  assert.ok(Math.abs(far.far - 27.429) < 0.001);
});
