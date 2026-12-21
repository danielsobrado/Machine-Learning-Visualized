import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIT_SCALING_MODELS,
  DIT_TOKENS,
  ditForwardCost,
  formatGMACs,
  logDomain,
  logPosition,
  scalingRows,
  scalingSteps,
} from './ditScalingModel.js';

const rows = scalingRows();
const byId = Object.fromEntries(rows.map((row) => [row.id, row]));

test('token count is (32/2)^2 = 256', () => {
  assert.equal(DIT_TOKENS, 256);
  assert.equal(byId['XL/2'].tokens, 256);
});

test('computed forward MACs match the formula, not the old table', () => {
  // Old (wrong) table: 1.4 / 5.6 / 20 / 29 "GFLOPs" — about a quarter of
  // the real MAC count, as if computed at patch size 4 (64 tokens).
  const expected = { 'S/2': 6.0, 'B/2': 23.0, 'L/2': 80.5, 'XL/2': 118.4 };
  for (const row of rows) {
    assert.ok(Math.abs(row.gMacs - expected[row.id]) < 0.15, `${row.id}: ${row.gMacs}`);
    assert.ok(row.gMacs > 3.5 * { 'S/2': 1.4, 'B/2': 5.6, 'L/2': 20, 'XL/2': 29 }[row.id]);
  }
});

test('strict GFLOPs are exactly 2x G MACs', () => {
  for (const row of rows) assert.equal(row.gFlops, 2 * row.gMacs);
  assert.ok(Math.abs(byId['XL/2'].gFlops - 236.8) < 0.3);
});

test('tokenwise + pairwise + patch embedding sum to the total', () => {
  for (const row of rows) {
    assert.equal(row.tokenwiseMacs + row.pairwiseMacs + row.patchEmbedMacs, row.macs);
    // Tokenwise work dominates at N=256 for every variant.
    assert.ok(row.pairwiseShare < 0.15, `${row.id} pairwise share ${row.pairwiseShare}`);
  }
});

test('computed params land close to the paper sizes', () => {
  for (const row of rows) {
    const ratio = row.paramsM / row.paperParamsM;
    assert.ok(ratio > 0.94 && ratio < 1.06, `${row.id}: ${row.paramsM}M vs ${row.paperParamsM}M`);
  }
});

test('compute and FID both move monotonically across the family', () => {
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].macs > rows[i - 1].macs);
    assert.ok(rows[i].fid < rows[i - 1].fid);
  }
});

test('the table refutes "doubling compute halves FID"', () => {
  const steps = scalingSteps(rows);
  assert.equal(steps.length, 3);
  // Compute steps are roughly x3.8, x3.5, x1.5 — none is a doubling.
  assert.ok(steps[0].computeRatio > 3.5 && steps[0].computeRatio < 4.0);
  assert.ok(steps[1].computeRatio > 3.2 && steps[1].computeRatio < 3.8);
  assert.ok(steps[2].computeRatio > 1.3 && steps[2].computeRatio < 1.7);
  // FID falls by x1.6, x1.9, x2.4 — the biggest FID drop comes with the
  // smallest compute step, so no per-doubling halving rule fits.
  assert.ok(steps[0].fidRatio < 1.8);
  assert.ok(steps[2].fidRatio > 2.2);
  assert.ok(steps[2].fidRatio > steps[0].fidRatio);
  assert.ok(steps[2].computeRatio < steps[0].computeRatio);
});

test('log chart positions are ordered, inside [0,1], endpoints exact', () => {
  const domain = logDomain(rows.map((row) => row.gMacs));
  const positions = rows.map((row) => logPosition(row.gMacs, domain.min, domain.max));
  for (let i = 0; i < positions.length; i += 1) {
    assert.ok(positions[i] > 0 && positions[i] < 1);
    if (i > 0) assert.ok(positions[i] > positions[i - 1]);
  }
  assert.equal(logPosition(domain.min, domain.min, domain.max), 0);
  assert.equal(logPosition(domain.max, domain.min, domain.max), 1);
  // Equal ratios occupy equal distances on a log axis.
  const a = logPosition(10, 1, 1000);
  const b = logPosition(100, 1, 1000);
  assert.ok(Math.abs(b - 2 * a) < 1e-12);
});

test('log domain ticks are round values covering the data', () => {
  const domain = logDomain(rows.map((row) => row.gMacs));
  assert.ok(domain.min < byId['S/2'].gMacs);
  assert.ok(domain.max > byId['XL/2'].gMacs);
  assert.ok(domain.ticks.includes(10));
  assert.ok(domain.ticks.includes(100));
  for (const tick of domain.ticks) assert.ok(tick >= domain.min && tick <= domain.max);
});

test('halving tokens quarters tokenwise and cuts pairwise by 16', () => {
  const full = ditForwardCost({ depth: 28, width: 1152, tokens: 256 });
  const half = ditForwardCost({ depth: 28, width: 1152, tokens: 64 });
  assert.equal(full.tokenwiseMacs / half.tokenwiseMacs, 4);
  assert.equal(full.pairwiseMacs / half.pairwiseMacs, 16);
  // This is where the old table's ~29 came from: patch 4, not patch 2.
  assert.ok(Math.abs(half.gMacs - 29) < 1.5, `patch-4 XL: ${half.gMacs}`);
});

test('formatting and invalid inputs', () => {
  assert.equal(formatGMACs(118.38), '118');
  assert.equal(formatGMACs(6.04), '6.0');
  assert.throws(() => ditForwardCost({ depth: 0, width: 384 }), RangeError);
  assert.throws(() => logPosition(0, 1, 10), RangeError);
  assert.throws(() => logPosition(5, 10, 10), RangeError);
  assert.throws(() => logDomain([]), RangeError);
  assert.equal(DIT_SCALING_MODELS.length, 4);
});
