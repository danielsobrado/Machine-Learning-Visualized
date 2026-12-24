import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  PATTERNS, arithmeticIntensity, blockImportance, buildToy, compress,
  paperReads, planBlocks, runNsa, scatteredReads, selectBlocks, softmax,
} from './nsaModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('dense weights and derived block importance are distributions', () => {
  for (const pattern of PATTERNS) {
    const run = runNsa(buildToy({ pattern }));
    close(run.dense.weights.reduce((s, v) => s + v, 0), 1, 1e-12);
    close(run.importance.reduce((s, v) => s + v, 0), 1, 1e-12);
    close(run.cmp.weights.reduce((s, v) => s + v, 0), 1, 1e-12);
  }
  close(softmax([1000, 1000]).reduce((s, v) => s + v, 0), 1, 1e-12);
});

test('compression blocks overlap by stride and cover the prefix', () => {
  const toy = buildToy({});
  const blocks = compress(toy.keys, toy.values, 32, 16);
  assert.equal(blocks[0].start, 0);
  assert.equal(blocks[1].start, 16);
  assert.equal(blocks[blocks.length - 1].end, toy.n);
  // Importance mapping conserves the compression score mass.
  const weights = blocks.map(() => 1 / blocks.length);
  close(blockImportance(blocks, weights, toy.n, 64).reduce((s, v) => s + v, 0), 1, 1e-12);
});

test('selection keeps initial and local blocks inside the budget', () => {
  assert.deepEqual(selectBlocks([0.1, 0.5, 0.3, 0.1], 2), [0, 3]);
  assert.deepEqual(selectBlocks([0.1, 0.5, 0.3, 0.1], 3), [0, 1, 3]);
  assert.deepEqual(selectBlocks([0.1, 0.5], 8), [0, 1]);
  assert.deepEqual(selectBlocks([0.1, 0.5], 0), []);
});

test('needle is found by derived importance at default settings, most seeds', () => {
  const run = runNsa(buildToy({ pattern: 'needle' }));
  assert.equal(run.recall.needleSelected, true);
  assert.ok(run.recall.selectedMass > 0.55, `recall ${run.recall.selectedMass}`);
  let hits = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    if (runNsa(buildToy({ pattern: 'needle', seed })).recall.needleSelected) hits += 1;
  }
  assert.ok(hits >= 16, `needle found in ${hits}/20 seeds`);
  // A bigger compression block dilutes the needle summary further.
  let hits128 = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    if (runNsa(buildToy({ pattern: 'needle', seed }), { cmpLen: 128, cmpStride: 64 })
      .recall.needleSelected) hits128 += 1;
  }
  assert.ok(hits128 < hits, `${hits128} vs ${hits}`);
});

test('diffuse recall tracks the budget share; local is covered by window', () => {
  const diffuse = runNsa(buildToy({ pattern: 'diffuse' }), { topK: 4 });
  assert.ok(Math.abs(diffuse.recall.selectedMass - 0.5) < 0.08,
    `diffuse recall ${diffuse.recall.selectedMass}`);
  const local = runNsa(buildToy({ pattern: 'local' }));
  assert.ok(local.recall.windowMass > 0.8, `window mass ${local.recall.windowMass}`);
  const needle = runNsa(buildToy({ pattern: 'needle' }));
  assert.ok(needle.recall.windowMass < 0.2);
  assert.ok(needle.errors.win > 5 * needle.errors.gated);
});

test('gates are independent, not renormalised; zero gates give zero output', () => {
  const toy = buildToy({ pattern: 'needle' });
  const zero = runNsa(toy, { gates: { cmp: 0, slc: 0, win: 0 } });
  assert.ok(zero.gated.every((v) => v === 0));
  close(zero.errors.gated, 1, 1e-12);
  const slcOnly = runNsa(toy, { gates: { cmp: 0, slc: 1, win: 0 } });
  close(slcOnly.errors.gated, slcOnly.errors.slc, 1e-12);
  assert.ok(runNsa(toy).gateSum > 0.99 && runNsa(toy).gateSum < 1.01);
});

test('reads accounting: branches overlap-counted, full budget exceeds dense', () => {
  const run = runNsa(buildToy({}));
  assert.equal(run.reads.total, run.reads.cmp + run.reads.slc + run.reads.win);
  assert.ok(run.reads.total < run.reads.dense);
  const full = runNsa(buildToy({}), { topK: 8 });
  assert.ok(full.reads.total > full.reads.dense, 'summaries + window are pure overhead at k=8');
});

test('paper-scale reads match Table 4 accounting and grow sublinearly', () => {
  close(paperReads(8192).total, 2047, 2);
  close(paperReads(65536).total, 5631, 2);
  assert.ok(paperReads(65536).ratio > 11);
  assert.ok(paperReads(1024).ratio < 1, 'overhead wins at short context');
  assert.ok(paperReads(65536).ratio > paperReads(8192).ratio);
});

test('arithmetic intensity scales with shared GQA group, not with reads', () => {
  close(arithmeticIntensity({ reads: 5632, heads: 8 }), 8, 1e-12);
  close(arithmeticIntensity({ reads: 5632, heads: 8, shared: false }), 1, 1e-12);
  close(arithmeticIntensity({ reads: 100, heads: 8 }),
    arithmeticIntensity({ reads: 10000, heads: 8 }), 1e-12);
});

test('scattered oracle token picks still load whole blocks', () => {
  const run = runNsa(buildToy({ pattern: 'diffuse' }));
  const scattered = scatteredReads(run.dense.weights, run.reads.slc, 64);
  assert.equal(scattered.blocksTouched, 8);
  assert.equal(scattered.effectiveReads, 512);
  assert.ok(scattered.effectiveReads > run.reads.slc);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['native-sparse-attention'];
  assert.ok(entry, 'showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planBlocks({
    pattern: params.pattern, topK: params.topK,
    sharpness: params.sharpness, seed: entry.sim.seed,
  });
  assert.equal(plan.needleSelected, true);
  assert.ok(plan.recall > 0.55, `recall ${plan.recall}`);
  assert.ok(plan.reads < plan.denseReads);
  const diffuse = planBlocks({
    pattern: 'diffuse', topK: params.topK,
    sharpness: params.sharpness, seed: entry.sim.seed,
  });
  assert.ok(diffuse.recall < plan.recall - 0.05,
    `diffuse ${diffuse.recall} vs needle ${plan.recall}`);
});
