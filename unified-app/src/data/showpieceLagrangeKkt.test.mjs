import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  SHIPPED, penaltySolve, solveLine,
} from '../animations/lagrange-kkt/kktModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['lagrange-kkt'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped tangency prices the budget at lambda 1.6', () => {
  assert.equal(controls.c, 1);
  assert.equal(controls.k, 4);
  assert.equal(config['lagrange-kkt'].sim.seed, 17);
  const sol = solveLine({ ...SHIPPED, c: controls.c, k: controls.k });
  assert.ok(Math.abs(sol.x - 0.4) < 1e-12 && Math.abs(sol.y - 0.6) < 1e-12);
  assert.ok(Math.abs(sol.lambda - 1.6) < 1e-12 && Math.abs(sol.f - 1.6) < 1e-12);
  assert.ok(Math.abs(sol.shadowPrice + 1.6) < 1e-12);
  const pen = penaltySolve({ ...SHIPPED, c: controls.c, k: controls.k, rho: 4 });
  assert.ok(Math.abs(pen.violation - 1 / 3) < 1e-12, `violation ${pen.violation}`);
});

test('showpiece contrast: slack budget switches lambda off', () => {
  const slack = solveLine({ ...SHIPPED, c: 4, k: controls.k });
  assert.equal(slack.active, false);
  assert.equal(slack.lambda, 0);
  assert.equal(slack.f, 0);
});
