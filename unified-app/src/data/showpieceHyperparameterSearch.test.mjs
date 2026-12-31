import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { runBO, runRandomBO } from '../animations/hyperparameter-search/hyperModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['hyperparameter-search'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: GP-EI regret near 0.02, random far behind', () => {
  assert.equal(controls.trials, 30);
  assert.equal(controls.surrogate, 'fitted');
  const bo = runBO({ budget: controls.trials, seed: 7001 });
  const random = runRandomBO({ budget: controls.trials, seed: 7001 });
  assert.ok(bo.finalRegret > 0.01 && bo.finalRegret < 0.03, `bo ${bo.finalRegret}`);
  assert.ok(random.finalRegret > 0.1 && random.finalRegret < 0.2, `rand ${random.finalRegret}`);
  assert.ok(bo.finalRegret < random.finalRegret / 5);
});

test('showpiece failure mode: misspecified surrogate loses to random', () => {
  const broken = runBO({
    budget: controls.trials, seed: 7001, noise: 0.3, lengthscale: 1.2,
  });
  const random = runRandomBO({ budget: controls.trials, seed: 7001 });
  assert.ok(broken.finalRegret > random.finalRegret, `broken ${broken.finalRegret}`);
  assert.ok(broken.finalRegret > 0.2, `broken ${broken.finalRegret}`);
});
