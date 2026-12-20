import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESETS,
  cumulativeEnergy,
  energyCaptured,
  frobeniusError,
  frobeniusNorm,
  loraExample,
  loraParams,
  matrixRank,
  randomProjectionError,
  rankOneLayer,
  spectralError,
  storageNumbers,
  subtract,
  svd,
  truncate,
} from './lowRankModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const relClose = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

test('SVD of a diagonal matrix gives |diagonal| sorted descending', () => {
  const { sigma } = svd([[0.5, 0, 0], [0, -3, 0], [0, 0, 2]]);
  assert.deepEqual(sigma.map((s) => Math.round(s * 1e12) / 1e12), [3, 2, 0.5]);
});

test('full-rank truncation reconstructs every preset exactly', () => {
  for (const preset of PRESETS) {
    const A = preset.build();
    const decomp = svd(A);
    const rebuilt = truncate(decomp, decomp.sigma.length);
    assert.ok(frobeniusNorm(subtract(A, rebuilt)) < 1e-10, preset.id);
    // Singular vectors are orthonormal.
    for (let i = 0; i < decomp.U.length; i += 1) {
      for (let j = 0; j < decomp.U.length; j += 1) {
        const dotU = decomp.U[i].reduce((sum, x, r) => sum + x * decomp.U[j][r], 0);
        const dotV = decomp.V[i].reduce((sum, x, r) => sum + x * decomp.V[j][r], 0);
        assert.ok(close(dotU, i === j ? 1 : 0, 1e-10), `${preset.id} U ${i} ${j}`);
        assert.ok(close(dotV, i === j ? 1 : 0, 1e-10), `${preset.id} V ${i} ${j}`);
      }
    }
  }
});

test('truncated error matches the Eckart-Young formulas', () => {
  for (const preset of PRESETS) {
    const A = preset.build();
    const decomp = svd(A);
    for (const k of [0, 1, 3, 7, 24]) {
      const actual = frobeniusNorm(subtract(A, truncate(decomp, k)));
      assert.ok(relClose(actual, frobeniusError(decomp.sigma, k), 1e-10), `${preset.id} k=${k}`);
      assert.equal(spectralError(decomp.sigma, k), k < 24 ? decomp.sigma[k] : 0);
    }
  }
});

test('A_k has rank at most k, and each layer has rank 1', () => {
  const A = PRESETS[0].build();
  const decomp = svd(A);
  for (const k of [1, 2, 5]) assert.equal(matrixRank(truncate(decomp, k)), k);
  assert.equal(matrixRank(rankOneLayer(decomp, 0)), 1);
  assert.equal(matrixRank(truncate(decomp, 0)), 0);
});

test('energy captured is monotonic and reaches 1', () => {
  for (const preset of PRESETS) {
    const { sigma } = svd(preset.build());
    const cumulative = cumulativeEnergy(sigma);
    for (let i = 1; i < cumulative.length; i += 1) {
      assert.ok(cumulative[i] >= cumulative[i - 1], preset.id);
    }
    assert.ok(close(cumulative[cumulative.length - 1], 1, 1e-12), preset.id);
    assert.equal(energyCaptured(sigma, 0), 0);
  }
});

test('no random rank-k projection beats truncated SVD', () => {
  for (const preset of PRESETS) {
    const A = preset.build();
    const { sigma } = svd(A);
    for (const k of [1, 3, 6]) {
      const optimal = frobeniusError(sigma, k);
      for (const seed of [7, 99]) {
        assert.ok(randomProjectionError(A, k, seed) >= optimal - 1e-9, `${preset.id} k=${k}`);
      }
    }
  }
});

test('storage accounting: k(m+n+1) vs mn', () => {
  assert.equal(storageNumbers(24, 24, 3), 3 * 49);
  assert.equal(storageNumbers(1000, 1000, 10), 20010);
  assert.ok(storageNumbers(1000, 1000, 10) / 1e6 < 0.021);
  // Past k = mn/(m+n+1) the factorisation stores more than the matrix.
  assert.ok(storageNumbers(24, 24, 12) > 24 * 24);
});

test('noisy preset: spectrum cliff and best signal recovery at true rank', () => {
  const preset = PRESETS.find((p) => p.id === 'noisy');
  const A = preset.build();
  const signal = preset.buildSignal();
  const decomp = svd(A);
  assert.ok(decomp.sigma[2] > 2 * decomp.sigma[3], 'cliff after sigma_3');
  const signalError = (k) => frobeniusNorm(subtract(signal, truncate(decomp, k)));
  for (let k = 0; k <= 10; k += 1) {
    if (k !== preset.trueRank) assert.ok(signalError(preset.trueRank) < signalError(k), `k=${k}`);
  }
  // Error against the noisy matrix keeps falling past the true rank:
  // that extra fit is noise, not signal.
  assert.ok(frobeniusError(decomp.sigma, 8) < frobeniusError(decomp.sigma, 3));
});

test('fast decay compresses, slow decay does not', () => {
  const fast = svd(PRESETS.find((p) => p.id === 'fast-decay').build());
  const slow = svd(PRESETS.find((p) => p.id === 'slow-decay').build());
  assert.ok(energyCaptured(fast.sigma, 3) > 0.95);
  assert.ok(energyCaptured(slow.sigma, 3) < 0.55);
});

test('LoRA parameter count', () => {
  assert.equal(loraParams(4096, 4096, 8), 8 * 8192);
  const example = loraExample(4096, 4096, 8);
  assert.equal(example.full, 4096 * 4096);
  assert.ok(close(example.fraction, 65536 / 16777216, 1e-15));
  assert.ok(example.fraction < 0.004);
});

test('presets are deterministic', () => {
  for (const preset of PRESETS) assert.deepEqual(preset.build(), preset.build());
});

test('invalid inputs throw', () => {
  assert.throws(() => svd([]), TypeError);
  assert.throws(() => svd([[1, 2], [3]]), TypeError);
  assert.throws(() => svd([[Number.NaN]]), TypeError);
  const decomp = svd([[2, 0], [0, 1]]);
  assert.throws(() => truncate(decomp, 3), RangeError);
  assert.throws(() => rankOneLayer(decomp, -1), RangeError);
});
