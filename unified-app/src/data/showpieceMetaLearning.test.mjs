import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { buildMetaLab } from '../animations/meta-learning/metaLearningModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['meta-learning'].controls.map((c) => [c.id, c.value]),
);
const lab = buildMetaLab();

test('showpiece claim: shipped adaptation view, learned rates beat scalar methods', () => {
  assert.equal(controls.view, 'adaptation');
  const { methods } = lab;
  assert.ok(methods.mamlRates.heldOut[1].trueMse < methods.maml.heldOut[5].trueMse);
  assert.ok(methods.mamlRates.heldOut[5].trueMse < 0.05);
  for (const name of ['pooled', 'maml', 'fomaml', 'reptile']) {
    assert.ok(Math.abs(methods[name].heldOut[5].trueMse - 0.66) < 0.01);
    assert.ok(methods[name].heldOut[5].trueMse < methods.zero.heldOut[5].trueMse);
  }
});

test('showpiece caption: shift is negative transfer, rates recover, leakage inflates', () => {
  const { methods, leakage, proto } = lab;
  assert.ok(methods.maml.shifted[0].trueMse > methods.zero.shifted[0].trueMse + 2);
  assert.ok(methods.maml.shifted[5].trueMse > methods.zero.shifted[5].trueMse);
  assert.ok(methods.mamlRates.shifted[5].trueMse < 0.05);
  assert.ok(leakage.leakedQuery < leakage.honestQuery / 2);
  assert.ok(proto[1].leaked > proto[1].proto + 0.3);
  assert.ok(proto[1].learned > proto[1].proto + 0.3);
});
