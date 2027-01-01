import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  fictitiousPlay, regretMatching,
} from '../animations/multi-agent-games/gamesModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['multi-agent-games'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped regret matching average converges, last iterate cycles', () => {
  assert.equal(controls.method, 'regret');
  const rm = regretMatching({ steps: 10000 });
  assert.ok(rm.averageExploitability < 0.011, `average ${rm.averageExploitability}`);
  assert.ok(rm.snapshots[100].averageExploitability > 0.1);
  assert.ok(rm.minLastExploitabilitySecondHalf > 0.3,
    `min last ${rm.minLastExploitabilitySecondHalf}`);
  assert.ok(Math.abs(rm.maxLastExploitabilitySecondHalf - 1) < 1e-6);
});

test('showpiece contrast: fictitious play average spirals in, last iterate stays pure', () => {
  const fp = fictitiousPlay({ steps: 10000 });
  assert.ok(fp.averageExploitability < 0.005, `average ${fp.averageExploitability}`);
  assert.equal(fp.lastExploitability, 1);
  for (const t of [100, 1000, 10000]) {
    assert.equal(fp.snapshots[t].lastExploitability, 1);
  }
});
