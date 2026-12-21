import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTransform,
  averageRanks,
  buildSpearmanLab,
  discordantPointSweep,
  gaussianCopulaRelations,
  generateData,
  hasTies,
  kendallTauB,
  naiveShortcutValue,
  noTiesShortcut,
  pearsonCorrelation,
  permutationTest,
  spearmanCorrelation,
  strictlyIncreasingTransform,
} from './spearmanModel.js';
import { SPEARMAN_PRESETS } from './spearmanConfig.js';

test('average ranks correctly handle ties', () => {
  assert.deepEqual(averageRanks([10, 10, 30, 20]), [1.5, 1.5, 4, 3]);
  assert.equal(hasTies([1, 1, 2]), true);
});

test('perfect monotonic nonlinear relationship has Spearman rho one', () => {
  const preset = SPEARMAN_PRESETS.find((item) => item.id === 'monotonic-nonlinear');
  assert.ok(Math.abs(spearmanCorrelation(preset.x, preset.y) - 1) < 1e-12);
  assert.ok(pearsonCorrelation(preset.x, preset.y) < 1);
});

test('strictly increasing transforms leave Spearman unchanged', () => {
  const x = [1, 3, 2, 5, 4];
  const y = [10, 30, 20, 40, 50];
  const baseline = spearmanCorrelation(x, y);
  const transformed = spearmanCorrelation(strictlyIncreasingTransform(x), y);
  assert.ok(Math.abs(baseline - transformed) < 1e-12);
});

test('no-ties shortcut agrees with Pearson correlation of ranks when ties are absent', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [2, 1, 4, 5, 3];
  assert.ok(Math.abs(noTiesShortcut(x, y) - spearmanCorrelation(x, y)) < 1e-12);
});

test('no-ties shortcut refuses tied data instead of returning a misleading value', () => {
  const preset = SPEARMAN_PRESETS.find((item) => item.id === 'ties');
  assert.equal(noTiesShortcut(preset.x, preset.y), null);
  assert.ok(Number.isFinite(spearmanCorrelation(preset.x, preset.y)));
});

test('outlier magnitude changes Pearson more than Spearman when rank order stays fixed', () => {
  const preset = SPEARMAN_PRESETS.find((item) => item.id === 'outlier');
  const baseline = buildSpearmanLab({ x: preset.x, y: preset.y, outlierMultiplier: 1 });
  const stressed = buildSpearmanLab({ x: preset.x, y: preset.y, outlierMultiplier: 20 });
  assert.ok(Math.abs(stressed.spearman - baseline.spearman) < 1e-12);
  assert.ok(Math.abs(stressed.pearson - baseline.pearson) > 0.05);
});

test('non-monotonic relationship can be strong while Spearman is near zero', () => {
  const preset = SPEARMAN_PRESETS.find((item) => item.id === 'non-monotonic');
  assert.ok(Math.abs(spearmanCorrelation(preset.x, preset.y)) < 0.2);
});

test('constant input makes both Pearson and Spearman undefined', () => {
  assert.equal(pearsonCorrelation([1, 1, 1], [1, 2, 3]), null);
  assert.equal(spearmanCorrelation([1, 1, 1], [1, 2, 3]), null);
});

test('naive shortcut with ties gives a measurably wrong value', () => {
  const preset = SPEARMAN_PRESETS.find((item) => item.id === 'ties');
  assert.ok(Math.abs(spearmanCorrelation(preset.x, preset.y) - 0.86164) < 1e-4);
  assert.ok(Math.abs(naiveShortcutValue(preset.x, preset.y) - 0.87143) < 1e-4);
});

test('U-shape has Spearman exactly zero despite deterministic dependence', () => {
  const preset = SPEARMAN_PRESETS.find((item) => item.id === 'non-monotonic');
  assert.ok(Math.abs(spearmanCorrelation(preset.x, preset.y)) < 1e-12);
  assert.ok(Math.abs(kendallTauB(preset.x, preset.y).tau) < 1e-12);
});

test('Kendall tau-b counts pairs and corrects for ties', () => {
  const mono = kendallTauB([1, 2, 3, 4], [10, 20, 30, 40]);
  assert.equal(mono.concordant, 6);
  assert.equal(mono.tau, 1);
  const ties = SPEARMAN_PRESETS.find((item) => item.id === 'ties');
  const result = kendallTauB(ties.x, ties.y);
  assert.equal(result.concordant, 10);
  assert.equal(result.discordant, 0);
  assert.ok(Math.abs(result.tau - 0.80064) < 1e-4);
  assert.ok(result.tau < spearmanCorrelation(ties.x, ties.y));
});

test('increasing transforms preserve rho exactly, decreasing flips sign', () => {
  const { x, y } = generateData({ n: 24, noise: 0.6, shape: 'curved' });
  const rho = spearmanCorrelation(x, y);
  for (const kind of ['cube', 'exp']) {
    assert.ok(Math.abs(spearmanCorrelation(applyTransform(x, kind), y) - rho) < 1e-12);
  }
  assert.ok(Math.abs(spearmanCorrelation(applyTransform(x, 'negate'), y) + rho) < 1e-12);
  assert.ok(Math.abs(pearsonCorrelation(applyTransform(x, 'cube'), y) - pearsonCorrelation(x, y)) > 0.01);
});

test('one discordant point damages rho most at small n', () => {
  const sweep = discordantPointSweep([5, 8, 20, 50]);
  assert.ok(Math.abs(sweep[0].rhoWithPoint - 1 / 7) < 1e-12);
  assert.ok(Math.abs(sweep[1].rhoWithPoint - 0.4) < 1e-12);
  for (let i = 1; i < sweep.length; i += 1) assert.ok(sweep[i].rhoWithPoint > sweep[i - 1].rhoWithPoint);
});

test('permutation null sd matches exact 1/sqrt(n-1) and small-n rho is weak evidence', () => {
  const ties = SPEARMAN_PRESETS.find((item) => item.id === 'ties');
  const result = permutationTest(ties.x, ties.y);
  assert.ok(Math.abs(result.nullSd - result.exactNullSd) < 0.03);
  assert.ok(result.pValue > 0.05 && result.pValue < 0.15);
  const { x, y } = generateData({ n: 24, noise: 0.6, shape: 'curved' });
  assert.ok(permutationTest(x, y).pValue < 0.01);
});

test('generated U-shape has near-zero rho, curved shape high rho', () => {
  const u = generateData({ n: 40, noise: 0.3, shape: 'u' });
  assert.ok(Math.abs(spearmanCorrelation(u.x, u.y)) < 0.15);
  const curved = generateData({ n: 24, noise: 0.6, shape: 'curved' });
  assert.ok(spearmanCorrelation(curved.x, curved.y) > 0.8);
});

test('Gaussian copula relations are exact and ordered tau < rho_s < r', () => {
  const rel = gaussianCopulaRelations(0.5);
  assert.ok(Math.abs(rel.spearman - 0.48258) < 1e-4);
  assert.ok(Math.abs(rel.kendall - 1 / 3) < 1e-12);
  assert.ok(rel.kendall < rel.spearman && rel.spearman < rel.pearson);
  assert.throws(() => gaussianCopulaRelations(1.5), RangeError);
  assert.throws(() => generateData({ n: 2 }), RangeError);
});
