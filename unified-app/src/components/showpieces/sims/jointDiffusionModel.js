import { createRandom } from '../../terrain/terrainModel.js';
import { decodeTensor } from './asset.js';
import { linear, softmax } from './tinyTransformer.js';

const LONGEST_WAVE = 1000;
const TIME_SCALE = 100;
const silu = (x) => x.map((value) => value / (1 + Math.exp(-value)));
const gelu = (value) => 0.5 * value * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (value + 0.044715 * value ** 3)));

function normalise(x) {
  const mean = x.reduce((sum, value) => sum + value, 0) / x.length;
  const variance = x.reduce((sum, value) => sum + (value - mean) ** 2, 0) / x.length;
  return x.map((value) => (value - mean) / Math.sqrt(variance + 1e-5));
}

/*
 * Runs the miniature SD3-style model from scripts/showpiece-data/train_diffusion_transformer.py.
 * Token order is the word's letters followed by the picture's patches.
 */
export function createJointDiffusion(asset) {
  const { letters, side, patch, width, heads, layers, words } = asset;
  const weights = Object.fromEntries(Object.entries(asset.weights).map(([name, tensor]) => [name, decodeTensor(tensor)]));
  const grid = side / patch;
  const patches = grid * grid;
  const headWidth = width / heads;
  const layer = (name, x) => linear(x, weights[`${name}.weight`], weights[`${name}.bias`]);
  const tokensOf = (word) => Array.from({ length: letters }, (_, index) => (word[index] ? word.charCodeAt(index) - 96 : 0));

  const forward = (picture, moment, word) => {
    const text = tokensOf(word).map((token, position) => Float32Array.from({ length: width }, (_, k) => (
      weights['letter.weight'][token * width + k] + weights.letter_position[position * width + k]
    )));
    const image = picture.map((pixels, position) => (
      layer('patch', pixels).map((value, k) => value + weights.patch_position[position * width + k])
    ));
    const half = width / 2;
    const waves = Float32Array.from({ length: width }, (_, k) => {
      const angle = Math.exp((-Math.log(LONGEST_WAVE) * (k % half)) / half) * moment * TIME_SCALE;
      return k < half ? Math.cos(angle) : Math.sin(angle);
    });
    const pooled = layer('pooled', Float32Array.from({ length: width }, (_, k) => text.reduce((sum, state) => sum + state[k], 0) / letters));
    const condition = silu(layer('time2', silu(layer('time1', waves))).map((value, k) => value + pooled[k]));

    let states = [...text, ...image];
    const trace = { attention: [], modulation: [], states: [states] };
    for (let block = 0; block < layers; block += 1) {
      const streamOf = (token) => `blocks.${block}.${token < letters ? 'text' : 'image'}`;
      const settings = Object.fromEntries(['text', 'image'].map((stream) => {
        const all = layer(`blocks.${block}.${stream}.modulation`, condition);
        return [stream, Array.from({ length: 6 }, (_, part) => all.subarray(part * width, (part + 1) * width))];
      }));
      const settingOf = (token) => settings[token < letters ? 'text' : 'image'];
      const projected = states.map((state, token) => {
        const [shift, scale] = settingOf(token);
        return layer(`${streamOf(token)}.qkv`, normalise(state).map((value, k) => value * (1 + scale[k]) + shift[k]));
      });
      const attention = Array.from({ length: heads }, () => []);
      states = states.map((state, token) => {
        const [, , gate1, shift2, scale2, gate2] = settingOf(token);
        const mixed = new Float32Array(width);
        for (let head = 0; head < heads; head += 1) {
          const offset = head * headWidth;
          const row = softmax(projected.map((other) => {
            let score = 0;
            for (let k = offset; k < offset + headWidth; k += 1) score += projected[token][k] * other[width + k];
            return score / Math.sqrt(headWidth);
          }));
          attention[head].push(row);
          row.forEach((weight, source) => {
            for (let k = offset; k < offset + headWidth; k += 1) mixed[k] += weight * projected[source][2 * width + k];
          });
        }
        const gathered = layer(`${streamOf(token)}.out`, mixed);
        const middle = state.map((value, k) => value + gate1[k] * gathered[k]);
        const raised = layer(`${streamOf(token)}.up`, normalise(middle).map((value, k) => value * (1 + scale2[k]) + shift2[k])).map(gelu);
        const lowered = layer(`${streamOf(token)}.down`, raised);
        return middle.map((value, k) => value + gate2[k] * lowered[k]);
      });
      trace.attention.push(attention);
      trace.modulation.push(settings.image.map((part) => part.reduce((sum, value) => sum + Math.abs(value), 0) / width));
      trace.states.push(states);
    }
    const final = layer('final_modulation', condition);
    const velocity = states.slice(letters).map((state) => (
      layer('final', normalise(state).map((value, k) => value * (1 + final[width + k]) + final[k]))
    ));
    return { velocity, ...trace };
  };

  return {
    words, letters, side, patch, grid, patches, width, heads, layers, forward,
    pixelIndex: (position, k) => (
      (Math.floor(position / grid) * patch + Math.floor(k / patch)) * side + (position % grid) * patch + (k % patch)
    ),
    // Denoises lazily: frame(step) runs the model only as far as needed.
    startRun({ word, guidance, steps, seed }) {
      const random = createRandom(seed);
      const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
      let picture = Array.from({ length: patches }, () => Float32Array.from({ length: patch * patch }, gaussian));
      const frames = [];
      const advance = () => {
        const moment = Math.max(0, 1 - frames.length / steps);
        const prompted = forward(picture, moment, word);
        const plain = guidance === 1 ? prompted : forward(picture, moment, '');
        const velocity = prompted.velocity.map((row, index) => (
          row.map((value, k) => plain.velocity[index][k] + guidance * (value - plain.velocity[index][k]))
        ));
        frames.push({
          moment, picture, attention: prompted.attention, modulation: prompted.modulation, states: prompted.states,
          clean: picture.map((row, index) => row.map((value, k) => value - moment * velocity[index][k])),
        });
        if (moment > 0) picture = picture.map((row, index) => row.map((value, k) => value - velocity[index][k] / steps));
      };
      return {
        steps,
        frame(step) {
          while (frames.length <= Math.min(steps, step)) advance();
          return frames[Math.min(steps, step)];
        },
      };
    },
  };
}
