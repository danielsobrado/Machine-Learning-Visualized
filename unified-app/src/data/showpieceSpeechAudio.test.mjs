import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  burstCapture, tokenBudget, vowelAccuracy,
} from '../animations/speech-audio-models/speechAudioModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['speech-audio-models'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped hop captures the burst at 50 tokens/s', () => {
  assert.equal(controls.hopMs, 10);
  assert.equal(controls.snrDb, 20);
  const capture = burstCapture({ hopMs: controls.hopMs });
  assert.equal(capture.framesInside, 3);
  assert.ok(Math.abs(capture.burstPeakLogEnergy - 2.99) < 0.05,
    `peak ${capture.burstPeakLogEnergy}`);
  assert.equal(tokenBudget({ hopMs: controls.hopMs, downsample: 2 }).tokensPerSecond, 50);
  assert.equal(vowelAccuracy({ snrDb: controls.snrDb, replicates: 2 }).accuracy, 1);
});

test('showpiece switch: 40 ms hop thins the burst to one smeared frame', () => {
  const capture = burstCapture({ hopMs: 40 });
  assert.equal(capture.framesInside, 1);
  assert.ok(Math.abs(capture.burstPeakLogEnergy - 2.09) < 0.05,
    `peak ${capture.burstPeakLogEnergy}`);
  assert.equal(tokenBudget({ hopMs: 40, downsample: 2 }).tokensPerSecond, 12.5);
});
