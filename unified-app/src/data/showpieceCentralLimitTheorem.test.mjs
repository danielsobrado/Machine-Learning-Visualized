import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  berryEsseenBound, cauchyMeanFacts, ksDistance, moments,
} from '../animations/central-limit-theorem/cltModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['central-limit-theorem'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped payout at n=30 keeps its shoulder', () => {
  assert.equal(controls.dist, 'payout');
  assert.equal(controls.n, 30);
  assert.equal(config['central-limit-theorem'].sim.seed, 11);
  const ks = ksDistance(controls.dist, controls.n);
  assert.ok(Math.abs(ks - 0.1141) < 5e-4, `KS ${ks}`);
  const be = berryEsseenBound(controls.dist, controls.n);
  assert.ok(Math.abs(be - 0.3466) < 5e-4, `BE ${be}`);
  assert.ok(ks < be, 'exact distance under the Berry-Esseen bound');
  const skewMean = moments(controls.dist).skewness / Math.sqrt(controls.n);
  assert.ok(Math.abs(skewMean - 0.722) < 1e-3, `skewness of mean ${skewMean}`);
});

test('showpiece contrasts: die hugs the curve, Cauchy never concentrates', () => {
  assert.ok(Math.abs(ksDistance('die', 30) - 0.0214) < 5e-4);
  assert.ok(ksDistance('die', 30) < ksDistance('payout', 30) / 5);
  for (const n of [1, 30, 100]) {
    assert.ok(Math.abs(cauchyMeanFacts(n).pAbsGreaterThan1 - 0.5) < 1e-15);
    assert.equal(cauchyMeanFacts(n).iqr, 2);
  }
});
