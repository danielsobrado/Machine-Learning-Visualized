import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';

import {
  HELDOUT, boundaryCases, contextCost, encodeBPE, encodeByte, encodeChar,
  encodeUnigram, encodeWord, encodeWordPiece, fertilityTable, glitchShare,
  granularitySweep, planFertility, roundTrips, schemeComparison, trainUnigram,
} from './tokenizationModel.js';

test('all schemes grade the same held-out line', () => {
  const schemes = schemeComparison(HELDOUT[0].text, { merges: 192 });
  assert.deepEqual(schemes.map((s) => s.id),
    ['word', 'char', 'byte', 'bpe', 'wordpiece', 'unigram']);
  const byId = Object.fromEntries(schemes.map((s) => [s.id, s]));
  assert.equal(byId.word.count, 10);
  assert.equal(byId.word.unknownShare, 0);
  assert.equal(byId.char.count, 60);
  assert.equal(byId.byte.count, 60);
  assert.equal(byId.bpe.count, 15);
  assert.ok(Math.abs(byId.bpe.fertility - 1.5) < 1e-12);
  assert.ok(byId.wordpiece.count < byId.bpe.count);
  assert.ok(byId.unigram.count >= byId.word.count);
});

test('word scheme collapses distinct unknowns to one id', () => {
  const finnish = HELDOUT.find((h) => h.id === 'finnish');
  const enc = encodeWord(finnish.text);
  assert.equal(enc.unknownShare, 1);
  assert.equal(enc.unknownDistinct, 6);
  assert.ok(enc.tokens.every((t) => t === '[UNK]'));
  // Subwords spell it instead of destroying it.
  assert.ok(encodeBPE(finnish.text).count > enc.count);
});

test('fertility rises outside the training language', () => {
  const table = fertilityTable({ merges: 192 });
  const get = (id) => table.find((r) => r.id === id).fertility;
  assert.ok(get('english') < get('spanish'));
  assert.ok(get('spanish') < get('german'));
  assert.ok(get('german') < get('finnish'));
  assert.ok(get('finnish') / get('english') > 4);
  assert.ok(get('numbers') < get('code'));
});

test('byte and char counts differ exactly where UTF-8 is multibyte', () => {
  const emoji = HELDOUT.find((h) => h.id === 'emoji');
  assert.equal(encodeChar(emoji.text).count, 23);
  assert.equal(encodeByte(emoji.text).count, 32);
  assert.equal(encodeByte('hello').count, encodeChar('hello').count);
});

test('granularity sweep has diminishing returns', () => {
  const sweep = granularitySweep();
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].heldoutTokens < sweep[i - 1].heldoutTokens);
    assert.ok(sweep[i].embeddingParams > sweep[i - 1].embeddingParams);
  }
  const firstGain = sweep[0].heldoutTokens - sweep[1].heldoutTokens;
  const lastGain = sweep[5].heldoutTokens - sweep[6].heldoutTokens;
  assert.ok(firstGain > 3 * lastGain, `${firstGain} vs ${lastGain}`);
  assert.equal(sweep[0].heldoutTokens, 383);
});

test('byte-level BPE round-trips exactly; normalisation does not', () => {
  for (const row of roundTrips()) assert.equal(row.exact, true, row.text);
  const decomposed = roundTrips().find((r) => r.text === 'cafe\u0301');
  assert.equal(decomposed.normalisationLossy, true);
  assert.equal(decomposed.normalised, 'café');
});

test('boundary cases: case and spacing change the cut', () => {
  const cases = Object.fromEntries(boundaryCases().map((c) => [c.label, c]));
  assert.ok(cases['all caps'].count > cases['capitalised'].count);
  assert.ok(cases['capitalised'].count > cases['no leading space'].count);
  assert.ok(cases['double space'].count > cases['no leading space'].count);
  assert.ok(cases['trailing space'].count > cases['no leading space'].count);
  assert.ok(cases['digits spaced'].count > cases['seven digits'].count);
});

test('wordpiece discards the whole word on one unmatched position', () => {
  const german = HELDOUT.find((h) => h.id === 'german');
  const enc = encodeWordPiece(german.text);
  assert.ok(enc.unknownWords >= 1);
  assert.equal(enc.tokens.filter((t) => t === '[UNK]').length, enc.unknownWords);
  const english = encodeWordPiece(HELDOUT[0].text);
  assert.equal(english.unknownWords, 0);
});

test('unigram EM improves likelihood monotonically', () => {
  const model = trainUnigram();
  for (let i = 1; i < model.history.length; i += 1) {
    assert.ok(model.history[i] >= model.history[i - 1] - 1e-6,
      `${model.history[i]} < ${model.history[i - 1]}`);
  }
  assert.ok(model.finalLogLik > model.history[0]);
  const english = encodeUnigram(HELDOUT[0].text);
  assert.equal(english.unknowns, 0);
  const finnish = encodeUnigram(HELDOUT.find((h) => h.id === 'finnish').text);
  assert.ok(finnish.unknowns > 0);
});

test('glitch share: most of the vocabulary is unseen in held-out text', () => {
  const glitch = glitchShare();
  assert.equal(glitch.vocabSize, 576);
  assert.ok(glitch.neverShare > 0.8);
  assert.ok(glitch.seenHeldout < glitch.seenInTrain);
});

test('context cost squares fertility in attention pairs', () => {
  const cost = contextCost({ merges: 192 });
  const english = cost.find((r) => r.id === 'english');
  const finnish = cost.find((r) => r.id === 'finnish');
  assert.ok(finnish.costRatioVsEnglish > 4);
  const pairRatio = finnish.attentionPairs / english.attentionPairs;
  assert.ok(Math.abs(pairRatio - finnish.costRatioVsEnglish ** 2) < 0.1);
  assert.ok(finnish.kvBytes > 4 * english.kvBytes);
});

test('showpiece claim at shipped YAML settings', () => {
  const doc = load(readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = doc.tokenization;
  assert.ok(entry, 'tokenization showpiece entry exists');
  const merges = entry.controls.find((c) => c.id === 'merges').value;
  const plan = planFertility({ merges });
  assert.equal(plan.rows.length, HELDOUT.length);
  assert.ok(plan.englishFertility < 2, `english ${plan.englishFertility}`);
  assert.ok(plan.ratio > 4, `ratio ${plan.ratio}`);
  // More merges shorten rows but do not close the ratio.
  const more = planFertility({ merges: 320 });
  assert.ok(more.rows[0].count <= plan.rows[0].count);
  assert.ok(more.ratio > 3, `ratio at 320 merges ${more.ratio}`);
});
