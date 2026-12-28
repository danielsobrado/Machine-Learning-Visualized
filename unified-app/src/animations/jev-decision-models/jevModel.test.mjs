import test from 'node:test';
import assert from 'node:assert/strict';
import {
  softmax, logLoss, brierScore, dilution, makeDecisions,
  calibrationBins, thresholdMetrics, latencyModel, buildJevLab,
} from './jevModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('softmax shares one budget and temperature only rescales confidence', () => {
  const p = softmax([2, 1, 0]);
  close(p.reduce((s, v) => s + v, 0), 1);
  close(p[0], 0.6652409557748218);
  const hot = softmax([2, 1, 0], 0.5);
  assert.ok(hot[0] > p[0]);
  assert.equal(hot.indexOf(Math.max(...hot)), 0);
});

test('proper scoring punishes confident errors without bound', () => {
  close(logLoss([0.9, 0.1], 0), -Math.log(0.9));
  assert.ok(logLoss([0.01, 0.99], 0) > 4.6);
  close(brierScore([1, 0], 0), 0);
  close(brierScore([0, 1], 0), 2);
});

test('an irrelevant option dilutes every existing probability', () => {
  const d = dilution([2, 1, 0], -1);
  close(d.topBefore, 0.6652409557748218);
  close(d.topAfter, 0.6439142598879724);
  d.after.slice(0, 3).forEach((p, i) => assert.ok(p < d.before[i]));
});

test('synthetic decisions are seeded and labels follow true probabilities', () => {
  const a = makeDecisions({});
  const b = makeDecisions({});
  assert.deepEqual(a.rows.map((r) => r.label), b.rows.map((r) => r.label));
  for (const row of a.rows) close(row.trueProbs.reduce((s, v) => s + v, 0), 1);
});

test('calibration bins and ECE are exact on a known set', () => {
  const scored = [
    { confidence: 0.9, correct: true }, { confidence: 0.9, correct: false },
    { confidence: 0.5, correct: true }, { confidence: 0.5, correct: false },
  ];
  const { bins, ece } = calibrationBins(scored, 5);
  assert.equal(bins[4].count, 2);
  close(bins[4].accuracy, 0.5);
  close(ece, 0.5 * 0.4 + 0.5 * 0);
});

test('threshold trades coverage for selective accuracy and cost', () => {
  const scored = [
    { confidence: 0.95, correct: true }, { confidence: 0.8, correct: false },
    { confidence: 0.4, correct: false }, { confidence: 0.3, correct: true },
  ];
  const all = thresholdMetrics(scored, 0);
  close(all.coverage, 1);
  close(all.expectedCost, (2 * 10) / 4);
  const strict = thresholdMetrics(scored, 0.9);
  close(strict.coverage, 0.25);
  close(strict.selectiveAccuracy, 1);
  assert.ok(strict.expectedCost < all.expectedCost);
  assert.equal(thresholdMetrics(scored, 1.1).selectiveAccuracy, null);
});

test('trained toy scorer beats chance and temperature moves log loss, not accuracy', () => {
  const lab = buildJevLab({});
  assert.ok(lab.base.accuracy > 0.55, `accuracy ${lab.base.accuracy}`);
  assert.ok(lab.base.accuracy < 0.75);
  const hot = buildJevLab({ temperature: 0.5 });
  close(hot.current.accuracy, lab.current.accuracy);
  assert.ok(hot.current.logLoss > lab.current.logLoss + 0.3);
  assert.ok(hot.calibration.ece > lab.calibration.ece + 0.1);
});

test('extra options raise log loss even when the winner never changes', () => {
  const lab = buildJevLab({});
  const diluted = buildJevLab({ extraOptions: 20 });
  close(diluted.current.accuracy, lab.current.accuracy);
  assert.ok(diluted.current.logLoss > lab.current.logLoss + 0.4);
});

test('abstaining at 0.7 cuts expected cost versus acting on everything', () => {
  const lab = buildJevLab({});
  assert.ok(lab.abstain.coverage < 1);
  assert.ok(lab.abstain.selectiveAccuracy > lab.current.accuracy);
  assert.ok(lab.abstain.expectedCost < lab.actAll.expectedCost);
});

test('latency model is a shape, with decision cost growing slower', () => {
  const one = latencyModel({ questions: 1 });
  const many = latencyModel({ questions: 20 });
  assert.ok(many.ratio > one.ratio);
});
