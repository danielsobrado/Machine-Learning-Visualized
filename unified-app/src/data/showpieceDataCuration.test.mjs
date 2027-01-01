import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { syntheticCollapse } from '../animations/data-curation-synthetic-data/dataCurationModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['data-curation-synthetic-data'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped 0% real mix collapses support 24 to 11 by generation 10', () => {
  assert.equal(controls.realMix, 0);
  const result = syntheticCollapse({ generations: 10, realMix: controls.realMix });
  assert.equal(result.history[0].support, 24);
  assert.ok(Math.abs(result.history[0].tailMass - 0.152) < 0.001);
  assert.equal(result.history[10].support, 11);
  assert.ok(Math.abs(result.history[10].tailMass - 0.027) < 0.001);
  assert.ok(Math.abs(result.history[10].entropy - 1.78) < 0.01);
});

test('showpiece remedy: 20% real mix keeps every category alive', () => {
  const result = syntheticCollapse({ generations: 10, realMix: 0.2 });
  assert.equal(result.history[10].support, 24);
  assert.ok(Math.abs(result.history[10].tailMass - 0.104) < 0.001);
});
