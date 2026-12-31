import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  buildQatLab, granularityExperiment,
} from '../animations/quantization-aware-training/qatModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['quantization-aware-training'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped 4-bit per-tensor crushes the quiet channels', () => {
  assert.equal(controls.bits, 4);
  assert.equal(controls.granularity, 'per-tensor');
  const gran = granularityExperiment(controls.bits);
  assert.ok(gran.quietZeroFractionPerTensor > 0.99);
  assert.ok(gran.perTensorScale / gran.quietOwnScale > 10);
  assert.ok(gran.quietPerTensorMse / gran.quietPerChannelMse > 100);
});

test('showpiece caption sweep: 2-bit PTQ cliff, QAT recovery, FP ceiling', () => {
  const lab = buildQatLab();
  const byBits = Object.fromEntries(lab.sweep.map((row) => [row.bits, row]));
  assert.ok(Math.abs(lab.fpAccuracy - 0.940) < 0.01);
  assert.ok(byBits[2].ptq < 0.80);
  assert.ok(byBits[2].ptqPerTensor < 0.56);
  assert.ok(byBits[2].qat > 0.90);
  assert.ok(byBits[4].ptq > 0.92);
});
