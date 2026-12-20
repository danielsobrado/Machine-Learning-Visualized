import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CASES,
  addVec,
  directionBreakdown,
  dot,
  filterFactor,
  frobeniusNorm,
  matMul,
  matVec,
  norm,
  nullspaceBasis,
  numericalRank,
  penroseErrors,
  pinv,
  pinvSolve,
  projections,
  ridgeSolve,
  scaleVec,
  seededMatrix,
  subVec,
  svd,
  transpose,
} from './pseudoinverseModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const vecClose = (a, b, tol = 1e-9) => a.length === b.length && a.every((x, i) => close(x, b[i], tol));
const matClose = (A, B, tol = 1e-9) => A.every((row, i) => vecClose(row, B[i], tol));

test('SVD reconstructs tall, wide and square matrices', () => {
  for (const A of [seededMatrix(4, 2, 3), seededMatrix(2, 5, 4), seededMatrix(3, 3, 5), CASES[2].A]) {
    const { sigma, U, V, rows, cols } = svd(A);
    const rebuilt = Array.from({ length: rows }, () => new Array(cols).fill(0));
    sigma.forEach((s, i) => {
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) rebuilt[r][c] += s * U[i][r] * V[i][c];
      }
    });
    assert.ok(matClose(rebuilt, A, 1e-10), 'reconstruction');
    assert.ok(sigma.every((s, i) => i === 0 || sigma[i - 1] >= s), 'sigma descending');
  }
});

test('four Penrose conditions hold for presets and random shapes', () => {
  const matrices = [...CASES.map((c) => c.A), seededMatrix(5, 3, 11), seededMatrix(3, 6, 12), seededMatrix(4, 4, 13),
    [[1, 2], [2, 4], [3, 6]], [[0, 0], [0, 0]]];
  for (const A of matrices) {
    const errors = penroseErrors(A, pinv(A));
    assert.ok(errors.every((e) => e < 1e-10), `Penrose errors ${errors}`);
  }
});

test('tall full rank: A+ = (A^TA)^-1 A^T and A+A = I', () => {
  const { A } = CASES[0];
  const normal = matMul(transpose(A), A);
  const det = normal[0][0] * normal[1][1] - normal[0][1] * normal[1][0];
  const inv = [[normal[1][1] / det, -normal[0][1] / det], [-normal[1][0] / det, normal[0][0] / det]];
  assert.ok(matClose(pinv(A), matMul(inv, transpose(A)), 1e-12));
  assert.ok(matClose(matMul(pinv(A), A), [[1, 0], [0, 1]], 1e-12));
});

test('wide full rank: A+ = A^T (AA^T)^-1 and AA+ = I', () => {
  const { A, b } = CASES[1];
  assert.ok(matClose(pinv(A), [[0.4], [0.2]], 1e-12));
  assert.ok(matClose(matMul(A, pinv(A)), [[1]], 1e-12));
  assert.ok(vecClose(pinvSolve(A, b), [2, 1], 1e-12));
});

test('rank-deficient case: min-norm least-squares solution', () => {
  const { A, b } = CASES[2];
  const x = pinvSolve(A, b);
  assert.ok(vecClose(x, [1.25, 1.25], 1e-12));
  assert.ok(vecClose(matVec(A, x), [2.5, 2.5], 1e-12), 'AA+b is projection of b onto col(A)');
  assert.deepEqual(svd(A).sigma.map((s) => Math.round(s * 1e9) / 1e9), [2, 0]);
});

test('least-squares residual is orthogonal to col(A)', () => {
  for (const { A, b } of [CASES[0], CASES[2]]) {
    const residual = subVec(b, matVec(A, pinvSolve(A, b)));
    const gradient = matVec(transpose(A), residual);
    assert.ok(norm(gradient) < 1e-10, `A^T r = ${gradient}`);
  }
});

test('adding a null-space vector keeps Ax but strictly grows ||x||', () => {
  for (const { A, b } of [CASES[1], CASES[2]]) {
    const x = pinvSolve(A, b);
    const [n] = nullspaceBasis(A);
    assert.ok(n, 'nullspace exists');
    assert.ok(norm(matVec(A, n)) < 1e-12, 'An = 0');
    for (const t of [-2, -0.5, 0.5, 3]) {
      const shifted = addVec(x, scaleVec(n, t));
      assert.ok(vecClose(matVec(A, shifted), matVec(A, x), 1e-10));
      assert.ok(norm(shifted) > norm(x), `t=${t} must increase norm`);
      assert.ok(close(norm(shifted) ** 2, norm(x) ** 2 + t * t, 1e-9), 'Pythagoras: x+ ⊥ null(A)');
    }
  }
});

test('AA+ and A+A are orthogonal projections: idempotent and symmetric', () => {
  for (const A of [...CASES.map((c) => c.A), seededMatrix(4, 3, 21)]) {
    const { ontoColumnSpace: P, ontoRowSpace: Q } = projections(A);
    assert.ok(matClose(matMul(P, P), P, 1e-10));
    assert.ok(matClose(transpose(P), P, 1e-12));
    assert.ok(matClose(matMul(Q, Q), Q, 1e-10));
    assert.ok(matClose(transpose(Q), Q, 1e-12));
  }
  // Tall full column rank: A+A = I (row space is everything).
  assert.ok(matClose(projections(CASES[0].A).ontoRowSpace, [[1, 0], [0, 1]], 1e-12));
  // Wide full row rank: AA+ = I (column space is everything).
  assert.ok(matClose(projections(CASES[1].A).ontoColumnSpace, [[1]], 1e-12));
});

test('truncation drops small-sigma directions and changes the solution', () => {
  const A = [[1, 0], [0, 0.001]];
  const b = [1, 1];
  assert.ok(vecClose(pinvSolve(A, b), [1, 1000], 1e-9), 'tiny sigma amplifies noise 1000x');
  assert.ok(vecClose(pinvSolve(A, b, 0.01), [1, 0], 1e-12), 'rcond truncates it away');
  assert.equal(numericalRank([4, 1, 0.001], 0.01), 2);
  assert.equal(filterFactor(0.001, 'truncated', { rcond: 0.01, sigmaMax: 4 }), 0);
  assert.equal(filterFactor(0, 'pinv'), 0, 'zero sigma stays zero, never 1/0');
});

test('ridge filter tends to 1/sigma as lambda -> 0 and to 0 at sigma = 0', () => {
  for (const sigma of [4, 1, 0.1]) {
    assert.ok(close(filterFactor(sigma, 'ridge', { lambda: 1e-12 }), 1 / sigma, 1e-6));
  }
  assert.equal(filterFactor(0, 'ridge', { lambda: 0.01 }), 0);
  // Ridge filter is bounded: max at sigma = sqrt(lambda), value 1/(2 sqrt(lambda)).
  const lambda = 0.04;
  assert.ok(close(filterFactor(Math.sqrt(lambda), 'ridge', { lambda }), 1 / (2 * Math.sqrt(lambda)), 1e-12));
  // ...while 1/sigma is unbounded as sigma -> 0+: the discontinuity.
  assert.ok(filterFactor(1e-6, 'pinv') > 1e5);
});

test('ridgeSolve approaches pinvSolve as lambda -> 0, even rank-deficient', () => {
  for (const { A, b } of CASES) {
    const xRidge = ridgeSolve(A, b, 1e-10);
    assert.ok(vecClose(xRidge, pinvSolve(A, b), 1e-6), `case ${A.length}x${A[0].length}`);
    const xReg = ridgeSolve(A, b, 1);
    assert.ok(norm(xReg) < norm(pinvSolve(A, b)), 'regularisation shrinks the solution');
  }
});

test('direction breakdown sums to x+ and skips zero directions', () => {
  const { A, b } = CASES[2];
  const rows = directionBreakdown(A, b);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].sigma, 0);
  assert.equal(rows[1].contribution, 0);
  const { V } = svd(A);
  const x = rows.reduce((acc, row, i) => addVec(acc, scaleVec(V[i], row.contribution)), [0, 0]);
  assert.ok(vecClose(x, pinvSolve(A, b), 1e-12));
});

test('pseudoinverse of invertible matrix is the ordinary inverse', () => {
  const A = [[2, 1], [1, 3]];
  assert.ok(matClose(matMul(A, pinv(A)), [[1, 0], [0, 1]], 1e-12));
  assert.ok(close(frobeniusNorm(pinv(A)), frobeniusNorm([[3 / 5, -1 / 5], [-1 / 5, 2 / 5]]), 1e-12));
  assert.equal(dot([1, 2], [3, 4]), 11);
});

test('invalid inputs throw', () => {
  assert.throws(() => pinv([]), TypeError);
  assert.throws(() => pinv([[1, Number.NaN]]), TypeError);
  assert.throws(() => pinvSolve([[1]], [1, 2]), TypeError);
  assert.throws(() => ridgeSolve([[1]], [1], 0), RangeError);
  assert.throws(() => filterFactor(-1, 'pinv'), RangeError);
  assert.throws(() => filterFactor(1, 'nope'), RangeError);
});
