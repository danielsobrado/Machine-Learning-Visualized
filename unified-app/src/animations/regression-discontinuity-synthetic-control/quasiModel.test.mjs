import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RD_TAU, bandwidthSweep, buildQuasiLab, densityCounts, fitSynthetic,
  generateRd, generateSc, globalPolynomial, localLinearSide,
  manipulationLab, placeboSc, projectSimplex, rdEstimate, rdMean,
  scEstimate, scMeanEffect,
} from './quasiModel.js';

const close = (actual, expected, tol = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < tol, `${actual} vs ${expected}`);
};

test('rdMean is continuous at the cutoff with value 1, jump is planted only', () => {
  close(rdMean(0), 1);
  close(rdMean(-1e-9), 1, 1e-6);
  // Noiseless points on the mean: local linear at tiny bandwidth
  // recovers the planted jump, wide bandwidth inherits curvature bias.
  const points = [];
  for (let i = -500; i <= 500; i += 1) {
    const x = i / 500;
    if (x === 0) continue;
    points.push({ x, y: rdMean(x) + (x >= 0 ? RD_TAU : 0) });
  }
  close(rdEstimate(points, 0.05).estimate, RD_TAU, 0.01);
  assert.ok(rdEstimate(points, 1).estimate < RD_TAU - 0.25,
    `wide ${rdEstimate(points, 1).estimate}`);
});

test('local linear side is honestly undefined with too few points', () => {
  const points = [{ x: -0.01, y: 1 }, { x: 0.01, y: 3 }];
  assert.equal(localLinearSide(points, -1, 0.2).intercept, null);
  assert.equal(rdEstimate(points, 0.2).estimate, null);
  assert.throws(() => localLinearSide(points, 1, 0.2, { donut: 0.2 }), RangeError);
  assert.throws(() => generateRd({ manipulation: 1.5 }), RangeError);
});

test('clean and manipulated samples are paired unit by unit', () => {
  const clean = generateRd({ seed: 11, n: 400 });
  const manip = generateRd({ seed: 11, n: 400, manipulation: 0.35 });
  let moved = 0;
  clean.forEach((point, i) => {
    if (manip[i].moved) {
      moved += 1;
      assert.ok(point.x >= -0.08 && point.x < 0);
      assert.ok(manip[i].x > 0 && manip[i].x <= 0.064);
    } else {
      assert.equal(manip[i].x, point.x);
    }
  });
  assert.ok(moved > 0);
  // Same seed replays exactly.
  assert.deepEqual(generateRd({ seed: 11, n: 5 }), generateRd({ seed: 11, n: 5 }));
});

test('bandwidth sweep: variance falls, bias grows, RMSE is U-shaped', () => {
  const sweep = bandwidthSweep();
  const at = (h) => sweep.local.find((row) => row.h === h);
  assert.ok(at(0.05).sd > 0.4, `sd .05 ${at(0.05).sd}`);
  assert.ok(at(0.8).sd < at(0.2).sd);
  assert.ok(at(0.8).bias < -0.15, `bias .8 ${at(0.8).bias}`);
  assert.ok(at(1).bias < at(0.8).bias);
  assert.ok(Math.abs(at(0.2).bias) < 0.06);
  const best = Math.min(...sweep.local.map((row) => row.rmse));
  assert.ok(at(0.05).rmse > best + 0.2 && at(1).rmse > best + 0.1);
  // Placebo cutoff where nothing changes estimates zero.
  assert.ok(Math.abs(sweep.placebo.mean) < 0.05, `placebo ${sweep.placebo.mean}`);
});

test('global polynomial: degree buys variance, not accuracy', () => {
  const sweep = bandwidthSweep();
  const at = (d) => sweep.global.find((row) => row.degree === d);
  assert.ok(at(6).sd > 2 * at(2).sd, `${at(6).sd} vs ${at(2).sd}`);
  assert.ok(at(6).rmse > at(2).rmse);
  assert.ok(at(4).rmse > sweep.local.find((row) => row.h === 0.35).rmse);
  assert.throws(() => globalPolynomial(generateRd({ n: 50 }), 0), RangeError);
});

test('manipulation biases naive RD up, density bunches, donut pays variance', () => {
  const lab = manipulationLab();
  assert.ok(Math.abs(lab.clean.bias) < 0.06);
  assert.ok(lab.naive.bias > 0.3, `naive bias ${lab.naive.bias}`);
  assert.ok(Math.abs(lab.donut.bias) < Math.abs(lab.naive.bias) / 2,
    `donut bias ${lab.donut.bias}`);
  assert.ok(lab.donut.sd > lab.naive.sd, 'donut remedy is priced in variance');
  assert.ok(lab.densityRatioManip > 2, `ratio ${lab.densityRatioManip}`);
  assert.ok(lab.densityRatioClean > 0.9 && lab.densityRatioClean < 1.2);
  assert.equal(densityCounts([{ x: 0.01, y: 0 }]).ratio, null);
});

test('projectSimplex lands on the simplex and is idempotent', () => {
  const projected = projectSimplex([2, -1, 0.5, 0.1]);
  close(projected.reduce((s, x) => s + x, 0), 1);
  assert.ok(projected.every((x) => x >= 0));
  assert.deepEqual(projectSimplex(projected), projected);
  assert.deepEqual(projectSimplex([0.2, 0.3, 0.5]), [0.2, 0.3, 0.5]);
});

test('synthetic control recovers the planted effect inside the hull', () => {
  const panel = generateSc({ seed: 7 });
  const estimate = scEstimate(panel);
  assert.ok(estimate.converged, `gradient mapping ${estimate.gradientMapping}`);
  close(estimate.weights.reduce((s, x) => s + x, 0), 1, 1e-9);
  assert.ok(estimate.weights.every((w) => w >= 0));
  assert.ok(estimate.preRmspe < 0.3, `pre ${estimate.preRmspe}`);
  close(estimate.meanGap, scMeanEffect(), 0.25);
  assert.ok(estimate.ratio > 10, `ratio ${estimate.ratio}`);
  assert.ok(estimate.effectiveDonors > 2 && estimate.effectiveDonors < 8);
  // Null panel, same draws: no gap, ratio near one.
  const nullEstimate = scEstimate(generateSc({ seed: 7, effect: 0 }));
  assert.ok(Math.abs(nullEstimate.meanGap) < 0.2);
  assert.ok(nullEstimate.ratio < 1.5);
  assert.throws(() => fitSynthetic([], [1, 2]), RangeError);
});

test('placebo rank p-value is granular: 1/20 is the floor with 19 donors', () => {
  const placebo = placeboSc(generateSc({ seed: 7 }));
  assert.equal(placebo.rank, 1);
  close(placebo.pValue, 0.05);
  close(placebo.minPValue, 0.05);
  assert.ok(placebo.treatedRatio > 4 * placebo.maxPlaceboRatio,
    `${placebo.treatedRatio} vs ${placebo.maxPlaceboRatio}`);
});

test('outside the hull pre-fit has a floor and the gap is biased', () => {
  const lab = buildQuasiLab();
  assert.ok(lab.sc.hull.preRmspe > 2 * lab.sc.clean.preRmspe,
    `${lab.sc.hull.preRmspe} vs ${lab.sc.clean.preRmspe}`);
  assert.ok(lab.sc.hull.meanGap > scMeanEffect() + 0.7,
    `hull gap ${lab.sc.hull.meanGap}`);
  // Hull weights collapse onto the highest-loading donors.
  assert.ok(lab.sc.hull.effectiveDonors < lab.sc.clean.effectiveDonors);
});

test('donor contamination shrinks the gap by weight times effect', () => {
  const lab = buildQuasiLab();
  const weight = lab.sc.clean.weights[2];
  const shrink = lab.sc.clean.meanGap - lab.sc.contaminated.meanGap;
  // Exact identity: weights are fitted pre-period, so contamination
  // enters the synthetic only through donor 2's post path.
  close(shrink, weight * scMeanEffect(), 1e-9);
  assert.ok(lab.sc.contaminated.meanGap < scMeanEffect() - 0.5);
  assert.deepEqual(lab.sc.contaminated.weights, lab.sc.clean.weights);
});

test('headline single-seed RD numbers at shipped settings', () => {
  const lab = buildQuasiLab();
  close(lab.rd.cleanAt02.estimate, 1.895, 0.01);
  assert.ok(lab.rd.manipNaive.estimate > lab.rd.cleanAt02.estimate + 0.3);
  assert.ok(Math.abs(lab.rd.manipDonut.estimate - RD_TAU)
    < Math.abs(lab.rd.manipNaive.estimate - RD_TAU));
  assert.ok(lab.rd.densityManip.ratio > 2);
  assert.ok(lab.rd.densityClean.ratio > 0.8 && lab.rd.densityClean.ratio < 1.2);
});
