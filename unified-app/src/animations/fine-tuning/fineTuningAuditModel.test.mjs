import assert from 'node:assert/strict';
import test from 'node:test';
import { adapterParams, buildFineTuningAudit, mergedNorm, scheduleMeanFactor } from './fineTuningAuditModel.js';

test('adapter count and memory conventions at shipped defaults', () => {
  assert.equal(adapterParams(16), 16_777_216);
  const a = buildFineTuningAudit({ rank: 16, lrScale: 1, duplicateShare: 0.3, minorityShare: 0.05, overlapShare: 0.2 });
  assert.equal(a.memory.fullMixedGB, 112);
  assert.equal(a.memory.fullBf16GB, 84);
  assert.ok(Math.abs(a.memory.loraGB - 14.201) < 0.01);
  assert.ok(Math.abs(a.memory.qloraGB - 3.701) < 0.01);
  assert.ok(a.memory.loraGB > 14); // frozen bf16 base is a floor
});

test('doubling rank at fixed alpha halves scale', () => {
  const base = { lrScale: 1, duplicateShare: 0, minorityShare: 0.5, overlapShare: 0 };
  assert.equal(buildFineTuningAudit({ rank: 16, ...base }).alphaScale, 2);
  assert.equal(buildFineTuningAudit({ rank: 32, ...base }).alphaScale, 1);
});

test('schedule mean is half peak and forgetting is quadratic in LR', () => {
  assert.equal(scheduleMeanFactor(0.05), 0.5);
  const base = { rank: 16, duplicateShare: 0, minorityShare: 0.5, overlapShare: 0 };
  const one = buildFineTuningAudit({ lrScale: 1, ...base }).forgetting.oldLossIncrease;
  const two = buildFineTuningAudit({ lrScale: 2, ...base }).forgetting.oldLossIncrease;
  assert.ok(Math.abs(two / one - 4) < 1e-12);
});

test('duplicates, imbalance and leakage arithmetic', () => {
  const a = buildFineTuningAudit({ rank: 16, lrScale: 1, duplicateShare: 0.5, minorityShare: 0.05, overlapShare: 0.2 });
  assert.equal(a.data.unique, 5000);
  assert.equal(a.data.effectiveEpochs, 6);
  assert.ok(Math.abs(a.data.priorLogitShift - Math.log(0.05 / 0.95)) < 1e-12);
  assert.ok(Math.abs(a.data.observedAccuracy - 0.756) < 1e-12);
});

test('merged adapter norms follow cosine geometry', () => {
  assert.equal(mergedNorm(1), 2);
  assert.ok(Math.abs(mergedNorm(0) - Math.SQRT2) < 1e-12);
  assert.ok(Math.abs(mergedNorm(-0.5) - 1) < 1e-12);
});

test('checkpoint selection inflation at n=500, best of 20', () => {
  const a = buildFineTuningAudit({ rank: 16, lrScale: 1, duplicateShare: 0, minorityShare: 0.5, overlapShare: 0 });
  assert.ok(Math.abs(a.selection.sd - Math.sqrt(0.25 / 500)) < 1e-12);
  assert.ok(a.selection.inflation > 0.04 && a.selection.inflation < 0.045);
});
