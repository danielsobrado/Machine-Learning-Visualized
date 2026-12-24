import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  attentionExperiment, createRandom, distortionLowerBound, distortionSweep,
  dot, innerProductExperiment, kvMemory, lloydMax, mixedBits, norm,
  outlierExperiment, planTurboQuant, quantizeMse, quantizeProd,
  randomProjection, randomRotation, randomUnitVector, rotate, subVec,
} from './turboquantModel.js';

test('rotation is orthogonal and preserves norms and inner products', () => {
  const Pi = randomRotation(64, 5);
  for (const row of Pi) assert.ok(Math.abs(norm(row) - 1) < 1e-12);
  for (let i = 0; i < 64; i += 7) {
    for (let j = i + 1; j < 64; j += 11) {
      assert.ok(Math.abs(dot(Pi[i], Pi[j])) < 1e-12, `${i},${j}`);
    }
  }
  const random = createRandom(3);
  const x = randomUnitVector(64, random);
  const y = randomUnitVector(64, random);
  assert.ok(Math.abs(dot(rotate(Pi, x), rotate(Pi, y)) - dot(x, y)) < 1e-12);
});

test('Lloyd-Max codebooks match known normal quantizer constants', () => {
  // Standard-normal optimal scalar quantizers: distortion and centroids.
  assert.ok(Math.abs(lloydMax(1).distortion - 0.3634) < 0.002);
  assert.ok(Math.abs(lloydMax(2).distortion - 0.1175) < 0.002);
  assert.ok(Math.abs(lloydMax(3).distortion - 0.0345) < 0.002);
  assert.ok(Math.abs(lloydMax(4).distortion - 0.0095) < 0.001);
  assert.ok(Math.abs(Math.abs(lloydMax(1).centroids[0]) - Math.sqrt(2 / Math.PI)) < 0.002);
  assert.equal(lloydMax(0).distortion, 1);
});

test('measured distortion tracks the paper and stays within 2.72x of the bound', () => {
  const rows = distortionSweep({ d: 64, trials: 300 });
  for (const row of rows) {
    assert.ok(Math.abs(row.distortion - row.paper) < 0.012, `${row.bits} bits ${row.distortion}`);
    assert.ok(row.distortion > row.lowerBound, 'above the information floor');
    assert.ok(row.ratioToBound < 2.72, `${row.bits} bits ratio ${row.ratioToBound}`);
  }
  // Each bit divides distortion by roughly four.
  for (let i = 1; i < rows.length; i += 1) {
    const ratio = rows[i - 1].distortion / rows[i].distortion;
    assert.ok(ratio > 3 && ratio < 4.2, `bit ${rows[i].bits} ratio ${ratio}`);
  }
  // Shrinkage at 1 bit is the 2/pi factor.
  assert.ok(Math.abs(rows[0].shrinkage - 2 / Math.PI) < 0.02);
  assert.ok(rows[3].shrinkage > 0.98);
});

test('MSE quantizer is biased for inner products; prod is unbiased at same bits', () => {
  for (const bits of [2, 3]) {
    const r = innerProductExperiment({ bits, rho: 0.6, trials: 500 });
    assert.ok(r.mse.bias < -0.015, `${bits} bits mse bias ${r.mse.bias}`);
    assert.ok(Math.abs(r.prod.bias) < 0.015, `${bits} bits prod bias ${r.prod.bias}`);
    assert.ok(Math.abs(r.prod.bias) < Math.abs(r.mse.bias) / 3);
    // Unbiasedness is bought with variance.
    assert.ok(r.prod.rmse > r.mse.rmse, `${bits} bits rmse`);
  }
});

test('QJL correction is unbiased for a fixed residual over fresh projections', () => {
  const d = 32;
  const random = createRandom(9);
  const x = randomUnitVector(d, random);
  const y = randomUnitVector(d, random);
  const Pi = randomRotation(d, 42);
  let mean = 0;
  const trials = 600;
  for (let t = 0; t < trials; t += 1) {
    const S = randomProjection(d, 1000 + t);
    mean += dot(y, quantizeProd(x, Pi, S, 3).estimate) / trials;
  }
  assert.ok(Math.abs(mean - dot(y, x)) < 0.02, `mean ${mean} true ${dot(y, x)}`);
  const mse = dot(y, quantizeMse(x, Pi, 3).estimate);
  assert.ok(Number.isFinite(mse));
});

test('rotation rescues outlier vectors that break naive quantization', () => {
  const r = outlierExperiment({ bits: 3, spike: 10, trials: 200 });
  assert.ok(r.naive.distortion > 5 * r.rotated.distortion,
    `naive ${r.naive.distortion} rotated ${r.rotated.distortion}`);
  assert.ok(r.rotated.scoreRmse < r.naive.scoreRmse / 2);
  assert.ok(r.maxCoordAfter < r.maxCoordBefore);
  // Without outliers the gap mostly closes: rotation is insurance.
  const calm = outlierExperiment({ bits: 3, spike: 1, trials: 200 });
  assert.ok(calm.naive.distortion < 3 * calm.rotated.distortion);
});

test('attention score slope exposes MSE shrinkage and prod unbiasedness', () => {
  const a = attentionExperiment({ bits: 3, queries: 16 });
  assert.ok(a.mse.slope < 0.99, `mse slope ${a.mse.slope}`);
  assert.ok(Math.abs(a.prod.slope - 1) < 0.03, `prod slope ${a.prod.slope}`);
  assert.ok(a.naive.scoreRmse > a.mse.scoreRmse);
  assert.ok(a.mse.top1 >= 0.8 && a.prod.top1 >= 0.8);
});

test('KV accounting counts stored scalars; mixed precision arithmetic is exact', () => {
  const mem = kvMemory({ layers: 32, kvHeads: 8, headDim: 128, context: 65536, bits: 3.5, method: 'prod' });
  assert.equal(mem.bitsPerVector, 128 * 3.5 + 32);
  assert.ok(Math.abs(mem.effectiveBits - 3.75) < 1e-12);
  assert.ok(Math.abs(mem.ratio - 16 / 3.75) < 1e-9);
  assert.equal(mixedBits(32, 4, 128, 3), 3.25);
  assert.equal(mixedBits(64, 4, 128, 3), 3.5);
  // Overhead bites harder at small head dimension.
  const small = kvMemory({ headDim: 64, bits: 2, method: 'prod' });
  assert.ok(Math.abs(small.effectiveBits - 2.5) < 1e-12);
  assert.equal(distortionLowerBound(3), 1 / 64);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml.turboquant;
  assert.ok(entry, 'showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planTurboQuant({
    bits: params.bits, spike: params.spike,
    seed: entry.sim.seed, d: entry.sim.dimension, vectors: entry.sim.vectors,
  });
  assert.ok(plan.distortion < plan.naiveDistortion / 5,
    `rotated ${plan.distortion} naive ${plan.naiveDistortion}`);
  assert.ok(plan.distortion > plan.lowerBound);
  assert.ok(plan.shrinkage < 1 && plan.shrinkage > 0.9);
  assert.equal(plan.boundaries.length, 2 ** params.bits - 1);
  assert.equal(plan.before.length, entry.sim.vectors);
});
