import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ablation,
  directLogitAttribution,
  normGrowth,
  normInvariance,
  outlierDimension,
  superposition,
} from './residualAuditModel.js';

const close = (actual, expected, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tol, `${actual} vs ${expected}`);

test('superposition interference is ratio times sparsity, independent of width', () => {
  const narrow = superposition({ width: 256, ratio: 8, sparsity: 0.01 });
  const wide = superposition({ width: 4096, ratio: 8, sparsity: 0.01 });
  close(narrow.interferenceSd, Math.sqrt((2048 - 1) * 0.01 / 256), 1e-12);
  assert.ok(Math.abs(narrow.interferenceSd - wide.interferenceSd) < 0.01);
  close(wide.interferenceSd, Math.sqrt(0.08), 0.01);
  // Dense features: interference exceeds the unit signal.
  assert.ok(superposition({ width: 1024, ratio: 8, sparsity: 1 }).denseSd > 2.8);
});

test('frozen-norm attribution sums to the logit, naive normalization does not', () => {
  const dla = directLogitAttribution();
  close(dla.logit, 7 / Math.sqrt(3.5), 1e-12);
  close(dla.frozenSum, dla.logit, 1e-12);
  close(dla.naiveSum, 8, 1e-12);
});

test('LayerNorm is scale and shift invariant, RMSNorm only scale', () => {
  const inv = normInvariance();
  assert.ok(inv.lnScaleDiff < 1e-4);
  assert.ok(inv.lnShiftDiff < 1e-9);
  assert.ok(inv.rmsScaleDiff < 1e-4);
  assert.ok(inv.rmsShiftDiff > 0.5);
});

test('one outlier dimension dominates variance and compresses the rest', () => {
  const out = outlierDimension({ width: 1024, amplitude: 50 });
  close(out.sd, 1.854, 0.01);
  close(out.typicalAfterNorm, 0.539, 0.01);
  assert.ok(out.varianceShare > 0.7);
  // No outlier: ordinary dimensions pass through uncompressed.
  close(outlierDimension({ width: 1024, amplitude: 1 }).typicalAfterNorm, 1, 0.01);
});

test('ablation collateral and norm shock are exact', () => {
  const abl = ablation();
  close(abl.retainedReadout, 0.91, 1e-12);
  assert.equal(abl.zeroAblatedNorm, 8);
  close(abl.meanAblatedNorm, Math.sqrt(80), 1e-12);
});

test('pre-norm dilutes relatively, post-norm erases the coefficient', () => {
  const growth = normGrowth({ depth: 48, branchVariance: 0.1 });
  close(growth.streamStd, Math.sqrt(5.8), 1e-12);
  close(growth.preNormRelativeShare, 1 / Math.sqrt(5.8), 1e-12);
  close(growth.postNormCoefficient, (1 / Math.sqrt(1.1)) ** 48, 1e-12);
  assert.ok(growth.postNormCoefficient < 0.11);
});
