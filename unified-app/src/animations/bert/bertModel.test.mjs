import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';

import {
  CONFIGS, attentionInfluence, corruptSentence, headParams, jointMaskToy,
  mlmAccounting, nspShortcut, parameterCount, planMaskReveal,
  pretrainingCompute, wordPiece,
} from './bertModel.js';

const base = CONFIGS[0];
const large = CONFIGS[1];

test('parameter counts rebuild the 110M / 340M headlines', () => {
  assert.equal(parameterCount(base).encoderPooler, 109482240);
  assert.equal(parameterCount(base).pretrainingTotal, 110106428);
  assert.equal(parameterCount(large).encoderPooler, 335141888);
  assert.equal(parameterCount(large).pretrainingTotal, 336226108);
  assert.equal(parameterCount(base).headDim, 64);
  assert.equal(parameterCount(large).headDim, 64);
  assert.ok(parameterCount(base).embeddingShare > 0.2);
  assert.ok(parameterCount(large).embeddingShare < 0.1);
});

test('MLM: 15% selected, 12% literal mask, all selected carry loss', () => {
  const a = mlmAccounting(512);
  assert.equal(a.selected, 76.8);
  assert.ok(Math.abs(a.literalMask - 61.44) < 1e-9);
  assert.ok(Math.abs(a.maskShareOfAll - 0.12) < 1e-12);
  assert.equal(a.lossTargets, a.selected);
  assert.ok(Math.abs(a.random - a.unchanged) < 1e-9);
});

test('seeded corruption is reproducible and kinds are exhaustive', () => {
  const one = corruptSentence({ seed: 5 });
  const two = corruptSentence({ seed: 5 });
  assert.deepEqual(one, two);
  assert.equal(one.cells.length, 20);
  for (const cell of one.cells) {
    if (cell.kind === 'mask') assert.equal(cell.shown, '[MASK]');
    if (cell.kind === 'unchanged' || cell.kind === 'visible') assert.equal(cell.shown, cell.token);
  }
  assert.equal(one.selected, one.cells.filter((c) => c.kind !== 'visible').length);
});

test('WordPiece greedy longest match, all-or-nothing [UNK]', () => {
  assert.deepEqual(wordPiece('unaffable'), ['un', '##aff', '##able']);
  assert.deepEqual(wordPiece('playing'), ['play', '##ing']);
  assert.deepEqual(wordPiece('tokenization'), ['token', '##ization']);
  assert.deepEqual(wordPiece('zebra'), ['[UNK]']);
  assert.deepEqual(wordPiece('unaffablex'), ['[UNK]']); // one bad position kills the word
  assert.deepEqual(wordPiece('x'.repeat(201)), ['[UNK]']);
});

test('NSP topic shortcut and same-document fix', () => {
  const nsp = nspShortcut({});
  assert.ok(Math.abs(nsp.topicOnlyAccuracy - 0.9) < 1e-12);
  assert.equal(nsp.sameDocumentAccuracy, 0.5);
});

test('bidirectional future mass is positive, causal exactly zero', () => {
  assert.ok(attentionInfluence({ causal: false }).futureMass > 0.25);
  assert.equal(attentionInfluence({ causal: true }).futureMass, 0);
  const { weights } = attentionInfluence({});
  for (const row of weights) {
    assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  }
});

test('joint masks: product of marginals invents impossible pairs', () => {
  const joint = jointMaskToy({});
  assert.equal(joint.impossibleMass, 0.5);
  assert.ok(Math.abs(joint.trueImpossibleMass - 0.1) < 1e-12);
  assert.ok(Math.abs(joint.tv - 0.4) < 1e-12);
});

test('pretraining schedule: average length 166, not 512', () => {
  const pre = pretrainingCompute(base);
  assert.ok(Math.abs(pre.avgSeqLen - 166.4) < 1e-9);
  assert.equal(pre.paddedTokens, 42598400000);
  assert.ok(pre.coreShare512 > pre.coreShare128);
  assert.ok(Math.abs(pre.lossTargets - pre.paddedTokens * 0.15) < 1);
});

test('fine-tuning heads are thousands against a hundred million', () => {
  const heads = headParams(base, { classes: 3 });
  assert.equal(heads.classification, 2307);
  assert.equal(heads.qaSpan, 1538);
  assert.equal(heads.multipleChoice, 769);
  assert.ok(heads.classification / heads.encoderPooler < 0.0001);
});

test('showpiece claim at shipped YAML settings', () => {
  const doc = load(readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = doc.bert;
  assert.ok(entry, 'bert showpiece registered in YAML');
  const rate = entry.controls.find((c) => c.id === 'rate').value;
  assert.equal(rate, 0.15);
  const plan = planMaskReveal({ rate, seed: entry.sim.seed, rows: entry.sim.rows });
  // Expected selection is 15%, literal masks 12% of all tokens.
  assert.ok(Math.abs(plan.expected.selected / plan.total - 0.15) < 1e-12);
  assert.ok(Math.abs(plan.expected.literalMask / plan.total - 0.12) < 1e-12);
  assert.ok(plan.drawnSelected > plan.drawnMask, 'selected strictly exceeds literal masks in the draw');
  assert.ok(plan.futureMass > 0.25);
  assert.equal(plan.causalFutureMass, 0);
});
