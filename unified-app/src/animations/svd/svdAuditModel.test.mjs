import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AUDIT_SPECTRUM,
  centeringAudit,
  degenerateRotation,
  eckartYoung,
  multiply,
  noiseFloorAudit,
  randomizedSvdAudit,
  signFlipErrors,
  storageCount,
  symmetricEigen,
} from './svdAuditModel.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
};

test('eckart-young errors differ by norm for the same truncation', () => {
  const rank2 = eckartYoung(AUDIT_SPECTRUM, 2);
  close(rank2.frobenius, Math.sqrt(21));
  close(rank2.spectral, 4);
  close(rank2.nuclear, 7);
  close(rank2.energyShare, 193 / 214);
  const rank1 = eckartYoung([10, 6, 3, 1], 1);
  close(rank1.spectral, 6);
  close(rank1.frobenius, Math.sqrt(46));
  close(rank1.nuclear, 10);
  close(eckartYoung(AUDIT_SPECTRUM, 5).frobenius, 0);
});

test('truncated storage only pays at low rank', () => {
  assert.deepEqual(storageCount(1000, 500, 10), { full: 500000, truncated: 15010 });
  assert.ok(storageCount(100, 100, 60).truncated > storageCount(100, 100, 60).full);
});

test('equal singular values make any rotation exact', () => {
  for (const degrees of [0, 17, 35, 90]) {
    const { error } = degenerateRotation((degrees * Math.PI) / 180);
    assert.ok(error < 1e-12, `angle ${degrees}: error ${error}`);
  }
});

test('sign flips only cancel in pairs', () => {
  const { flipUOnly, flipBoth } = signFlipErrors();
  close(flipUOnly, 10);
  assert.ok(flipBoth < 1e-12);
});

test('an uncentered mean hijacks the first component', () => {
  const at5 = centeringAudit(5);
  close(at5.uncentered[0], Math.sqrt(109));
  close(at5.uncentered[1], 1);
  assert.deepEqual(at5.centered, [3, 1]);
  close(at5.firstComponentEnergyShare, 109 / 110);
  close(at5.meanEnergyShare, 100 / 110);
  assert.deepEqual(centeringAudit(0).uncentered, [3, 1]);
});

test('randomized sketch pays for slow decay, oversampling and power fix it', () => {
  const plain = randomizedSvdAudit(0, 0);
  assert.ok(plain.ratio > 1.4 && plain.ratio < 1.5, `ratio ${plain.ratio}`);
  assert.ok(randomizedSvdAudit(2, 1).ratio < 1.01);
  assert.ok(randomizedSvdAudit(5, 0).ratio < 1.03);
  assert.ok(randomizedSvdAudit(10, 2).ratio < 1.000001);
  // Never beats the Eckart-Young optimum at the same rank.
  for (const p of [0, 2, 5, 10]) {
    for (const q of [0, 1, 2]) {
      assert.ok(randomizedSvdAudit(p, q).error >= randomizedSvdAudit(p, q).optimal - 1e-9);
    }
  }
});

test('pure noise has a bulk, and weak signal stays invisible inside it', () => {
  const weak = noiseFloorAudit(4);
  assert.ok(weak.noiseTop > weak.marchenkoPasturEdge);
  assert.ok(weak.noiseBottom > weak.marchenkoPasturFloor);
  assert.ok(weak.alignment < 0.2, `alignment ${weak.alignment}`);
  close(weak.sigma1, weak.noiseTop, 0.1);
  const strong = noiseFloorAudit(10);
  assert.ok(strong.alignment > 0.7, `alignment ${strong.alignment}`);
  assert.ok(strong.sigma1 > 13 && strong.sigma1 < 14);
  close(weak.bbpThreshold, 1200 ** 0.25);
});

test('jacobi eigen pairs satisfy A v = lambda v', () => {
  const matrix = [[4, 1, 0], [1, 3, 1], [0, 1, 2]];
  const { values, vectors } = symmetricEigen(matrix);
  const product = multiply(matrix, vectors);
  for (let col = 0; col < 3; col += 1) {
    for (let row = 0; row < 3; row += 1) {
      close(product[row][col], values[col] * vectors[row][col], 1e-9);
    }
  }
});
