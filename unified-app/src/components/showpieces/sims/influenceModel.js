import { createRandom } from '../../terrain/terrainModel.js';
import { linear, softmax } from './tinyTransformer.js';

const SIDE = 16;
const PATCH = 4;
const CHANNELS = 4;
const WIDTH = 16;

function gaussians(count, spread, random) {
  return Float64Array.from({ length: count }, () => (
    spread * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  ));
}

function convolve({ side, values }, kernel) {
  const out = new Float64Array(values.length);
  for (let row = 0; row < side; row += 1) {
    for (let column = 0; column < side; column += 1) {
      for (let to = 0; to < CHANNELS; to += 1) {
        let sum = 0;
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const [r, c] = [row + dr, column + dc];
            if (r < 0 || c < 0 || r >= side || c >= side) continue;
            for (let from = 0; from < CHANNELS; from += 1) {
              sum += values[(r * side + c) * CHANNELS + from] * kernel[(((dr + 1) * 3 + dc + 1) * CHANNELS + from) * CHANNELS + to];
            }
          }
        }
        out[(row * side + column) * CHANNELS + to] = Math.tanh(sum);
      }
    }
  }
  return { side, values: out };
}

function shrink({ side, values }) {
  const half = side / 2;
  const out = new Float64Array(half * half * CHANNELS);
  values.forEach((value, index) => {
    const cell = Math.floor(index / CHANNELS);
    const [row, column] = [Math.floor(cell / side), cell % side];
    out[(Math.floor(row / 2) * half + Math.floor(column / 2)) * CHANNELS + (index % CHANNELS)] += value / 4;
  });
  return { side: half, values: out };
}

function enlarge({ side, values }, skip) {
  return {
    side: side * 2,
    values: skip.values.map((value, index) => {
      const cell = Math.floor(index / CHANNELS);
      const [row, column] = [Math.floor(cell / (side * 2)), cell % (side * 2)];
      return value + values[(Math.floor(row / 2) * side + Math.floor(column / 2)) * CHANNELS + (index % CHANNELS)];
    }),
  };
}

/*
 * Runs an untrained U-Net and an untrained DiT twice, with one pixel nudged the second time,
 * and reports how much every position changed after each stage.
 */
export function createInfluence(seed) {
  const random = createRandom(seed);
  const picture = gaussians(SIDE * SIDE, 1, random);
  const kernels = Array.from({ length: 7 }, () => gaussians(9 * CHANNELS * CHANNELS, 0.2, random));
  const lift = gaussians(CHANNELS, 1, random);
  const embed = gaussians(WIDTH * PATCH * PATCH, 0.3, random);
  const blocks = Array.from({ length: 3 }, () => ({
    query: gaussians(WIDTH * WIDTH, 0.3, random),
    key: gaussians(WIDTH * WIDTH, 0.3, random),
    value: gaussians(WIDTH * WIDTH, 0.3, random),
    mix: gaussians(WIDTH * WIDTH, 0.3, random),
  }));

  const unet = (pixels) => {
    const input = { side: SIDE, values: Float64Array.from({ length: pixels.length * CHANNELS }, (_, i) => pixels[Math.floor(i / CHANNELS)] * lift[i % CHANNELS]) };
    const first = convolve(input, kernels[0]);
    const wide = convolve(first, kernels[1]);
    const middle = convolve(shrink(wide), kernels[2]);
    const deepest = convolve(shrink(middle), kernels[3]);
    const rising = convolve(enlarge(deepest, middle), kernels[4]);
    const last = convolve(enlarge(rising, wide), kernels[5]);
    return [input, first, wide, middle, deepest, rising, last].map(({ side, values }) => ({ side, values, depth: CHANNELS }));
  };
  const dit = (pixels) => {
    const grid = SIDE / PATCH;
    let tokens = Array.from({ length: grid * grid }, (_, token) => linear(
      Float64Array.from({ length: PATCH * PATCH }, (__, k) => (
        pixels[(Math.floor(token / grid) * PATCH + Math.floor(k / PATCH)) * SIDE + (token % grid) * PATCH + (k % PATCH)]
      )),
      embed,
    ));
    const pack = () => ({ side: grid, depth: WIDTH, values: Float64Array.from(tokens.flatMap((token) => [...token])) });
    const stages = [{ side: SIDE, depth: 1, values: pixels }, pack()];
    blocks.forEach(({ query, key, value, mix }) => {
      const [queries, keys, values] = [query, key, value].map((weights) => tokens.map((token) => linear(token, weights)));
      tokens = tokens.map((token, target) => {
        const weights = softmax(keys.map((candidate) => candidate.reduce((sum, item, k) => sum + item * queries[target][k], 0) / Math.sqrt(WIDTH)));
        const gathered = token.map((item, k) => item + weights.reduce((sum, weight, source) => sum + weight * values[source][k], 0));
        const mixed = linear(gathered, mix);
        return gathered.map((item, k) => item + Math.tanh(mixed[k]));
      });
      stages.push(pack());
    });
    return stages;
  };

  return {
    side: SIDE,
    measure(row, column) {
      const nudged = picture.slice();
      nudged[row * SIDE + column] += 1;
      return [unet, dit].map((network) => {
        const after = network(nudged);
        return network(picture).map(({ side, values, depth }, stage) => {
          const change = Array.from({ length: side * side }, (_, cell) => {
            let sum = 0;
            for (let k = 0; k < depth; k += 1) sum += Math.abs(after[stage].values[cell * depth + k] - values[cell * depth + k]);
            return sum;
          });
          const top = Math.max(...change);
          return { side, change: change.map((value) => value / top), reach: change.filter((value) => value > 0).length / change.length };
        });
      });
    },
  };
}
