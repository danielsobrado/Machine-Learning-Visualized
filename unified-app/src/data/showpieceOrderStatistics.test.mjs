import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  minMaxCoverage, seededSortedSample, spacingMean, uniformOrderMean,
  uniformOrderVariance,
} from '../animations/order-statistics/orderStatisticsModel.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['order-statistics'].controls.map((c) => [c.id, c.value]),
);
test('showpiece claim: seeded sorted sample at shipped settings, exact Beta and spacings', () => {
  assert.equal(controls.n, 9); assert.equal(controls.k, 5);
  assert.equal(config['order-statistics'].sim.seed, 67);
  assert.ok(Math.abs(uniformOrderMean(controls.n, controls.k) - 0.5) < 1e-12);
  assert.ok(Math.abs(Math.sqrt(uniformOrderVariance(9, 5)) - 0.1507556722888818) < 1e-12);
  const sample = seededSortedSample(controls.n, 67);
  assert.ok(Math.abs(sample.sorted[4] - 0.5158457667566836) < 1e-12);
  assert.ok(Math.abs(sample.largestSpacing - 0.32041669520549476) < 1e-12);
  assert.ok(sample.largestSpacing > 3 * spacingMean(9),
    'largest gap dwarfs the exact mean gap in the shipped sample');
  assert.ok(Math.abs(spacingMean(9) - 0.1) < 1e-12);
  assert.ok(Math.abs(minMaxCoverage(9) - 0.8) < 1e-12);
});
test('showpiece failure mode: spacings sum to 1 and coverage needs n >= 2', () => {
  const sample = seededSortedSample(9, 67);
  assert.ok(Math.abs(sample.spacings.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.throws(() => minMaxCoverage(1), RangeError);
  assert.throws(() => uniformOrderMean(9, 10), RangeError);
});
