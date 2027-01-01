import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { flowMetrics, trainFlow } from '../animations/normalizing-flows/flowModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['normalizing-flows'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped depth 2 leaves a fat bridge at good likelihood', () => {
  assert.equal(Number(controls.depth), 2);
  const metrics = flowMetrics(trainFlow({ layers: Number(controls.depth), width: 8 }));
  assert.ok(metrics.bridge > 0.04, `bridge ${metrics.bridge}`);
  assert.ok(metrics.bridge > 5 * metrics.bridgeTarget);
  assert.ok(metrics.kl < 0.09, `KL ${metrics.kl}`);
  assert.ok(metrics.centreRatio > 15, `centre ratio ${metrics.centreRatio}`);
});

test('showpiece contrast: depth 8 thins the bridge but cannot close it', () => {
  const shallow = flowMetrics(trainFlow({ layers: 2, width: 8 }));
  const deep = flowMetrics(trainFlow({ layers: 8, width: 8 }));
  assert.ok(deep.bridge < shallow.bridge / 4);
  assert.ok(deep.bridge > deep.bridgeTarget);
  assert.ok(deep.kl < 0.01, `KL ${deep.kl}`);
  assert.ok(deep.centreRatio > 2.5, `centre ratio ${deep.centreRatio}`);
  assert.ok(deep.leftShare > 0.47 && deep.leftShare < 0.53);
});
