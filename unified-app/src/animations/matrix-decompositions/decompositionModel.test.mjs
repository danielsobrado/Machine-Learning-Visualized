import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  PRESETS, backwardError, cholesky, eigen2, factorCosts, lauchli,
  leastSquaresCompare, lu, matMul, qr, residualNorm, reuseCost, solveLU, svd,
  transpose, vandermonde, wilkinson,
} from './decompositionModel.js';
import { planFactors } from '../../components/showpieces/sims/factorTiles.js';

const preset = (id) => PRESETS.find((p) => p.id === id).A;

test('pivoted LU reconstructs PA and solves with tiny backward error', () => {
  for (const p of PRESETS) {
    if (p.A.length !== p.A[0].length) continue;
    const f = lu(p.A);
    if (!f.ok) continue;
    assert.ok(residualNorm(matMul(f.P, p.A), matMul(f.L, f.U)) < 1e-12, p.id);
    const b = p.A.map((_, i) => i + 1);
    assert.ok(backwardError(p.A, solveLU(f, b), b) < 1e-12, p.id);
  }
});

test('tiny pivot: pivoting is the difference between 5e-6 and machine precision', () => {
  const A = preset('tiny-pivot');
  const b = [1, 2];
  const noPivot = backwardError(A, solveLU(lu(A, { pivot: false }), b), b);
  const pivoted = backwardError(A, solveLU(lu(A), b), b);
  assert.ok(noPivot > 1e-6, `no-pivot backward error ${noPivot}`);
  assert.ok(pivoted < 1e-14, `pivoted backward error ${pivoted}`);
  assert.ok(svd(A).kappa < 3, 'matrix itself is well conditioned');
});

test('Wilkinson growth is exactly 2^(n-1) even with partial pivoting', () => {
  for (const n of [3, 6, 10]) assert.equal(lu(wilkinson(n)).growth, 2 ** (n - 1));
});

test('zero pivot without pivoting is reported, not patched', () => {
  const f = lu(preset('rank-deficient'), { pivot: false });
  assert.equal(f.ok, false);
  assert.equal(f.failedAt, 1);
});

test('Gram-Schmidt variants separate on the Lauchli matrix', () => {
  const A = lauchli(1e-8);
  const classical = qr(A, 'classical').orthLoss;
  const modified = qr(A, 'modified').orthLoss;
  const householder = qr(A, 'householder').orthLoss;
  assert.ok(classical > 0.1, `classical ${classical}`);
  assert.ok(modified < classical / 1000, `modified ${modified}`);
  assert.ok(householder < 1e-14, `householder ${householder}`);
  for (const method of ['classical', 'modified', 'householder']) {
    assert.ok(qr(A, method).residual < 1e-12, method);
  }
});

test('Cholesky succeeds exactly on SPD and names its failure otherwise', () => {
  const ok = cholesky(preset('well'));
  assert.equal(ok.ok, true);
  assert.ok(ok.residual < 1e-14);
  const bad = cholesky(preset('indefinite'));
  assert.equal(bad.ok, false);
  assert.equal(bad.failedAt, 1);
  assert.equal(bad.pivot, -3);
});

test('eigen: defective has no basis, non-normal has cond(V) = 200', () => {
  const defective = eigen2(preset('defective'));
  assert.equal(defective.defective, true);
  assert.deepEqual(defective.values, [2, 2]);
  const nonnormal = eigen2(preset('nonnormal'));
  assert.equal(nonnormal.defective, false);
  assert.ok(Math.abs(nonnormal.condV - 200) < 1, `condV ${nonnormal.condV}`);
  assert.ok(nonnormal.nonNormality > 100);
  const rotation = eigen2([[0, -1], [1, 0]]);
  assert.equal(rotation.complex, true);
  assert.equal(rotation.imag, 1);
});

test('SVD works for every preset shape and reports rank honestly', () => {
  for (const p of PRESETS) {
    const f = svd(p.A);
    assert.ok(f.residual < 1e-12, `${p.id} residual ${f.residual}`);
    assert.ok(f.sigma.every((s, i) => s >= 0 && (i === 0 || f.sigma[i - 1] >= s)), p.id);
  }
  assert.equal(svd(preset('rank-deficient')).rank, 2);
  assert.equal(svd(preset('rank-deficient')).kappa, Infinity);
  assert.equal(svd(preset('rectangular')).rank, 2);
});

test('normal equations square kappa and lose to QR on identical inputs', () => {
  const r = leastSquaresCompare(vandermonde(20, 8), new Array(9).fill(1));
  assert.ok(r.normalError > 100 * r.qrError, `${r.normalError} vs ${r.qrError}`);
  const mild = leastSquaresCompare(vandermonde(20, 4), new Array(5).fill(1));
  assert.ok(Math.abs(mild.kappaSquared / mild.kappa ** 2 - 1) < 0.01);
});

test('costs: Cholesky half of LU, reuse beats refactor and inverse', () => {
  const costs = factorCosts(1000);
  const byId = Object.fromEntries(costs.map((r) => [r.id, r]));
  assert.ok(Math.abs(byId.cholesky.factor * 2 - byId.lu.factor) < 1);
  assert.ok(byId.svd.factor > 10 * byId.lu.factor);
  const reuse = reuseCost(1000, 100);
  assert.ok(reuse.factorOnce < reuse.explicitInverse);
  assert.ok(reuse.refactorEach > 50 * reuse.factorOnce);
});

test('showpiece claim at shipped settings: growth, failure, residual', () => {
  const config = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ))['matrix-decompositions'];
  const size = config.controls.find((c) => c.id === 'size').value;
  const wilk = planFactors('wilkinson', 'lu', size);
  assert.equal(wilk.growth, 2 ** (size - 1));
  assert.ok(wilk.residual < 1e-12);
  const failed = planFactors('indefinite', 'cholesky', size);
  assert.equal(failed.ok, false);
  assert.equal(failed.right, null);
  const rect = planFactors('rectangular', 'svd', size);
  assert.equal(rect.ok, true);
  assert.ok(rect.residual < 1e-12);
  // Factor plates really multiply back to A (up to the LU permutation).
  const qrPlan = planFactors('well', 'qr', size);
  assert.ok(residualNorm(qrPlan.A, matMul(qrPlan.left, qrPlan.right)) < 1e-12);
  assert.ok(residualNorm(
    planFactors('well', 'cholesky', size).A,
    matMul(planFactors('well', 'cholesky', size).left, transpose(planFactors('well', 'cholesky', size).left)),
  ) < 1e-12);
});
