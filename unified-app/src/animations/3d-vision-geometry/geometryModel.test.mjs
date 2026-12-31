import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMERA, TOY, buildGeometryLab, depthErrorPerPixel, depthFromDisparity,
  disparityForDepth, epipolarLab, minSearchableDepth, pixelRay, pointOnRay,
  project, quantizedDepthInterval, scaleAmbiguity, splatPixel, stereoPair,
  triangulationNoise, volumeRender,
} from './geometryModel.js';

const near = (actual, expected, tol = 0.01) => assert.ok(
  Math.abs(actual - expected) < tol, `${actual} !~= ${expected}`,
);

test('pinhole projection of the planted hero point is exact', () => {
  const image = project(TOY.hero);
  assert.equal(image.u, 400); // 320 + 800 * 0.6 / 6
  assert.equal(image.v, 200); // 240 + 800 * (-0.3) / 6
  assert.equal(image.valid, true);
  // The pixel ray passes back through the point at its true depth.
  const ray = pixelRay(image.u, image.v);
  pointOnRay(ray, 6).forEach((c, i) => near(c, [0.6, -0.3, 6][i], 1e-12));
  // Behind the camera there is no image, not a mirrored pixel.
  const behind = project([0.6, -0.3, -6]);
  assert.equal(behind.valid, false);
  assert.equal(behind.u, null);
  assert.equal(project([0, 0, 0]).valid, false);
});

test('monocular scale ambiguity: scaled points share one pixel exactly', () => {
  const rows = scaleAmbiguity();
  assert.deepEqual(rows.map((r) => r.depth), [3, 6, 12, 24]);
  for (const row of rows) {
    assert.equal(row.u, 400);
    assert.equal(row.v, 200);
    assert.equal(row.pixelShift, 0);
  }
});

test('rectified stereo: disparity is fB/Z and triangulation inverts it', () => {
  const pair = stereoPair(TOY.hero, TOY.baseline);
  assert.equal(pair.left.u, 400);
  assert.equal(pair.right.u, 384);
  assert.equal(pair.left.v, pair.right.v); // epipolar line is the row
  assert.equal(pair.disparity, 16);
  assert.equal(depthFromDisparity(16, 0.12), 6);
  assert.equal(disparityForDepth(6, 0.12), 16);
  // Identity over the planted scene: triangulated depth is ground truth.
  const { scene } = buildGeometryLab();
  for (const point of scene) {
    const { disparity } = stereoPair(point, TOY.baseline);
    near(depthFromDisparity(disparity, TOY.baseline), point[2], 1e-9);
  }
});

test('failure modes stay undefined: zero baseline, zero disparity, infinity', () => {
  assert.equal(depthFromDisparity(16, 0), null);
  assert.equal(depthFromDisparity(0, 0.12), null);
  assert.equal(depthFromDisparity(-4, 0.12), null);
  assert.equal(depthErrorPerPixel(6, 0), null);
  assert.equal(minSearchableDepth(0), null);
  assert.equal(disparityForDepth(Infinity, 0.12), 0); // point at infinity
  assert.equal(depthFromDisparity(disparityForDepth(Infinity, 0.12), 0.12), null);
  const zeroBaseline = quantizedDepthInterval(6, 0, 1);
  assert.equal(zeroBaseline.estimate, null);
});

test('depth error per pixel is quadratic in depth, inverse in baseline', () => {
  near(depthErrorPerPixel(3, 0.12), 0.09375, 1e-9);
  near(depthErrorPerPixel(6, 0.12), 0.375, 1e-9);
  near(depthErrorPerPixel(12, 0.12), 1.5, 1e-9);
  near(depthErrorPerPixel(24, 0.12), 6, 1e-9);
  // Doubling depth quadruples the error; doubling baseline halves it.
  near(depthErrorPerPixel(12, 0.12) / depthErrorPerPixel(6, 0.12), 4, 1e-9);
  near(depthErrorPerPixel(6, 0.24) / depthErrorPerPixel(6, 0.12), 0.5, 1e-9);
});

test('disparity quantization: asymmetric interval, far end can be unbounded', () => {
  const at6 = quantizedDepthInterval(6, 0.12, 1);
  assert.equal(at6.measured, 16);
  assert.equal(at6.estimate, 6);
  near(at6.near, 5.818, 0.001);
  near(at6.far, 6.194, 0.001);
  // Asymmetry grows with depth: at 24 m the interval is [21.33, 27.43].
  const at24 = quantizedDepthInterval(24, 0.12, 1);
  near(at24.near, 21.333, 0.001);
  near(at24.far, 27.429, 0.001);
  assert.ok(at24.far - 24 > 24 - at24.near);
  // At 40 m disparity 2.4 px rounds to 2 px and depth reads 48 m.
  const at40 = quantizedDepthInterval(40, 0.12, 1);
  assert.equal(at40.measured, 2);
  assert.equal(at40.estimate, 48);
  // At 200 m disparity quantizes to zero: no finite depth at all.
  const at200 = quantizedDepthInterval(200, 0.12, 1);
  assert.equal(at200.measured, 0);
  assert.equal(at200.estimate, null);
  assert.equal(at200.far, null);
  // Subpixel disparity (0.25 px steps) quarters the interval width.
  const sub = quantizedDepthInterval(12, 0.12, 0.25);
  const whole = quantizedDepthInterval(12, 0.12, 1);
  assert.ok((sub.far - sub.near) < (whole.far - whole.near) / 3.5);
});

test('wide baseline buys precision and loses the near field', () => {
  near(minSearchableDepth(0.12), 1.5, 1e-9);
  near(minSearchableDepth(0.5), 6.25, 1e-9);
  // At B = 0.5 m the hero at 6 m needs 66.7 px of disparity, beyond the
  // 64 px search range: the most precise setting cannot see it at all.
  assert.ok(disparityForDepth(6, 0.5) > TOY.maxDisparity);
  near(depthErrorPerPixel(6, 0.5), 0.09, 1e-9);
});

test('seeded triangulation noise matches the quadratic prediction', () => {
  const noise = triangulationNoise();
  const cell = (depth, baseline) => noise.flat()
    .find((r) => r.depth === depth && r.baseline === baseline);
  // sigma_d = 0.3 px: predicted sigma_Z = Z^2/(fB) * 0.3.
  near(cell(6, 0.12).predictedSigma, 0.1125, 1e-9);
  near(cell(6, 0.12).rmse, 0.113, 0.01);
  near(cell(3, 0.12).rmse, 0.028, 0.005);
  near(cell(12, 0.12).rmse, 0.454, 0.03);
  // Doubling depth roughly quadruples RMSE at fixed baseline.
  const ratio = cell(12, 0.12).rmse / cell(6, 0.12).rmse;
  assert.ok(ratio > 3.6 && ratio < 4.4, `ratio ${ratio}`);
  // Doubling baseline roughly halves it.
  const baseRatio = cell(6, 0.24).rmse / cell(6, 0.12).rmse;
  assert.ok(baseRatio > 0.45 && baseRatio < 0.55, `ratio ${baseRatio}`);
  // Nonlinearity bias: far depth, narrow baseline reads deep on average.
  assert.ok(cell(12, 0.06).bias > 0.03);
  assert.equal(cell(12, 0.06).failures, 0);
  // Paired seeds: identical rerun, identical numbers.
  assert.deepEqual(triangulationNoise(), noise);
});

test('epipolar constraint: the whole left ray lands on one right-image line', () => {
  const epi = epipolarLab();
  assert.deepEqual(epi.alongRay.map((r) => r.depth), [3, 6, 12, 24]);
  for (const row of epi.alongRay) {
    assert.ok(row.residual < 1e-9, `residual ${row.residual} px`);
  }
  // Depth moves the match along the line toward the vanishing point:
  // u rises toward ~330 px as depth grows, v barely moves (5 degree yaw).
  const us = epi.alongRay.map((r) => r.u);
  assert.ok(us[0] < us[1] && us[1] < us[2] && us[2] < us[3]);
  near(us[1], 314.05, 0.05);
  // A point off the ray misses the line by about 40 px.
  near(epi.offRay.residual, 39.9, 0.5);
  assert.equal(epi.epipole.behindRightCamera, true);
});

test('NeRF ray: alpha compositing with transmittance product, exact weights', () => {
  const nerf = volumeRender();
  const weights = nerf.rows.map((r) => r.weight);
  near(weights[0], 0, 1e-12);
  near(weights[1], 0.6988, 0.001); // alpha = 1 - exp(-1.2)
  near(weights[2], 0.0993, 0.001); // T = 0.3012 after the front slab
  near(weights[3], 0.1918, 0.001);
  near(nerf.weightSum + nerf.finalTransmittance, 1, 1e-12);
  near(nerf.finalTransmittance, 0.0101, 0.001);
  near(nerf.expectedDepth, 3.488, 0.01);
  near(nerf.colour[0], 0.748, 0.01);
  // Empty ray: background colour, and expected depth is undefined.
  const empty = volumeRender(undefined, { densityScale: 0 });
  assert.deepEqual(empty.colour, [0.05, 0.05, 0.08]);
  assert.equal(empty.expectedDepth, null);
  assert.equal(empty.finalTransmittance, 1);
  // Opaque front slab: everything behind contributes exactly nothing,
  // whatever its colour -- occlusion is the transmittance product.
  const lab = buildGeometryLab();
  near(lab.nerfOpaqueFront.rows[1].weight, 1, 1e-6);
  assert.ok(lab.nerfOpaqueFront.rows[2].weight < 1e-6);
  assert.ok(lab.nerfOpaqueFront.rows[3].weight < 1e-6);
  near(lab.nerfOpaqueFront.colour[0], 1, 1e-6);
});

test('splat stand-in: same compositing, explicit primitives, disclosed approx', () => {
  const splat = splatPixel();
  // Both planted Gaussians project to sigma_px = f * s / Z = 40 px here:
  // halving the radius and halving the depth cancel.
  assert.equal(splat.rows[0].sigmaPx, 40);
  assert.equal(splat.rows[1].sigmaPx, 40);
  near(splat.rows[0].alpha, 0.706, 0.001);
  near(splat.rows[0].weight, 0.706, 0.001);
  near(splat.rows[1].weight, 0.256, 0.001); // behind, scaled by T = 0.294
  near(splat.finalTransmittance, 0.0375, 0.001);
  const weightSum = splat.rows.reduce((s, r) => s + r.weight, 0);
  near(weightSum + splat.finalTransmittance, 1, 1e-12);
});

test('headline lab at shipped settings', () => {
  const lab = buildGeometryLab();
  assert.equal(lab.pair.disparity, 16);
  assert.equal(CAMERA.focal, 800);
  assert.equal(lab.scene.length, 48);
  assert.deepEqual(lab.scene[0], [0.6, -0.3, 6]);
  assert.deepEqual(buildGeometryLab().scene, lab.scene); // seeded, stable
});
