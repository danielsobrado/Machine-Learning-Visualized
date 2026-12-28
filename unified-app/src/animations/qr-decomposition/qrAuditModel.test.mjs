import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classicalGramSchmidt,
  householderQr,
  householderSignAudit,
  kahanAudit,
  lauchliAudit,
  leastSquaresAudit,
  modifiedGramSchmidt,
  orthogonalityError,
  pivotingAudit,
} from './qrAuditModel.js';

test('all three algorithms agree on a well-conditioned matrix', () => {
  const A = [[3, 5], [4, 0]];
  assert.ok(orthogonalityError(classicalGramSchmidt(A)) < 1e-15);
  assert.ok(orthogonalityError(modifiedGramSchmidt(A)) < 1e-15);
  const { Q, R } = householderQr(A);
  assert.ok(orthogonalityError(Q) < 1e-15);
  assert.ok(Math.abs(Math.abs(R[0][0]) - 5) < 1e-12);
  assert.ok(Math.abs(R[1][0]) < 1e-12);
});

test('Läuchli separates classical, modified and Householder orthogonality', () => {
  const audit = lauchliAudit(8);
  // Classical Gram-Schmidt loses orthogonality completely: q2 and q3 end up
  // with dot product 0.5, not 0.
  assert.ok(Math.abs(audit.classical - 0.5) < 1e-9);
  // Modified loses about kappa * machine-eps, Householder about machine-eps.
  assert.ok(audit.modified > 1e-10 && audit.modified < 1e-7);
  assert.ok(audit.householder < 1e-14);
  assert.ok(audit.classical > audit.modified * 1e6);
  // One reorthogonalization pass recovers machine precision.
  assert.ok(audit.reorthogonalized < 1e-14);
});

test('classical loss grows with the square of the condition number', () => {
  const mild = lauchliAudit(4);
  const worse = lauchliAudit(6);
  // eps shrinks 100x, classical orthogonality loss grows far more than 100x.
  assert.ok(worse.classical > mild.classical * 1000);
  assert.ok(worse.householder < 1e-14);
});

test('Householder sign choice avoids exact cancellation', () => {
  const audit = householderSignAudit(8);
  assert.equal(audit.cancelling, 0);
  assert.equal(audit.adding, 2);
});

test('pivoting makes the R diagonal decrease and expose near-dependence', () => {
  const audit = pivotingAudit(9);
  assert.ok(audit.plain[0] < audit.plain[1]);
  assert.ok(audit.pivoted[0] > audit.pivoted[1]);
  assert.ok(Math.abs(audit.pivoted[0] - Math.SQRT2) < 1e-12);
  assert.ok(audit.pivoted[1] < 1e-9);
});

test('Kahan matrix defeats pivoted-QR rank revelation', () => {
  const audit = kahanAudit(20);
  assert.ok(Math.abs(audit.columnNorm - 1) < 1e-12);
  assert.ok(Math.abs(audit.lastDiagonal - 0.9 ** 19) < 1e-12);
  // The last R diagonal overstates the smallest singular value by >100x.
  assert.ok(audit.lastDiagonal / audit.sigmaMin > 100);
  assert.ok(audit.sigmaMin < 0.001);
});

test('normal equations square the damage; residuals hide it', () => {
  const audit = leastSquaresAudit(12);
  assert.ok(audit.normalError > 0.1);
  assert.ok(audit.qrError < 1e-6);
  assert.ok(audit.normalError > audit.qrError * 1e6);
  // Both residuals look excellent, so the residual cannot acquit the
  // normal-equations coefficients.
  assert.ok(audit.normalResidual < 1e-6);
  assert.ok(audit.qrResidual < 1e-12);
});

test('least-squares gap opens with degree', () => {
  const low = leastSquaresAudit(6);
  const high = leastSquaresAudit(12);
  assert.ok(low.normalError < 1e-7);
  assert.ok(high.normalError > low.normalError * 1e6);
});
