import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRESETS, convergenceSweep, googleMatrix, inDegrees, linkFarm,
  personalizationVector, powerIteration, presetById, rankBreakdown,
  simulateSurfer, solveStationary,
} from './pagerankModel.js';

const idsOf = (preset) => preset.nodes.map((n) => n.id);
const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('Google matrix is row-stochastic for every preset, including dangling rows', () => {
  for (const preset of PRESETS) {
    const ids = idsOf(preset);
    for (const damping of [0, 0.85, 1]) {
      const G = googleMatrix(ids, preset.edges, damping, personalizationVector(ids));
      for (const row of G) {
        assert.ok(close(row.reduce((s, x) => s + x, 0), 1, 1e-12),
          `${preset.id} d=${damping} row must sum to 1`);
        assert.ok(row.every((x) => x >= 0));
      }
    }
  }
});

test('power iteration and the linear solve agree; ranks sum to one', () => {
  for (const preset of PRESETS) {
    const ids = idsOf(preset);
    const iter = powerIteration(ids, preset.edges, { damping: 0.85 });
    const solved = solveStationary(ids, preset.edges, { damping: 0.85 });
    assert.ok(iter.converged, preset.id);
    assert.ok(close(iter.ranks.reduce((s, x) => s + x, 0), 1, 1e-12));
    assert.ok(iter.stationaryResidual < 1e-10, `${preset.id} pi = pi G`);
    ids.forEach((id, i) => assert.ok(close(iter.ranks[i], solved[i], 1e-9), `${preset.id} ${id}`));
  }
});

test('one strong link beats four weak links: indegree ranking inverts', () => {
  const preset = presetById('authority');
  const ids = idsOf(preset);
  const ranks = solveStationary(ids, preset.edges, { damping: 0.85 });
  const indeg = inDegrees(ids, preset.edges);
  const target = ranks[ids.indexOf('Target')];
  const popular = ranks[ids.indexOf('Popular')];
  assert.equal(indeg.Target, 1);
  assert.equal(indeg.Popular, 4);
  assert.ok(target > 5 * popular, `Target ${target} vs Popular ${popular}`);
});

test('dangling mass is redistributed, not leaked: breakdown sums to rank', () => {
  const preset = presetById('dangling');
  const ids = idsOf(preset);
  const ranks = solveStationary(ids, preset.edges, { damping: 0.85 });
  const rows = rankBreakdown(ids, preset.edges, ranks, { damping: 0.85 });
  for (const row of rows) {
    assert.ok(close(row.fromTeleport + row.fromDangling + row.fromLinks, row.rank, 1e-12), row.id);
  }
  const end = rows.find((r) => r.id === 'End');
  assert.ok(end.rank > 0.3, 'the dangling page itself ranks first');
  assert.ok(rows.every((r) => r.fromDangling > 0), 'every page receives dangling share');
});

test('at d = 1 the solve is singular and iteration honestly reports non-convergence', () => {
  for (const id of ['authority', 'spider-trap', 'periodic']) {
    const preset = presetById(id);
    const ids = idsOf(preset);
    assert.equal(solveStationary(ids, preset.edges, { damping: 1 }), null, id);
    const iter = powerIteration(ids, preset.edges, { damping: 1, maxIter: 200 });
    assert.equal(iter.converged, false, `${id} must not claim convergence at d=1`);
    assert.ok(iter.finalResidual > 0.1, `${id} residual stays large`);
  }
});

test('spider trap absorbs everything at d = 1 and leaks only via teleport below it', () => {
  const preset = presetById('spider-trap');
  const ids = idsOf(preset);
  const trapped = powerIteration(ids, preset.edges, { damping: 1, maxIter: 500 });
  const outside = ['News', 'Sport', 'Index']
    .reduce((s, id) => s + trapped.ranks[ids.indexOf(id)], 0);
  assert.ok(outside < 1e-9, 'no mass escapes the trap without teleportation');
  const damped = solveStationary(ids, preset.edges, { damping: 0.85 });
  const trapShare = damped[ids.indexOf('TrapA')] + damped[ids.indexOf('TrapB')];
  assert.ok(trapShare > 0.7 && trapShare < 0.8, `trap share ${trapShare}`);
});

test('personalization re-ranks around the focus topic', () => {
  const preset = presetById('two-topics');
  const ids = idsOf(preset);
  const uniform = solveStationary(ids, preset.edges, { damping: 0.85 });
  const v = personalizationVector(ids, 'Football', 0.9);
  assert.ok(close(v.reduce((s, x) => s + x, 0), 1, 1e-12));
  const focused = solveStationary(ids, preset.edges, { damping: 0.85, v });
  assert.ok(focused[ids.indexOf('Football')] > 2.5 * uniform[ids.indexOf('Football')]);
  assert.ok(focused[ids.indexOf('Kitchen')] < uniform[ids.indexOf('Kitchen')]);
});

test('seeded surfer frequencies approach the exact ranks', () => {
  const preset = presetById('authority');
  const ids = idsOf(preset);
  const exact = solveStationary(ids, preset.edges, { damping: 0.85 });
  const err = (steps) => Math.max(
    ...simulateSurfer(ids, preset.edges, { damping: 0.85, steps })
      .map((x, i) => Math.abs(x - exact[i])));
  assert.ok(err(200000) < 0.002);
  assert.ok(err(200000) < err(1000), 'more steps, smaller error');
  assert.deepEqual(
    simulateSurfer(ids, preset.edges, { steps: 5000 }),
    simulateSurfer(ids, preset.edges, { steps: 5000 }),
    'same seed, same walk',
  );
});

test('convergence cost explodes as damping approaches one', () => {
  const preset = presetById('authority');
  const sweep = convergenceSweep(idsOf(preset), preset.edges, {});
  const at = (d) => sweep.find((r) => r.damping === d).iterations;
  assert.equal(at(0), 1, 'd = 0 is just the teleport vector');
  assert.ok(at(0.85) > 100 && at(0.99) > 10 * at(0.85));
  assert.ok(sweep.every((r) => r.converged));
});

test('link farm multiplies target rank, with diminishing returns per farm page', () => {
  const gains = [1, 2, 4, 8, 16].map((farmSize) => linkFarm({ farmSize }).gain);
  assert.ok(gains[2] > 3, `four farm pages: ${gains[2]}x`);
  for (let i = 1; i < gains.length; i += 1) assert.ok(gains[i] > gains[i - 1]);
  const perPage = gains.map((g, i) => (g - 1) / [1, 2, 4, 8, 16][i]);
  assert.ok(perPage[4] < perPage[0], 'each extra farm page buys less');
  const farmed = linkFarm({ farmSize: 4 });
  assert.ok(close(farmed.farmed.reduce((s, x) => s + x, 0), 1, 1e-12));
});
