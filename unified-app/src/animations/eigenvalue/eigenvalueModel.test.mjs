import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  PRESETS, characteristic, eig2, jacobiEigen, operatorNorm, perturbation,
  planEigen, powerIteration, rayleigh, rayleighRange, seededSymmetric, transient,
} from './eigenvalueModel.js';

const preset = (id) => PRESETS.find((p) => p.id === id).A;
const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('trace/determinant identities and residuals hold for every preset', () => {
  for (const p of PRESETS) {
    const e = eig2(p.A);
    assert.ok(close(e.eigenvalues[0].re + e.eigenvalues[1].re, e.trace), p.id);
    const product = e.eigenvalues[0].re * e.eigenvalues[1].re
      - e.eigenvalues[0].im * e.eigenvalues[1].im;
    assert.ok(close(product, e.determinant), p.id);
    for (const r of e.residuals) if (r !== null) assert.ok(r < 1e-12, `${p.id} residual ${r}`);
    if (e.kind !== 'complex') {
      for (const lam of e.eigenvalues) {
        assert.ok(Math.abs(characteristic(p.A, lam.re)) < 1e-9, `${p.id} char poly`);
      }
    }
  }
});

test('kinds: complex rotation, defective vs repeated, symmetric orthogonality', () => {
  const rot = eig2(preset('rotation'));
  assert.equal(rot.kind, 'complex');
  assert.ok(close(rot.spectralRadius, 1));
  assert.ok(close(rot.rotationAngle, Math.atan2(0.6, 0.8)));
  assert.deepEqual(rot.eigenvectors, [null, null]);

  const def = eig2(preset('defective'));
  assert.equal(def.kind, 'defective');
  assert.equal(def.eigenvectors[1], null);
  assert.equal(def.condV, Infinity);

  const rep = eig2(preset('repeated'));
  assert.equal(rep.kind, 'repeated-diagonalizable');
  assert.equal(rep.condV, 1);

  const sym = eig2(preset('symmetric'));
  assert.ok(close(sym.condV, 1));
  assert.ok(close(sym.eigenvalues[0].re, (5 + Math.sqrt(5)) / 2));
});

test('power iteration: gap pace, sign flips, honest non-convergence', () => {
  const x0 = [Math.cos(0.6), Math.sin(0.6)];
  const sym = powerIteration(preset('symmetric'), x0, 30);
  assert.ok(sym.converged);
  assert.ok(close(sym.finalLambda, (5 + Math.sqrt(5)) / 2, 1e-8));

  const neg = powerIteration(preset('negative'), x0, 30);
  assert.equal(neg.signFlips, 30);
  assert.ok(close(neg.finalLambda, -2, 1e-6));

  const closeGap = powerIteration(preset('close-gap'), x0, 50);
  assert.ok(close(closeGap.gapRatio, 0.99));
  assert.equal(closeGap.stepsFor1e6, 1375);
  assert.ok(!closeGap.converged && closeGap.finalResidual > 1e-3);

  const rot = powerIteration(preset('rotation'), x0, 30);
  assert.ok(!rot.converged);
  assert.ok(close(rot.finalResidual, 0.6, 1e-9));

  const equalMag = powerIteration([[2, 0], [0, -2]], [1, 1], 10);
  assert.ok(!equalMag.converged && equalMag.finalResidual > 1);
});

test('Rayleigh quotient: exact on eigenvectors, range from symmetric part', () => {
  const A = preset('symmetric');
  const v = eig2(A).eigenvectors[0];
  assert.ok(close(rayleigh(A, v), eig2(A).eigenvalues[0].re, 1e-12));
  const symRange = rayleighRange(A);
  assert.ok(close(symRange.max, eig2(A).eigenvalues[0].re));
  assert.ok(close(symRange.min, eig2(A).eigenvalues[1].re));
  // Triangular: quotient range sticks out beyond eigenvalues [1, 2].
  const triRange = rayleighRange(preset('shear'));
  assert.ok(triRange.max > 2.2 && triRange.min < 0.8);
});

test('transient growth: nonnormal peaks ~27 despite rho < 1, normal twin does not', () => {
  const nn = transient(preset('nonnormal'), 60);
  assert.ok(close(nn.spectralRadius, 0.9));
  assert.ok(nn.peak.norm > 25 && nn.peak.norm < 29, `peak ${nn.peak.norm}`);
  assert.ok(nn.peak.k >= 4 && nn.peak.k <= 8);
  assert.ok(nn.norms[60].norm < nn.peak.norm / 100, 'eventually decays');
  const twin = transient([[0.9, 0], [0, 0.8]], 60);
  assert.ok(close(twin.peak.norm, 1));
  assert.ok(operatorNorm(preset('nonnormal')) > 10, 'sigma1 >> lambda1');
});

test('perturbation: defective shift is sqrt(eps), symmetric is Weyl-bounded', () => {
  const p = perturbation(1e-6);
  assert.ok(close(p.defectiveShift, 1e-3, 1e-9));
  assert.ok(p.symmetricShift < 1e-6);
  assert.ok(p.nearDefectiveCondV > 1e6);
  const p2 = perturbation(1e-4);
  assert.ok(close(p2.defectiveShift, 1e-2, 1e-9));
  assert.ok(p2.nearDefectiveCondV < p.nearDefectiveCondV / 50);
});

test('seeded symmetric Jacobi: spectral theorem residuals at machine precision', () => {
  const S = seededSymmetric(6, 7);
  const j = jacobiEigen(S);
  assert.ok(Math.max(...j.residuals) < 1e-12);
  assert.ok(j.orthError < 1e-12);
  assert.ok(j.reconError < 1e-12);
  assert.ok(close(j.sumEigenvalues, j.trace, 1e-9));
  for (let i = 1; i < j.eigenvalues.length; i += 1) {
    assert.ok(j.eigenvalues[i - 1] >= j.eigenvalues[i], 'descending');
  }
  // Deterministic: same seed, same matrix.
  assert.deepEqual(seededSymmetric(6, 7), S);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml.eigenvalue;
  assert.ok(entry, 'eigenvalue showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planEigen(params.matrix, { angleDeg: params.angle, power: params.power });
  // Shipped default is the nonnormal failure mode: eigenvalues inside the
  // unit circle, yet the test vector grows more than tenfold.
  assert.ok(plan.info.spectralRadius < 1);
  assert.ok(plan.growth > 10, `growth ${plan.growth}`);
  assert.ok(plan.transientPeak.norm > 25);
  assert.ok(plan.alignment < 0.99, 'generic direction is turned');
  // And on an eigenvector alignment is exactly 1.
  const sym = planEigen('symmetric', { angleDeg: 31.717, power: 6 });
  assert.ok(sym.alignment > 0.9999);
  const def = planEigen('defective', { angleDeg: 35, power: 6 });
  assert.equal(def.info.eigenvectors[1], null);
  const rot = planEigen('rotation', { angleDeg: 35, power: 6 });
  assert.deepEqual(rot.info.eigenvectors, [null, null]);
  assert.ok(close(rot.growth, 1, 1e-9), 'rotation preserves length');
});
