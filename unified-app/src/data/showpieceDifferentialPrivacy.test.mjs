import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  laplacePdf, laplaceScale, laplaceSd, laplaceTv, membershipSuccess,
} from '../animations/differential-privacy/dpModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['differential-privacy'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped epsilon keeps neighbours close but not identical', () => {
  assert.equal(controls.epsilon, 1);
  const b = laplaceScale(1, controls.epsilon);
  assert.ok(Math.abs(laplaceTv(1, b) - 0.393) < 0.001);
  assert.ok(Math.abs(membershipSuccess(controls.epsilon) - 0.697) < 0.001);
  // The density ratio never crosses the e^epsilon bound the plate draws.
  for (const x of [50, 65, 72.5, 80, 110]) {
    assert.ok(laplacePdf(x, 73, b) / laplacePdf(x, 72, b) <= Math.exp(controls.epsilon) * (1 + 1e-12));
  }
});

test('showpiece contrast: budget drain across shipped query count', () => {
  assert.equal(controls.queries, 10);
  const perQueryRmse = laplaceSd(laplaceScale(1, 1 / controls.queries));
  assert.ok(Math.abs(perQueryRmse - 14.14) < 0.01, `rmse ${perQueryRmse}`);
  assert.ok(perQueryRmse > 9 * laplaceSd(laplaceScale(1, 1)));
});
