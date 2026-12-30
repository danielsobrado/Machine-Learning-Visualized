import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { demoSequence } from '../animations/in-context-learning/inContextLearningModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['in-context-learning'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: posterior sharpens onto the true task', () => {
  assert.equal(controls.flipPct, 0);
  const seq = demoSequence({ seed: 7, shots: 24, flipShare: controls.flipPct / 100 });
  const final = seq.frames[seq.frames.length - 1];
  assert.ok(final.postTrue > 0.9, `postTrue ${final.postTrue}`);
  assert.ok(final.mse < 0.02, `mse ${final.mse}`);
  assert.ok(final.mse < seq.frames[0].mse / 10);
});

test('showpiece failure mode: half the labels flipped stalls the posterior', () => {
  const seq = demoSequence({ seed: 7, shots: 24, flipShare: 0.5 });
  const final = seq.frames[seq.frames.length - 1];
  assert.ok(final.postTrue < 0.5, `postTrue ${final.postTrue}`);
  assert.ok(final.mse > 0.5, `mse ${final.mse}`);
});
