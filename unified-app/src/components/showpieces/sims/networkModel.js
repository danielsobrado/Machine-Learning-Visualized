import { createRandom } from '../../terrain/terrainModel.js';

const INPUTS = 2;
const ADAM = { beta1: 0.9, beta2: 0.999, epsilon: 1e-8 };
const sigmoid = (value) => 1 / (1 + Math.exp(-value));

const DATASETS = {
  spiral(t, label) {
    const angle = t * 3.1 * Math.PI + (label ? Math.PI : 0);
    const radius = 0.08 + 0.9 * t;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  },
  rings(t, label, random) {
    const radius = label ? 0.34 * Math.sqrt(random()) : 0.66 + 0.26 * random();
    return [radius * Math.cos(t * Math.PI * 2), radius * Math.sin(t * Math.PI * 2)];
  },
  checker(t, label, random) {
    const cell = Math.floor(random() * 8);
    const row = Math.floor(cell / 2);
    const column = (cell % 2) * 2 + ((row + label) % 2);
    const place = (index) => -0.96 + 0.48 * (index + 0.1 + 0.8 * random());
    return [place(column), place(row)];
  },
};

export function createDataset(kind, count, noise, seed) {
  const random = createRandom(seed);
  return Array.from({ length: count }, (_, index) => {
    const label = index % 2;
    const [x, y] = DATASETS[kind](index / count, label, random);
    return { x: x + (random() - 0.5) * 2 * noise, y: y + (random() - 0.5) * 2 * noise, label };
  });
}

export function createNetwork(hidden, seed) {
  const random = createRandom(seed);
  const spread = (count, scale) => Float64Array.from({ length: count }, () => (random() * 2 - 1) * scale);
  return {
    hidden,
    w1: spread(hidden * INPUTS, 2.2),
    b1: spread(hidden, 0.8),
    w2: spread(hidden * hidden, 1.1),
    b2: spread(hidden, 0.4),
    w3: spread(hidden, 0.8),
    b3: new Float64Array(1),
  };
}

export const PARAMETER_KEYS = ['w1', 'b1', 'w2', 'b2', 'w3', 'b3'];

function forward(net, x, y, first, second) {
  const { hidden } = net;
  let output = net.b3[0];
  for (let i = 0; i < hidden; i += 1) {
    first[i] = Math.tanh(net.w1[i * 2] * x + net.w1[i * 2 + 1] * y + net.b1[i]);
  }
  for (let j = 0; j < hidden; j += 1) {
    let sum = net.b2[j];
    for (let i = 0; i < hidden; i += 1) sum += net.w2[j * hidden + i] * first[i];
    second[j] = Math.tanh(sum);
    output += net.w3[j] * second[j];
  }
  return sigmoid(output);
}

export function lossAndGradient(net, data) {
  const { hidden } = net;
  const gradient = Object.fromEntries(PARAMETER_KEYS.map((key) => [key, new Float64Array(net[key].length)]));
  const first = new Float64Array(hidden);
  const second = new Float64Array(hidden);
  const delta1 = new Float64Array(hidden);
  let loss = 0;
  let correct = 0;

  data.forEach(({ x, y, label }) => {
    const probability = forward(net, x, y, first, second);
    const bounded = Math.min(1 - 1e-9, Math.max(1e-9, probability));
    loss -= label ? Math.log(bounded) : Math.log(1 - bounded);
    correct += (probability > 0.5) === Boolean(label) ? 1 : 0;
    const delta = (probability - label) / data.length;
    delta1.fill(0);
    gradient.b3[0] += delta;
    for (let j = 0; j < hidden; j += 1) {
      gradient.w3[j] += delta * second[j];
      const delta2 = delta * net.w3[j] * (1 - second[j] ** 2);
      gradient.b2[j] += delta2;
      for (let i = 0; i < hidden; i += 1) {
        gradient.w2[j * hidden + i] += delta2 * first[i];
        delta1[i] += delta2 * net.w2[j * hidden + i];
      }
    }
    for (let i = 0; i < hidden; i += 1) {
      const local = delta1[i] * (1 - first[i] ** 2);
      gradient.b1[i] += local;
      gradient.w1[i * 2] += local * x;
      gradient.w1[i * 2 + 1] += local * y;
    }
  });
  return { loss: loss / data.length, accuracy: correct / data.length, gradient };
}

export function createTrainer(net, data, rate) {
  const moments = Object.fromEntries(PARAMETER_KEYS.map((key) => [key, {
    mean: new Float64Array(net[key].length),
    variance: new Float64Array(net[key].length),
  }]));
  let step = 0;
  return () => {
    step += 1;
    const result = lossAndGradient(net, data);
    const correction = (rate * Math.sqrt(1 - ADAM.beta2 ** step)) / (1 - ADAM.beta1 ** step);
    PARAMETER_KEYS.forEach((key) => {
      const { mean, variance } = moments[key];
      const slope = result.gradient[key];
      for (let index = 0; index < slope.length; index += 1) {
        mean[index] = ADAM.beta1 * mean[index] + (1 - ADAM.beta1) * slope[index];
        variance[index] = ADAM.beta2 * variance[index] + (1 - ADAM.beta2) * slope[index] ** 2;
        net[key][index] -= (correction * mean[index]) / (Math.sqrt(variance[index]) + ADAM.epsilon);
      }
    });
    return result;
  };
}
