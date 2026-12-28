import assert from 'node:assert/strict';
import test from 'node:test';
import { noncomplianceAudit } from './treatmentAuditModel.js';
import { buildEstimandLab } from './estimandModel.js';

const close = (a, b) => Math.abs(a - b) < 1e-10;

test('ITT dilutes the complier effect by the complier share; Wald recovers LATE not ATE', () => {
  const audit = noncomplianceAudit();
  assert.ok(close(audit.itt, 4));
  assert.ok(close(audit.firstStage, 0.4));
  assert.ok(close(audit.wald, 10));
  assert.ok(close(audit.ate, 5.2));
  assert.ok(audit.wald > audit.ate);
});

test('per-protocol and as-treated exceed every true effect under baseline selection', () => {
  const audit = noncomplianceAudit();
  assert.ok(close(audit.perProtocol, 14));
  assert.ok(audit.asTreated > audit.perProtocol);
});

test('homogeneous effects still leave as-treated biased by selection alone', () => {
  const audit = noncomplianceAudit({ complierEffect: 5, otherEffect: 5 });
  assert.ok(close(audit.ate, 5));
  assert.ok(close(audit.wald, 5));
  assert.ok(audit.asTreated > 14);
  assert.ok(audit.perProtocol > 11);
});

test('exclusion violation bias is delta over first stage, amplified by weak compliance', () => {
  const strong = noncomplianceAudit({ directEffect: 1 });
  const weak = noncomplianceAudit({ complierShare: 0.1, directEffect: 1 });
  assert.ok(close(strong.wald, 12.5));
  assert.ok(close(weak.wald, 20));
  assert.ok(close(weak.exclusionBias, 10));
});

test('defiers make Wald a contrast that equals neither LATE nor ATE', () => {
  const audit = noncomplianceAudit({ defierShare: 0.1 });
  assert.ok(close(audit.firstStage, 0.3));
  assert.ok(Math.abs(audit.wald - 12.6667) < 1e-3);
  assert.ok(!close(audit.wald, audit.late));
});

test('zero first stage leaves Wald undefined, not zero', () => {
  const audit = noncomplianceAudit({ complierShare: 0.1, defierShare: 0.1 });
  assert.ok(close(audit.firstStage, 0));
  assert.ok(Number.isNaN(audit.wald));
});

test('naive difference decomposes exactly into ATT plus selection bias', () => {
  const { metrics } = buildEstimandLab({
    responsiveShare: 0.35, highEffect: 14, lowEffect: 2,
    responsiveTreatmentRate: 0.8, otherTreatmentRate: 0.25, baselineGap: 10,
  });
  assert.ok(close(metrics.naiveDifference, metrics.att + metrics.selectionBias));
  assert.ok(Math.abs(metrics.selectionBias - 5.072) < 1e-3);
  assert.ok(metrics.naiveDifference > metrics.att);
  // ATE identity across the treated/control split.
  assert.ok(close(metrics.ate,
    metrics.treatedShare * metrics.att + metrics.controlShare * metrics.atc));
});

test('no baseline gap collapses the naive difference to ATT', () => {
  const { metrics } = buildEstimandLab({
    responsiveShare: 0.35, highEffect: 14, lowEffect: 2,
    responsiveTreatmentRate: 0.8, otherTreatmentRate: 0.25, baselineGap: 0,
  });
  assert.ok(close(metrics.selectionBias, 0));
  assert.ok(close(metrics.naiveDifference, metrics.att));
});
