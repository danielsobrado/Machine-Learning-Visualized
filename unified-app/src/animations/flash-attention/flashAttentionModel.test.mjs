import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  backwardModel,
  causalTiles,
  denseAttention,
  largestTileK,
  makeQkv,
  maxAbsDiff,
  planFlash,
  tileFitsSram,
  tiledAttention,
  trafficModel,
} from './flashAttentionModel.js';

test('tiled online softmax equals dense attention, causal and not', () => {
  const { q, k, v } = makeQkv({ n: 64, d: 16, seed: 7 });
  for (const causal of [false, true]) {
    for (const tileK of [1, 7, 16, 64]) {
      const dense = denseAttention(q, k, v, { causal });
      const tiled = tiledAttention(q, k, v, { tileQ: 16, tileK, causal });
      assert.ok(maxAbsDiff(dense, tiled.out) < 1e-12, `causal=${causal} tileK=${tileK}`);
    }
  }
});

test('extreme scores overflow naive exp but not the online schedule', () => {
  const plan = planFlash({});
  assert.ok(plan.hotMaxScore > 709, `max score ${plan.hotMaxScore}`);
  assert.equal(plan.naiveExpOverflows, true);
  assert.ok(plan.hotExactness < 1e-12, `hot diff ${plan.hotExactness}`);
  assert.ok(plan.rescales > 0, 'running max must rise and rescale');
});

test('causal tiles above the diagonal are skipped, not computed', () => {
  const { q, k, v } = makeQkv({ n: 64, d: 16, seed: 3 });
  const tiled = tiledAttention(q, k, v, { tileQ: 16, tileK: 16, causal: true });
  assert.equal(tiled.tilesVisited, 10);
  assert.equal(tiled.tilesSkipped, 6);
  const big = causalTiles({ n: 8192, tile: 128 });
  assert.equal(big.visited, 2080);
  assert.equal(big.skipped, 2016);
  assert.ok(Math.abs(big.computedShare - 0.5078125) < 1e-12);
  assert.ok(big.wastedShare > 0 && big.wastedShare < 0.02);
});

test('traffic ratio is set by tile height over head dim, FLOPs unchanged', () => {
  const base = trafficModel({ n: 8192, d: 128, tileQ: 128 });
  assert.ok(Math.abs(base.trafficRatio - 2) < 0.01, `ratio ${base.trafficRatio}`);
  const tall = trafficModel({ n: 8192, d: 64, tileQ: 256 });
  assert.ok(Math.abs(tall.trafficRatio - 8) < 0.25, `ratio ${tall.trafficRatio}`);
  // Same arithmetic either way: tiling is a schedule, not an approximation.
  assert.equal(base.flops, 4 * 8192 * 8192 * 128);
  assert.ok(base.standardIntensity < base.ridgeIntensity);
  assert.ok(base.flashIntensity > base.standardIntensity);
});

test('stored state is quadratic standard, linear tiled', () => {
  const small = trafficModel({ n: 4096, d: 128, tileQ: 128 });
  const large = trafficModel({ n: 8192, d: 128, tileQ: 128 });
  assert.equal(large.standardStoredBytes, small.standardStoredBytes * 4);
  assert.equal(large.flashStoredBytes, small.flashStoredBytes * 2);
  assert.equal(large.scoreMatrixBytes, 128 * 1024 * 1024);
});

test('SRAM bounds the tile: fp32 accumulator is the expensive part', () => {
  assert.equal(largestTileK({ tileQ: 128, d: 128 }), 64);
  assert.equal(largestTileK({ tileQ: 256, d: 128 }), 0); // Q + accumulator alone overflow
  assert.equal(largestTileK({ tileQ: 256, d: 64 }), 48);
  assert.ok(tileFitsSram({ tileQ: 128, tileK: 64, d: 128 }).fits);
  assert.ok(!tileFitsSram({ tileQ: 128, tileK: 128, d: 128 }).fits);
});

test('backward recompute trades FLOPs for stored probabilities', () => {
  const back = backwardModel({ n: 8192, d: 128 });
  assert.ok(Math.abs(back.extraFlopShare - 1 / 6) < 1e-12);
  assert.equal(back.storedStandardBytes, 128 * 1024 * 1024);
  assert.ok(back.storedFlashBytes < back.storedStandardBytes / 50);
});

test('seeded inputs are reproducible and tile size cannot change the answer', () => {
  const a = makeQkv({ n: 32, d: 8, seed: 11 });
  const b = makeQkv({ n: 32, d: 8, seed: 11 });
  assert.deepEqual(a, b);
  const one = tiledAttention(a.q, a.k, a.v, { tileQ: 32, tileK: 32 });
  const many = tiledAttention(a.q, a.k, a.v, { tileQ: 4, tileK: 3 });
  assert.ok(maxAbsDiff(one.out, many.out) < 1e-12);
});

test('showpiece claim at shipped YAML settings', () => {
  const doc = load(readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = doc['flash-attention'];
  assert.ok(entry, 'flash-attention showpiece entry exists');
  const n = Number(entry.controls.find((c) => c.id === 'n').value);
  const tileQ = entry.controls.find((c) => c.id === 'tileQ').value;
  const causal = entry.controls.find((c) => c.id === 'causal').value === 'causal';
  const plan = planFlash({ n, d: entry.sim.headDim, tileQ, causal });
  // The claim: exact result, less HBM traffic, causal tiles skipped.
  assert.ok(plan.exactness < 1e-12, `exactness ${plan.exactness}`);
  assert.ok(plan.traffic.trafficRatio > 1.5, `ratio ${plan.traffic.trafficRatio}`);
  assert.ok(plan.causalTiles.skipped > 0);
  assert.ok(plan.sram.fits, 'shipped tile must fit stated SRAM');
});
