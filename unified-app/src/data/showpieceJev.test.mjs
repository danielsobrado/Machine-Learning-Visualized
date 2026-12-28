import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import { buildJevLab } from '../animations/jev-decision-models/jevModel.js';
import { headDistributions } from '../components/showpieces/sims/decisionFan.js';

const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const jev = config['jev-decision-models'];
const defaults = Object.fromEntries(jev.controls.map((c) => [c.id, c.value]));

test('jev showpiece claim at shipped settings: sharpening hurts calibration, not accuracy', () => {
  const base = buildJevLab(defaults);
  const sharp = buildJevLab({ ...defaults, temperature: 0.5 });
  assert.equal(sharp.current.accuracy, base.current.accuracy);
  assert.ok(sharp.current.logLoss > base.current.logLoss + 0.2);
  assert.ok(sharp.calibration.ece > base.calibration.ece);
});

test('jev showpiece abstention gate buys selective accuracy and lower cost', () => {
  const lab = buildJevLab(defaults);
  assert.ok(lab.abstain.coverage > 0.4 && lab.abstain.coverage < 0.7);
  assert.ok(lab.abstain.selectiveAccuracy > lab.current.accuracy);
  assert.ok(lab.abstain.expectedCost < lab.actAll.expectedCost);
});

test('jev heads are proper distributions and irrelevant options steal mass', () => {
  const heads = headDistributions(jev.sim, defaults);
  assert.deepEqual(heads.map((h) => h.id), ['choice', 'score', 'noul']);
  heads.forEach((h) => assert.ok(Math.abs(h.probs.reduce((s, v) => s + v, 0) - 1) < 1e-9));
  const diluted = headDistributions(jev.sim, { ...defaults, extraOptions: 20 });
  assert.ok(diluted[0].top < heads[0].top);
  assert.ok(diluted[0].extraMass > 0.2);
  assert.equal(diluted[1].top, heads[1].top);
});
