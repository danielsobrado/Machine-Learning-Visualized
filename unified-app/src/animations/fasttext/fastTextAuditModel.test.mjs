import assert from 'node:assert/strict';
import test from 'node:test';

import { buildFastTextAudit, ngramCount, overlap } from './fastTextAuditModel.js';

test('piece counts at minn=3, maxn=6 with boundary marks', () => {
  assert.equal(ngramCount(3), 6); // cat: 3+2+1+0
  assert.equal(ngramCount(7), 22); // unhappy: 7+6+5+4
  assert.equal(ngramCount(20), 74);
  assert.equal(ngramCount(1), 1); // <a> only
});

test('averaging dilutes each piece as words lengthen', () => {
  const short = buildFastTextAudit({ letters: 3 });
  const long = buildFastTextAudit({ letters: 20 });
  assert.ok(Math.abs(short.pieceWeightInVocab - 1 / 7) < 1e-12);
  assert.ok(Math.abs(long.pieceWeightInVocab - 1 / 75) < 1e-12);
  assert.ok(long.pieceWeightOov > long.pieceWeightInVocab);
});

test('hash load at 10M pieces into the default 2M buckets', () => {
  const a = buildFastTextAudit({ distinctMillions: 10, bucketsMillions: 2 });
  assert.equal(a.hash.load, 5);
  assert.ok(Math.abs(a.hash.occupiedFraction - (1 - Math.exp(-5))) < 1e-12);
  assert.ok(a.hash.shareProbability > 0.99);
  assert.ok(Math.abs(a.hash.collidingPairs - 2.5e7) / 2.5e7 < 0.001);
});

test('table memory and product-quantization saving', () => {
  const a = buildFastTextAudit({ bucketsMillions: 2, dim: 300, vocabMillions: 1 });
  assert.equal(a.memory.floatBytes, 3.6e9);
  assert.ok(a.memory.pqBytes < a.memory.floatBytes / 7.9);
  assert.ok(a.memory.pqBytes > a.memory.floatBytes / 8.1);
});

test('morphology sharing and false friends are the same mechanism', () => {
  const morph = overlap('unhappy', 'unhappiness');
  assert.equal(morph.shared, 14);
  assert.equal(morph.firstTotal, 22);
  const friend = overlap('carpet', 'car');
  assert.equal(friend.shared, 3);
  assert.ok(friend.sharedPieces.includes('<car'));
});

test('boundary marks separate standalone her from her inside where', () => {
  const b = overlap('her', 'where');
  assert.equal(b.shared, 1);
  assert.deepEqual(b.sharedPieces, ['her']);
});

test('one interior typo changes 18 pieces', () => {
  assert.equal(buildFastTextAudit().typoPiecesChanged, 18);
});
