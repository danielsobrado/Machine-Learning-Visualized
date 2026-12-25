import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  backdoor, buildLab, extraction, fgsm, labelFlipPoisoning,
  membershipInference, normCdf, normGeometry, normInv, pgd,
  planAttackPaths, predict, quantize, robustRadius, score,
  smoothingCertificate,
} from './securityModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const lab = buildLab({ epsilon: 0.3 });

test('norm geometry: per-coordinate budget sums over dimension', () => {
  const g = normGeometry({ dim: 784, epsilon: 0.03, weight: 0.01 });
  close(g.perCoordinate, 0.0003, 1e-12);
  close(g.maxScoreShiftLinf, 0.2352, 1e-12);
  close(g.linfBallL2Radius, 0.84, 1e-12);
  close(g.maxScoreShiftLinf / g.maxScoreShiftL2, 28, 1e-9);
  const r = robustRadius([3, 4], 2);
  close(r.linf, 2 / 7, 1e-12);
  close(r.l2, 0.4, 1e-12);
});

test('attacks respect the L-infinity budget exactly', () => {
  const { model } = lab.standard;
  lab.test.slice(0, 25).forEach(({ x, y }) => {
    [fgsm(model, x, y, 0.3), pgd(model, x, y, 0.3)].forEach((attacked) => {
      attacked.forEach((xi, j) => assert.ok(Math.abs(xi - x[j]) <= 0.3 + 1e-12));
    });
  });
});

test('PGD is at least as strong as FGSM and random search on the MLP', () => {
  assert.ok(lab.standard.pgd.robust <= lab.standard.fgsm.robust);
  assert.ok(lab.standard.pgd.robust < lab.standard.random.robust);
  assert.ok(lab.standard.pgd.attackSuccess > 0.1);
});

test('gradient masking: naive FGSM fails, adaptive attacks succeed', () => {
  assert.equal(lab.quantized.naiveFgsm.attackSuccess, 0);
  assert.ok(lab.quantized.adaptivePgd.attackSuccess > 0.1);
  assert.ok(lab.quantized.transferPgd.attackSuccess > 0.1);
  assert.ok(lab.quantized.random.attackSuccess > 0.1);
  // Quantization barely changes clean accuracy: it hid the gradient,
  // it did not move the boundary.
  assert.ok(Math.abs(lab.quantized.clean - lab.standard.pgd.clean) < 0.02);
});

test('adversarial training buys robustness at a clean-accuracy price', () => {
  assert.ok(lab.advTrained.pgd.robust > lab.standard.pgd.robust + 0.02);
  assert.ok(lab.advTrained.pgd.clean <= lab.standard.pgd.clean);
});

test('randomized smoothing certificate and abstention', () => {
  const { model } = lab.standard;
  const confident = lab.test.find(({ x, y }) => y * score(model, x) > 3);
  const cert = smoothingCertificate(model, confident.x, confident.y, 0.5);
  assert.equal(cert.abstain, false);
  assert.ok(cert.radius > 0.5);
  close(cert.radius, 0.5 * normInv(cert.pLower), 1e-9);
  // A point the base model gets wrong cannot be certified correct:
  // pA is the share of noisy draws voting for the true label.
  const wrong = lab.test.find(({ x, y }) => predict(model, x) !== y
    && y * score(model, x) < -2);
  const wrongCert = smoothingCertificate(model, wrong.x, wrong.y, 0.5);
  assert.equal(wrongCert.abstain, true);
  assert.equal(wrongCert.radius, 0);
});

test('label-flip poisoning degrades clean accuracy monotonically-ish', () => {
  const clean0 = labelFlipPoisoning(lab.train, lab.test, 0).clean;
  const clean30 = labelFlipPoisoning(lab.train, lab.test, 0.3).clean;
  assert.ok(clean30 < clean0 - 0.08, `${clean0} -> ${clean30}`);
});

test('backdoor: clean accuracy hides trigger success', () => {
  const honest = backdoor(lab.train, lab.test, 0);
  const poisoned = backdoor(lab.train, lab.test, 0.05);
  assert.ok(Math.abs(poisoned.clean - honest.clean) < 0.03);
  assert.ok(poisoned.triggerSuccess > honest.triggerSuccess + 0.3);
  assert.ok(poisoned.triggerSuccess > 0.5);
});

test('membership inference exact AUC and advantage', () => {
  const none = membershipInference({ memorization: 0, threshold: 0 });
  close(none.auc, 0.5, 1e-6);
  close(none.advantage, 0, 1e-6);
  const some = membershipInference({ memorization: 0.8, threshold: 0.4 });
  close(some.auc, normCdf(0.8 / Math.SQRT2), 1e-12);
  assert.ok(some.auc > 0.7 && some.advantage > 0.25);
});

test('extraction agreement rises with query budget', () => {
  const few = extraction(lab.standard.model, 100).agreement;
  const many = extraction(lab.standard.model, 2000).agreement;
  assert.ok(few > 0.9);
  assert.ok(many >= few);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = yaml['ml-security-robustness-track'];
  const controls = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planAttackPaths({
    epsilon: controls.epsilon, seed: entry.sim.seed, points: entry.sim.points,
  });
  assert.equal(plan.paths.length, entry.sim.points);
  // The plate's claim: quantized pipeline looks perfect naively and
  // falls to the adaptive attack, near the undefended robust rate.
  assert.ok(plan.quantizedNaive > 0.85);
  assert.ok(plan.quantizedAdaptive < plan.quantizedNaive - 0.08);
  assert.ok(Math.abs(plan.quantizedAdaptive - plan.standardRobust) < 0.05);
  assert.ok(plan.paths.some((p) => p.pgdFlipped));
});
