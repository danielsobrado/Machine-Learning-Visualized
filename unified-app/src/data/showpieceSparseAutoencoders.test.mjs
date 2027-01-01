import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { evaluateSae, trainSae } from '../animations/sparse-autoencoders/saeModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['sparse-autoencoders'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped TopK k=2 recovers the planted dictionary', () => {
  assert.equal(controls.variant, 'topk2');
  const metrics = evaluateSae(trainSae({ topK: 2 }));
  assert.equal(metrics.l0, 2);
  assert.ok(metrics.recoveryMean > 0.92, `recovery ${metrics.recoveryMean}`);
  assert.ok(metrics.recovered90 >= 14, `recovered90 ${metrics.recovered90}`);
  assert.ok(metrics.fvu > 0.08 && metrics.fvu < 0.16, `FVU ${metrics.fvu}`);
});

test('showpiece contrast: dense reconstructs without recovering, width 72 splits and strands', () => {
  const dense = evaluateSae(trainSae({ lambda: 0 }));
  const wide = evaluateSae(trainSae({ width: 72, topK: 3 }));
  assert.ok(dense.fvu < 0.001, `dense FVU ${dense.fvu}`);
  assert.ok(dense.l0 > 15, `dense L0 ${dense.l0}`);
  assert.ok(dense.recoveryMean < 0.85, `dense recovery ${dense.recoveryMean}`);
  assert.ok(wide.splitMean > 2.5, `wide split ${wide.splitMean}`);
  assert.ok(wide.deadShare > 0.15, `wide dead share ${wide.deadShare}`);
  assert.ok(wide.recoveryMean > 0.9, `wide recovery ${wide.recoveryMean}`);
});
