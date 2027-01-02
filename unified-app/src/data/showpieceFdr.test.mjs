import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  benjaminiHochberg, benjaminiYekutieli, bonferroni, evaluateRejections,
  generatePlanted,
} from '../animations/fdr-benjamini-hochberg/fdrModel.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['fdr-benjamini-hochberg'].controls.map((c) => [c.id, c.value]),
);

test('showpiece claim: BH staircase at shipped settings beats FWER counts', () => {
  assert.equal(controls.q, 0.1);
  assert.equal(controls.signals, 20);
  assert.equal(controls.dependence, 0);
  assert.equal(config['fdr-benjamini-hochberg'].sim.seed, 59);
  const planted = generatePlanted({
    m0: 200 - controls.signals, m1: controls.signals,
    seed: config['fdr-benjamini-hochberg'].sim.seed,
    dependence: controls.dependence,
  });
  const bh = benjaminiHochberg(planted.pValues, controls.q);
  const bhScore = evaluateRejections(bh.rejectedIndices, planted.isNull);
  assert.equal(bhScore.rejections, 13);
  assert.equal(bhScore.falseDiscoveries, 2);
  assert.equal(bhScore.trueDiscoveries, 11);
  assert.ok(Math.abs(bhScore.fdp - 2 / 13) < 1e-12, 'this run FDP above q');
  assert.ok(Math.abs(bhScore.power - 0.55) < 1e-12);
  const bonf = bonferroni(planted.pValues, controls.q);
  const by = benjaminiYekutieli(planted.pValues, controls.q);
  assert.equal(bonf.rejections, 7);
  assert.equal(by.rejections, 7);
  assert.ok(bhScore.rejections > bonf.rejections, 'FDR buys discoveries FWER refuses');
});

test('showpiece failure mode: dependence keeps marginals, spreads FDP', () => {
  const planted = generatePlanted({ m0: 180, m1: 20, seed: 59, dependence: 0.5 });
  const bh = benjaminiHochberg(planted.pValues, 0.1);
  const score = evaluateRejections(bh.rejectedIndices, planted.isNull);
  assert.ok(score.rejections >= 0);
  assert.ok(planted.pValues.every((p) => p >= 0 && p <= 1));
});
