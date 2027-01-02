import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  countingFacts, hypothesisCounting,
} from '../animations/combinatorics/combinatoricsModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config.combinatorics.controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: counting tree leaves and the exact k! grouping', () => {
  assert.equal(controls.n, 20);
  assert.equal(controls.k, 6);
  assert.equal(controls.people, 23);
  assert.equal(config.combinatorics.sim.seed, 41);
  const facts = countingFacts({ n: controls.n, k: controls.k, people: controls.people });
  assert.equal(facts.ordered, 27907200n);
  assert.equal(facts.unordered, 38760n);
  assert.equal(facts.orderFactor, 720n);
  assert.equal(facts.ordered, facts.unordered * facts.orderFactor);
  assert.equal(facts.birthday.pairs, 253);
  assert.ok(Math.abs(facts.birthday.exact - 0.50730) < 5e-5, `exact ${facts.birthday.exact}`);
  assert.ok(Math.abs(facts.birthday.approx - 0.50000) < 5e-5, `approx ${facts.birthday.approx}`);
  assert.ok(facts.birthday.approx < facts.birthday.exact, 'approximation underestimates');
});

test('showpiece failure mode: searched class priced at single-hypothesis confidence', () => {
  const h = hypothesisCounting(20);
  assert.equal(h.labelings, 1048576n);
  assert.equal(h.uniformN, 3833);
  assert.equal(h.singleN, 1060);
  assert.ok(h.uniformN > 3.6 * h.singleN);
});
