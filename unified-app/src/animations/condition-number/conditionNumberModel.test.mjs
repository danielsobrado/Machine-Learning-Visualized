import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESETS,
  applyMatrix,
  conditionNumber,
  determinant2,
  digitsLost,
  digitsRemaining,
  dot,
  gdPath,
  gdRates,
  inverse2,
  matMul,
  norm,
  perturbationExperiment,
  ridgeCondition,
  ridgeShrinkage,
  rotation,
  stepsToTolerance,
  svd2,
  transpose,
  withSingularValues,
} from './conditionNumberModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const relClose = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

test('singular values of a diagonal matrix are its |diagonal|, sorted', () => {
  const { sigmaMax, sigmaMin } = svd2([[0.01, 0], [0, 100]]);
  assert.ok(close(sigmaMax, 100));
  assert.ok(close(sigmaMin, 0.01));
});

test('SVD reconstructs A and singular vectors are orthonormal', () => {
  for (const m of [[[3, 1], [1, 1.05]], [[1, 10], [0, 1]], [[-2, 0.5], [4, -1]]]) {
    const { sigmaMax, sigmaMin, uMax, uMin, vMax, vMin } = svd2(m);
    const rebuilt = withSingularValues(m, sigmaMax, sigmaMin);
    for (let i = 0; i < 2; i += 1) {
      for (let j = 0; j < 2; j += 1) assert.ok(close(rebuilt[i][j], m[i][j], 1e-10));
    }
    assert.ok(close(norm(uMax), 1) && close(norm(uMin), 1) && close(dot(uMax, uMin), 0, 1e-12));
    assert.ok(close(norm(vMax), 1) && close(norm(vMin), 1) && close(dot(vMax, vMin), 0, 1e-12));
    // A v_i = σ_i u_i
    const av = applyMatrix(m, vMax);
    assert.ok(close(av[0], sigmaMax * uMax[0], 1e-10) && close(av[1], sigmaMax * uMax[1], 1e-10));
  }
});

test('kappa = 1 for orthogonal and scaled orthogonal matrices', () => {
  assert.ok(close(conditionNumber(rotation(35)), 1, 1e-12));
  assert.ok(close(conditionNumber(matMul([[1000, 0], [0, 1000]], rotation(20))), 1, 1e-12));
});

test('determinant and kappa are different quantities', () => {
  const detOne = [[100, 0], [0, 0.01]];
  assert.ok(close(determinant2(detOne), 1));
  assert.ok(relClose(conditionNumber(detOne), 10000));
  const hugeDet = [[1000, 0], [0, 1000]];
  assert.ok(close(determinant2(hugeDet), 1e6));
  assert.ok(close(conditionNumber(hugeDet), 1));
  // Shear: det 1 but kappa > 100.
  assert.ok(close(determinant2([[1, 10], [0, 1]]), 1));
  assert.ok(conditionNumber([[1, 10], [0, 1]]) > 100);
});

test('singular matrix has infinite kappa; near-singular is huge but finite', () => {
  assert.equal(conditionNumber([[1, 1], [1, 1]]), Infinity);
  const kappa = conditionNumber([[1, 1], [1, 1.001]]);
  assert.ok(Number.isFinite(kappa) && kappa > 3000);
});

test('perturbation bound holds, and is attained in the worst direction', () => {
  const m = [[100, 0], [0, 0.01]];
  const eps = 1e-6;
  const worst = perturbationExperiment(m, eps, 1);
  assert.ok(relClose(worst.relX, worst.bound, 1e-9), 'worst direction attains κε');
  assert.ok(relClose(worst.amplification, 10000, 1e-9));
  const best = perturbationExperiment(m, eps, 0);
  assert.ok(relClose(best.amplification, 1, 1e-9), 'best direction amplifies by 1');
  for (const blend of [0.2, 0.5, 0.8]) {
    const r = perturbationExperiment([[3, 1], [1, 1.05]], eps, blend);
    assert.ok(r.relX <= r.bound * (1 + 1e-9), `bound holds at blend ${blend}`);
    assert.ok(r.amplification >= 1 - 1e-9 && r.amplification <= r.kappa * (1 + 1e-9));
  }
});

test('digits lost is log10(kappa)', () => {
  assert.ok(close(digitsLost(1), 0));
  assert.ok(close(digitsLost(1e8), 8));
  assert.ok(close(digitsRemaining(1e8), 7.95));
  assert.equal(digitsRemaining(1e20), 0);
  assert.equal(digitsLost(Infinity), Infinity);
});

test('normal equations square kappa', () => {
  for (const m of [[[3, 1], [1, 1.05]], [[100, 0], [0, 0.01]], [[1, 10], [0, 1]]]) {
    const kappa = conditionNumber(m);
    const kappaAta = conditionNumber(matMul(transpose(m), m));
    assert.ok(relClose(kappaAta, kappa ** 2, 1e-6), `κ(AᵀA)=κ(A)² for ${JSON.stringify(m)}`);
  }
});

test('ridge reduces conditioning and shrinks small-sigma components most', () => {
  const [sMax, sMin] = [10, 0.01];
  assert.ok(relClose(ridgeCondition(sMax, sMin, 0), (sMax / sMin) ** 2));
  let previous = Infinity;
  for (const lambda of [0, 1e-4, 1e-2, 1, 100]) {
    const kappa = ridgeCondition(sMax, sMin, lambda);
    assert.ok(kappa < previous, 'kappa falls as lambda grows');
    previous = kappa;
  }
  assert.ok(ridgeShrinkage(sMin, 0.01) < 0.02, 'fragile component almost erased');
  assert.ok(ridgeShrinkage(sMax, 0.01) > 0.999, 'strong component nearly untouched');
  assert.throws(() => ridgeCondition(sMax, sMin, -1), RangeError);
});

test('gradient descent rates: safe step 1/L, optimal contraction (κ−1)/(κ+1)', () => {
  const rates = gdRates(100);
  assert.ok(close(rates.safeStep, 0.01));
  assert.ok(close(rates.safeContraction, 0.99));
  assert.ok(close(rates.optimalContraction, 99 / 101));
  assert.ok(close(gdRates(1).optimalContraction, 0));
  assert.throws(() => gdRates(0.5), RangeError);
});

test('GD path contracts at the predicted rate', () => {
  // Safe step: stiff coordinate dies in one step, then error ~ (1−1/κ)^t.
  const safe = gdPath(50, 30, 0, false);
  assert.ok(close(safe.errors[1], 1 - 1 / 50, 1e-12));
  assert.ok(relClose(safe.errors[30], (1 - 1 / 50) ** 30, 1e-9));
  // Optimal step: both coordinates contract by (κ−1)/(κ+1) each step.
  const opt = gdPath(50, 10, 0, true);
  assert.ok(relClose(opt.errors[10], Math.SQRT2 * (49 / 51) ** 10, 1e-9));
  // Rotation preserves error norms.
  const rotated = gdPath(50, 10, 30, true);
  assert.ok(relClose(rotated.errors[10], opt.errors[10], 1e-12));
  assert.ok(stepsToTolerance(0.99) > stepsToTolerance(49 / 51));
  assert.equal(stepsToTolerance(0), 1);
});

test('withSingularValues sets the requested spectrum', () => {
  const m = withSingularValues([[3, 1], [1, 1.05]], 5, 0.05);
  const { sigmaMax, sigmaMin } = svd2(m);
  assert.ok(close(sigmaMax, 5, 1e-10) && close(sigmaMin, 0.05, 1e-10));
  assert.ok(relClose(conditionNumber(m), 100));
});

test('presets have the advertised det/kappa; inverse undoes A', () => {
  const byId = Object.fromEntries(PRESETS.map((p) => [p.id, p.matrix]));
  assert.ok(close(determinant2(byId['det-one']), 1) && relClose(conditionNumber(byId['det-one']), 1e4));
  assert.ok(close(determinant2(byId['huge-det']), 1e6) && close(conditionNumber(byId['huge-det']), 1));
  assert.ok(close(conditionNumber(byId.rotation), 1, 1e-12));
  const product = matMul(byId.sensitive, inverse2(byId.sensitive));
  assert.ok(close(product[0][0], 1, 1e-12) && close(product[1][1], 1, 1e-12));
  assert.ok(close(product[0][1], 0, 1e-12) && close(product[1][0], 0, 1e-12));
  assert.throws(() => inverse2([[1, 1], [1, 1]]), RangeError);
  assert.throws(() => perturbationExperiment([[1, 1], [1, 1]], 1e-6, 1), RangeError);
});
