import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  createSeededSurface,
  createSurface,
  descend,
  measureRange,
  normalisedLoss,
} from '../components/terrain/terrainModel.js';

const config = load(fs.readFileSync(new URL('./terrain.yaml', import.meta.url), 'utf8'));
const surface = createSurface(config.surface);
const ASPECT = 1.4;

test('analytic gradient matches finite differences', () => {
  const h = 1e-5;
  for (const [x, y] of [[0.3, -0.2], [-0.7, 0.5], [1.1, 0.8]]) {
    const [dx, dy] = surface.gradient(x, y);
    assert.ok(Math.abs(dx - (surface.rawHeight(x + h, y) - surface.rawHeight(x - h, y)) / (2 * h)) < 1e-6);
    assert.ok(Math.abs(dy - (surface.rawHeight(x, y + h) - surface.rawHeight(x, y - h)) / (2 * h)) < 1e-6);
  }
});

test('every configured optimizer lowers the loss from the default start', () => {
  const range = measureRange(surface, ASPECT, config.render.normaliseSamples);
  const { start, steps, optimizers } = config.descent;
  const initial = normalisedLoss(surface, range, ...start);
  for (const optimizer of optimizers) {
    const path = descend(surface, start, optimizer, steps, ASPECT);
    assert.equal(path.length, steps + 1);
    const final = normalisedLoss(surface, range, ...path.at(-1));
    assert.ok(final < initial * 0.7, `${optimizer.id}: ${initial} -> ${final}`);
  }
});

test('momentum escapes the basin that traps plain descent', () => {
  for (const aspect of [1, 1.15, 1.4, 1.8]) {
    const range = measureRange(surface, aspect, config.render.normaliseSamples);
    const finalLoss = (id) => {
      const optimizer = config.descent.optimizers.find((candidate) => candidate.id === id);
      const path = descend(surface, config.descent.start, optimizer, config.descent.steps, aspect);
      return normalisedLoss(surface, range, ...path.at(-1));
    };
    assert.ok(finalLoss('momentum') < 0.02);
    assert.ok(finalLoss('sgd') > 0.1);
  }
});

test('seeded surfaces are deterministic and distinct per lesson', () => {
  const make = (id) => createSeededSurface(id, config.seeded, config.surface.ripples);
  assert.deepEqual(make('softmax').wells, make('softmax').wells);
  assert.notDeepEqual(make('softmax').wells, make('entropy').wells);
});
