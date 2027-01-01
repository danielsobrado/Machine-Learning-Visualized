import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  applyWindow, cosineTone, dft, leakage, magnitudes,
} from '../animations/complex-fourier/fourierModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['complex-fourier'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped integer tone is two mirror bars at N/2', () => {
  assert.equal(controls.cycles, 3);
  assert.equal(controls.window, 'rect');
  assert.equal(controls.angle, 90);
  const mags = magnitudes(dft(applyWindow(cosineTone(32, controls.cycles), controls.window)));
  assert.ok(Math.abs(mags[3] - 16) < 1e-9, `peak ${mags[3]}`);
  assert.ok(Math.abs(mags[29] - 16) < 1e-9, `mirror ${mags[29]}`);
  mags.forEach((m, k) => { if (k !== 3 && k !== 29) assert.ok(m < 1e-12, `bin ${k} ${m}`); });
  const leak = leakage(32, controls.cycles, controls.window);
  assert.ok(leak.outsideMainLobeShare < 1e-24);
  assert.ok(leak.farSidelobeDb < -100);
});

test('showpiece contrast: half-integer cycles leak, Hann cuts sidelobes', () => {
  // The caption's leakage claim at 3.5 cycles, N=32.
  const rect = leakage(32, 3.5, 'rect');
  const hann = leakage(32, 3.5, 'hann');
  assert.ok(Math.abs(rect.farSidelobeDb - -13.9) < 0.2, `${rect.farSidelobeDb}`);
  assert.ok(Math.abs(hann.farSidelobeDb - -30.9) < 0.2, `${hann.farSidelobeDb}`);
  assert.ok(rect.outsideMainLobeShare > 0.14);
  assert.ok(hann.outsideMainLobeShare < 0.03);
  // The price: Hann spreads even the integer tone (adjacent ratio 0.5).
  assert.ok(Math.abs(leakage(32, 3, 'hann').adjacentRatio - 0.5) < 1e-9);
});
