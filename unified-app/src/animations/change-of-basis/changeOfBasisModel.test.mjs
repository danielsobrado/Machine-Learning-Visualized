import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EIGENBASIS,
  OPERATORS,
  characteristicCoefficients,
  conditionNumber2,
  determinantMatrix,
  dualBasis,
  eigenvalues2,
  inverse2,
  isOrthogonalBasis,
  isOrthonormalBasis,
  matMul,
  matVec,
  matrixFromBasis,
  nearParallelSweep,
  similarityTransform,
  trace2,
  transpose2,
  determinant,
  perturbationAmplification,
  reconstruct,
  scaleBasis,
  solveCoordinates,
} from './changeOfBasisModel.js';

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('identity basis has condition number one', () => {
  close(conditionNumber2({ b1: [1, 0], b2: [0, 1] }), 1);
});

test('coordinate solve reconstructs the original vector', () => {
  const b1 = [1, 1];
  const b2 = [-1, 1];
  const coordinates = solveCoordinates({ b1, b2, vector: [3, 2] });
  const rebuilt = reconstruct({ b1, b2, coordinates });
  close(rebuilt[0], 3);
  close(rebuilt[1], 2);
});

test('nearly collinear basis is invertible but severely ill-conditioned', () => {
  const b1 = [1, 0];
  const b2 = [1, 0.01];
  assert.notEqual(determinant(b1, b2), 0);
  assert.ok(conditionNumber2({ b1, b2 }) > 200);
});

test('tiny vector perturbation can produce a huge coordinate perturbation', () => {
  const result = perturbationAmplification({
    b1: [1, 0],
    b2: [1, 0.01],
    vector: [2, 0.01],
    perturbation: [0, 0.001],
  });
  assert.ok(result.amplification > 140);
});

test('determinant magnitude changes under harmless global basis scaling while condition number does not', () => {
  const original = { b1: [1, 0], b2: [1, 0.01] };
  const scaled = scaleBasis({ ...original, factor: 100 });
  close(conditionNumber2(original), conditionNumber2(scaled), 1e-6);
  close(determinant(scaled.b1, scaled.b2), determinant(original.b1, original.b2) * 10000);
});

test('singular basis is rejected', () => {
  assert.equal(conditionNumber2({ b1: [1, 0], b2: [2, 0] }), Number.POSITIVE_INFINITY);
  assert.throws(() => solveCoordinates({ b1: [1, 0], b2: [2, 0], vector: [1, 1] }), RangeError);
});

test('invalid vectors fail explicitly', () => {
  assert.throws(() => determinant([1], [0, 1]), TypeError);
  assert.throws(() => scaleBasis({ b1: [1, 0], b2: [0, 1], factor: 0 }), RangeError);
});

test('P columns are the basis vectors and [x]_B = P^-1 x round-trips', () => {
  const basis = { b1: [2, 0], b2: [0.5, 1] };
  const p = matrixFromBasis(basis);
  assert.deepEqual(p, [[2, 0.5], [0, 1]]);
  const x = [3, 2];
  const coords = matVec(inverse2(p), x);
  // The old scaled preset claimed coords [1, 1.5] for x=[3,2]; that reconstructs [2.75, 1.5].
  close(coords[0], 1);
  close(coords[1], 2);
  const rebuilt = matVec(p, coords);
  close(rebuilt[0], 3);
  close(rebuilt[1], 2);
  // Wrong direction P x is a different vector: the convention trap.
  const wrong = matVec(p, x);
  assert.ok(Math.hypot(wrong[0] - x[0], wrong[1] - x[1]) > 1);
});

test('similarity preserves trace, determinant, characteristic polynomial and eigenvalues', () => {
  const basis = { b1: [1, 2], b2: [-1, 1] };
  for (const op of OPERATORS) {
    const transformed = similarityTransform(op.matrix, basis);
    close(trace2(transformed), trace2(op.matrix), 1e-9);
    close(determinantMatrix(transformed), determinantMatrix(op.matrix), 1e-9);
    const a = characteristicCoefficients(op.matrix);
    const b = characteristicCoefficients(transformed);
    close(a.linear, b.linear, 1e-9);
    close(a.constant, b.constant, 1e-9);
    const ea = eigenvalues2(op.matrix);
    const eb = eigenvalues2(transformed);
    ea.forEach((value, i) => {
      // Defective (repeated) eigenvalues are sqrt(eps)-sensitive: the shear's
      // double eigenvalue splits by ~1e-8 in floating point. That is the
      // numerics talking, not a similarity failure.
      close(value.re, eb[i].re, 1e-6);
      close(Math.abs(value.im), Math.abs(eb[i].im), 1e-6);
    });
    // Same map: P A' [x]_B = A x for a sample vector.
    const x = [3, -1];
    const coords = solveCoordinates({ ...basis, vector: x });
    const viaBasis = matVec(matrixFromBasis(basis), matVec(transformed, coords));
    const direct = matVec(op.matrix, x);
    close(viaBasis[0], direct[0], 1e-9);
    close(viaBasis[1], direct[1], 1e-9);
  }
});

test('eigenbasis diagonalises the stretch operator', () => {
  const stretch = OPERATORS[0].matrix;
  const transformed = similarityTransform(stretch, EIGENBASIS);
  close(transformed[0][0], 3);
  close(transformed[1][1], 1);
  close(transformed[0][1], 0);
  close(transformed[1][0], 0);
});

test('defective shear has a repeated eigenvalue and cannot be diagonalised', () => {
  const shear = OPERATORS[1].matrix;
  const values = eigenvalues2(shear);
  close(values[0].re, 1);
  close(values[1].re, 1);
  // A - I has rank 1: only the x-axis is an eigenspace.
  const shifted = [[shear[0][0] - 1, shear[0][1]], [shear[1][0], shear[1][1] - 1]];
  close(determinantMatrix(shifted), 0);
  assert.ok(shifted.flat().some((v) => v !== 0));
  // In the Jordan basis (eigenvector + generalised eigenvector) it stays Jordan.
  const jordan = similarityTransform(shear, { b1: [1, 0], b2: [0, 1] });
  close(jordan[0][1], 1);
});

test('rotation has complex conjugate eigenvalues', () => {
  const values = eigenvalues2(OPERATORS[2].matrix);
  close(values[0].re, 0);
  close(Math.abs(values[0].im), 1);
  close(values[0].im, -values[1].im);
});

test('orthonormal basis: P^-1 = P^T; orthogonal scaled basis: inverse is scaled transpose', () => {
  const theta = Math.PI / 6;
  const orthonormal = { b1: [Math.cos(theta), Math.sin(theta)], b2: [-Math.sin(theta), Math.cos(theta)] };
  assert.ok(isOrthonormalBasis(orthonormal));
  const p = matrixFromBasis(orthonormal);
  const inv = inverse2(p);
  const transposed = transpose2(p);
  inv.flat().forEach((value, i) => close(value, transposed.flat()[i], 1e-12));
  close(conditionNumber2(orthonormal), 1, 1e-9);

  const orthogonal = { b1: [2, 0], b2: [0, 0.5] };
  assert.ok(isOrthogonalBasis(orthogonal));
  assert.ok(!isOrthonormalBasis(orthogonal));
  // Coordinates are just projections divided by squared lengths.
  const coords = solveCoordinates({ ...orthogonal, vector: [3, 2] });
  close(coords[0], 1.5);
  close(coords[1], 4);
});

test('dual basis extracts coordinates by dot products', () => {
  const basis = { b1: [1, 1], b2: [-1, 2] };
  const dual = dualBasis(basis);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  close(dot(dual[0], basis.b1), 1);
  close(dot(dual[0], basis.b2), 0);
  close(dot(dual[1], basis.b1), 0);
  close(dot(dual[1], basis.b2), 1);
  const x = [4, -2];
  const coords = solveCoordinates({ ...basis, vector: x });
  close(dot(dual[0], x), coords[0]);
  close(dot(dual[1], x), coords[1]);
});

test('near-parallel sweep: coordinates and kappa blow up as the angle closes', () => {
  const rows = nearParallelSweep({ vector: [0, 1], anglesDegrees: [90, 10, 1, 0.1] });
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].coordinateNorm > rows[i - 1].coordinateNorm);
    assert.ok(rows[i].kappa > rows[i - 1].kappa);
  }
  close(rows[0].coordinateNorm, 1, 1e-9);
  close(rows[0].kappa, 1, 1e-9);
  assert.ok(rows[3].coordinateNorm > 500);
  assert.ok(rows[3].kappa > 1000);
  // Huge opposite coordinates still reconstruct the modest vector: cancellation.
  const rebuilt = reconstruct({ ...rows[3].basis, coordinates: rows[3].coordinates });
  close(rebuilt[0], 0, 1e-6);
  close(rebuilt[1], 1, 1e-6);
  assert.throws(() => nearParallelSweep({ vector: [0, 1], anglesDegrees: [0] }), RangeError);
});

test('matrix helpers reject singular and malformed input', () => {
  assert.throws(() => inverse2([[1, 2], [2, 4]]), RangeError);
  assert.throws(() => matMul([[1, 2]], [[1, 0], [0, 1]]), TypeError);
  const product = matMul([[1, 2], [3, 4]], [[0, 1], [1, 0]]);
  assert.deepEqual(product, [[2, 1], [4, 3]]);
});
