import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHIPPED, buildMatrixCalculusLab, finiteDifferenceGradcheck, graphShapes,
  jacobianStorage, jvp, linearLayerBackward, logdetGradient, modeCost,
  quadraticForm, softmaxJacobian, softmaxProbabilities, softmaxVjp,
  traceLinearGradient, traceQuadraticGradient, transposeTrap, unbroadcast, vjp,
} from './matrixCalculusModel.js';

const close = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;
const matrixClose = (A, B, eps = 1e-12) => A.length === B.length
  && A.every((row, i) => row.every((v, j) => close(v, B[i][j], eps)));

test('quadratic gradient is (A + A^T)x, not 2Ax, for non-symmetric A', () => {
  const q = quadraticForm(SHIPPED.A, SHIPPED.x);
  assert.equal(q.value, 6);
  assert.deepEqual(q.grad, [5, -1, 3]);
  assert.deepEqual(q.naive2Ax, [2, 2, 6]);
  assert.ok(close(q.errorNorm, Math.sqrt(27)));
  assert.deepEqual(q.hessian, [[4, 1, 1], [1, 6, 2], [1, 2, 2]]);
  assert.equal(q.symmetric, false);
});

test('symmetrising A keeps value and gradient and makes 2Ax exact', () => {
  const lab = buildMatrixCalculusLab();
  assert.equal(lab.quadraticSymmetric.value, lab.quadratic.value);
  assert.deepEqual(lab.quadraticSymmetric.grad, lab.quadratic.grad);
  assert.equal(lab.quadraticSymmetric.errorNorm, 0);
});

test('transpose trap: same shape, orthogonal wrong gradient', () => {
  const trap = transposeTrap();
  assert.deepEqual(trap.correct, [[2, 4, 0], [-1, -2, 0], [1, 2, 0]]);
  assert.deepEqual(trap.transposed, [[2, -1, 1], [4, -2, 2], [0, 0, 0]]);
  assert.equal(trap.dotXD, 0);
  assert.equal(trap.cosine, 0);
  assert.ok(close(trap.differenceNorm, Math.sqrt(60)));
});

test('batch linear layer backward shapes and values', () => {
  const layer = linearLayerBackward(SHIPPED.batchX, SHIPPED.batchW, SHIPPED.batchDelta);
  assert.deepEqual(layer.dW, [[1, 3], [5, 0], [4, -2]]);
  assert.deepEqual(layer.dX, [[1, 0, 3], [-1, 2, 1], [0, 2, 4], [3, -2, 5]]);
  assert.deepEqual(layer.db, [4, 1]);
  assert.deepEqual(layer.shapes.dW, layer.shapes.W);
  assert.deepEqual(layer.shapes.dX, layer.shapes.X);
});

test('JVP and VJP are adjoints', () => {
  const lab = buildMatrixCalculusLab();
  assert.deepEqual(lab.adjoint.jvp, [3, -4, 1]);
  assert.deepEqual(lab.adjoint.vjp, [7, 1]);
  assert.equal(lab.adjoint.lhs, 5);
  assert.equal(lab.adjoint.rhs, 5);
  assert.deepEqual(jvp([[1, 2]], [3, 4]), [11]);
  assert.deepEqual(vjp([[1, 2]], [5]), [5, 10]);
});

test('mode cost flips between scalar loss and many outputs', () => {
  assert.deepEqual(modeCost(1000, 1), {
    inputs: 1000, outputs: 1, forwardPasses: 1000, reversePasses: 1,
    jacobianEntries: 1000, cheaper: 'reverse', ratio: 1000,
  });
  const vector = modeCost(3, 1000);
  assert.equal(vector.cheaper, 'forward');
  assert.equal(vector.forwardPasses, 3);
  assert.equal(vector.reversePasses, 1000);
  assert.equal(modeCost(4, 4).cheaper, 'tie');
});

test('trace gradients', () => {
  assert.deepEqual(traceLinearGradient([[1, 2], [3, 4]]), [[1, 2], [3, 4]]);
  const X = [[1], [-1], [2]];
  assert.deepEqual(traceQuadraticGradient(SHIPPED.A, X), [[5], [-1], [3]]);
});

test('logdet gradient is A^-T, silently different from A^-1', () => {
  const logdet = logdetGradient(SHIPPED.logdetA);
  assert.equal(logdet.det, 6);
  assert.ok(matrixClose(logdet.grad, [[0.5, 0], [-1 / 6, 1 / 3]]));
  assert.ok(matrixClose(logdet.naiveInverse, [[0.5, -1 / 6], [0, 1 / 3]]));
  assert.ok(close(logdet.differenceNorm, Math.sqrt(2) / 6));
  // Finite-difference check of one entry.
  const h = 1e-6;
  const bumped = [[2, 1 + h], [0, 3]];
  const fd = (logdetGradient(bumped).logAbsDet - logdetGradient([[2, 1 - h], [0, 3]]).logAbsDet) / (2 * h);
  assert.ok(close(fd, logdet.grad[0][1], 1e-9));
});

test('softmax VJP matches explicit Jacobian without forming it at scale', () => {
  const p = softmaxProbabilities(SHIPPED.softmaxLogits);
  const J = softmaxJacobian(p);
  const viaJacobian = J.map((row) => row.reduce((s, v, j) => s + v * SHIPPED.softmaxCotangent[j], 0));
  // J is symmetric, so J^T u = J u here.
  const viaVjp = softmaxVjp(p, SHIPPED.softmaxCotangent);
  viaVjp.forEach((v, i) => assert.ok(close(v, viaJacobian[i])));
  assert.ok(close(viaVjp.reduce((s, v) => s + v, 0), 0));
  const storage = jacobianStorage(50000);
  assert.equal(storage.entries, 2500000000);
  assert.equal(storage.bytes, 10000000000);
  assert.equal(storage.vjpEntries, 50000);
});

test('unbroadcast sums over broadcast axes', () => {
  assert.deepEqual(unbroadcast(SHIPPED.batchDelta, [1, 2]), [[4, 1]]);
  assert.deepEqual(unbroadcast(SHIPPED.batchDelta, [4, 1]), [[1], [1], [2], [1]]);
  assert.deepEqual(unbroadcast(SHIPPED.batchDelta, [1, 1]), [[5]]);
  assert.deepEqual(unbroadcast(SHIPPED.batchDelta, [4, 2]), SHIPPED.batchDelta);
});

test('gradcheck error is U-shaped in h', () => {
  const errors = [1e-2, 1e-5, 1e-8, 1e-12].map(
    (h) => finiteDifferenceGradcheck(SHIPPED.x, h).maxAbsError,
  );
  assert.ok(errors[1] < errors[0]);
  assert.ok(errors[1] < errors[2]);
  assert.ok(errors[2] < errors[3]);
  assert.ok(errors[1] < 1e-9);
  assert.ok(errors[3] > 1e-4);
});

test('graph shapes mirror forward and backward', () => {
  const graph = graphShapes(4, 6, 3);
  assert.equal(graph.parameters, 42);
  assert.deepEqual(graph.backward[1].shape, [3, 6]);
  assert.deepEqual(graph.backward[3].shape, [6, 4]);
  assert.equal(graph.cost.reversePasses, 1);
  assert.equal(graph.cost.forwardPasses, 4);
});

test('invalid inputs throw RangeError instead of silent fallback', () => {
  assert.throws(() => quadraticForm([[1, 2]], [1, 2]), RangeError);
  assert.throws(() => linearLayerBackward([[1, 2]], [[1], [2], [3]], [[1]]), RangeError);
  assert.throws(() => modeCost(0, 1), RangeError);
  assert.throws(() => modeCost(2.5, 1), RangeError);
  assert.throws(() => logdetGradient([[1, 2], [2, 4]]), RangeError);
  assert.throws(() => unbroadcast([[1, 2]], [3, 2]), RangeError);
  assert.throws(() => finiteDifferenceGradcheck(SHIPPED.x, 0), RangeError);
  assert.throws(() => finiteDifferenceGradcheck(SHIPPED.x, -1e-5), RangeError);
  assert.throws(() => graphShapes(0, 6, 3), RangeError);
  assert.throws(() => transposeTrap([1, 2], [1]), RangeError);
});
