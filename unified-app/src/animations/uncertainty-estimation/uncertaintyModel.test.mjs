import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SCENARIO } from './uncertaintyConfig.js';
import { buildConformalLab, buildEnsembleLab, calibrateConformal, conformalCoverageSimulation, conformalQuantile, entropyDecomposition } from './uncertaintyModel.js';

test('conformal quantile uses a finite-sample upper order statistic', () => {
  assert.equal(conformalQuantile([1, 2, 3, 4, 5], 0.8), 5);
});

test('calibration is deterministic', () => {
  assert.deepEqual(calibrateConformal(DEFAULT_SCENARIO), calibrateConformal(DEFAULT_SCENARIO));
});

test('higher target coverage never narrows the calibrated interval multiplier', () => {
  const low = calibrateConformal({ ...DEFAULT_SCENARIO, targetCoverage: 0.8 }).qHat;
  const high = calibrateConformal({ ...DEFAULT_SCENARIO, targetCoverage: 0.95 }).qHat;
  assert.ok(high >= low);
});

test('exchangeable test coverage is close to the requested 90 percent', () => {
  const lab = buildConformalLab(DEFAULT_SCENARIO);
  assert.ok(lab.metrics.empiricalCoverage >= 0.86);
  assert.ok(lab.metrics.empiricalCoverage <= 0.96);
});

test('distribution shift breaks the exchangeability guarantee and reduces coverage', () => {
  const iid = buildConformalLab(DEFAULT_SCENARIO);
  const shifted = buildConformalLab({ ...DEFAULT_SCENARIO, distributionShift: 10 });
  assert.ok(shifted.metrics.empiricalCoverage < iid.metrics.empiricalCoverage - 0.08);
});

test('tight width policy defers more predictions than a loose policy', () => {
  const tight = buildConformalLab({ ...DEFAULT_SCENARIO, abstainWidth: 10 });
  const loose = buildConformalLab({ ...DEFAULT_SCENARIO, abstainWidth: 30 });
  assert.ok(tight.metrics.deferRate > loose.metrics.deferRate);
});

const ENSEMBLE_BASE = { trainSize: 120, ensembleSize: 10, noiseScale: 4, distributionShift: 0 };

test('variance decomposition identity holds at every probe', () => {
  for (const probe of buildEnsembleLab(ENSEMBLE_BASE).probes) {
    assert.ok(Math.abs(probe.total - probe.aleatoric - probe.epistemic) < 1e-12);
  }
});

test('epistemic variance shrinks with training rows, aleatoric floor does not', () => {
  const small = buildEnsembleLab({ ...ENSEMBLE_BASE, trainSize: 20 });
  const large = buildEnsembleLab({ ...ENSEMBLE_BASE, trainSize: 480 });
  assert.ok(large.probes[2].epistemic < small.probes[2].epistemic / 10);
  assert.ok(Math.abs(large.probes[0].aleatoric - small.probes[0].aleatoric) < 0.05);
});

test('doubling noise roughly quadruples the aleatoric floor', () => {
  const base = buildEnsembleLab(ENSEMBLE_BASE).probes[0].aleatoric;
  const doubled = buildEnsembleLab({ ...ENSEMBLE_BASE, noiseScale: 8 }).probes[0].aleatoric;
  assert.ok(doubled / base > 3 && doubled / base < 5);
});

test('epistemic variance is far larger out of distribution', () => {
  const { probes } = buildEnsembleLab(ENSEMBLE_BASE);
  assert.ok(probes[2].epistemic > 50 * probes[0].epistemic);
});

test('total-variance NLL beats aleatoric-only, and shift breaks interval coverage', () => {
  const lab = buildEnsembleLab({ ...ENSEMBLE_BASE, distributionShift: 8 });
  assert.ok(lab.inDistribution.nllTotal < lab.inDistribution.nllAleatoric);
  assert.ok(Math.abs(lab.inDistribution.coverage90 - 0.9) < 0.03);
  assert.ok(lab.shifted.coverage90 < lab.inDistribution.coverage90 - 0.08);
  assert.ok(lab.shifted.nllTotal > lab.inDistribution.nllTotal + 0.5);
});

test('entropy decomposition: agreement at p=0.5 is all aleatoric', () => {
  const d = entropyDecomposition(Array(10).fill(0.5));
  assert.ok(Math.abs(d.predictive - Math.log(2)) < 1e-9);
  assert.ok(Math.abs(d.epistemic) < 1e-9);
  assert.ok(Math.abs(d.aleatoric - d.predictive) < 1e-9);
});

test('entropy decomposition: opposed confident members are mostly epistemic, same predictive entropy', () => {
  const d = entropyDecomposition([...Array(5).fill(0.05), ...Array(5).fill(0.95)]);
  assert.ok(Math.abs(d.predictive - Math.log(2)) < 1e-9);
  assert.ok(d.epistemic > 0.45);
  assert.ok(Math.abs(d.predictive - d.aleatoric - d.epistemic) < 1e-12);
});

test('conformal quantile is infinite when the rank exceeds n', () => {
  assert.equal(conformalQuantile([1, 2, 3], 0.99), Infinity);
});

test('repeated conformal coverage matches exact rank/(n+1)', () => {
  const sim = conformalCoverageSimulation({ calibrationSize: 80, targetCoverage: 0.9 });
  assert.ok(Math.abs(sim.exact - 73 / 81) < 1e-12);
  assert.ok(Math.abs(sim.empirical - sim.exact) < 0.03);
  assert.ok(sim.empirical >= 0.9 - 0.03);
});

test('conditional coverage and risk-coverage are reported and ordered', () => {
  const lab = buildConformalLab(DEFAULT_SCENARIO);
  assert.equal(lab.metrics.groups.reduce((sum, g) => sum + g.n, 0), 240);
  const mae = lab.metrics.riskCoverage.map((r) => r.mae);
  assert.ok(mae[0] <= mae[mae.length - 1]);
});
