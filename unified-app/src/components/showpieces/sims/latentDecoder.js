import { decodeTensor } from './asset.js';
import { linear } from './tinyTransformer.js';

export function createLatentDecoder(asset) {
  const layers = asset.decoder.map(({ weight, bias }) => ({ weight: decodeTensor(weight), bias: decodeTensor(bias) }));
  return (point) => layers.reduce((state, { weight, bias }, index) => {
    const out = linear(state, weight, bias);
    return index < layers.length - 1 ? out.map(Math.tanh) : out.map((value) => 1 / (1 + Math.exp(-value)));
  }, Float32Array.from(point));
}

// The most common label among the closest encoded pictures.
export function neighbourLabel([x, y], means, labels, neighbours) {
  const nearest = labels
    .map((label, index) => ({ label, distance: (means[index * 2] - x) ** 2 + (means[index * 2 + 1] - y) ** 2 }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, neighbours);
  const votes = new Map();
  nearest.forEach(({ label }) => votes.set(label, (votes.get(label) ?? 0) + 1));
  return [...votes].reduce((best, vote) => (vote[1] > best[1] ? vote : best))[0];
}
