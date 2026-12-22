import { decodeTensor } from './asset.js';

const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const normalise = (a) => {
  const length = Math.sqrt(dot(a, a));
  return a.map((value) => value / length);
};

function rows(tensor) {
  const flat = decodeTensor(tensor);
  const width = tensor.shape[1];
  return Array.from({ length: tensor.shape[0] }, (_, row) => flat.slice(row * width, (row + 1) * width));
}

export function createLexicon(asset) {
  const vectors = rows(asset.vectors).map(normalise);
  const indexOf = new Map(asset.words.map((word, index) => [word, index]));

  const nearest = (vector, excluded, count) => {
    const unit = normalise(vector);
    return vectors
      .map((candidate, index) => ({ index, word: asset.words[index], similarity: dot(candidate, unit) }))
      .filter(({ index }) => !excluded.includes(index))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, count);
  };

  return {
    words: asset.words,
    groupOf: asset.groupOf,
    layout: rows(asset.layout),
    indexOf: (word) => indexOf.get(word.trim().toLowerCase()) ?? -1,
    neighbours: (index, count) => nearest(vectors[index], [index], count),
    // "from is to `to` as `other` is to ?", plus the flat slice through the space that contains the relation.
    analogy({ from, to, other }) {
      const [a, b, c] = [from, to, other].map((word) => indexOf.get(word));
      const target = vectors[a].map((_, k) => vectors[b][k] - vectors[a][k] + vectors[c][k]);
      const ranked = nearest(target, [a, b, c], 2);
      const across = normalise(vectors[b].map((value, k) => value - vectors[a][k]));
      const offset = vectors[c].map((value, k) => value - vectors[a][k]);
      const overlap = dot(offset, across);
      const upward = normalise(offset.map((value, k) => value - overlap * across[k]));
      const flatten = (vector) => [dot(vector, across), dot(vector, upward)];
      const plane = vectors.map(flatten);
      return { a, b, c, d: ranked[0].index, ranked, plane, target: flatten(target) };
    },
  };
}
