import assert from 'node:assert/strict';
import test from 'node:test';
import {
  depthVsWidth,
  extrapolationError,
  interpolationCurve,
  trainXor,
} from './neuralNetworkAuditModel.js';

test('identical hidden units stay identical and cannot solve XOR', () => {
  const identical = trainXor({ identical: true });
  assert.equal(identical.maxUnitDifference, 0);
  assert.ok(identical.loss > 0.1, `loss ${identical.loss}`);
});

test('seeded random init breaks symmetry and solves XOR', () => {
  const random = trainXor({ identical: false });
  assert.ok(random.maxUnitDifference > 0.5);
  assert.ok(random.loss < 1e-6, `loss ${random.loss}`);
  assert.deepEqual(random.outputs.map((value) => Math.round(value)), [0, 1, 1, 0]);
});

test('depth buys pieces exponentially, shallow width pays linearly per piece', () => {
  const shallow = depthVsWidth(1);
  assert.equal(shallow.pieces, 2);
  assert.equal(shallow.shallowUnits, 1);
  const deep = depthVsWidth(10);
  assert.equal(deep.pieces, 1024);
  assert.equal(deep.shallowUnits, 1023);
  assert.equal(deep.shallowParameters, 3070);
  assert.equal(deep.deepParameters, 90);
});

test('interpolation peak sits at parameters = examples, then test error falls', () => {
  const curve = interpolationCurve();
  const at = (p) => curve.find((row) => row.parameters === p);
  assert.ok(at(40).trainMse < 1e-6, `train ${at(40).trainMse}`);
  assert.ok(at(40).testMse > at(36).testMse * 3, `peak ${at(40).testMse} vs ${at(36).testMse}`);
  assert.ok(at(100).testMse < at(40).testMse / 5, `recovery ${at(100).testMse}`);
  assert.ok(at(5).testMse < at(20).testMse, 'classical rise before the peak');
});

test('ReLU extrapolation is affine and unbounded while sin is not', () => {
  const near = extrapolationError(4);
  const far = extrapolationError(10);
  assert.ok(Math.abs(near.predicted - -0.774) < 0.01);
  assert.ok(far.predicted < -6);
  assert.ok(Math.abs(far.actual) <= 1);
});
