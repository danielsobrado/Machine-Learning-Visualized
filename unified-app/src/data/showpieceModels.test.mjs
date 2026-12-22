import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  PARAMETER_KEYS,
  createDataset,
  createNetwork,
  createTrainer,
  lossAndGradient,
} from '../components/showpieces/sims/networkModel.js';
import { denoise, deterministicStep, samplerAlphas } from '../components/showpieces/sims/diffusionModel.js';
import { alphaBars } from '../animations/diffusion-basics/diffusionBasicsModel.js';
import { SHOWPIECE_SIMS } from '../components/showpieces/registry.js';
import { allAnimations } from './animations.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));

test('every registered showpiece has configuration and an active lesson', () => {
  const lessons = new Set(allAnimations.map(({ id }) => id));
  Object.keys(SHOWPIECE_SIMS).forEach((id) => {
    assert.ok(lessons.has(id), `${id} is not a lesson`);
    assert.ok(config[id]?.title && config[id].caption && config[id].sim, `${id} is not configured`);
  });
});

test('network backpropagation matches finite differences', () => {
  const data = createDataset('spiral', 24, 0.03, 1);
  const net = createNetwork(4, 2);
  const { gradient } = lossAndGradient(net, data);
  const h = 1e-5;
  PARAMETER_KEYS.forEach((key) => {
    const index = net[key].length - 1;
    const original = net[key][index];
    net[key][index] = original + h;
    const above = lossAndGradient(net, data).loss;
    net[key][index] = original - h;
    const below = lossAndGradient(net, data).loss;
    net[key][index] = original;
    assert.ok(Math.abs(gradient[key][index] - (above - below) / (2 * h)) < 1e-7, key);
  });
});

test('the live network learns every dataset within its step budget', () => {
  const { hidden, points, noise, rate, maxSteps } = config['neural-network'].sim;
  const { options } = config['neural-network'].controls.find(({ id }) => id === 'dataset');
  options.forEach(({ id }) => {
    const train = createTrainer(createNetwork(hidden, 5), createDataset(id, points, noise, 3), rate);
    let result;
    for (let step = 0; step < maxSteps; step += 1) result = train();
    assert.ok(result.accuracy > 0.95, `${id}: ${result.accuracy}`);
  });
});

test('the exact denoiser returns the data mean for pure noise and recovers samples when clean', () => {
  const samples = [[-1, 0], [1, 0], [0, 1.5]];
  const [x, y] = denoise([0.4, -0.2], 1e-9, samples, 0.03);
  assert.ok(Math.abs(x) < 1e-3 && Math.abs(y - 0.5) < 1e-3);

  const { bandwidth, steps } = config['diffusion-basics'].sim;
  const alphas = samplerAlphas(alphaBars('cosine'), steps);
  let point = [0.9, -0.7];
  for (let step = 0; step < steps; step += 1) {
    point = deterministicStep(point, alphas[step], alphas[step + 1], samples, bandwidth);
  }
  const nearest = Math.min(...samples.map(([sx, sy]) => Math.hypot(point[0] - sx, point[1] - sy)));
  assert.ok(nearest < bandwidth * 4, `landed ${nearest} from the data`);
});
