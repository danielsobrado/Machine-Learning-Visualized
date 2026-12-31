import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  GOLD, HERO_EMISSIONS, buildCrfLab, independentDecode, isValidBIO,
  marginalDecode, viterbi,
} from '../animations/conditional-random-fields/crfModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['conditional-random-fields'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped Viterbi decode is gold, other decoders invalid', () => {
  assert.equal(controls.decoder, 'viterbi');
  assert.equal(controls.transitionScale, 1);
  assert.deepEqual(viterbi(HERO_EMISSIONS, { transitionScale: controls.transitionScale }).path, GOLD);
  assert.equal(isValidBIO(independentDecode(HERO_EMISSIONS)), false);
  assert.equal(isValidBIO(marginalDecode(HERO_EMISSIONS)), false);
});

test('showpiece caption: corpus invalid rates and decoder trade-off', () => {
  const lab = buildCrfLab();
  assert.ok(lab.corpusStats.independent.invalidRate > 0.65);
  assert.equal(lab.corpusStats.viterbi.invalidRate, 0);
  assert.ok(lab.corpusStats.marginal.invalidRate > 0.02);
  assert.ok(lab.corpusStats.marginal.tokenAccuracy > lab.corpusStats.viterbi.tokenAccuracy);
  assert.ok(lab.corpusStats.viterbi.exactMatch > lab.corpusStats.marginal.exactMatch);
});
