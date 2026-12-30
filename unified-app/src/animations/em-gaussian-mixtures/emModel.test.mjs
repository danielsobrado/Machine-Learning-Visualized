import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adjustedRandIndex, bayesError, buildEmLab, fitGmm, generateMixture,
  parameterCount, responsibilities,
} from './emModel.js';

test('responsibilities are a distribution per point', () => {
  const { points } = generateMixture({});
  const resp = responsibilities(points, [0.5, 0.5], [[-1, 0], [1, 0]],
    [[[1, 0], [0, 1]], [[1, 0], [0, 1]]]);
  for (const r of resp) assert.ok(Math.abs(r[0] + r[1] - 1) < 1e-12);
});

test('log-likelihood is monotone and separated blobs recover exactly', () => {
  const a = buildEmLab({});
  assert.equal(a.monotone, true);
  assert.ok(a.ari > 0.99, `ARI ${a.ari}`);
  assert.ok(a.meanMaxResp > 0.99);
});

test('identical initial means never break symmetry: equals k=1 fit', () => {
  const bad = buildEmLab({ init: 'bad' });
  const one = buildEmLab({ k: 1 });
  assert.ok(Math.abs(bad.fit.logLik - one.fit.logLik) < 1e-6);
  assert.ok(Math.abs(bad.ari) < 0.05);
});

test('singularity: removing regularisation explodes likelihood on duplicates', () => {
  const floored = buildEmLab({ dataset: 'singularity', k: 3, reg: 1e-2 });
  const free = buildEmLab({ dataset: 'singularity', k: 3, reg: 0 });
  assert.equal(free.fit.singular, true);
  assert.ok(free.fit.logLik > 0, `logLik ${free.fit.logLik}`);
  assert.ok(free.fit.logLik > floored.fit.logLik + 300);
});

test('covariance type prices shape: spherical cannot fit elongated truth', () => {
  const full = buildEmLab({ dataset: 'elongated', k: 2, covarianceType: 'full' });
  const spherical = buildEmLab({ dataset: 'elongated', k: 2, covarianceType: 'spherical' });
  const tied = buildEmLab({ dataset: 'elongated', k: 2, covarianceType: 'tied' });
  assert.ok(full.ari > 0.9, `full ARI ${full.ari}`);
  assert.ok(spherical.ari < 0.75, `spherical ARI ${spherical.ari}`);
  assert.ok(tied.fit.logLik < spherical.fit.logLik);
  assert.ok(spherical.bicPick > 2, 'BIC tiles the shape with extra components');
});

test('BIC finds true k on separated data, AIC overfits; overlap defeats both', () => {
  const separated = buildEmLab({});
  assert.equal(separated.bicPick, 3);
  assert.equal(separated.aicPick, 4);
  const overlapping = buildEmLab({ dataset: 'overlapping', k: 2 });
  assert.equal(overlapping.bicPick, 1);
  assert.ok(overlapping.bayes > 0.15 && overlapping.bayes < 0.22);
  assert.ok(overlapping.meanMaxResp < 0.9, 'soft assignment stays honest');
});

test('parameter counts by covariance type', () => {
  assert.equal(parameterCount(3, 'full'), 17);
  assert.equal(parameterCount(3, 'diag'), 14);
  assert.equal(parameterCount(3, 'spherical'), 11);
  assert.equal(parameterCount(3, 'tied'), 11);
  assert.throws(() => parameterCount(3, 'banana'));
});

test('ARI and Bayes error known values', () => {
  assert.equal(adjustedRandIndex([0, 0, 1, 1], [1, 1, 0, 0]), 1);
  assert.ok(Math.abs(adjustedRandIndex([0, 0, 1, 1], [0, 1, 0, 1]) + 0.5) < 1e-12);
  const far = bayesError([
    { weight: 0.5, mean: [-3, 0], cov: [[0.25, 0], [0, 0.25]] },
    { weight: 0.5, mean: [3, 0], cov: [[0.25, 0], [0, 0.25]] },
  ]);
  assert.ok(far < 0.001);
});

test('random restarts sometimes trap; best likelihood wins', () => {
  const { points } = generateMixture({ seed: 4 });
  const trapped = fitGmm(points, { k: 3, init: 'random', seed: 4 });
  const seeded = fitGmm(points, { k: 3, init: 'plusplus', seed: 4 });
  assert.ok(seeded.logLik > trapped.logLik + 50);
});
