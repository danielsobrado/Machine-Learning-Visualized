import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEmLab } from '../animations/em-gaussian-mixtures/emModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: separated, full covariance, 3 components).
test('showpiece defaults: exact recovery, monotone likelihood, BIC finds truth', () => {
  const a = buildEmLab({ dataset: 'separated', k: 3, covarianceType: 'full' });
  assert.ok(a.ari > 0.99, `ARI ${a.ari}`);
  assert.equal(a.monotone, true);
  assert.equal(a.bicPick, 3);
  assert.equal(a.aicPick, 4, 'AIC overfits where BIC does not');
});

test('showpiece failure mode: spherical covariance cannot fit elongated truth', () => {
  const full = buildEmLab({ dataset: 'elongated', k: 2, covarianceType: 'full' });
  const spherical = buildEmLab({ dataset: 'elongated', k: 3, covarianceType: 'spherical' });
  assert.ok(full.ari > 0.9);
  assert.ok(spherical.fit.logLik < full.fit.logLik - 100);
});
