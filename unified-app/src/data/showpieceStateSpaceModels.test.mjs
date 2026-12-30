import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSsmLab } from '../animations/state-space-models/ssmModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: delta 0.2, stateSize 16, selective).
test('showpiece defaults: selective recall near-exact, fixed Delta near prior', () => {
  const lab = buildSsmLab({ delta: 0.2, stateSize: 16, mode: 'selective' });
  assert.ok(lab.selective.recallRmse < 0.01, `selective ${lab.selective.recallRmse}`);
  assert.ok(lab.lti.recallRmse > 0.8, `lti ${lab.lti.recallRmse}`);
  assert.ok(Math.abs(lab.slowestHalfLife - 34.66) < 0.1);
});

test('showpiece failure mode: fixed Delta is a convolution, selective is not', () => {
  const lab = buildSsmLab({ delta: 0.2, stateSize: 16, mode: 'lti' });
  assert.ok(lab.convMaxDiff < 1e-12, `conv diff ${lab.convMaxDiff}`);
  assert.ok(lab.markerMovedDiff > 0.01, `marker diff ${lab.markerMovedDiff}`);
});
