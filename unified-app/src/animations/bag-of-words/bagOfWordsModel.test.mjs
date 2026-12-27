import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ORDER_COLLISION_SENTENCES,
  buildVocabulary,
  countVector,
  orderCollisionExperiment,
  toNgrams,
  tokenizeText,
  vectorsEqual,
} from './bagOfWordsModel.js';

test('tokenization normalizes case and punctuation', () => {
  assert.deepEqual(tokenizeText("Dog, BITES man's shoe."), ['dog', 'bites', "man's", 'shoe']);
});

test('unigram Bag of Words collides for reordered sentences', () => {
  const result = orderCollisionExperiment();
  assert.equal(result.unigramCollision, true);
  assert.deepEqual(result.firstUnigram, result.secondUnigram);
});

test('bigrams separate the reordered meaning', () => {
  const result = orderCollisionExperiment();
  assert.equal(result.bigramCollision, false);
  assert.notDeepEqual(result.firstBigram, result.secondBigram);
});

test('vocabulary is deterministic and sorted', () => {
  const vocab = buildVocabulary([
    ORDER_COLLISION_SENTENCES.first,
    ORDER_COLLISION_SENTENCES.second,
  ]);
  assert.deepEqual(vocab, ['bites', 'dog', 'man']);
});

test('count vectors preserve multiplicity but not order', () => {
  const vocabulary = ['dog', 'man'];
  assert.deepEqual(countVector('dog dog man', vocabulary), [2, 1]);
  assert.equal(vectorsEqual(
    countVector('dog man dog', vocabulary),
    countVector('dog dog man', vocabulary),
  ), true);
});

test('n-gram construction uses contiguous order', () => {
  assert.deepEqual(toNgrams(['dog', 'bites', 'man'], 2), ['dog bites', 'bites man']);
});

test('invalid Bag of Words inputs fail explicitly', () => {
  assert.throws(() => tokenizeText(null), TypeError);
  assert.throws(() => toNgrams(['a'], 0), RangeError);
  assert.throws(() => buildVocabulary([1, 2]), TypeError);
});

import {
  hashingCollisions,
  lengthEffects,
  negationCollision,
  ngramSparsity,
  vocabularyLeakage,
} from './bagOfWordsModel.js';

test('negation collides unigram, separates bigram, dies as stop word', () => {
  const result = negationCollision();
  assert.equal(result.unigramCosine, 1);
  assert.equal(result.bigramCosine, 0);
  assert.equal(result.strippedNegation, 'good');
  assert.equal(result.strippedCollision, true);
});

test('duplication is cosine-identical but euclidean-distant; sublinear saturates', () => {
  const result = lengthEffects(100);
  assert.ok(Math.abs(result.cosine - 1) < 1e-12);
  assert.ok(Math.abs(result.euclidean - result.baseNorm) < 1e-12);
  assert.equal(result.rawRatio, 100);
  assert.ok(Math.abs(result.sublinearRatio - 5.605) < 0.001);
});

test('n-gram sparsity grows with n on the seeded corpus', () => {
  const result = ngramSparsity(7);
  assert.ok(result.bigram.distinct > 4 * result.unigram.distinct);
  assert.ok(result.bigram.singletonShare > 0.85);
  assert.ok(result.unigram.heldOutUnseenShare < 0.1);
  assert.ok(result.bigram.heldOutUnseenShare > 0.6);
  assert.ok(result.trigram.heldOutUnseenShare > 0.9);
});

test('hashing collisions follow birthday arithmetic', () => {
  const result = hashingCollisions(50000, 262144);
  assert.ok(Math.abs(result.collidingTerms - 4479) < 5);
  assert.ok(Math.abs(result.shareProbability - 0.174) < 0.005);
  const smaller = hashingCollisions(50000, 16384);
  assert.ok(smaller.collidingShare > 0.6);
  assert.throws(() => hashingCollisions(0, 10), RangeError);
});

test('vocabulary leakage reports zero OOV and moves idf', () => {
  const result = vocabularyLeakage();
  assert.ok(result.honestOovShare > 0.04);
  assert.equal(result.leakyOovShare, 0);
  assert.ok(Math.abs(result.honestIdf - Math.log(100)) < 1e-12);
  assert.ok(result.leakyIdf < result.honestIdf - 1.5);
});
