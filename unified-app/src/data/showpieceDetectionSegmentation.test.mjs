import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  GROUND_TRUTH, buildDetectionLab, meanAveragePrecision, nms,
} from '../animations/detection-segmentation/detectionModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['detection-segmentation'].controls.map((c) => [c.id, c.value]),
);
const lab = buildDetectionLab();

test('showpiece claim: shipped NMS 0.5 deletes the crowd partner, mAP50 0.833', () => {
  assert.equal(controls.nmsThreshold, 0.5);
  const result = nms(lab.predictions, controls.nmsThreshold);
  assert.ok(result.suppressed.some((p) => p.id === 'person-b-pred'));
  assert.ok(result.suppressed.some((p) => p.id === 'person-dup'));
  const mAP = meanAveragePrecision(result.kept, GROUND_TRUTH, 0.5).mAP;
  assert.ok(Math.abs(mAP - 5 / 6) < 1e-9);
});

test('showpiece remedy: NMS 0.6 keeps both people, mAP50 1.000', () => {
  const result = nms(lab.predictions, 0.6);
  assert.ok(result.kept.some((p) => p.id === 'person-a-pred'));
  assert.ok(result.kept.some((p) => p.id === 'person-b-pred'));
  assert.deepEqual(
    result.suppressed.map((p) => p.id).sort(),
    ['car-dup', 'person-dup'],
  );
  assert.equal(meanAveragePrecision(result.kept, GROUND_TRUTH, 0.5).mAP, 1);
});
