import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calibratedPosterior,
  expectedCost,
  groupMetrics,
  labelBias,
  normalCdf,
  normalSf,
  ppvFromRates,
  selectiveLabels,
  solveThreshold,
  thresholdPolicies,
  thresholdSweep,
  tprGapUncertainty,
} from './fairnessModel.js';

const A = { prevalence: 0.3, separation: 1.5 };
const B = { prevalence: 0.1, separation: 1.2 };
const close = (x, y, tol = 1e-9) => Math.abs(x - y) < tol;

test('normal tail functions are accurate far out', () => {
  assert.ok(close(normalSf(0), 0.5, 1e-12));
  assert.ok(close(normalSf(1.96), 0.0249979, 1e-7));
  assert.ok(close(normalSf(6), 9.8659e-10, 1e-13));
  assert.ok(close(normalCdf(-2), 0.0227501, 1e-7));
  assert.ok(close(normalSf(2) + normalSf(-2), 1, 1e-12));
});

test('metric identities hold exactly', () => {
  const m = groupMetrics({ ...B, threshold: 0.75 });
  assert.ok(close(m.selectionRate, B.prevalence * m.tpr + (1 - B.prevalence) * m.fpr, 1e-12));
  assert.ok(close(m.ppv, ppvFromRates({ prevalence: B.prevalence, tpr: m.tpr, fpr: m.fpr }), 1e-12));
  assert.ok(close(m.accuracy, B.prevalence * m.tpr + (1 - B.prevalence) * (1 - m.fpr), 1e-12));
});

test('impossibility: equalized odds forces PPV apart when prevalence differs', () => {
  // Same separation, shared threshold => identical TPR and FPR.
  const a = groupMetrics({ ...A, threshold: 0.75 });
  const b = groupMetrics({ prevalence: 0.1, separation: 1.5, threshold: 0.75 });
  assert.ok(close(a.tpr, b.tpr, 1e-12) && close(a.fpr, b.fpr, 1e-12));
  assert.ok(a.ppv - b.ppv > 0.3); // 59.4% vs 27.5%
  assert.ok(a.selectionRate - b.selectionRate > 0.1); // demographic parity fails too
});

test('equal prevalence makes every criterion compatible at once', () => {
  const policies = thresholdPolicies({
    groupA: A, groupB: { prevalence: 0.3, separation: 1.5 }, referenceThreshold: 0.75,
  });
  for (const policy of policies) {
    assert.ok(Math.abs(policy.gaps.selectionRate) < 1e-9);
    assert.ok(Math.abs(policy.gaps.tpr) < 1e-9);
    assert.ok(Math.abs(policy.gaps.ppv) < 1e-9);
  }
});

test('near-perfect separation makes every criterion compatible', () => {
  const a = groupMetrics({ prevalence: 0.3, separation: 10, threshold: 5 });
  const b = groupMetrics({ prevalence: 0.1, separation: 10, threshold: 5 });
  assert.ok(Math.abs(a.ppv - b.ppv) < 1e-5);
  assert.ok(Math.abs(a.tpr - b.tpr) < 1e-6);
  assert.ok(Math.abs(a.selectionRate - 0.3) < 1e-6);
  assert.ok(Math.abs(b.selectionRate - 0.1) < 1e-6); // selection tracks prevalence
});

test('each constraint policy satisfies its own constraint exactly and breaks others', () => {
  const policies = thresholdPolicies({ groupA: A, groupB: B, referenceThreshold: 0.75, fnCost: 5 });
  const byId = Object.fromEntries(policies.map((p) => [p.id, p]));
  assert.ok(Math.abs(byId['demographic-parity'].gaps.selectionRate) < 1e-9);
  assert.ok(Math.abs(byId['equal-opportunity'].gaps.tpr) < 1e-9);
  assert.ok(Math.abs(byId['fpr-parity'].gaps.fpr) < 1e-9);
  assert.ok(Math.abs(byId['predictive-parity'].gaps.ppv) < 1e-9);
  // ...while the other gaps stay large.
  assert.ok(Math.abs(byId['demographic-parity'].gaps.ppv) > 0.3);
  assert.ok(Math.abs(byId['predictive-parity'].gaps.tpr) > 0.5);
  // Predictive parity buys accuracy by rejecting almost everyone in B,
  // and costs more once false negatives are expensive.
  assert.ok(byId['predictive-parity'].accuracy > byId.shared.accuracy);
  assert.ok(byId['predictive-parity'].cost > byId.shared.cost);
  assert.ok(byId['demographic-parity'].accuracy < byId.shared.accuracy);
});

test('no threshold zeroes selection, TPR and PPV gaps together', () => {
  const rows = thresholdSweep({ groupA: A, groupB: B, referenceThreshold: 0.75, points: 801 });
  const worst = (r) => Math.max(Math.abs(r.selectionGap), Math.abs(r.tprGap), Math.abs(r.ppvGap));
  assert.ok(Math.min(...rows.map(worst)) > 0.2);
});

test('unreachable targets return null instead of a fake threshold', () => {
  assert.equal(solveThreshold(B, 'ppv', 0.05), null); // PPV floor is prevalence
  assert.equal(solveThreshold(B, 'tpr', 1.5), null);
  assert.throws(() => solveThreshold(B, 'accuracy', 0.9));
});

test('proxy shift creates gaps with no group input and equal prevalence', () => {
  const plain = groupMetrics({ prevalence: 0.3, separation: 1.5, threshold: 0.75 });
  const proxied = groupMetrics({ prevalence: 0.3, separation: 1.5, shift: -0.4, threshold: 0.75 });
  assert.ok(plain.tpr - proxied.tpr > 0.13);
  assert.ok(plain.selectionRate - proxied.selectionRate > 0.11);
  assert.ok(proxied.ppv > plain.ppv); // stricter effective bar, higher precision
});

test('same score, different calibrated probability by group', () => {
  const pa = calibratedPosterior({ ...A, score: 0.75 });
  const pb = calibratedPosterior({ ...B, score: 0.75 });
  assert.ok(close(pa, 0.3, 1e-9)); // score at d/2 returns the prevalence
  assert.ok(pb < 0.13);
});

test('label bias understates PPV and overstates FPR against recorded labels', () => {
  const { truth, measuredPpv, measuredFpr, recordedPrevalence } = labelBias({
    prevalence: 0.1, separation: 1.2, threshold: 0.75, recordRate: 0.5,
  });
  assert.ok(close(recordedPrevalence, 0.05, 1e-12));
  assert.ok(close(measuredPpv, truth.ppv / 2, 1e-9));
  assert.ok(measuredFpr > truth.fpr);
  const clean = labelBias({ prevalence: 0.1, separation: 1.2, threshold: 0.75, recordRate: 1 });
  assert.ok(close(clean.measuredPpv, truth.ppv, 1e-12));
  assert.ok(close(clean.measuredFpr, truth.fpr, 1e-12));
});

test('selective labels show PPV where prevalence was expected', () => {
  const m = groupMetrics({ ...B, threshold: 0.75 });
  const s = selectiveLabels(m);
  assert.ok(close(s.observedPositiveRate, m.ppv, 1e-12));
  assert.ok(s.observedPositiveRate > 2 * s.truePrevalence);
  assert.ok(s.hiddenPositiveRate > 0 && s.hiddenPositiveRate < s.truePrevalence);
});

test('gap uncertainty shrinks like 1/sqrt(n) and swamps small subgroups', () => {
  const a = groupMetrics({ ...A, threshold: 0.75 });
  const b = groupMetrics({ ...B, threshold: 0.75 });
  const small = tprGapUncertainty({ a, b, nA: 200, nB: 200 });
  const large = tprGapUncertainty({ a, b, nA: 5000, nB: 5000 });
  assert.ok(close(small.halfWidth95 / large.halfWidth95, 5, 1e-9));
  assert.ok(small.halfWidth95 > Math.abs(small.gap)); // 200/group: gap is noise
  assert.ok(large.halfWidth95 < Math.abs(large.gap));
});

test('expected cost weights false negatives by the stated ratio', () => {
  const m = groupMetrics({ ...B, threshold: 0.75 });
  assert.ok(close(
    expectedCost(m, 5) - expectedCost(m, 1),
    4 * B.prevalence * (1 - m.tpr),
    1e-12,
  ));
  assert.throws(() => groupMetrics({ prevalence: 0, separation: 1, threshold: 0 }));
  assert.throws(() => groupMetrics({ prevalence: 0.5, separation: -1, threshold: 0 }));
});
