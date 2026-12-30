import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { decode, evaluate, trueParams } from '../animations/hidden-markov-models/hmmModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['hidden-markov-models'].controls.map((c) => [c.id, c.value]),
);
const seed = config['hidden-markov-models'].sim.seed;

test('showpiece defaults: best path is not the best per-step guess', () => {
  assert.equal(controls.emissionMatch, 0.55);
  assert.equal(controls.selfTransition, 0.85);
  const metrics = evaluate({
    reps: 200,
    seed,
    length: controls.length,
    emissionMatch: controls.emissionMatch,
    selfTransition: controls.selfTransition,
  });
  assert.ok(metrics.smoothAccuracy > metrics.viterbiAccuracy + 0.02,
    `smooth ${metrics.smoothAccuracy} viterbi ${metrics.viterbiAccuracy}`);
  assert.ok(metrics.viterbiAccuracy > metrics.filterAccuracy);
  assert.ok(metrics.disagreementRate > 0.15 && metrics.disagreementRate < 0.27,
    `disagreement ${metrics.disagreementRate}`);
  const chart = decode({
    seed,
    length: controls.length,
    params: trueParams({
      emissionMatch: controls.emissionMatch,
      selfTransition: controls.selfTransition,
    }),
  });
  assert.ok(chart.disagreement > 0);
  assert.ok(chart.smoothAccuracy >= chart.viterbiAccuracy);
});

test('showpiece repair: loud emissions collapse the disagreement', () => {
  const metrics = evaluate({
    reps: 200, seed, length: controls.length, emissionMatch: 0.9,
    selfTransition: controls.selfTransition,
  });
  assert.ok(metrics.disagreementRate < 0.03, `disagreement ${metrics.disagreementRate}`);
  assert.ok(metrics.smoothAccuracy > 0.9, `smooth ${metrics.smoothAccuracy}`);
});
