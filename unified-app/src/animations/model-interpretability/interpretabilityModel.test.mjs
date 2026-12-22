import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INSTANCE,
  coalitionValue,
  counterfactuals,
  deletionCurve,
  limeLab,
  pdpAle,
  permutationImportance,
  predict,
  shapley,
} from './interpretabilityModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('Shapley efficiency: attributions sum to full minus empty in every mode', () => {
  for (const mode of ['interventional', 'conditional', 'reference']) {
    for (const rho of [0, 0.5, 0.9]) {
      const { phi, empty, full } = shapley({ rho, interaction: 0.8, mode, baseline: 0.3 });
      assert.ok(close(phi.reduce((s, v) => s + v, 0), full - empty, 1e-9), `${mode} rho=${rho}`);
      assert.ok(close(full, predict(INSTANCE, 0.8)));
    }
  }
});

test('dummy axiom holds interventionally and fails conditionally for the proxy', () => {
  const interventional = shapley({ rho: 0.9, interaction: 0.8, mode: 'interventional' });
  assert.ok(close(interventional.phi[3], 0, 1e-12));
  const conditional = shapley({ rho: 0.9, interaction: 0.8, mode: 'conditional' });
  assert.ok(conditional.phi[3] > 0.5, `proxy credited ${conditional.phi[3]}`);
  // At rho = 0 the two value functions coincide.
  const a = shapley({ rho: 0, interaction: 0.8, mode: 'conditional' }).phi;
  const b = shapley({ rho: 0, interaction: 0.8, mode: 'interventional' }).phi;
  a.forEach((v, i) => assert.ok(close(v, b[i], 1e-12)));
});

test('conditional credit to the proxy grows with correlation', () => {
  const at = (rho) => shapley({ rho, interaction: 0.8, mode: 'conditional' }).phi[3];
  assert.ok(at(0.3) < at(0.6) && at(0.6) < at(0.95));
});

test('additivity: Shapley is linear in the interaction strength', () => {
  const base = shapley({ rho: 0.7, interaction: 0, mode: 'conditional' }).phi;
  const one = shapley({ rho: 0.7, interaction: 1, mode: 'conditional' }).phi;
  const two = shapley({ rho: 0.7, interaction: 2, mode: 'conditional' }).phi;
  two.forEach((v, i) => assert.ok(close(v, base[i] + 2 * (one[i] - base[i]), 1e-9)));
});

test('baseline choice moves attributions but keeps efficiency', () => {
  const zero = shapley({ rho: 0.9, interaction: 0.8, mode: 'reference', baseline: 0 });
  const one = shapley({ rho: 0.9, interaction: 0.8, mode: 'reference', baseline: 1 });
  assert.ok(Math.abs(zero.phi[0] - one.phi[0]) > 1);
  assert.ok(close(one.phi.reduce((s, v) => s + v, 0), one.full - one.empty));
});

test('coalition values: conditional expectation uses correlation, interventional does not', () => {
  const cond = coalitionValue([0], { rho: 0.9, interaction: 0, mode: 'conditional' });
  const inter = coalitionValue([0], { rho: 0.9, interaction: 0, mode: 'interventional' });
  // E[f|x1=1.2] = 1.2 + 0.7*0.9*1.2; interventional keeps E[x2]=0.
  assert.ok(close(cond, 1.2 + 0.7 * 0.9 * 1.2));
  assert.ok(close(inter, 1.2));
});

test('permutation importance: proxy exactly zero, grouped block grows with rho', () => {
  const hi = permutationImportance({ rho: 0.9, interaction: 0.8, sampleSize: 4000 });
  const lo = permutationImportance({ rho: 0, interaction: 0.8, sampleSize: 4000 });
  assert.equal(hi.perFeature[3], 0);
  assert.ok(hi.groupedCorrelated > lo.groupedCorrelated + 1);
  // Marginal permutation of x1 alone is blind to rho: same draws, same value.
  assert.ok(close(hi.perFeature[0], lo.perFeature[0], 1e-12));
});

test('PDP and ALE slopes agree; conditional curve is steeper by b*rho', () => {
  const lab = pdpAle({ rho: 0.9, interaction: 0.8 });
  assert.ok(close(lab.pdpSlope, lab.aleSlope));
  assert.ok(close(lab.conditionalSlope - lab.pdpSlope, 0.7 * 0.9));
  assert.ok(lab.offManifoldShare > 0.7);
  assert.ok(close(lab.iceSlopeSd, 0.8, 0.05));
});

test('LIME recovers the true gradient on average; fidelity falls as kernel widens', () => {
  const narrow = limeLab({ rho: 0.9, interaction: 0.8, kernelWidth: 0.75 });
  narrow.mean.forEach((v, i) => assert.ok(Math.abs(v - narrow.truth[i]) < 0.05, `coef ${i}`));
  const wide = limeLab({ rho: 0.9, interaction: 0.8, kernelWidth: 3 });
  assert.ok(wide.fidelity < narrow.fidelity);
  assert.ok(narrow.sd[0] > 0, 'seed-to-seed instability is nonzero');
});

test('counterfactual recourse: proxy cannot flip the decision at any cost', () => {
  const cf = counterfactuals({ rho: 0.9, interaction: 0.8 });
  assert.equal(cf.perFeature[3], null);
  assert.ok(cf.perFeature[0] < 0 && cf.manifoldDelta < 0);
  // Manifold move needs a smaller x1 change than the solo move.
  assert.ok(Math.abs(cf.manifoldDelta) < Math.abs(cf.perFeature[0]));
});

test('deletion: conditional ranking wastes a step deleting the proxy', () => {
  const inter = shapley({ rho: 0.9, interaction: 0.8, mode: 'interventional' });
  const cond = shapley({ rho: 0.9, interaction: 0.8, mode: 'conditional' });
  const a = deletionCurve(inter.phi, { interaction: 0.8 });
  const b = deletionCurve(cond.phi, { interaction: 0.8 });
  assert.equal(a.order[3], 3);
  assert.ok(b.order.indexOf(3) < 3);
  // The interventional order drops f further after one and after three deletions;
  // the conditional order spends its third deletion on the proxy and f does not move.
  assert.ok(a.curve[1] < b.curve[1]);
  assert.ok(close(b.curve[2], b.curve[3]));
  assert.ok(a.curve[3] < b.curve[3]);
  assert.ok(close(a.curve[4], 0) && close(b.curve[4], 0));
});
