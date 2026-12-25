import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import { createRandom } from '../../components/terrain/terrainModel.js';
import {
  PATH_KINDS,
  averageTravel,
  conditionalVelocity,
  integrateToy,
  landingStats,
  logitNormalMass,
  logitNormalMedian,
  logitNormalModes,
  logitNormalPdf,
  pairPointsDetailed,
  pathCoefficients,
  pathPoint,
  toyBend,
  toyLandingW1,
  toyTravel,
  toyVelocity,
} from './flowMatchingModel.js';

const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
const shipped = yaml['flow-matching'];
const close = (actual, expected, tol, label) => assert.ok(
  Math.abs(actual - expected) < tol,
  `${label}: ${actual} vs ${expected}`,
);

test('every path starts at noise, lands on data, and its velocity is the derivative', () => {
  PATH_KINDS.forEach((kind) => {
    const start = pathCoefficients(kind, 0);
    const end = pathCoefficients(kind, 1);
    [start.a, start.b, end.a, end.b].forEach((value, i) => close(value, [1, 0, 0, 1][i], 1e-12, `${kind} endpoint ${i}`));
    [0.1, 0.37, 0.5, 0.83].forEach((t) => {
      const h = 1e-6;
      const slope = (pathPoint(kind, t + h, -1.2, 1) - pathPoint(kind, t - h, -1.2, 1)) / (2 * h);
      close(conditionalVelocity(kind, t, -1.2, 1), slope, 1e-5, `${kind} velocity at ${t}`);
    });
  });
  // Linear conditional velocity is constant; cosine and VP preserve variance.
  [0, 0.4, 1].forEach((t) => assert.equal(conditionalVelocity('linear', t, -1.2, 1), 2.2));
  [0.2, 0.5, 0.9].forEach((t) => {
    ['cosine', 'vp'].forEach((kind) => {
      const { a, b } = pathCoefficients(kind, t);
      close(a * a + b * b, 1, 1e-12, `${kind} variance at ${t}`);
    });
  });
  const mid = pathCoefficients('linear', 0.5);
  assert.equal(mid.a ** 2 + mid.b ** 2, 0.5);
  // VP slope is singular at the data end; cosine arrives finite.
  assert.equal(pathCoefficients('vp', 1).da, -Infinity);
  assert.ok(pathCoefficients('vp', 0.999).da < -20);
  close(pathCoefficients('cosine', 1).da, -Math.PI / 2, 1e-12, 'cosine end slope');
});

test('logit-normal mass, median, mode and bimodality are exact, not sampled', () => {
  close(logitNormalMass(0.2, 0.8, 0, 1), 0.8343, 5e-4, 'SD3 middle mass');
  close(logitNormalMass(0, 1, 0.7, 1.9), 1, 1e-9, 'total mass');
  close(logitNormalPdf(0.5, 0, 1), 1.5958, 1e-3, 'density at middle');
  // Median is sigmoid(mu); the mode is shifted by the Jacobian.
  close(logitNormalMedian(2), 0.881, 1e-3, 'median at mu=2');
  const [mode] = logitNormalModes(2, 1);
  close(mode, 0.948, 1e-3, 'mode at mu=2, sigma=1');
  assert.ok(mode > logitNormalMedian(2));
  assert.deepEqual(logitNormalModes(0, 1).map((m) => Math.round(m * 1000)), [500]);
  // Sigma above sqrt(2) is bimodal with a dip in the middle.
  const modes = logitNormalModes(0, 2);
  assert.equal(modes.length, 2);
  close(modes[0] + modes[1], 1, 1e-6, 'bimodal symmetry');
  assert.ok(logitNormalPdf(0.5, 0, 2) < logitNormalPdf(modes[0], 0, 2));
});

test('exact toy: crossing velocity, Euler landing error and bend', () => {
  assert.equal(toyVelocity(0, 0.5), 0);
  assert.equal(toyVelocity(1.7, 0), -1.7);
  close(toyLandingW1(1), 1, 1e-9, 'one Euler step lands at the mean');
  close(toyLandingW1(2), 0.444, 2e-3, 'two Euler steps');
  close(toyLandingW1(4), 0.050, 2e-3, 'four Euler steps');
  assert.ok(toyLandingW1(8) < 0.002);
  close(toyBend('independent'), 0.206, 5e-3, 'independent bend');
  close(toyTravel('independent'), 1.167, 5e-3, 'independent travel');
  // Heun loses to Euler at equal NFE on this stiff field; pin the surprise.
  assert.ok(toyLandingW1(1, 'heun') > toyLandingW1(2, 'euler'));
  assert.ok(toyLandingW1(2, 'heun') > toyLandingW1(4, 'euler'));
  assert.ok(toyLandingW1(4, 'heun') > toyLandingW1(8, 'euler'));
});

test('OT coupling is straight and one Euler step is exact', () => {
  close(toyLandingW1(1, 'euler', 'ot'), 0, 1e-12, 'OT one-step landing');
  close(toyBend('ot'), 0, 1e-9, 'OT bend');
  close(toyTravel('ot'), 0.535, 5e-3, 'OT travel');
  [-2.2, -0.3, 0.4, 1.9].forEach((x0) => {
    close(integrateToy(x0, 1, 'euler', 'ot'), Math.sign(x0), 1e-12, `OT step from ${x0}`);
    // Velocity is constant along an OT trajectory.
    const xMid = (x0 + Math.sign(x0)) / 2;
    close(toyVelocity(xMid, 0.5, 'ot'), Math.sign(x0) - x0, 1e-12, `OT velocity from ${x0}`);
  });
});

// Stroke-like point clouds standing in for the two word shapes (the real
// clouds come from canvas text, unavailable in Node), at shipped settings.
function strokeCloud(centres, seed, count) {
  const random = createRandom(seed);
  const strokes = centres.flatMap((x) => [
    [x, -0.55, x, 0.55], [x, 0.55, x + 0.44, 0.55], [x, 0, x + 0.44, 0], [x, -0.55, x + 0.44, -0.55],
  ]);
  const lengths = strokes.map(([ax, ay, bx, by]) => Math.hypot(bx - ax, by - ay));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  const points = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    let pick = random() * total;
    let k = 0;
    while (pick > lengths[k]) { pick -= lengths[k]; k += 1; }
    const [ax, ay, bx, by] = strokes[k];
    const u = random();
    points[i * 2] = ax + u * (bx - ax) + (random() - 0.5) * shipped.sim.jitter;
    points[i * 2 + 1] = ay + u * (by - ay) + (random() - 0.5) * shipped.sim.jitter;
  }
  return points;
}

test('shipped showpiece claim: near pairs land in two steps, random pairs need many', () => {
  const { seed, samples, sweeps, bandwidth, measuredStarts } = shipped.sim;
  const from = strokeCloud([-1.5, -0.9, -0.3, 0.3, 0.9], 3, samples);
  const to = strokeCloud([-1.55, -1.0, -0.45, 0.1, 0.65, 1.2], 4, samples);
  const stride = Math.max(1, Math.floor(samples / measuredStarts));
  const starts = from.filter((_, index) => Math.floor(index / 2) % stride === 0);

  const runs = {};
  ['random', 'nearest'].forEach((pairing) => {
    const detailed = pairPointsDetailed(from, to, pairing, seed, sweeps);
    // Pairing is a permutation: every end used exactly once.
    assert.deepEqual(
      [...detailed.partner].sort((a, b) => a - b),
      Array.from({ length: samples }, (_, i) => i),
      `${pairing} permutation`,
    );
    runs[pairing] = {
      travel: averageTravel(detailed.pairs),
      capped: detailed.capped,
      two: landingStats(starts, detailed.pairs, 2, bandwidth, to),
      many: landingStats(starts, detailed.pairs, shipped.sim.maxSteps, bandwidth, to),
    };
  });

  assert.ok(runs.nearest.travel < 0.25, `nearest travel ${runs.nearest.travel}`);
  assert.ok(runs.random.travel > 1, `random travel ${runs.random.travel}`);
  assert.ok(
    runs.nearest.two.chamfer <= runs.random.many.chamfer * 1.1,
    `nearest 2-step chamfer ${runs.nearest.two.chamfer} vs random 48-step ${runs.random.many.chamfer}`,
  );
  assert.ok(
    runs.random.two.chamfer > runs.random.many.chamfer * 1.3,
    `random 2-step chamfer ${runs.random.two.chamfer} vs random 48-step ${runs.random.many.chamfer}`,
  );
  assert.ok(runs.nearest.two.excessLength < runs.random.many.excessLength);
  // Defaults show the claim: near pairs, two steps.
  const defaults = Object.fromEntries(shipped.controls.map(({ id, value }) => [id, value]));
  assert.equal(defaults.pairing, 'nearest');
  assert.equal(defaults.steps, 2);
});
