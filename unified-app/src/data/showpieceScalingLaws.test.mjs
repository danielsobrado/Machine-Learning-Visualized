import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScalingLab } from '../animations/scaling-laws/scalingModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: logC 23.77, logRatio 1.3, besiroglu refit).
test('showpiece defaults: near-optimal split, Kaplan far off', () => {
  const a = buildScalingLab({ logC: 23.77, ratio: 10 ** 1.3, coeffSet: 'besiroglu' });
  assert.ok(a.optimal.ratio > 15 && a.optimal.ratio < 25);
  assert.ok(a.chosenPenalty < 0.001);
  assert.ok(a.kaplanPenalty > 0.05);
});

test('showpiece failure mode: printed coefficients move the optimum', () => {
  const printed = buildScalingLab({ logC: 23.77, ratio: 20, coeffSet: 'hoffmann' });
  assert.ok(printed.optimal.ratio > 50, `printed ratio ${printed.optimal.ratio}`);
});
