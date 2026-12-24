import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accumulationError, cacheSimulation, chainCost, gemmCost, multiply,
  outerProductTerms, partialSums, seededMatrix, tilingTraffic,
} from './matmulModel.js';

test('product is exact and shape mismatch is undefined, not zero', () => {
  assert.deepEqual(multiply([[2, 3], [1, 4]], [[1, 0, 2], [3, 2, 1]]), [[11, 6, 7], [13, 8, 6]]);
  assert.equal(multiply([[1, 2]], [[1, 2]]), null);
});

test('multiplication does not commute, even when both orders exist', () => {
  const A = seededMatrix(3, 4, 7);
  const B = seededMatrix(4, 3, 11);
  const AB = multiply(A, B);
  const BA = multiply(B, A);
  assert.equal(AB.length, 3);
  assert.equal(BA.length, 4);
  assert.notDeepEqual(AB[0], BA[0].slice(0, 3));
  // Trace identity still holds: tr(AB) = tr(BA).
  const trace = (M) => M.reduce((s, row, i) => s + row[i], 0);
  assert.equal(trace(AB), trace(BA));
});

test('outer-product terms sum to the product; partial sums end at C[i][j]', () => {
  const A = seededMatrix(3, 4, 3);
  const B = seededMatrix(4, 2, 5);
  const C = multiply(A, B);
  const terms = outerProductTerms(A, B);
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 2; j += 1) {
      assert.equal(terms.reduce((s, T) => s + T[i][j], 0), C[i][j]);
    }
  }
  const parts = partialSums(A, B, 1, 0);
  assert.equal(parts[parts.length - 1], C[1][0]);
});

test('a skinny GEMM is memory-bound; a square one is compute-bound', () => {
  const decode = gemmCost({ m: 1, n: 4096, k: 4096 });
  assert.ok(Math.abs(decode.intensity - 1) < 0.01);
  assert.equal(decode.bound, 'memory');
  assert.ok(decode.achievedTflops < 3); // 100 TFLOP/s peak, ~2 achieved
  const prefill = gemmCost({ m: 512, n: 4096, k: 4096 });
  assert.equal(prefill.bound, 'compute');
  assert.ok(Math.abs(prefill.achievedTflops - 100) < 1e-9);
});

test('batching shares B: intensity rises with batch at fixed shape', () => {
  const one = gemmCost({ m: 1, n: 4096, k: 4096, batch: 1 });
  const many = gemmCost({ m: 1, n: 4096, k: 4096, batch: 32 });
  assert.ok(many.intensity > 30 * one.intensity);
  assert.equal(many.bytesB, one.bytesB);
});

test('tiling cuts traffic roughly by the tile size', () => {
  const t1 = tilingTraffic({ m: 1024, n: 1024, k: 1024, tile: 1 });
  const t32 = tilingTraffic({ m: 1024, n: 1024, k: 1024, tile: 32 });
  assert.ok(t1.reuse < 1.01);
  assert.ok(t32.reuse > 30 && t32.reuse < 32);
  assert.ok(t32.tiledIntensity > 30);
});

test('loop order is a cache decision: ijk misses ~16x ikj at 64x64', () => {
  const ijk = cacheSimulation({ order: 'ijk', cacheLines: 64 });
  const ikj = cacheSimulation({ order: 'ikj', cacheLines: 64 });
  const kij = cacheSimulation({ order: 'kij', cacheLines: 64 });
  assert.equal(ijk.accesses, ikj.accesses);
  assert.ok(ijk.misses > 15 * ikj.misses);
  assert.ok(kij.misses > ikj.misses && kij.misses < ijk.misses);
});

test('parenthesization changes cost by an order of magnitude, not the result', () => {
  const classic = chainCost([10, 100, 5, 50]);
  assert.equal(classic.optimal, 7500);
  assert.equal(classic.right, 75000);
  const mlp = chainCost([1024, 4096, 1024, 32]);
  assert.ok(mlp.left > 16 * mlp.optimal);
});

test('sequential fp32 accumulation can lose every small term', () => {
  const r = accumulationError({ terms: 100000, big: 1e8 });
  assert.equal(r.exact, 100000);
  assert.equal(r.fp32Sequential, 0);
  assert.ok(Math.abs(r.fp32Pairwise - r.exact) < 100);
  assert.equal(r.fp64Sequential, r.exact);
  assert.equal(r.fp16Sequential, Infinity); // 1e8 overflows fp16 outright
});

test('showpiece claim at shipped settings: m=1 memory-bound, tiling saves traffic', async () => {
  const fs = await import('node:fs');
  const { load } = await import('js-yaml');
  const config = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = config['matrix-multiplication'];
  assert.ok(entry?.title && entry.caption && entry.sim);
  const mControl = entry.controls.find(({ id }) => id === 'm');
  const tileControl = entry.controls.find(({ id }) => id === 'tile');
  const decode = gemmCost({ m: mControl.min, n: 4096, k: 4096 });
  assert.equal(decode.bound, 'memory');
  assert.ok(decode.achievedTflops < 3);
  const traffic = tilingTraffic({ m: 1024, n: 1024, k: 1024, tile: tileControl.value * 16 });
  assert.ok(traffic.reuse > 25);
});
