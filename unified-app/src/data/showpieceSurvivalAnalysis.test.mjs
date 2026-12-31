import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  PLANTED, censoringStudy, generateCohort, kaplanMeier, naiveEstimates,
  survivalAt, trueSurvival,
} from '../animations/survival-analysis/survivalAnalysisModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['survival-analysis'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: shipped censoring, KM on truth, naive markers off it', () => {
  assert.equal(controls.censorRate, 0.05);
  const cohort = generateCohort({ censorRate: controls.censorRate });
  const treated = cohort.filter((s) => s.x === 1);
  const km = survivalAt(kaplanMeier(treated), PLANTED.tau);
  const truth = trueSurvival(PLANTED.treatedHazard, PLANTED.tau);
  const naive = naiveEstimates(treated);
  assert.ok(Math.abs(km - truth) < 0.01, `km ${km} truth ${truth}`);
  assert.ok(naive.completeCase < truth - 0.08, `complete ${naive.completeCase}`);
  assert.ok(naive.censoredAsAlive > truth + 0.09, `alive ${naive.censoredAsAlive}`);
  assert.ok(naive.censoredBeforeTau > 100);
});

test('showpiece sweep: heavier censoring moves naive, not KM', () => {
  const [, shipped, heavy] = censoringStudy({});
  assert.ok(Math.abs(heavy.km - heavy.truth) < 0.01);
  assert.ok(heavy.completeCase < shipped.completeCase - 0.1);
  assert.ok(heavy.censoredAsAlive > shipped.censoredAsAlive + 0.1);
});
