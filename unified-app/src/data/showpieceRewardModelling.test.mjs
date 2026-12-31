import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  REFERENCE_TRUE, buildRewardLab, policyOutcome,
} from '../animations/reward-modelling/rewardModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['reward-modelling'].controls.map((c) => [c.id, c.value]),
);
const PRESSURE = { gentle: 1.2, peak: 2.4, hard: 6 };

test('showpiece failure mode: shipped hard pressure, proxy up, true below reference', () => {
  assert.equal(controls.pressure, 'hard');
  const lab = buildRewardLab();
  const outcome = policyOutcome(lab.w, PRESSURE[controls.pressure]);
  assert.ok(outcome.proxy > 4, `proxy ${outcome.proxy}`);
  assert.ok(outcome.true < REFERENCE_TRUE, `true ${outcome.true}`);
  assert.ok(outcome.kl > 12 && outcome.kl < 14, `KL ${outcome.kl}`);
  assert.ok(outcome.mu[1] > 3, `mean length drift ${outcome.mu[1]} sigma`);
});

test('showpiece success mode: peak pressure keeps the true-reward gain', () => {
  const lab = buildRewardLab();
  const outcome = policyOutcome(lab.w, PRESSURE.peak);
  assert.ok(outcome.true > 0.2, `true ${outcome.true}`);
  assert.ok(Math.abs(outcome.true - lab.peak.true) < 0.01);
  assert.ok(lab.peak.kl > 1.5 && lab.peak.kl < 2.6, `peak KL ${lab.peak.kl}`);
  const gentle = policyOutcome(lab.w, PRESSURE.gentle);
  assert.ok(gentle.true > REFERENCE_TRUE && gentle.true < outcome.true);
});
