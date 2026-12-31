import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alertBudgetOutcome, assumedRateThresholds, auc, baseRateCurve, cFactor,
  contaminationSweep, fitIsolationForest, knnScores, mahalanobisScores,
  makeNormals, makeTrain, precisionAtPrevalence, reconstructionScores,
  typeBreakdown,
} from './anomalyModel.js';

test('cFactor matches the isolation-forest normaliser', () => {
  assert.equal(cFactor(1), 0);
  assert.equal(cFactor(2), 1);
  // 2*H(255) - 2*255/256 with H(n) ~ ln n + gamma
  assert.ok(Math.abs(cFactor(256) - 10.2487) < 0.01);
});

test('auc handles ties and perfect separation', () => {
  assert.equal(auc([0, 1, 2], [3, 4]), 1);
  assert.equal(auc([0, 1, 2], [1]), 0.5);
  assert.equal(auc([5, 6], [0, 1]), 0);
});

test('precision is Bayes in prevalence, not a property of the scorer', () => {
  assert.ok(Math.abs(precisionAtPrevalence(0.9, 0.01, 0.05) - 0.045 / 0.0545) < 1e-12);
  assert.ok(Math.abs(precisionAtPrevalence(0.9, 0.01, 0.001) - 0.0009 / 0.01089) < 1e-12);
  assert.equal(precisionAtPrevalence(0, 0, 0.01), 0);
});

test('mahalanobis with identity covariance is squared distance', () => {
  // Four points with mean 0 and covariance exactly I.
  const train = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  assert.ok(Math.abs(mahalanobisScores(train, [[3, 4]])[0] - 25) < 1e-9);
});

test('reconstruction error vanishes on the principal axis', () => {
  const train = makeTrain(0);
  const onAxis = reconstructionScores(train, [[2, 2]])[0];
  const offAxis = reconstructionScores(train, [[2, -2]])[0];
  assert.ok(offAxis > 10 * onAxis);
});

test('knn score is the k-th neighbour distance', () => {
  const train = [[0, 0], [3, 0], [0, 4], [6, 8]];
  assert.equal(knnScores(train, [[0, 0]], 1)[0], 0);
  assert.equal(knnScores(train, [[0, 0]], 3)[0], 4);
});

test('isolation forest scores a far point above the centre', () => {
  const score = fitIsolationForest(makeTrain(0));
  const [centre, far] = score([[0, 0], [4, -4]]);
  assert.ok(far > centre);
  assert.ok(centre > 0 && far < 1);
});

test('base-rate collapse: AUC 0.997, precision 0.83 to 0.085 to 0.009', () => {
  const curve = baseRateCurve('mahalanobis', 'point');
  assert.ok(curve[0].auc > 0.99);
  assert.ok(Math.abs(curve[0].tpr - 0.905) < 0.02);
  const byP = Object.fromEntries(curve.map((r) => [r.prevalence, r]));
  assert.ok(byP[0.05].precision > 0.8);
  assert.ok(byP[0.001].precision < 0.1);
  assert.ok(byP[0.0001].precision < 0.02);
  // False alerts per 10k barely move; true alerts scale with prevalence.
  assert.ok(Math.abs(byP[0.05].fp - byP[0.0001].fp) < 10);
  assert.ok(byP[0.05].tp > 100 * byP[0.0001].tp);
});

test('anomaly type decides which scorer works, at a 1% FPR operating point', () => {
  const rows = typeBreakdown();
  // Contextual: reconstruction and Mahalanobis see the broken correlation;
  // isolation forest ranks well (AUC 0.96) yet catches almost nothing at
  // the operating point -- AUC hides where you will actually run.
  assert.ok(rows.contextual.reconstruction.tpr > 0.9);
  assert.ok(rows.contextual.mahalanobis.tpr > 0.75);
  assert.ok(rows.contextual.isolation.auc > 0.94);
  assert.ok(rows.contextual.isolation.tpr < 0.05);
  // Collective: every point-wise scorer misses at 1% FPR, and
  // reconstruction ranks the cluster below normals (it sits on the axis).
  for (const id of ['isolation', 'knn', 'mahalanobis', 'reconstruction']) {
    assert.equal(rows.collective[id].tpr, 0);
  }
  assert.ok(rows.collective.reconstruction.auc < 0.25);
  assert.ok(rows.collective.isolation.auc > 0.85);
  // The count test sees what point-wise scores cannot.
  assert.ok(rows.collectiveCount.withCluster.z > 10);
  assert.ok(Math.abs(rows.collectiveCount.clean.z) < 2);
});

test('contamination masks in scorer order: kNN, isolation, Mahalanobis, reconstruction', () => {
  const sweep = contaminationSweep();
  const at = (c) => sweep.find((r) => r.contamination === c);
  assert.equal(at(0).knn.tpr, 1);
  assert.equal(at(0.01).knn.tpr, 0); // 8 planted points are enough neighbours
  assert.ok(at(0.01).isolation.tpr > 0.6);
  assert.ok(at(0.05).isolation.tpr < 0.05);
  assert.equal(at(0.05).mahalanobis.tpr, 1);
  assert.ok(at(0.1).mahalanobis.tpr < 0.15);
  assert.ok(at(0.1).reconstruction.tpr > 0.9);
  assert.ok(at(0.2).reconstruction.tpr < 0.05);
  assert.ok(at(0.2).knn.auc < 0.1); // ranked below normals: learned as normal
});

test('alert budget caps recall and precision before any modelling', () => {
  const normals = makeNormals(50, 3);
  const outcome = alertBudgetOutcome(
    normals.map((p) => Math.abs(p[0])),
    normals.map((p) => Math.abs(p[0]) + 10),
    0.05,
    100,
  );
  assert.equal(outcome.maxRecall, 0.2); // 100 alerts, 500 anomalies per 10k
  assert.equal(outcome.maxPrecision, 1);
  const rare = alertBudgetOutcome([0, 1], [2, 3], 0.001, 500);
  assert.equal(rare.maxPrecision, 0.02); // 10 anomalies, 500 alerts per 10k
  assert.equal(rare.maxRecall, 1);
});

test('assumed-contamination threshold spends alerts the prevalence cannot fill', () => {
  const rows = assumedRateThresholds('mahalanobis', 0.001);
  const byAssumed = Object.fromEntries(rows.map((r) => [r.assumed, r]));
  assert.ok(byAssumed[0.05].alerts > 300);
  assert.ok(byAssumed[0.05].precision < 0.05);
  assert.ok(byAssumed[0.001].alerts < 30);
  assert.ok(byAssumed[0.001].precision > 0.4);
  assert.ok(byAssumed[0.001].tpr < byAssumed[0.05].tpr);
});
