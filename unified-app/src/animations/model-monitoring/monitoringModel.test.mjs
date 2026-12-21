import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SCENARIO, INCIDENT_HOUR } from './monitoringConfig.js';
import { buildMonitoringLab, generateMonitoringSeries, populationStabilityIndex } from './monitoringModel.js';

test('monitoring series is deterministic', () => {
  assert.deepEqual(generateMonitoringSeries('concept-drift'), generateMonitoringSeries('concept-drift'));
});

test('PSI is zero when distributions are identical', () => {
  const values = [-1.2, -0.5, 0.1, 0.7, 1.4];
  assert.equal(populationStabilityIndex(values, values), 0);
});

test('covariate shift raises PSI after the incident', () => {
  const lab = buildMonitoringLab({ ...DEFAULT_SCENARIO, scenarioId: 'covariate-shift', labelDelay: 8 });
  const after = lab.timeline.slice(INCIDENT_HOUR).map((row) => row.psi);
  assert.ok(after.some((value) => value > 0.2));
});

test('concept drift can hurt accuracy while PSI stays below a high drift threshold', () => {
  const lab = buildMonitoringLab({ ...DEFAULT_SCENARIO, scenarioId: 'concept-drift', labelDelay: 0, psiThreshold: 0.4 });
  const after = lab.timeline.slice(INCIDENT_HOUR);
  assert.ok(after.some((row) => row.accuracyDrop > 0.08));
  assert.ok(after.every((row) => row.psi < 0.4));
  assert.ok(after.some((row) => row.alerts.performance));
});

test('label delay postpones performance evidence', () => {
  const delayed = buildMonitoringLab({ ...DEFAULT_SCENARIO, scenarioId: 'concept-drift', currentHour: 10, labelDelay: 6, psiThreshold: 1 });
  assert.ok(delayed.visible.filter((row) => row.hour >= INCIDENT_HOUR).every((row) => !row.alerts.performance));
});

test('latency incident triggers the latency SLO without requiring labels', () => {
  const lab = buildMonitoringLab({ ...DEFAULT_SCENARIO, scenarioId: 'latency-incident', labelDelay: 8, latencyBudget: 260 });
  assert.ok(lab.timeline.slice(INCIDENT_HOUR).some((row) => row.alerts.latency));
});

import { DETECTOR_DEFAULTS } from './monitoringConfig.js';
import {
  buildDetectorLab,
  expectedNullPsi,
  familywiseFalseAlarm,
  jsDivergence,
  ksNormalShift,
  psiFromProportions,
  sliceSimpsonExample,
  wassersteinNormalShift,
} from './monitoringModel.js';

const detector = (patch) => buildDetectorLab({ ...DETECTOR_DEFAULTS, ...patch });
const byId = (lab, id) => lab.detectors.find((row) => row.id === id);

test('drift metrics: identities and known values', () => {
  const p = [0.2, 0.2, 0.2, 0.2, 0.2];
  assert.equal(psiFromProportions(p, p), 0);
  assert.equal(jsDivergence(p, p), 0);
  assert.ok(Math.abs(ksNormalShift(0)) < 1e-6);
  assert.ok(Math.abs(ksNormalShift(0.8) - 0.3108) < 1e-3);
  assert.equal(wassersteinNormalShift(-0.8), 0.8);
  assert.ok(jsDivergence(p, [0.6, 0.1, 0.1, 0.1, 0.1]) > 0);
});

test('expected null PSI falls with window size and doubles with estimated reference', () => {
  assert.ok(Math.abs(expectedNullPsi(5, 50) - 0.08) < 1e-12);
  assert.ok(Math.abs(expectedNullPsi(5, 50, 50) - 0.16) < 1e-12);
  assert.ok(expectedNullPsi(5, 200) < expectedNullPsi(5, 25));
});

test('family-wise false alarm compounds over features and checks', () => {
  assert.ok(Math.abs(familywiseFalseAlarm(0.01, 1) - 0.01) < 1e-12);
  assert.ok(familywiseFalseAlarm(0.01, 20 * 24) > 0.99);
});

test('null streams: fixed PSI 0.2 false-alarms far more than sigma detectors at 50 rows', () => {
  const lab = detector({ driftType: 'none' });
  assert.ok(byId(lab, 'psi').falseAlarmRate > 0.5);
  assert.ok(byId(lab, 'ewma').falseAlarmRate < 0.15);
  assert.ok(byId(lab, 'cusum').falseAlarmRate < byId(lab, 'psi').falseAlarmRate);
  assert.ok(Math.abs(lab.before.accuracy - lab.after.accuracy) < 0.01);
});

test('concept drift: input detectors stay at null rates, delayed performance detects', () => {
  const lab = detector({ driftType: 'concept', shift: 0.8 });
  const nul = detector({ driftType: 'none' });
  assert.ok(lab.after.accuracy < lab.before.accuracy - 0.08);
  assert.equal(byId(lab, 'ewma').detectionRate, byId(nul, 'ewma').detectionRate);
  assert.ok(byId(lab, 'performance').detectionRate > 0.9);
  assert.ok(byId(lab, 'performance').medianDelay > DETECTOR_DEFAULTS.labelDelay);
});

test('irrelevant covariate drift alarms inputs without moving accuracy', () => {
  const lab = detector({ driftType: 'irrelevant-covariate', shift: 0.8 });
  assert.ok(Math.abs(lab.before.accuracy - lab.after.accuracy) < 0.01);
  assert.ok(byId(lab, 'ewma').detectionRate > 0.95);
  assert.ok(byId(lab, 'score').detectionRate < 0.1);
});

test('data-quality break is seen by PSI/KS but not by mean detectors', () => {
  const lab = detector({ driftType: 'data-quality', shift: 0.8 });
  assert.ok(byId(lab, 'psi').detectionRate > 0.95);
  assert.ok(byId(lab, 'ks').detectionRate > 0.95);
  assert.ok(byId(lab, 'mean').detectionRate < 0.2);
  assert.ok(Math.abs(lab.before.accuracy - lab.after.accuracy) < 0.01);
});

test('larger windows calm PSI false alarms under the null', () => {
  const lab = detector({ driftType: 'none' });
  const small = lab.windowSweep[0];
  const large = lab.windowSweep[3];
  assert.ok(small.psi.falseAlarmRate > large.psi.falseAlarmRate);
  assert.ok(large.expectedNullPsi < small.expectedNullPsi);
});

test('stricter sigma threshold trades false alarms for detection', () => {
  const lab = detector({ driftType: 'relevant-covariate', shift: 0.3 });
  const loose = lab.sigmaSweep[0];
  const strict = lab.sigmaSweep[4];
  assert.ok(loose.ewma.falseAlarmRate > strict.ewma.falseAlarmRate);
  assert.ok(loose.ewma.detectionRate >= strict.ewma.detectionRate);
});

test('slice Simpson: aggregate rises while every slice falls', () => {
  const example = sliceSimpsonExample();
  assert.ok(example.after > example.before);
  assert.ok(example.slices.every((row) => row.afterAcc < row.beforeAcc));
});
