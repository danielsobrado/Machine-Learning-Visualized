import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  PRESETS, add, amplification, analyze, decomposeX, dot, identifiability,
  matVec, nearDeficient, norm, planSubspaces, rankAtTolerance, scale, solve,
} from './subspacesModel.js';

const preset = (id) => PRESETS.find((p) => p.id === id).A;

test('dimensions obey rank-nullity on both sides for every preset', () => {
  for (const p of PRESETS) {
    const info = analyze(p.A, 1e-10);
    assert.equal(info.dims.row, info.rank, p.id);
    assert.equal(info.dims.col, info.rank, p.id);
    assert.equal(info.dims.row + info.dims.null, info.n, p.id);
    assert.equal(info.dims.col + info.dims.leftNull, info.m, p.id);
    assert.ok(info.rank <= Math.min(info.m, info.n), p.id);
  }
  assert.deepEqual(analyze(preset('wide')).dims, { row: 2, null: 2, col: 2, leftNull: 0 });
  assert.deepEqual(analyze(preset('tall')).dims, { row: 2, null: 0, col: 2, leftNull: 2 });
  assert.deepEqual(analyze(preset('zero')).dims, { row: 0, null: 3, col: 0, leftNull: 3 });
});

test('bases are orthonormal and the complement pairs are orthogonal', () => {
  for (const p of PRESETS) {
    const { checks } = analyze(p.A, 1e-10);
    assert.ok(checks.basisOrthError < 1e-12, `${p.id} orth ${checks.basisOrthError}`);
    assert.ok(checks.rowNullCross < 1e-12, `${p.id} row/null`);
    assert.ok(checks.colLeftNullCross < 1e-12, `${p.id} col/left-null`);
    assert.ok(checks.aTimesNull < 1e-12, `${p.id} A z = 0`);
    assert.ok(checks.atTimesLeftNull < 1e-12, `${p.id} A^T y = 0`);
  }
});

test('x splits into visible and invisible parts; A sees only the visible', () => {
  const A = preset('rank-deficient');
  const d = decomposeX(A, [1, -1, 2]);
  assert.ok(d.reconstructionError < 1e-12);
  assert.ok(Math.abs(dot(d.xRow, d.xNull)) < 1e-12);
  assert.ok(norm(d.Ax.map((v, i) => v - d.AxRow[i])) < 1e-12);
  assert.ok(d.invisibleShare > 0.8, `most of this x is erased: ${d.invisibleShare}`);
  // Full rank: nothing is invisible.
  const full = decomposeX(preset('full'), [1, -1, 2]);
  assert.equal(full.invisibleShare, 0);
});

test('Fredholm: solvable iff every y^T b is zero, residual is the lift', () => {
  const A = preset('rank-deficient');
  const info = analyze(A);
  const reachable = matVec(A, [1, 0, -1]);
  const ok = solve(A, reachable);
  assert.equal(ok.consistent, true);
  assert.ok(ok.residual < 1e-12);
  assert.equal(ok.affineDim, 1);
  for (const t of [0.6, -0.35]) {
    const b = add(reachable, scale(info.leftNullBasis[0], t));
    const bad = solve(A, b);
    assert.equal(bad.consistent, false);
    assert.ok(Math.abs(bad.fredholm[0] - t) < 1e-12);
    assert.ok(Math.abs(bad.residual - Math.abs(t)) < 1e-12);
    assert.ok(Math.abs(bad.leftNullNorm - Math.abs(t)) < 1e-12);
  }
  // Wide: every b reachable. Tall: generic b is not.
  assert.equal(solve(preset('wide'), [3, -2]).consistent, true);
  assert.equal(solve(preset('tall'), [1, 2, 3, 4]).consistent, false);
  // Zero matrix: only b = 0 is reachable.
  assert.equal(solve(preset('zero'), [0, 0, 0]).consistent, true);
  assert.equal(solve(preset('zero'), [1, 0, 0]).consistent, false);
});

test('solution set is affine: null shifts keep residual, grow the norm', () => {
  const A = preset('wide');
  const solved = solve(A, [3, -2]);
  assert.equal(solved.affineDim, 2);
  // x_p is minimum-norm: orthogonal to every null basis vector.
  for (const z of solved.info.nullBasis) {
    assert.ok(Math.abs(dot(solved.xParticular, z)) < 1e-12);
  }
  const shifted = add(solved.xParticular, scale(solved.info.nullBasis[0], 4));
  assert.ok(norm(matVec(A, shifted).map((v, i) => v - [3, -2][i])) < 1e-12);
  // Pythagoras: x_p ⟂ z, so ||x_p + 4z||² = ||x_p||² + 16 exactly.
  assert.ok(Math.abs(norm(shifted) ** 2 - norm(solved.xParticular) ** 2 - 16) < 1e-9);
});

test('rank is a tolerance decision on near-parallel columns', () => {
  for (const eps of [1e-1, 1e-3, 1e-6]) {
    const amp = amplification(nearDeficient(eps));
    // sigma_2 ~ eps/sqrt(2), gain ~ sqrt(2)/eps.
    assert.ok(Math.abs(amp.sigma[1] / (eps / Math.SQRT2) - 1) < 0.05, `eps ${eps}`);
    assert.ok(Math.abs(amp.weakestGain / (Math.SQRT2 / eps) - 1) < 0.05, `eps ${eps}`);
  }
  // Same matrix, different declared rank as tolerance crosses sigma_2/sigma_1.
  const M = nearDeficient(1e-3);
  assert.equal(rankAtTolerance(M, 1e-2), 1);
  assert.equal(rankAtTolerance(M, 1e-4), 2);
  assert.equal(rankAtTolerance(M, 1e-6), 2);
});

test('identifiability: null shifts are invisible, ridge removes them', () => {
  const id = identifiability(5, 0.1);
  assert.equal(id.info.dims.null, 1);
  assert.ok(id.predictionGap < 1e-12);
  assert.ok(id.shiftedNorm > 5);
  assert.ok(id.ridgeNullComponent < 1e-12);
  assert.ok(id.trueNullComponent > 0.2, 'truth has a component data cannot see');
  // Smaller lambda: less bias, still exactly zero null component.
  const small = identifiability(0, 1e-6);
  assert.ok(small.ridgePredictionError < id.ridgePredictionError);
  assert.ok(small.ridgeNullComponent < 1e-12);
  // Ridge limit is the minimum-norm solution, not the truth.
  assert.ok(norm(small.ridge.map((v, i) => v - [2, -1, 0.5][i])) > 0.1);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['fundamental-subspaces'];
  assert.ok(entry, 'showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planSubspaces(params.matrix, {
    nullAmount: params.nullAmount,
    leftAmount: params.leftAmount,
    eps: 10 ** params.epsLog,
  });
  assert.equal(plan.info.rank, 2);
  assert.equal(plan.info.dims.null, 1);
  assert.equal(plan.info.dims.leftNull, 1);
  // Shipped lift makes b unsolvable with residual exactly the lift.
  assert.equal(plan.consistent, false);
  assert.ok(Math.abs(plan.residual - Math.abs(params.leftAmount)) < 1e-12);
  // Sliding x along Null(A) does not move Ax.
  const slid = planSubspaces(params.matrix, {
    nullAmount: params.nullAmount + 2,
    leftAmount: params.leftAmount,
    eps: 10 ** params.epsLog,
  });
  assert.ok(norm(slid.Ax.map((v, i) => v - plan.Ax[i])) < 1e-12);
  assert.ok(norm(slid.x.map((v, i) => v - plan.x[i])) > 1.9);
  // Zero lift is solvable; full rank has neither null space.
  assert.equal(planSubspaces('rank-deficient', { leftAmount: 0 }).consistent, true);
  const full = planSubspaces('full', {});
  assert.equal(full.info.dims.null, 0);
  assert.equal(full.info.dims.leftNull, 0);
  assert.equal(full.consistent, true);
});
