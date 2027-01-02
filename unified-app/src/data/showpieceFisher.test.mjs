import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { fisherFacts, uniformFacts } from '../animations/fisher-information/fisherModel.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['fisher-information'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: curvature, CRLB and KL ratio at shipped settings', () => {
  assert.equal(controls.p, 0.3);
  assert.equal(controls.n, 100);
  assert.equal(controls.delta, 0.05);
  assert.equal(config['fisher-information'].sim.seed, 43);
  const facts = fisherFacts({ p: controls.p, n: controls.n, delta: controls.delta });
  assert.ok(Math.abs(facts.bernoulli.infoPerObs - 100 / 21) < 1e-12);
  assert.ok(Math.abs(facts.bernoulli.crlbVariance - 0.0021) < 1e-12);
  assert.ok(Math.abs(facts.bernoulli.mleVariance - facts.bernoulli.crlbVariance) < 1e-15);
  assert.ok(Math.abs(facts.kl.exact - 0.005630376559427816) < 1e-15);
  assert.ok(facts.kl.exact < facts.kl.approx, 'quadratic overshoots at delta 0.05');
  assert.ok(Math.abs(facts.kl.exact - facts.kl.reverse) > 1e-4, 'KL asymmetric');
});

test('showpiece failure mode: uniform beats naive bound by n + 2', () => {
  const u = uniformFacts(2, 10);
  assert.ok(Math.abs(u.naiveCrlb - 0.4) < 1e-12);
  assert.ok(Math.abs(u.unbiasedVariance - 4 / 120) < 1e-12);
  assert.ok(Math.abs(u.beatFactor - 12) < 1e-12);
});
