import { characterNgrams } from './fastTextModel.js';

// Exact accounting for the fastText audit plate. Defaults are the
// unsupervised paper/library defaults: minn=3, maxn=6, bucket=2,000,000.
// Supervised mode differs: minn=maxn=0 and wordNgrams=1 unless set.

export function ngramCount(letters, minN = 3, maxN = 6) {
  let total = 0;
  for (let n = minN; n <= maxN; n += 1) total += Math.max(0, letters + 3 - n);
  return total;
}

export function overlap(first, second) {
  const a = new Set(characterNgrams(first));
  const b = new Set(characterNgrams(second));
  const shared = [...a].filter((piece) => b.has(piece));
  return {
    shared: shared.length,
    firstTotal: a.size,
    secondTotal: b.size,
    jaccard: shared.length / (a.size + b.size - shared.length),
    sharedPieces: shared,
  };
}

export function buildFastTextAudit({
  letters = 7,
  distinctMillions = 5,
  bucketsMillions = 2,
  dim = 300,
  vocabMillions = 1,
} = {}) {
  const pieces = ngramCount(letters);
  const distinct = distinctMillions * 1e6;
  const buckets = bucketsMillions * 1e6;
  const load = distinct / buckets;
  const rows = (vocabMillions + bucketsMillions) * 1e6;
  return {
    pieces,
    // In-vocab words average pieces plus the whole-word row; OOV words
    // average pieces only. Either way one piece's weight is 1/count.
    pieceWeightInVocab: 1 / (pieces + 1),
    pieceWeightOov: 1 / pieces,
    shortWordPieces: ngramCount(3),
    shortPieceWeight: 1 / (ngramCount(3) + 1),
    hash: {
      load,
      occupiedFraction: 1 - Math.exp(-load),
      shareProbability: 1 - Math.exp(-load),
      collidingPairs: (distinct * (distinct - 1)) / (2 * buckets),
    },
    memory: {
      rows,
      floatBytes: rows * dim * 4,
      // Product quantization with sub-dimension 2: dim/2 one-byte codes
      // per row, plus a 256-centroid codebook of dim floats.
      pqBytes: rows * (dim / 2) + 256 * dim * 4,
    },
    morphology: overlap('unhappy', 'unhappiness'),
    falseFriend: overlap('carpet', 'car'),
    boundary: overlap('her', 'where'),
    // One interior letter sits in n pieces of each size n=3..6.
    typoPiecesChanged: 3 + 4 + 5 + 6,
  };
}
