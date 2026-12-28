import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkpointing, clippingBias, fp16Range, jacobianSpectrum,
  noiseScale, residualGrowth, sigmoidCompensation,
} from './gradientAuditModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('mean gain 1 still separates singular values', () => {
  const s = jacobianSpectrum({ depth: 100, gain: 1.02 });
  close(s.top, 7.244646118252348, 1e-9);
  close(s.bottom, 0.13261955589475294, 1e-9);
  close(s.condition, 54.62728380723665, 1e-6);
  close(jacobianSpectrum({ depth: 100, gain: 1 }).condition, 1);
});

test('residual forward variance adds, gradient second moment multiplies', () => {
  const r = residualGrowth({ depth: 100, branchVariance: 0.1 });
  close(r.streamStd, Math.sqrt(11));
  close(r.rmsNorm, 117.39085287969579, 1e-6);
  close(residualGrowth({ depth: 100, branchVariance: 0.01 }).rmsNorm, Math.sqrt(1.01 ** 100));
});

test('clipping rotates the expected update', () => {
  const c = clippingBias();
  assert.deepEqual(c.mean, [1, 0.9]);
  assert.deepEqual(c.clippedMean, [0.1, 0.9]);
  close(c.meanAngle, 41.98721249581666, 1e-9);
  close(c.clippedAngle, 83.6598082540901, 1e-9);
});

test('fp16 limits and loss-scale window', () => {
  const f = fp16Range();
  close(f.minNormal, 6.103515625e-5);
  close(f.minSubnormal, 5.960464477539063e-8);
  assert.equal(f.max, 65504);
  assert.ok(f.scaledLarge > f.max);
  assert.ok(f.scaledSmall > f.minNormal);
});

test('noise scale and checkpoint accounting', () => {
  close(noiseScale().snr, 2);
  close(noiseScale().stepFactor, 1.25);
  const c = checkpointing({ depth: 100 });
  assert.equal(c.segment, 10);
  assert.equal(c.storedActivations, 20);
  close(c.computeRatio, 4 / 3);
});

test('sigmoid compensation saturates itself', () => {
  const s = sigmoidCompensation();
  close(s.fixedPoint, 0.9805898756751255, 1e-9);
  close(s.localDerivative, 0.07613348559426983, 1e-9);
});
