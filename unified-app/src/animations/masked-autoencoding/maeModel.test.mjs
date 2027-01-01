import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildMaeLab, centeringUpdate, encoderCompute, evaluateRatio,
  generateDataset, maskSet, maskedCount, predictImage, reconstructionLoss,
  softmaxTemperature,
} from './maeModel.js';

const lab = buildMaeLab();
const at = (ratio) => lab.sweep.find((row) => row.ratio === ratio);

test('masking counts are exact and nested masks only hide more', () => {
  assert.equal(maskedCount(0.75), 48);
  assert.equal(maskedCount(0.15), 10); // round(9.6)
  assert.equal(maskedCount(0), 0);
  assert.equal(maskedCount(1), 64);
  assert.throws(() => maskedCount(1.2), RangeError);
  const [image] = generateDataset({ images: 1 });
  const small = maskSet(image.permutation, 0.25);
  const large = maskSet(image.permutation, 0.75);
  for (const i of small) assert.ok(large.has(i));
});

test('reconstruction loss is masked-only and undefined when nothing is masked', () => {
  const target = [1, 2, 3, 4];
  const prediction = [100, 2, 5, 100]; // visible errors must not count
  assert.equal(reconstructionLoss(prediction, target, new Set([1, 2])), 2);
  assert.equal(reconstructionLoss(prediction, target, new Set()), null);
});

test('predictors read visible patches only: changing masked values changes nothing', () => {
  const [image] = generateDataset({ images: 1 });
  const masked = maskSet(image.permutation, 0.75);
  const before = predictImage(image.x, masked);
  const corrupted = image.x.map((v, i) => (masked.has(i) ? v + 1000 : v));
  const after = predictImage(corrupted, masked);
  assert.deepEqual(after.texturePrediction, before.texturePrediction);
  assert.deepEqual(after.shapePrediction, before.shapePrediction);
  assert.equal(after.shapeEstimate, before.shapeEstimate);
});

test('sweep: texture wins low masking, shape wins at 75%, probe peaks then falls', () => {
  assert.equal(at(0.15).chosen, 'texture');
  assert.equal(at(0.5).chosen, 'texture');
  assert.equal(at(0.75).chosen, 'shape');
  assert.ok(at(0.15).textureMse < at(0.15).shapeMse - 0.2);
  assert.ok(at(0.75).shapeMse < at(0.75).textureMse);
  // Reconstruction gets harder as masking rises, even for the winner.
  assert.ok(at(0.95).chosenMse > at(0.75).chosenMse);
  assert.ok(at(0.75).chosenMse > at(0.15).chosenMse);
  // The rewarded feature carries no class signal until the crossover.
  assert.ok(Math.abs(at(0.15).chosenProbe - 0.5) < 0.03);
  assert.ok(Math.abs(at(0.5).chosenProbe - 0.5) < 0.03);
  assert.ok(at(0.75).chosenProbe > 0.97);
  assert.ok(at(0.95).chosenProbe < at(0.75).chosenProbe - 0.1);
  // Shape feature itself is informative throughout; loss pressure, not
  // information, is what changes at low masking.
  assert.ok(at(0.15).shapeProbe > 0.99);
});

test('latent target has no texture floor; pixel target does', () => {
  assert.ok(Math.abs(lab.pixelFloor - 1.64) < 1e-9);
  assert.ok(Math.abs(lab.latentVariance - 0.36) < 1e-9);
  assert.ok(at(0.75).latentMse < 0.15);
  assert.ok(at(0.75).shapeMse > lab.pixelFloor); // floor plus estimation error
  assert.ok(at(0.95).latentMse > at(0.75).latentMse);
});

test('visible-only encoder compute at 75% masking of 196 tokens', () => {
  const compute = encoderCompute(196, 0.75, 0.5);
  assert.equal(compute.visible, 49);
  assert.equal(compute.attentionPairs, 2401);
  assert.equal(compute.fullAttentionPairs, 38416);
  assert.equal(compute.attentionRatio, 1 / 16);
  assert.equal(compute.tokenRatio, 1 / 4);
  assert.ok(Math.abs(compute.totalRatio - 0.15625) < 1e-12);
  assert.ok(Math.abs(compute.speedup - 6.4) < 1e-9);
  assert.equal(encoderCompute(196, 0).speedup, 1);
  assert.equal(encoderCompute(196, 1).speedup, null); // no visible tokens: undefined, not infinite
});

test('edge ratios stay honest: no mask, no visible patches', () => {
  const dataset = generateDataset({ images: 40 });
  const none = evaluateRatio(dataset, 0);
  assert.equal(none.textureMse, null);
  assert.equal(none.chosen, null);
  const all = evaluateRatio(dataset, 1);
  assert.equal(all.visible, 0);
  assert.equal(all.shapeMse, null);
  assert.equal(all.shapeProbe, null);
  assert.ok(all.textureMse > 0); // predicting the prior mean 0
});

test('softmax with temperature and centering: exact identities', () => {
  const probs = softmaxTemperature([2, 0, 0], 0.1);
  assert.ok(Math.abs(probs.reduce((s, p) => s + p, 0) - 1) < 1e-12);
  // A shared bias added to every logit is removed exactly by centering.
  const base = [2, 0, -1, 0.5];
  const biased = base.map((z, i) => z + [3, 0, 0, 0][i]);
  const center = [3, 0, 0, 0];
  assert.deepEqual(
    softmaxTemperature(biased, 0.5, center).map((p) => p.toFixed(12)),
    softmaxTemperature(base, 0.5).map((p) => p.toFixed(12)),
  );
  // Shift invariance and the uniform limit.
  assert.deepEqual(
    softmaxTemperature(base.map((z) => z + 10), 1).map((p) => p.toFixed(12)),
    softmaxTemperature(base, 1).map((p) => p.toFixed(12)),
  );
  const uniform = softmaxTemperature(base, 1e9);
  uniform.forEach((p) => assert.ok(Math.abs(p - 0.25) < 1e-6));
  assert.throws(() => softmaxTemperature(base, 0), RangeError);
  const updated = centeringUpdate([0, 0], [2, 4], 0.9);
  assert.ok(Math.abs(updated[0] - 0.2) < 1e-12 && Math.abs(updated[1] - 0.4) < 1e-12);
});

test('DINO regimes: sharpening alone collapses usage, centering alone stays soft, both balance', () => {
  const byId = Object.fromEntries(lab.dino.regimes.map((r) => [r.id, r]));
  assert.ok(byId['sharpen-only'].maxUsage > 0.5); // one prototype takes most mass
  assert.ok(byId['sharpen-only'].argmaxAccuracy < 0.65);
  assert.ok(byId['center-only'].maxUsage < 0.14); // balanced usage...
  assert.ok(byId['center-only'].entropy > 1.5); // ...but soft targets
  assert.ok(byId.both.maxUsage < 0.14);
  assert.ok(byId.both.entropy < 0.05); // sharp and balanced
  assert.ok(byId.both.argmaxAccuracy > 0.99);
  assert.ok(Math.abs(byId.uniform.entropy - Math.log(8)) < 0.01);
  assert.ok(byId.uniform.meanMaxProb < 0.14);
});

test('dataset generation is seeded and reproducible', () => {
  const first = generateDataset({ images: 3 });
  const second = generateDataset({ images: 3 });
  assert.deepEqual(first, second);
  assert.equal(TOY.patches, TOY.grid * TOY.grid);
});
