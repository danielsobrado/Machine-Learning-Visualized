import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BRIGHT_LEFT_PATCH,
  BRIGHT_RIGHT_PATCH,
  POLARITY_KERNEL,
  filterResponse,
  negateKernel,
  pairedPolarityResponse,
  polarityExperiment,
  relu,
} from './convReluModel.js';

test('contrast reversal flips the signed edge response', () => {
  assert.equal(filterResponse(BRIGHT_RIGHT_PATCH, POLARITY_KERNEL), 4);
  assert.equal(filterResponse(BRIGHT_LEFT_PATCH, POLARITY_KERNEL), -4);
});

test('ReLU drops one edge polarity entirely', () => {
  assert.equal(relu(filterResponse(BRIGHT_RIGHT_PATCH, POLARITY_KERNEL)), 4);
  assert.equal(relu(filterResponse(BRIGHT_LEFT_PATCH, POLARITY_KERNEL)), 0);
});

test('paired opposite filters recover equal edge strength', () => {
  const right = pairedPolarityResponse(BRIGHT_RIGHT_PATCH, POLARITY_KERNEL);
  const left = pairedPolarityResponse(BRIGHT_LEFT_PATCH, POLARITY_KERNEL);
  assert.equal(right.combinedStrength, 4);
  assert.equal(left.combinedStrength, 4);
});

test('negating the kernel negates a zero-bias filter response', () => {
  const response = filterResponse(BRIGHT_RIGHT_PATCH, POLARITY_KERNEL);
  const opposite = filterResponse(BRIGHT_RIGHT_PATCH, negateKernel(POLARITY_KERNEL));
  assert.equal(opposite, -response);
});

test('polarity experiment identifies the single-filter blind spot', () => {
  const experiment = polarityExperiment();
  assert.equal(experiment.singleFilterDropsOnePolarity, true);
  assert.equal(experiment.pairedStrengthMatches, true);
});

test('invalid filter configurations fail explicitly', () => {
  assert.throws(() => filterResponse([[1, 2]], [[1], [2]]), RangeError);
  assert.throws(() => filterResponse([[1, Number.NaN]], [[1, 1]]), TypeError);
  assert.throws(() => relu(Number.POSITIVE_INFINITY), TypeError);
});

import { convBnRelu, deadChannelRisk, foldBatchNorm, gatingStats, pairedWithBias } from './convReluModel.js';

test('zero bias keeps exactly half the cells and half the energy', () => {
  const stats = gatingStats({ bias: 0, sigma: 1 });
  assert.ok(Math.abs(stats.activeShare - 0.5) < 1e-6);
  assert.ok(Math.abs(stats.energyKeptShare - 0.5) < 1e-6);
  assert.ok(Math.abs(stats.meanActivation - 0.398942) < 1e-6);
});

test('bias is a threshold priced in active share and energy', () => {
  const stats = gatingStats({ bias: -2, sigma: 1 });
  assert.ok(Math.abs(stats.activeShare - 0.02275) < 1e-4);
  assert.ok(stats.energyKeptShare < 0.002);
  assert.equal(stats.gradientShare, stats.activeShare);
  assert.ok(gatingStats({ bias: -3 }).activeShare < 0.002);
});

test('paired filters recover |z| only at zero bias', () => {
  assert.equal(pairedWithBias(0.5, 0), 0.5);
  assert.equal(pairedWithBias(-2, 0), 2);
  assert.equal(pairedWithBias(0.5, -1), 0);
  assert.equal(pairedWithBias(2, -1), 1);
  assert.equal(pairedWithBias(0, 1), 2);
});

test('dead channel risk is a dataset statement', () => {
  const risk = deadChannelRisk({ bias: -2, patches: 100 });
  assert.ok(Math.abs(risk.expectedActive - 2.275) < 0.01);
  assert.ok(Math.abs(risk.probNoneActive - 0.1) < 0.01);
});

test('batch norm folds into the conv exactly and makes conv bias redundant', () => {
  const bn = { mean: 1, variance: 4, gamma: 3, beta: -1 };
  const folded = foldBatchNorm({ weight: 2, bias: 0.5, ...bn });
  assert.equal(folded.weight, 3);
  assert.equal(folded.bias, -1.75);
  for (const x of [-2, 0, 0.4, 2, 5]) {
    assert.ok(Math.abs(convBnRelu(x, { weight: 2, bias: 0.5 }, bn) - Math.max(0, folded.weight * x + folded.bias)) < 1e-12);
  }
  const shifted = foldBatchNorm({ weight: 2, bias: 5.5, ...bn, mean: 6 });
  assert.equal(shifted.weight, folded.weight);
  assert.equal(shifted.bias, folded.bias);
});
