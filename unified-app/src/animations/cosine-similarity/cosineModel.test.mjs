import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cosineSimilarity,
  dotProduct,
  euclideanDistance,
  normalizeVector,
  rankItems,
  scaleVector,
  vectorNorm,
} from './cosineModel.js';
import { SEARCH_ITEMS, SEARCH_QUERY } from './cosineConfig.js';

test('dot product and norm match basic geometry', () => {
  assert.equal(dotProduct([1, 2], [3, 4]), 11);
  assert.equal(vectorNorm([3, 4]), 5);
});

test('cosine is one for same direction and minus one for opposite direction', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2], [2, 4]) - 1) < 1e-12);
  assert.ok(Math.abs(cosineSimilarity([1, 2], [-2, -4]) + 1) < 1e-12);
});

test('cosine is zero for orthogonal non-zero vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 4])) < 1e-12);
});

test('cosine is undefined for a zero vector rather than falsely returning zero', () => {
  assert.equal(cosineSimilarity([0, 0], [1, 0]), null);
  assert.equal(normalizeVector([0, 0]), null);
});

test('positive magnitude scaling leaves cosine unchanged', () => {
  const a = [2, -1, 4];
  const b = [1, 3, 2];
  const baseline = cosineSimilarity(a, b);
  const scaled = cosineSimilarity(scaleVector(a, 7), scaleVector(b, 0.2));
  assert.ok(Math.abs(baseline - scaled) < 1e-12);
});

test('cosine equals dot product after L2 normalization', () => {
  const a = normalizeVector([2, 1, 3]);
  const b = normalizeVector([4, -2, 1]);
  assert.ok(Math.abs(cosineSimilarity(a, b) - dotProduct(a, b)) < 1e-12);
});

test('cosine is symmetric', () => {
  assert.equal(cosineSimilarity([2, 5], [-1, 4]), cosineSimilarity([-1, 4], [2, 5]));
});

test('cosine and Euclidean distance can rank the same vectors differently', () => {
  const cosine = rankItems(SEARCH_QUERY, SEARCH_ITEMS, 'cosine');
  const euclidean = rankItems(SEARCH_QUERY, SEARCH_ITEMS, 'euclidean');
  assert.equal(cosine[0].id, 'far-same');
  assert.equal(euclidean[0].id, 'near');
});

test('dot product is magnitude sensitive even when cosine is not', () => {
  const small = [2, 0];
  const large = [20, 0];
  assert.equal(cosineSimilarity([1, 0], small), cosineSimilarity([1, 0], large));
  assert.ok(dotProduct([1, 0], large) > dotProduct([1, 0], small));
  assert.ok(euclideanDistance([1, 0], large) > euclideanDistance([1, 0], small));
});

import {
  anisotropyLab,
  centerVector,
  hubnessLab,
  normFlipLab,
  pearsonCorrelation,
  randomCosineStats,
  unitSphereDistance,
} from './cosineModel.js';

test('Pearson is cosine of centered vectors and offset-invariant', () => {
  const a = [1, 2, 3, 4];
  const b = [2, 1, 4, 3];
  assert.ok(Math.abs(pearsonCorrelation(a, b) - cosineSimilarity(centerVector(a), centerVector(b))) < 1e-12);
  assert.ok(Math.abs(pearsonCorrelation(a, b) - 0.6) < 1e-12);
  const shifted = pearsonCorrelation(a.map((v) => v + 50), b.map((v) => v + 50));
  assert.ok(Math.abs(shifted - 0.6) < 1e-12);
  // Raw cosine is not offset-invariant: the shared level inflates it toward 1.
  assert.ok(cosineSimilarity(a.map((v) => v + 50), b.map((v) => v + 50)) > 0.999);
  assert.equal(pearsonCorrelation([3, 3, 3], [1, 2, 3]), null);
});

test('unit-sphere distance satisfies ||u-v|| = sqrt(2-2cos) and matches normalized Euclidean', () => {
  const a = [3, 1, 4];
  const b = [-2, 5, 1];
  const expected = Math.sqrt(2 - 2 * cosineSimilarity(a, b));
  assert.ok(Math.abs(unitSphereDistance(a, b) - expected) < 1e-12);
  assert.ok(Math.abs(unitSphereDistance(a, b) - euclideanDistance(normalizeVector(a), normalizeVector(b))) < 1e-12);
  assert.equal(unitSphereDistance([0, 0, 0], b), null);
});

test('random cosines concentrate with sd 1/sqrt(d)', () => {
  const low = randomCosineStats({ dimension: 8 });
  const high = randomCosineStats({ dimension: 768 });
  assert.ok(Math.abs(low.sd - 1 / Math.sqrt(8)) < 0.03);
  assert.ok(Math.abs(high.sd - 1 / Math.sqrt(768)) < 0.005);
  assert.ok(Math.abs(high.mean) < 0.01);
  assert.ok(low.fractionAbove03 > 0.3);
  assert.equal(high.fractionAbove03, 0);
  assert.ok(high.zOf08 > 20);
  assert.throws(() => randomCosineStats({ dimension: 0 }), RangeError);
});

test('anisotropy inflates scores and compresses the gap; centering restores it', () => {
  const clean = anisotropyLab({ alpha: 0 });
  const shifted = anisotropyLab({ alpha: 8 });
  assert.ok(Math.abs(clean.rawDistractorCos) < 0.02);
  assert.ok(shifted.rawDistractorCos > 0.98);
  assert.ok(shifted.rawGap < clean.rawGap / 20);
  assert.ok(Math.abs(shifted.centeredGap - clean.centeredGap) < 0.05);
  // Ranking survives in this toy even as calibration collapses.
  assert.ok(shifted.rawTop1 > 0.95);
  assert.throws(() => anisotropyLab({ alpha: -1 }), RangeError);
});

test('hubness grows with the common component', () => {
  const clean = hubnessLab({ alpha: 0 });
  const shifted = hubnessLab({ alpha: 2 });
  assert.equal(clean.meanOccurrences, 10);
  assert.ok(shifted.maxOccurrences > clean.maxOccurrences);
  assert.ok(shifted.top5Share > clean.top5Share);
});

test('dot ranking flips at the exact norm threshold, cosine does not', () => {
  const below = normFlipLab({ normB: 1.2 });
  const above = normFlipLab({ normB: 1.3 });
  assert.ok(Math.abs(below.flipNorm - 0.98 / 0.8) < 1e-12);
  assert.equal(below.dotWinner, 'A');
  assert.equal(above.dotWinner, 'B');
  assert.equal(above.cosineWinner, 'A');
  assert.throws(() => normFlipLab({ cosA: 0 }), RangeError);
});
