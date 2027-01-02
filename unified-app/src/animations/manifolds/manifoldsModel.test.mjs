import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHIPPED, buildManifoldsLab, chartAreaDistortion, chordSphere,
  fisherGeodesicBernoulli, gaussianCurvatureCylinder, gaussianCurvatureSaddle,
  gaussianCurvatureSphere, geodesicSphere, localPcaReport, neighbourOverlap,
  rollArcLength, rollEuclidean, rollGeodesic, rollPcaReport, seededRoll,
  tangentProjection, tangentWalkError,
} from './manifoldsModel.js';

const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);

test('sphere geodesic vs chord at shipped settings', () => {
  close(geodesicSphere(2, Math.PI / 2), Math.PI);
  close(chordSphere(2, Math.PI / 2), 2.8284271247461903);
  close(geodesicSphere(2, Math.PI / 2) / chordSphere(2, Math.PI / 2), 1.1107207345395915);
  close(geodesicSphere(2, Math.PI), 2 * Math.PI);
  close(chordSphere(2, Math.PI), 4);
  assert.ok(geodesicSphere(2, 1) > chordSphere(2, 1), 'surface path exceeds shortcut');
  assert.throws(() => geodesicSphere(2, Math.PI + 0.1), RangeError);
  assert.throws(() => geodesicSphere(0, 1), RangeError);
});

test('Gaussian curvature: sphere positive, cylinder zero, saddle negative', () => {
  close(gaussianCurvatureSphere(2), 0.25);
  assert.equal(gaussianCurvatureCylinder(2), 0);
  close(gaussianCurvatureSaddle(2), -0.25);
  assert.throws(() => gaussianCurvatureCylinder(-1), RangeError);
});

test('tangent projection is exactly orthogonal to the radius', () => {
  assert.deepEqual(tangentProjection([2, 0, 0], [1, 3, 4]), [0, 3, 4]);
  const p = [1, 2, 2];
  const projected = tangentProjection(p, [3, -1, 0.5]);
  close(p.reduce((s, v, i) => s + v * projected[i], 0), 0);
  assert.throws(() => tangentProjection([0, 0, 0], [1, 0, 0]), RangeError);
});

test('tangent walk leaves the surface, priced exactly', () => {
  const walk = tangentWalkError(2, 0.5);
  close(walk.tangentDistance, 1);
  close(walk.heightAboveSurface, 0.2360679774997898);
  close(walk.angleError, 0.036352390999193906);
  close(walk.sagitta, 0.24483487621925448);
  assert.throws(() => tangentWalkError(2, Math.PI / 2), RangeError);
});

test('longitude/latitude chart distortion is sec(latitude), singular at poles', () => {
  close(chartAreaDistortion(0), 1);
  close(chartAreaDistortion(60), 2, 1e-12);
  close(chartAreaDistortion(80), 5.758770483143631);
  close(chartAreaDistortion(89), 57.29868849855063);
  assert.throws(() => chartAreaDistortion(90), RangeError);
  assert.throws(() => chartAreaDistortion(-90), RangeError);
});

test('roll arc length closed form matches numerical integration', () => {
  const thetaMax = 2 * Math.PI * SHIPPED.rollTurns;
  let numeric = 0;
  const steps = 200000;
  for (let i = 0; i < steps; i += 1) {
    const t = ((i + 0.5) / steps) * thetaMax;
    numeric += Math.sqrt((SHIPPED.rollR0 + SHIPPED.rollB * t) ** 2 + SHIPPED.rollB ** 2)
      * (thetaMax / steps);
  }
  close(rollArcLength(thetaMax), numeric, 1e-9);
  close(rollArcLength(thetaMax), 33.09853825471004, 1e-9);
  assert.throws(() => rollArcLength(-1), RangeError);
});

test('adjacent layers: Euclidean shortcut vs geodesic walk', () => {
  const theta = 2 * Math.PI;
  close(rollEuclidean(theta, 1.5, theta + 2 * Math.PI, 1.5), 0.5026548245743669);
  close(rollEuclidean(theta, 1.5, theta + 2 * Math.PI, 1.5), 2 * Math.PI * SHIPPED.rollB);
  close(rollGeodesic(theta, 1.5, theta + 2 * Math.PI, 1.5), 11.032131814670013, 1e-9);
  const ratio = rollGeodesic(theta, 1.5, theta + 2 * Math.PI, 1.5)
    / rollEuclidean(theta, 1.5, theta + 2 * Math.PI, 1.5);
  close(ratio, 21.94772888932617, 1e-9);
});

test('seeded roll: PCA cannot flatten it, unrolling is exact by construction', () => {
  const samples = seededRoll();
  assert.equal(samples.length, 600);
  const pca = rollPcaReport(samples);
  close(pca.varianceExplained[0], 0.42395682625899134, 1e-9);
  close(pca.varianceExplained[1], 0.39133744841427187, 1e-9);
  close(pca.varianceExplained[2], 0.18470572532673668, 1e-9);
  close(pca.reconstructionRmse2d, 0.8515287632951847, 1e-9);
  assert.ok(Math.abs(pca.correlationPc1TrueS) < 0.2,
    'PC1 barely tracks the true along-sheet coordinate');
  assert.ok(Math.abs(pca.correlationPc2TrueH) < 0.2,
    'PC2 barely tracks the true height coordinate');
  // Deterministic: same seed, same sample.
  assert.deepEqual(seededRoll(5, SHIPPED.seed), seededRoll(5, SHIPPED.seed));
});

test('neighbour overlap: shortcuts contaminate, density rescues', () => {
  close(neighbourOverlap(seededRoll()), 0.6893333333333329, 1e-9);
  close(neighbourOverlap(seededRoll(150, SHIPPED.seed)), 0.45866666666666683, 1e-9);
  assert.ok(neighbourOverlap(seededRoll(150, SHIPPED.seed)) < neighbourOverlap(seededRoll()),
    'sparser sampling lets cross-layer shortcuts into the neighbour lists');
  assert.throws(() => neighbourOverlap(seededRoll(5), 10), RangeError);
});

test('local PCA sees dimension 2 where global PCA sees 3', () => {
  const clean = localPcaReport({ noise: 0 });
  const noisy = localPcaReport({ noise: SHIPPED.noise });
  close(clean.thirdRatio, 0.006989760707410497, 1e-9);
  close(noisy.thirdRatio, 0.021083351940271562, 1e-9);
  assert.ok(noisy.thirdRatio > clean.thirdRatio, 'noise fills the third direction');
  assert.ok(clean.thirdRatio < 0.01, 'clean patch is two-dimensional up to curvature');
});

test('Fisher geodesic on Bernoulli distributions', () => {
  close(fisherGeodesicBernoulli(0.25, 0.75), Math.PI / 3);
  close(fisherGeodesicBernoulli(0.25, 0.75) / 0.5, 2.0943951023931953);
  assert.throws(() => fisherGeodesicBernoulli(0, 0.5), RangeError);
  assert.throws(() => fisherGeodesicBernoulli(0.5, 1), RangeError);
});

test('lab bundle pins the shipped headline numbers', () => {
  const lab = buildManifoldsLab();
  close(lab.shipped.geodesic, Math.PI);
  close(lab.shipped.chartDistortion, 2, 1e-12);
  close(lab.roll.layerRatio, 21.94772888932617, 1e-9);
  close(lab.fisher.geodesic, Math.PI / 3);
});
