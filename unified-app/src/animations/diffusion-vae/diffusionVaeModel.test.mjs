import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  SD_LATENT_STD,
  SD_PRESETS,
  SD_SCALE,
  aggregateStats,
  agreementStats,
  blockAverageCeiling,
  classCentroids,
  compression,
  decodeTensor,
  latentScale,
  neighbourVote,
  snrComparison,
} from './diffusionVaeModel.js';

const readJson = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));
const vaeAsset = readJson('../../components/showpieces/assets/vae.json');
const digitsAsset = readJson('../../components/showpieces/assets/digits.json');
const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
const shipped = yaml['diffusion-vae'];

test('workspace arithmetic: SD1 is 48x, SD3 is 12x, ratio is 3f^2/channels', () => {
  const [sd1, sd3] = SD_PRESETS.map((preset) => compression(preset.side, preset.factor, preset.channels));
  assert.equal(sd1.latentSide, 64);
  assert.equal(sd1.latentNumbers, 16384);
  assert.equal(sd1.pixelNumbers, 786432);
  assert.equal(sd1.ratio, 48);
  assert.equal(sd3.latentSide, 128);
  assert.equal(sd3.latentNumbers, 262144);
  assert.equal(sd3.ratio, 12);
  for (const [side, factor, channels] of [[256, 4, 8], [1024, 8, 4], [512, 16, 32], [768, 8, 16]]) {
    const plan = compression(side, factor, channels);
    assert.equal(plan.ratio, (3 * factor * factor) / channels);
    assert.equal(plan.latentSide, side / factor);
    assert.equal(plan.positionsRatio, factor * factor);
  }
  // More channels at fixed f spend compression back: ratio halves per doubling.
  assert.equal(compression(512, 8, 8).ratio, compression(512, 8, 4).ratio / 2);
});

test('latent scale is the reciprocal spread, and 0.18215 implies sigma 5.49', () => {
  assert.ok(Math.abs(latentScale(SD_LATENT_STD) - SD_SCALE) < 1e-12);
  assert.ok(Math.abs(SD_LATENT_STD - 5.49) < 0.01);
  assert.equal(latentScale(1), 1);
});

test('forgetting the scale multiplies SNR by sigma^2 at every alphaBar', () => {
  for (const alphaBar of [0.05, 0.25, 0.5, 0.75, 0.95]) {
    const snr = snrComparison(alphaBar, SD_LATENT_STD);
    assert.ok(Math.abs(snr.ratio - SD_LATENT_STD ** 2) < 1e-9);
    assert.ok(Math.abs(snr.scaled - alphaBar / (1 - alphaBar)) < 1e-12);
    assert.ok(snr.effectiveAlphaBar > alphaBar);
    assert.ok(Math.abs(snr.scale - SD_SCALE) < 1e-12);
  }
  // The headline case: a step labelled half signal is really 97% signal.
  const half = snrComparison(0.5, SD_LATENT_STD);
  assert.equal(half.scaled, 1);
  assert.ok(Math.abs(half.unscaledShare - 0.968) < 0.002);
  // Unit spread needs no rescue.
  const unit = snrComparison(0.5, 1);
  assert.equal(unit.ratio, 1);
  assert.equal(unit.effectiveAlphaBar, 0.5);
});

test('toy asset aggregate: spread near 1, KL 4.78 nats, deviations included', () => {
  const stats = aggregateStats(vaeAsset);
  assert.equal(stats.count, vaeAsset.labels.length);
  assert.ok(Math.abs(stats.aggregateStd - 1.016) < 0.05, `aggregate std ${stats.aggregateStd}`);
  assert.ok(Math.abs(stats.scale - 0.984) < 0.05, `scale ${stats.scale}`);
  assert.ok(Math.abs(stats.kl - 4.78) < 0.25, `KL ${stats.kl}`);
  // The deviations are not decoration: aggregate spread exceeds means-only.
  assert.ok(stats.aggregateStd > stats.meansStd);
  assert.ok(stats.meanDeviation > 0.05);
  assert.ok(Math.abs(stats.mean[0]) < 0.05 && Math.abs(stats.mean[1]) < 0.05);
});

test('toy code measured against labels at shipped showpiece settings', () => {
  const agreement = agreementStats(vaeAsset, digitsAsset, {
    grid: shipped.sim.grid,
    reach: shipped.sim.reach,
    neighbours: shipped.sim.neighbours,
  });
  assert.ok(agreement.decodeAgreement > 0.90, `decode(mean) agreement ${agreement.decodeAgreement}`);
  assert.ok(Math.abs(agreement.decodeAgreement - 0.924) < 0.01);
  assert.ok(agreement.oneNnPurity > 0.90, `1NN purity ${agreement.oneNnPurity}`);
  assert.ok(Math.abs(agreement.oneNnPurity - 0.944) < 0.01);
  assert.ok(agreement.gridAgreement > 0.82, `grid agreement ${agreement.gridAgreement}`);
  assert.ok(Math.abs(agreement.gridAgreement - 0.860) < 0.01);
});

test('neighbour vote reports share and distance; far corners are flagged far', () => {
  const means = decodeTensor(vaeAsset.means);
  const centroids = classCentroids(means, vaeAsset.labels);
  assert.equal(centroids.length, 10);
  for (const centroid of centroids) {
    const vote = neighbourVote(centroid.point, means, vaeAsset.labels, shipped.sim.neighbours);
    assert.equal(vote.label, centroid.label);
    assert.ok(vote.share > 0.5, `centroid ${centroid.label} share ${vote.share}`);
    assert.ok(vote.nearestDistance < shipped.sim.farDistance);
  }
  const corner = neighbourVote(
    [shipped.sim.reach[0], shipped.sim.reach[1]],
    means,
    vaeAsset.labels,
    shipped.sim.neighbours,
  );
  assert.ok(corner.nearestDistance > shipped.sim.farDistance,
    `corner distance ${corner.nearestDistance} should exceed far threshold`);
});

test('block-average ceiling: coarser blocks lose more, monotonically', () => {
  const rows = [1, 2, 4, 8].map((block) => blockAverageCeiling(digitsAsset, block));
  assert.equal(rows[0].mse, 0);
  assert.equal(rows[0].latentNumbers, 64);
  for (let index = 1; index < rows.length; index += 1) {
    assert.ok(rows[index].mse > rows[index - 1].mse, `MSE at block ${rows[index].block}`);
    assert.ok(rows[index].oneNnAccuracy < rows[index - 1].oneNnAccuracy);
    assert.ok(rows[index].centroidAccuracy < rows[index - 1].centroidAccuracy);
    assert.equal(rows[index].latentNumbers, rows[index - 1].latentNumbers / 4);
  }
  // One number for a whole digit is chance level.
  assert.ok(rows[3].oneNnAccuracy < 0.2);
  assert.ok(rows[1].mse > 0.03 && rows[1].mse < 0.07);
});

test('shipped controls cover the probe, so the showpiece is not tap-only', () => {
  const controls = Object.fromEntries(shipped.controls.map((control) => [control.id, control]));
  assert.equal(controls.probeX.value, shipped.sim.start[0]);
  assert.equal(controls.probeY.value, shipped.sim.start[1]);
  assert.equal(controls.probeX.min, -shipped.sim.reach[0]);
  assert.equal(controls.probeX.max, shipped.sim.reach[0]);
  assert.equal(controls.probeY.min, -shipped.sim.reach[1]);
  assert.equal(controls.probeY.max, shipped.sim.reach[1]);
  assert.match(shipped.caption, /toy stand-in/);
  assert.match(shipped.caption, /KL weight 0\.35/);
});
