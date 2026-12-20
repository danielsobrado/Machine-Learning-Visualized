import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESETS,
  applyMatrix,
  compose,
  conditionNumber,
  covarianceEllipseArea,
  determinant,
  flowLogDensityShift,
  inverse,
  logAbsDet,
  orientation,
  parallelogramPoints,
  signedArea,
  singularValues,
} from './determinantVolumeModel.js';

const close = (actual, expected, eps = 1e-9) => Math.abs(actual - expected) <= eps;

test('determinant formula ad - bc', () => {
  assert.equal(determinant({ a: 2, b: 1, c: 3, d: 4 }), 5);
  assert.equal(determinant(PRESETS.identity.matrix), 1);
});

test('signed parallelogram area equals determinant', () => {
  for (const preset of Object.values(PRESETS)) {
    assert.ok(close(signedArea(parallelogramPoints(preset.matrix)), determinant(preset.matrix), 1e-9));
  }
});

test('shear and rotation keep det 1 despite shape change', () => {
  assert.ok(close(determinant(PRESETS.shear.matrix), 1));
  assert.ok(close(determinant(PRESETS.rotation.matrix), 1, 1e-3));
});

test('reflection has det -1 and reversed orientation', () => {
  assert.equal(determinant(PRESETS.reflection.matrix), -1);
  assert.equal(orientation(PRESETS.reflection.matrix), 'reversed');
  assert.equal(orientation(PRESETS.identity.matrix), 'preserved');
});

test('singular matrix collapses: det 0, no inverse', () => {
  const m = PRESETS.singular.matrix;
  assert.ok(close(determinant(m), 0));
  assert.equal(orientation(m), 'collapsed');
  assert.equal(inverse(m), null);
  // Both basis images land on the same line: v = 0.5 u.
  const u = applyMatrix(m, [1, 0]);
  const v = applyMatrix(m, [0, 1]);
  assert.ok(close(v[0] * 2, u[0]) && close(v[1] * 2, u[1]));
});

test('composition multiplies determinants', () => {
  const a = { a: 2, b: 0.5, c: -1, d: 1.5 };
  const b = { a: 0.5, b: 0, c: 0.25, d: -2 };
  assert.ok(close(determinant(compose(b, a)), determinant(b) * determinant(a)));
  assert.ok(close(determinant(compose(a, b)), determinant(a) * determinant(b)));
});

test('inverse determinant is the reciprocal and entries blow up near singular', () => {
  const m = { a: 2, b: 1, c: 1, d: 2 };
  assert.ok(close(determinant(inverse(m)), 1 / determinant(m)));
  const near = inverse(PRESETS.nearSingular.matrix);
  assert.ok(Math.abs(near.a) > 5, `expected large inverse entry, got ${near.a}`);
  assert.ok(close(determinant(near), 1 / determinant(PRESETS.nearSingular.matrix), 1e-9));
});

test('logAbsDet and flow density shift', () => {
  const m = { a: 2, b: 0, c: 0, d: 2 }; // area x4
  assert.ok(close(logAbsDet(m), Math.log(4)));
  assert.ok(close(flowLogDensityShift(m), -Math.log(4)));
  assert.equal(logAbsDet(PRESETS.singular.matrix), -Infinity);
});

test('covariance ellipse area is pi |det A|', () => {
  assert.ok(close(covarianceEllipseArea(PRESETS.identity.matrix), Math.PI));
  assert.ok(close(covarianceEllipseArea({ a: 3, b: 0, c: 0, d: 1 }), 3 * Math.PI));
  assert.ok(close(covarianceEllipseArea(PRESETS.reflection.matrix), Math.PI));
});

test('condition number is not determinant: diag(100, 0.01)', () => {
  const m = { a: 100, b: 0, c: 0, d: 0.01 };
  assert.ok(close(determinant(m), 1));
  const [sMax, sMin] = singularValues(m);
  assert.ok(close(sMax, 100) && close(sMin, 0.01));
  assert.ok(close(conditionNumber(m), 10000, 1e-6));
  assert.equal(conditionNumber(PRESETS.singular.matrix), Infinity);
});
