import assert from 'node:assert/strict';
import test from 'node:test';
import { trainContrastive } from '../animations/contrastive-learning/contrastiveModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: tau 0.2, batch 64, strength 1, infonce).
test('showpiece defaults: strong probe above the false-negative floor', () => {
  const lab = trainContrastive({ tau: 0.2, batch: 64, strength: 1, mode: 'infonce' });
  assert.ok(lab.probeAccuracy > 0.85, `probe ${lab.probeAccuracy}`);
  assert.ok(lab.loss > lab.lossFloor, `loss ${lab.loss} floor ${lab.lossFloor}`);
  assert.equal(lab.snapshots.length, 6);
});

test('showpiece failure modes: weak augmentation and no negatives', () => {
  const weak = trainContrastive({ tau: 0.2, batch: 64, strength: 0, mode: 'infonce' });
  assert.ok(weak.probeAccuracy < 0.6, `weak probe ${weak.probeAccuracy}`);
  const align = trainContrastive({ tau: 0.2, batch: 64, strength: 1, mode: 'align' });
  assert.ok(align.uniformity > -1.6, `align uniformity ${align.uniformity}`);
});
