import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  RD_TAU, densityCounts, generateRd, generateSc, placeboSc, rdEstimate,
  scEstimate, scMeanEffect,
} from '../animations/regression-discontinuity-synthetic-control/quasiModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['regression-discontinuity-synthetic-control'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped sorting bunches density and biases the jump up', () => {
  assert.equal(controls.mode, 'rd');
  const points = generateRd({ seed: 7, n: 900, manipulation: controls.stress });
  const naive = rdEstimate(points, controls.bandwidth);
  const donut = rdEstimate(points, 0.35, { donut: 0.1 });
  assert.ok(naive.estimate > RD_TAU + 0.2, `naive ${naive.estimate}`);
  assert.ok(Math.abs(donut.estimate - RD_TAU) < Math.abs(naive.estimate - RD_TAU));
  assert.ok(densityCounts(points).ratio > 2);
});

test('showpiece contrast: synthetic gap recovers planted effect, placebo floor binds', () => {
  const clean = scEstimate(generateSc({ seed: 7 }));
  assert.ok(Math.abs(clean.meanGap - scMeanEffect()) < 0.25, `gap ${clean.meanGap}`);
  const contaminated = scEstimate(generateSc({ seed: 7, contamination: controls.stress }));
  assert.ok(contaminated.meanGap < clean.meanGap - 0.2,
    `contaminated ${contaminated.meanGap} vs clean ${clean.meanGap}`);
  const placebo = placeboSc(generateSc({ seed: 7 }));
  assert.equal(placebo.rank, 1);
  assert.equal(placebo.pValue, placebo.minPValue);
});
