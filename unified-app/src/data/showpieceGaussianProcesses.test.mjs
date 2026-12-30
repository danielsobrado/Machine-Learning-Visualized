import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGpLab } from '../animations/gaussian-processes/gpModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: rbf, lengthscale 0.15, noise 0.05).
test('showpiece defaults: honest band, BO finds the optimum', () => {
  const a = buildGpLab({ kernel: 'rbf', lengthscale: 0.15, noise: 0.05 });
  assert.ok(a.rmse < 0.15, `RMSE ${a.rmse}`);
  assert.equal(a.coverage95, 1);
  assert.ok(a.bo.boRegret < 0.01);
  assert.ok(a.bo.randomRegret > 5 * a.bo.boRegret + 0.03);
  assert.ok(a.nextX > 0.7 && a.nextX < 0.85, 'EI points at the true basin');
});

test('showpiece lengthscale extremes break in opposite directions', () => {
  const tiny = buildGpLab({ lengthscale: 0.02, noise: 0.05 });
  const huge = buildGpLab({ lengthscale: 0.8, noise: 0.05 });
  assert.ok(tiny.rmse > 0.5 && tiny.coverage95 === 1);
  assert.ok(huge.coverage95 < 0.3);
  assert.ok(huge.bo.boRegret > huge.bo.randomRegret);
});
