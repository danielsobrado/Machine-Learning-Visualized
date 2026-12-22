import { createRandom } from '../../terrain/terrainModel.js';

// Evenly spread points inside a word's letters, as interleaved x and y.
export function sampleWord(word, config, fontFamily, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 320;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let fontSize = 260;
  const font = () => `800 ${fontSize}px ${fontFamily}`;
  context.font = font();
  fontSize *= Math.min(1, 900 / context.measureText(word).width);
  context.font = font();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(word, 480, 165);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const ink = [];
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] > 128) ink.push((index - 3) / 4);
  }
  if (!ink.length) return null;

  const xs = ink.map((pixel) => pixel % canvas.width);
  const ys = ink.map((pixel) => Math.floor(pixel / canvas.width));
  const bounds = (values) => values.reduce(([low, high], value) => [Math.min(low, value), Math.max(high, value)], [Infinity, -Infinity]);
  const [left, right] = bounds(xs);
  const [top, bottom] = bounds(ys);
  const scale = Math.min((config.halfWidth * 2) / (right - left), (config.maxHalfHeight * 2) / (bottom - top));
  const random = createRandom(seed);
  const samples = new Float32Array(config.samples * 2);
  // Stratified picks cover the word evenly with few samples.
  for (let index = 0; index < config.samples; index += 1) {
    const pick = Math.floor(((index + random()) / config.samples) * ink.length);
    samples[index * 2] = (xs[pick] - (left + right) / 2) * scale;
    samples[index * 2 + 1] = ((top + bottom) / 2 - ys[pick]) * scale;
  }
  return samples;
}
