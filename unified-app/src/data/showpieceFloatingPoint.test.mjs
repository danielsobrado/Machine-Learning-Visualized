import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  accumulationExample, gapRows,
} from '../animations/floating-point/floatingPointModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['floating-point'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped gaps at magnitude 1024, increment 1', () => {
  assert.equal(controls.exponent, 10);
  assert.equal(controls.incrementExponent, 0);
  assert.equal(config['floating-point'].sim.seed, 31);
  const { magnitude, increment, rows } = gapRows(
    controls.exponent, controls.incrementExponent,
  );
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(magnitude, 1024);
  assert.equal(increment, 1);
  assert.equal(byId.fp16.spacing, 1);
  assert.equal(byId.bf16.spacing, 8);
  assert.equal(byId.fp32.spacing, 2 ** -13);
  assert.equal(byId.fp16.incrementSurvives, true);
  assert.equal(byId.bf16.incrementSurvives, false);
  assert.equal(byId.bf16.incrementKept, 0);
  assert.equal(byId.fp32.incrementSurvives, true);
});

test('showpiece failure mode: bf16 accumulation never moves', () => {
  const accumulation = accumulationExample();
  assert.equal(accumulation.bf16, 1);
  assert.ok(Math.abs(accumulation.fp32 - 0.9) < 1e-5);
  assert.ok(Math.abs(accumulation.fp16 - 0.90234375) < 1e-12);
});
