import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  binomialPmf, chernoffBernoulli, cltCfError, pgfMoments, tailProb,
} from '../animations/generating-functions/generatingFunctionsModel.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['generating-functions'].controls.map((c) => [c.id, c.value]),
);
test('showpiece claim: coefficient bars at shipped settings, exact tail vs Chernoff', () => {
  assert.equal(controls.n, 20); assert.equal(controls.p, 0.3); assert.equal(controls.threshold, 10);
  assert.equal(config['generating-functions'].sim.seed, 61);
  const pmf = binomialPmf(controls.n, controls.p);
  const m = pgfMoments(pmf);
  assert.ok(Math.abs(m.mean - 6) < 1e-12);
  assert.ok(Math.abs(m.variance - 4.2) < 1e-12);
  const tail = tailProb(pmf, controls.threshold);
  assert.ok(Math.abs(tail - 0.04796189733134344) < 1e-12);
  const bound = chernoffBernoulli(20, 0.3, 0.5).bound;
  assert.ok(Math.abs(bound - 0.1749012287659808) < 1e-12);
  assert.ok(bound > tail, 'Chernoff bounds exact tail from above');
  assert.ok(Math.abs(cltCfError(20).maxError - 0.08658134728966528) < 1e-9);
});
test('showpiece failure mode: CF error falls with n, tail bound needs a > p', () => {
  assert.ok(cltCfError(400).maxError < cltCfError(20).maxError);
  assert.throws(() => chernoffBernoulli(20, 0.3, 0.2), RangeError);
});
