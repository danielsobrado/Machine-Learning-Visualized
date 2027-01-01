import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { buildMaeLab } from '../animations/masked-autoencoding/maeModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['masked-autoencoding'].controls.map((c) => [c.id, c.value]),
);
const lab = buildMaeLab();
const at = (ratio) => lab.sweep.find((row) => row.ratio === ratio);

test('showpiece claim: shipped 75% masking rewards shape, probe 0.987', () => {
  assert.equal(controls.maskingRatio, 0.75);
  const row = at(controls.maskingRatio);
  assert.equal(row.chosen, 'shape');
  assert.ok(row.shapeMse < row.textureMse);
  assert.ok(row.chosenProbe > 0.97);
  assert.equal(row.visible, 16);
});

test('showpiece contrast: 15% masking rewards copying, probe at chance; 95% starves', () => {
  assert.equal(at(0.15).chosen, 'texture');
  assert.ok(Math.abs(at(0.15).chosenProbe - 0.5) < 0.03);
  assert.ok(at(0.15).chosenMse < at(0.75).chosenMse); // easier loss, worse representation
  assert.ok(at(0.95).chosenProbe < at(0.75).chosenProbe - 0.1);
});
