import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCALE_TRAP_POINTS,
  TASK_SIGNAL_POINTS,
} from './pcaConstants.js';
import {
  bestThresholdAccuracy,
  classMeanGapOnComponent,
  covariance,
  explainedVarianceRatio,
  principalLoadings,
  sampleEigenSpread,
  standardize,
  uncenteredTrap,
  varianceAlongIsotropic,
  whiteningScales,
} from './pcaModel.js';

function closeTo(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

function sampleVariance(points, dimension) {
  const mean = points.reduce((sum, point) => sum + point[dimension], 0) / points.length;
  return points.reduce((sum, point) => sum + (point[dimension] - mean) ** 2, 0) / (points.length - 1);
}

test('PCA requires enough observations for covariance', () => {
  assert.throws(() => covariance([[1, 2]]), RangeError);
  assert.throws(() => standardize([[1, 2]]), RangeError);
});

test('standardization gives non-constant features unit sample variance', () => {
  const standardized = standardize(SCALE_TRAP_POINTS);
  closeTo(sampleVariance(standardized, 0), 1);
  closeTo(sampleVariance(standardized, 1), 1);
});

test('raw feature units can dominate PCA loadings while standardization balances this example', () => {
  const rawPca = covariance(SCALE_TRAP_POINTS);
  const standardizedPca = covariance(standardize(SCALE_TRAP_POINTS));
  const rawLoadings = principalLoadings(rawPca.angle).map(Math.abs);
  const standardizedLoadings = principalLoadings(standardizedPca.angle).map(Math.abs);

  assert.ok(rawLoadings[1] > 0.99);
  assert.ok(rawLoadings[0] < 0.01);
  closeTo(standardizedLoadings[0], standardizedLoadings[1]);
});

test('high explained variance can erase task-relevant class separation', () => {
  const points = TASK_SIGNAL_POINTS.map((item) => item.point);
  const pca = covariance(points);
  const pc1Gap = classMeanGapOnComponent(TASK_SIGNAL_POINTS, pca.angle);
  const pc2Gap = classMeanGapOnComponent(TASK_SIGNAL_POINTS, pca.angle + Math.PI / 2);

  assert.ok(explainedVarianceRatio(pca) > 0.98);
  closeTo(pc1Gap, 0);
  assert.ok(pc2Gap >= 0.5 - 1e-10);
});

test('uncentered PCA chases the mean past the flip point', () => {
  const small = uncenteredTrap(1);
  assert.equal(small.horizontal, false);
  closeTo(small.trueVarianceShare, 0.8);
  const large = uncenteredTrap(6);
  assert.equal(large.horizontal, true);
  closeTo(large.claimedShare, 37 / 41);
  closeTo(large.trueVarianceShare, 0.2);
  closeTo(large.flipAt, Math.sqrt(3));
});

test('isotropic covariance makes every direction a valid PC1', () => {
  for (const angle of [0, 0.3, 1.1, 2.9]) closeTo(varianceAlongIsotropic(angle), 1);
});

test('sample eigenvalues spread around identity truth within Marchenko-Pastur', () => {
  const spread = sampleEigenSpread(40, 80);
  assert.ok(spread.top > 2.4 && spread.top < spread.mpTop + 0.15, `top ${spread.top}`);
  assert.ok(spread.bottom < 0.25 && spread.bottom > 0);
  closeTo(spread.mpTop, (1 + Math.sqrt(0.5)) ** 2);
  const more = sampleEigenSpread(40, 400);
  assert.ok(more.top < spread.top, 'more rows, less spread');
});

test('whitening scales invert the spectrum and reconstruction is not downstream', () => {
  assert.deepEqual(whiteningScales([4, 1, 0.25, 0.01]), [0.5, 1, 2, 10]);
  const pca = covariance(TASK_SIGNAL_POINTS.map((item) => item.point));
  closeTo(bestThresholdAccuracy(TASK_SIGNAL_POINTS, pca.angle), 0.5);
  closeTo(bestThresholdAccuracy(TASK_SIGNAL_POINTS, pca.angle + Math.PI / 2), 1);
});
