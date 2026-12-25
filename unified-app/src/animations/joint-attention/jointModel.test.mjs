import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  accounting, bindingTask, crossAttention, deltaForMass, jointAttention,
  modulate, paddingMass, planJoint, randomProbe, textGradientWrtImage, textMass,
} from './jointModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('joint rows sum to one and block masses complement', () => {
  const probe = randomProbe({});
  assert.ok(close(probe.masses.textToText + probe.masses.textToImage, 1, 1e-12));
  assert.ok(close(probe.masses.imageToText + probe.masses.imageToImage, 1, 1e-12));
  // Untrained mass roughly follows token share.
  assert.ok(Math.abs(probe.masses.imageToText - probe.tokenShareText) < 0.05);
  assert.ok(probe.masses.textToImage > 0.75);
});

test('separate stream weights matter; shared weights are a different model', () => {
  const text = [[1, 0], [0, 1]];
  const image = [[1, 1]];
  const eye = { q: [[1, 0], [0, 1]], k: [[1, 0], [0, 1]], v: [[1, 0], [0, 1]] };
  const scaled = { q: [[2, 0], [0, 2]], k: [[1, 0], [0, 1]], v: [[1, 0], [0, 1]] };
  const a = jointAttention(text, image, { text: eye, image: eye });
  const b = jointAttention(text, image, { text: scaled, image: eye });
  assert.notDeepEqual(a.text, b.text);
  a.weights.forEach((row) => assert.ok(close(row.reduce((s, x) => s + x, 0), 1, 1e-12)));
});

test('cross-attention text is frozen exactly, joint text moves', () => {
  const probe = randomProbe({});
  assert.equal(probe.textMoveCross, 0);
  assert.ok(probe.textMoveJoint > 1);
  const grad = textGradientWrtImage({});
  assert.equal(grad.cross, 0);
  assert.ok(Math.abs(grad.joint) > 0.01);
});

test('dilution law: equal logits give token share, delta inverts exactly', () => {
  assert.ok(close(textMass({ imageTokens: 4096, textTokens: 333 }), 333 / 4429, 1e-12));
  const delta = deltaForMass({ imageTokens: 4096, textTokens: 333 });
  assert.ok(close(delta, Math.log(4096 / 333), 1e-12));
  assert.ok(close(textMass({ imageTokens: 4096, textTokens: 333, delta }), 0.5, 1e-12));
  assert.ok(textMass({ imageTokens: 16384, textTokens: 333, delta }) < 0.25);
});

test('unmasked padding steals more than the real prompt at SD3 counts', () => {
  const pad = paddingMass({ imageTokens: 4096, textTokens: 77, padTokens: 256 });
  assert.ok(pad.pad > pad.real * 3);
  assert.ok(close(pad.real + pad.pad, 333 / 4429, 1e-12));
});

test('SD3 accounting: blocks, pairs, overheads', () => {
  const acct = accounting({});
  assert.equal(acct.jointPairs, 4429 ** 2);
  const total = Object.values(acct.blocks).reduce((s, x) => s + x, 0);
  assert.ok(close(total, 1, 1e-12));
  assert.ok(acct.blocks.imageImage > 0.85);
  assert.ok(acct.blocks.imageText > 0.06 && acct.blocks.imageText < 0.08);
  const coreOverhead = acct.jointCoreMacs / acct.selfPlusCrossCoreMacs - 1;
  assert.ok(coreOverhead > 0.07 && coreOverhead < 0.09);
  // Total forward matches the SD3 lesson's 4.46 TMACs.
  assert.ok(Math.abs(acct.jointTotalMacs / 1e12 - 4.46) < 0.01);
  assert.equal(acct.jointParamsPerLayerD2, 36);
  assert.equal(acct.crossParamsPerLayerD2, 22);
});

test('adaLN gate zero is identity; gate opens the modulation', () => {
  const x = [1, -2, 3, 0.5];
  const mod = { scale: [0.5, -0.2, 1, 0], shift: [0.1, 0.2, -0.3, 0.4], gate: 0 };
  assert.deepEqual(modulate(x, mod), x);
  const open = modulate(x, { ...mod, gate: 1 });
  assert.notDeepEqual(open, x);
});

test('binding: joint text binds, frozen text is chance, noise degrades', () => {
  const bind = bindingTask({});
  assert.ok(bind.jointAccuracy > 0.9);
  assert.ok(bind.crossAccuracy > 0.4 && bind.crossAccuracy < 0.6);
  assert.ok(bind.massOnTarget > 0.75);
  assert.ok(bindingTask({ noise: 0.9 }).jointAccuracy < bind.jointAccuracy - 0.15);
  assert.deepEqual(bindingTask({}), bindingTask({}));
});

test('cross-attention image rows are convex mixes of text values', () => {
  const text = [[1, 0], [0, 1]];
  const image = [[0.5, 0.5]];
  const eye = { q: [[1, 0], [0, 1]], k: [[1, 0], [0, 1]], v: [[1, 0], [0, 1]] };
  const out = crossAttention(text, image, { text: eye, image: eye });
  assert.deepEqual(out.text, text);
  assert.ok(close(out.image[0][0] + out.image[0][1], 1, 1e-12));
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = yaml['joint-attention'];
  const plan = planJoint({
    seed: entry.sim.seed,
    imageTokens: entry.sim.imageTokens,
    textTokens: entry.sim.textTokens,
  });
  // The plate's claim: at SD3 counts the conditioning block is small,
  // text needs a real logit advantage, core overhead is single-digit,
  // and bidirectional binding works where frozen text cannot.
  assert.equal(plan.jointPairs, 4429 ** 2);
  assert.ok(plan.imageTextShare < 0.08);
  assert.ok(plan.deltaForHalf > 2.4);
  assert.ok(plan.coreOverheadVsSelfCross < 0.1);
  assert.ok(plan.jointAccuracy > 0.9);
  assert.ok(plan.crossAccuracy < 0.6);
});
