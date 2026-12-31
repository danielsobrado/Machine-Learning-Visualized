import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  alertsPer10k, buildAnomalyLab, precisionAtPrevalence,
} from '../animations/anomaly-detection/anomalyModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['anomaly-detection'].controls.map((c) => [c.id, c.value]),
);
const PREVALENCE = { p5: 0.05, p1: 0.01, p01: 0.001 };

test('showpiece failure mode: shipped 0.1% prevalence, AUC 0.997, precision under 0.1', () => {
  assert.equal(controls.prevalence, 'p01');
  const lab = buildAnomalyLab({ scorer: 'mahalanobis', kind: 'point' });
  const r = lab.results.mahalanobis;
  assert.ok(r.auc > 0.99);
  const precision = precisionAtPrevalence(r.tpr, r.fpr, PREVALENCE[controls.prevalence]);
  assert.ok(precision < 0.1);
  const alerts = alertsPer10k(r.tpr, r.fpr, PREVALENCE[controls.prevalence]);
  assert.ok(alerts.fp > 10 * alerts.tp);
});

test('showpiece success mode: same scorer at 5% prevalence is mostly true alerts', () => {
  const lab = buildAnomalyLab({ scorer: 'mahalanobis', kind: 'point' });
  const r = lab.results.mahalanobis;
  assert.ok(precisionAtPrevalence(r.tpr, r.fpr, PREVALENCE.p5) > 0.8);
  // The plate sample at shipped prevalence holds about one anomaly.
  const nAnomaly = Math.max(1, Math.round(900 * PREVALENCE[controls.prevalence]));
  assert.equal(nAnomaly, 1);
});
