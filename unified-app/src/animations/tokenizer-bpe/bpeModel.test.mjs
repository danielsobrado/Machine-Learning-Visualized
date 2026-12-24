import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  BASE_VOCAB, HELDOUT, TRAIN_CORPUS, compareSchemes, decodeTokens, displayToken,
  encode, greedyLongestEncode, planMerges, pretokenize, tokenId, trainBPE, vocabSweep,
} from './bpeModel.js';

const trained = trainBPE(TRAIN_CORPUS, 320);
const { merges, history } = trained;
const shown = (tokens) => tokens.map(displayToken);

test('byte fallback round-trips arbitrary valid Unicode, no unknown token', () => {
  const samples = [
    'hello world', 'café cafe\u0301', '🌍𐍈𐍈', '日本語のテキスト',
    '  double  spaces\nand\ttabs', '<|endoftext|>', '', 'a'.repeat(50),
  ];
  for (const sample of samples) {
    for (const mergeLimit of [0, 64, 192, 320]) {
      const { tokens } = encode(sample, merges, { mergeLimit });
      assert.equal(decodeTokens(tokens), sample, `${JSON.stringify(sample)} @${mergeLimit}`);
    }
  }
  // Pure bytes: one token per UTF-8 byte.
  assert.equal(encode('🌍', merges, { mergeLimit: 0 }).tokens.length, 4);
});

test('training merges the most frequent pair first, deterministically', () => {
  assert.equal(displayToken(history[0].token), '␣t');
  assert.ok(history[0].pairCount > history[10].pairCount);
  assert.ok(history.at(-1).pairCount < history[0].pairCount / 10, 'late merges are rare');
  const again = trainBPE(TRAIN_CORPUS, 320);
  assert.deepEqual(again.merges, merges, 'same corpus, same merges');
  // Corpus token count never grows as merges are applied.
  for (let i = 1; i < history.length; i += 1) {
    assert.ok(history[i].corpusTokens <= history[i - 1].corpusTokens);
    assert.equal(history[i - 1].corpusTokens - history[i].corpusTokens, history[i].tokensSaved);
  }
});

test('ties break lexicographically and are reported', () => {
  // Pairs (␣,a), (a,b), (a,c) each occur once; lexicographic byte order
  // picks (␣,a) because space < a.
  const tie = trainBPE([{ text: 'ab ac', weight: 1 }], 1);
  assert.equal(tie.history[0].tiedPairs, 3);
  assert.deepEqual(tie.merges[0], [' ', 'a']);
});

test('overlapping pair count differs from tokens saved', () => {
  const { history: h } = trainBPE([{ text: 'aaa', weight: 1 }], 1);
  assert.equal(h[0].pairCount, 2, '(a,a) occurs at positions 0 and 1');
  assert.equal(h[0].tokensSaved, 1, 'one merge pass gives aa + a');
  assert.equal(h[0].corpusTokens, 2);
});

test('encoding replays rank order, not greedy longest-match', () => {
  const bpe = shown(encode('tokenizer', merges, { mergeLimit: 192 }).tokens);
  const greedy = shown(greedyLongestEncode('tokenizer', merges, { mergeLimit: 192 }));
  assert.deepEqual(bpe, ['token', 'iz', 'er']);
  assert.deepEqual(greedy, ['token', 'ize', 'r']);
  // Trace ranks are applied lowest-first within each pretoken pass.
  const { trace } = encode('the tokenizer merges', merges, { mergeLimit: 192 });
  assert.ok(trace.length > 0);
  assert.ok(trace.every((t) => t.rank < 192));
});

test('pretoken boundaries: leading space, double space, newline', () => {
  assert.deepEqual(pretokenize(' hello'), [' hello']);
  assert.deepEqual(pretokenize('  hello'), ['  ', 'hello']);
  assert.deepEqual(pretokenize('hello\nworld'), ['hello', '\n', 'world']);
  const bare = shown(encode('hello', merges, { mergeLimit: 192 }).tokens);
  const spaced = shown(encode(' hello', merges, { mergeLimit: 192 }).tokens);
  assert.deepEqual(bare, ['hello']);
  assert.deepEqual(spaced, ['␣hello']);
  assert.notEqual(bare[0], spaced[0], 'same letters, different token');
  // Merges never cross a boundary: no token contains a newline plus letters.
  const { tokens } = encode('hello\nworld', merges, { mergeLimit: 320 });
  assert.ok(tokens.every((t) => !t.includes('\n') || t === '\n'));
});

test('digit chunking is baked in and changes alignment', () => {
  const byMode = [1, 3, Infinity].map((digitChunk) => {
    const t = trainBPE(TRAIN_CORPUS, 256, { digitChunk });
    return shown(encode('1234567', t.merges, { digitChunk }).tokens);
  });
  assert.deepEqual(byMode[0], ['1', '2', '3', '4', '5', '6', '7'], 'single digits');
  assert.ok(byMode[1].length < 7, '3-digit chunks merge');
  assert.deepEqual(byMode[2], ['1', '23456', '7'], 'unlimited runs misalign place value');
  assert.deepEqual(pretokenize('1234567', 3), ['123', '456', '7']);
  assert.deepEqual(pretokenize('1234567', Infinity), ['1234567']);
});

test('fertility: corpus allocation decides whose text is cheap', () => {
  const byId = Object.fromEntries(HELDOUT.map((h) => [
    h.id, compareSchemes(h.text, merges, { mergeLimit: 192 }),
  ]));
  assert.ok(byId.english.fertility.tokensPerWord < 2);
  assert.ok(byId.finnish.fertility.tokensPerWord > byId.english.fertility.tokensPerWord * 3);
  assert.ok(byId.german.fertility.tokensPerWord > byId.spanish.fertility.tokensPerWord);
  assert.ok(byId.emoji.bytes > byId.emoji.codePoints, 'UTF-8 bytes exceed code points');
  assert.equal(byId.finnish.unknownWords, byId.finnish.words, 'word level loses unseen language');
  assert.equal(byId.english.unknownWords, 0);
});

test('vocabulary sweep: compression flattens, embedding cost does not', () => {
  const sweep = vocabSweep([256, 320, 384, 448, 512, 576]);
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].heldoutTokens < sweep[i - 1].heldoutTokens, 'more merges, fewer tokens');
    assert.equal(sweep[i].embeddingParams, sweep[i].vocab * 4096);
  }
  const firstGain = sweep[0].heldoutTokens - sweep[1].heldoutTokens;
  const lastGain = sweep.at(-2).heldoutTokens - sweep.at(-1).heldoutTokens;
  assert.ok(firstGain > lastGain * 3, `diminishing returns ${firstGain} vs ${lastGain}`);
  assert.ok(sweep.at(-1).deadShare > 0.5, 'most late merges unused on held-out text');
  assert.ok(sweep.at(-1).lastMergeCount < sweep[1].lastMergeCount);
});

test('token IDs and special-token text', () => {
  assert.equal(tokenId('a', merges), 97);
  const [left, right] = merges[0];
  assert.equal(tokenId(left + right, merges), BASE_VOCAB);
  const { tokens } = encode('<|endoftext|>', merges, { mergeLimit: 320 });
  assert.ok(tokens.length > 1, 'spelling a special token does not produce it');
  assert.equal(decodeTokens(tokens), '<|endoftext|>');
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['tokenizer-bpe'];
  assert.ok(entry, 'tokenizer-bpe showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const frames = planMerges(params.text, params.merges);
  const count = (frame) => frame.words.reduce((sum, word) => sum + word.length, 0);
  assert.ok(frames.length > 5, 'merges are learned');
  assert.ok(count(frames.at(-1)) < count(frames[0]) / 2, 'tokens more than halve');
  // Every frame round-trips to the original text: nothing is lost.
  for (const frame of frames) {
    assert.equal(frame.words.map((word) => word.join('')).join(''), params.text);
  }
  // First merge is a most-frequent pair (count at least 2, nonincreasing).
  const counts = frames.slice(1).map((f) => f.count);
  assert.ok(counts.every((c) => c >= 2));
  for (let i = 1; i < counts.length; i += 1) assert.ok(counts[i] <= counts[i - 1]);
});
