import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRopeAudit, floatSpacing, rotateVector } from './ropeAuditModel.js';

const audit = buildRopeAudit({ context: 8192, scale: 4, rotaryPercent: 100 });

test('spectrum: slowest wavelength is 2π·base^((d−2)/d), pairs never completing a turn', () => {
  assert.ok(Math.abs(audit.spectrum.lambdaLast - 2 * Math.PI * 10000 ** (126 / 128)) < 1e-6);
  assert.ok(Math.abs(audit.spectrum.lambdaLast - 54410.14) < 0.01);
  assert.equal(audit.spectrum.neverFullTurn, 14);
  assert.ok(Math.abs(audit.spectrum.slowestTurns - 0.1506) < 1e-3);
  assert.ok(Math.abs(audit.spectrum.envelopeAtOne - 0.9702) < 1e-3);
});

test('NTK slows the slowest pair by exactly 1/scale, mid pair less, pair 0 not at all', () => {
  assert.ok(Math.abs(audit.scaling.ntkSlowestRatio - 0.25) < 1e-12);
  assert.ok(Math.abs(audit.scaling.ntkMidRatio - 0.4945) < 1e-3);
  assert.ok(Math.abs(audit.scaling.ntkBase - 40889.94) < 0.1);
  assert.equal(audit.scaling.piNeighbourAngle, 0.25);
});

test('YaRN parts partition the pairs and rescale logits', () => {
  const { untouched, ramped, interpolated } = audit.scaling.yarn;
  assert.equal(untouched + ramped + interpolated, 64);
  assert.deepEqual([untouched, ramped, interpolated], [26, 24, 14]);
  assert.ok(Math.abs(audit.scaling.yarnAttentionScale - (0.1 * Math.log(4) + 1)) < 1e-12);
});

test('pairing conventions differ, permutation restores the score exactly', () => {
  assert.ok(Math.abs(audit.pairing.interleaved - audit.pairing.halfSplit) > 0.1);
  assert.ok(Math.abs(audit.pairing.permuted - audit.pairing.halfSplit) < 1e-12);
});

test('partial rotary leaves unrotated dims position-blind and preserves norm', () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8];
  const rotated = rotateVector(v, 100, { rotaryDims: 4 });
  assert.deepEqual(rotated.slice(4), [5, 6, 7, 8]);
  const norm = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0));
  assert.ok(Math.abs(norm(rotated) - norm(v)) < 1e-12);
  const half = buildRopeAudit({ rotaryPercent: 50 });
  assert.equal(half.partial.rotaryDims, 64);
  assert.ok(Math.abs(half.partial.scoreAtZero - half.partial.probeNormSq) < 1e-9);
});

test('precision: bf16 angle spacing dwarfs fp32; large-base theta underflows fp16 normals', () => {
  assert.equal(floatSpacing(8192, 7), 64);
  assert.ok(Math.abs(floatSpacing(8192, 23) - 0.0009765625) < 1e-12);
  assert.ok(audit.precision.thetaLast > audit.precision.fp16MinNormal);
  assert.ok(audit.precision.thetaLastLargeBase < audit.precision.fp16MinNormal);
  assert.equal(buildRopeAudit({ context: 131072 }).precision.fp16Overflows, true);
});

test('relative identity and norm hold at a context-sized shift', () => {
  assert.ok(audit.identity.scoreChange < 1e-9);
  assert.ok(audit.identity.normChange < 1e-12);
});
