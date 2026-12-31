// Exact pinhole / stereo / volume-rendering toy for the 3D vision lesson.
//
// Conventions (stated on the page, used everywhere below):
//   Camera coordinates: X right, Y down, Z forward, metres. The left camera
//   sits at the origin; the right camera sits at (baseline, 0, 0) for the
//   rectified pair. Image coordinates: u right, v down, pixels, with focal
//   length f in pixels and principal point (cx, cy).
//   Disparity d = u_left - u_right = f * baseline / Z, so Z = f * baseline / d.
//   Depth error from a disparity error: |dZ| ~= Z^2 / (f * baseline) * |dd|.
//
// Everything here is exact arithmetic on a planted scene with known ground
// truth, plus seeded disparity noise where stated. The NeRF ray is an exact
// alpha-compositing toy over planted densities, not a trained field. The
// Gaussian splat pixel is a disclosed stand-in: isotropic Gaussians, an
// approximate projected radius, front-to-back compositing of a few planted
// primitives -- not a trained splat scene and not a real rasterizer.

export const CAMERA = Object.freeze({
  focal: 800, // pixels
  cx: 320,
  cy: 240,
  width: 640,
  height: 480,
});

export const TOY = Object.freeze({
  seed: 23,
  baseline: 0.12, // metres, shipped default
  hero: Object.freeze([0.6, -0.3, 6]), // metres, planted ground truth
  maxDisparity: 64, // pixels of correspondence search range
  disparityNoise: 0.3, // pixels, sigma of the seeded measurement noise
});

// Deterministic PRNG (mulberry32) so every sweep is seeded and reproducible.
export function createRandom(seed = TOY.seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Box-Muller on the seeded stream.
export function createGaussian(seed = TOY.seed) {
  const random = createRandom(seed);
  let spare = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    let u = 0;
    while (u === 0) u = random();
    const r = Math.sqrt(-2 * Math.log(u));
    const theta = 2 * Math.PI * random();
    spare = r * Math.sin(theta);
    return r * Math.cos(theta);
  };
}

// Planted scene: seeded points in a box in front of the cameras. Ground
// truth is known by construction; the hero point is index 0.
export function plantedScene(count = 48, seed = TOY.seed) {
  const random = createRandom(seed);
  const points = [[...TOY.hero]];
  for (let i = 1; i < count; i += 1) {
    points.push([
      -1.8 + 3.6 * random(),
      -1.0 + 2.0 * random(),
      3 + 9 * random(),
    ]);
  }
  return points;
}

// Pinhole projection. A point at or behind the camera plane (Z <= 0) has no
// image: return valid:false with null coordinates rather than the mirrored
// pixel the bare formula would produce.
export function project(point, { camera = CAMERA, centre = [0, 0, 0] } = {}) {
  const x = point[0] - centre[0];
  const y = point[1] - centre[1];
  const z = point[2] - centre[2];
  if (!(z > 0)) return { u: null, v: null, z, valid: false };
  return {
    u: camera.cx + (camera.focal * x) / z,
    v: camera.cy + (camera.focal * y) / z,
    z,
    valid: true,
  };
}

// The ray through a pixel: every point centre + t * direction, t > 0,
// projects to that same pixel. Direction is unnormalised (Z component 1),
// so t is exactly the depth Z of the point on the ray.
export function pixelRay(u, v, { camera = CAMERA, centre = [0, 0, 0] } = {}) {
  return {
    centre: [...centre],
    direction: [(u - camera.cx) / camera.focal, (v - camera.cy) / camera.focal, 1],
  };
}

export function pointOnRay(ray, depth) {
  return ray.centre.map((c, i) => c + depth * ray.direction[i]);
}

// Monocular scale ambiguity, measured: k * P projects to the identical
// pixel for every k > 0, while the depth is k * Z. One image fixes the ray,
// never the position along it.
export function scaleAmbiguity(point = TOY.hero, scales = [0.5, 1, 2, 4]) {
  const base = project(point);
  return scales.map((k) => {
    const scaled = point.map((c) => c * k);
    const image = project(scaled);
    return {
      scale: k,
      point: scaled,
      depth: scaled[2],
      u: image.u,
      v: image.v,
      pixelShift: Math.hypot(image.u - base.u, image.v - base.v),
    };
  });
}

// Rectified stereo pair: right camera translated by baseline along X, same
// orientation, so corresponding points share v exactly (the epipolar line
// is the image row) and disparity carries all the depth information.
export function stereoPair(point, baseline = TOY.baseline) {
  const left = project(point);
  const right = project(point, { centre: [baseline, 0, 0] });
  const disparity = left.valid && right.valid ? left.u - right.u : null;
  return { left, right, disparity };
}

export function disparityForDepth(depth, baseline = TOY.baseline, focal = CAMERA.focal) {
  if (!(depth > 0)) return null; // at/behind the plane, or at infinity in the limit
  return (focal * baseline) / depth;
}

// Triangulation. Zero baseline or non-positive disparity is not a large
// depth, it is no depth: return null (undefined), never a capped number.
export function depthFromDisparity(disparity, baseline = TOY.baseline, focal = CAMERA.focal) {
  if (!(baseline > 0) || !(disparity > 0)) return null;
  return (focal * baseline) / disparity;
}

// First-order depth error per pixel of disparity error: Z^2 / (f * B).
// Quadratic in depth, inverse in baseline and focal length.
export function depthErrorPerPixel(depth, baseline = TOY.baseline, focal = CAMERA.focal) {
  if (!(baseline > 0) || !(depth > 0)) return null;
  return (depth * depth) / (focal * baseline);
}

// Exact depth interval implied by a disparity known to within half a
// quantization step: [fB/(d+q/2), fB/(d-q/2)]. The interval is asymmetric
// (the far side stretches) and its far end is infinite once d <= q/2 --
// disparity has quantized to zero and depth is unbounded, shown as null.
export function quantizedDepthInterval(depth, baseline = TOY.baseline, step = 1) {
  const disparity = disparityForDepth(depth, baseline);
  if (disparity === null || !(baseline > 0)) {
    return { disparity, measured: null, estimate: null, near: null, far: null };
  }
  const measured = Math.round(disparity / step) * step;
  return {
    disparity,
    measured,
    estimate: depthFromDisparity(measured, baseline),
    near: depthFromDisparity(disparity + step / 2, baseline),
    far: depthFromDisparity(disparity - step / 2, baseline),
  };
}

// Closest depth a correspondence search over [0, maxDisparity] can return.
// Widening the baseline buys precision and pays for it here: near points
// fall out of the search range (and occlude more).
export function minSearchableDepth(baseline = TOY.baseline, maxDisparity = TOY.maxDisparity) {
  if (!(baseline > 0)) return null;
  return (CAMERA.focal * baseline) / maxDisparity;
}

// Seeded triangulation noise: disparity measurements with Gaussian noise of
// the stated sigma, triangulated exactly. Same seed stream for every
// (depth, baseline) cell, so comparisons are paired. Non-positive measured
// disparities count as failures, not as capped depths.
export function triangulationNoise({
  depths = [3, 6, 12],
  baselines = [0.06, 0.12, 0.24],
  sigma = TOY.disparityNoise,
  replicates = 400,
  seed = TOY.seed,
} = {}) {
  return depths.map((depth) => baselines.map((baseline) => {
    const gaussian = createGaussian(seed);
    const trueDisparity = disparityForDepth(depth, baseline);
    let squared = 0;
    let biasSum = 0;
    let failures = 0;
    for (let i = 0; i < replicates; i += 1) {
      const measured = trueDisparity + sigma * gaussian();
      const estimate = depthFromDisparity(measured, baseline);
      if (estimate === null) {
        failures += 1;
      } else {
        squared += (estimate - depth) ** 2;
        biasSum += estimate - depth;
      }
    }
    const kept = replicates - failures;
    return {
      depth,
      baseline,
      trueDisparity,
      rmse: kept > 0 ? Math.sqrt(squared / kept) : null,
      bias: kept > 0 ? biasSum / kept : null,
      failures,
      predictedSigma: depthErrorPerPixel(depth, baseline) * sigma,
    };
  }));
}

// General (unrectified) epipolar geometry: right camera translated by the
// baseline and yawed. Every point on the left ray -- every depth the single
// left image cannot distinguish -- projects onto one line in the right
// image, the epipolar line through the epipole (the left centre imaged in
// the right camera). Depth chooses the position along the line; matching
// is a 1D search along it, not a 2D search over the image.
export function epipolarLab(point = TOY.hero, { baseline = TOY.baseline, yawDeg = 5 } = {}) {
  const yaw = (yawDeg * Math.PI) / 180;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // Right-camera coordinates: rotate the world by yaw about Y after
  // translating by the baseline. Homogeneous image point (f*X + cx*Z,
  // f*Y + cy*Z, Z), kept homogeneous so the epipole (behind the right
  // camera here) still defines the line exactly.
  const homogeneous = (p) => {
    const rel = [p[0] - baseline, p[1], p[2]];
    const x = cos * rel[0] - sin * rel[2];
    const z = sin * rel[0] + cos * rel[2];
    return [CAMERA.focal * x + CAMERA.cx * z, CAMERA.focal * rel[1] + CAMERA.cy * z, z];
  };
  const epipole = homogeneous([0, 0, 0]);
  const image = homogeneous(point);
  // Epipolar line l = epipole x image; a homogeneous point q is on it iff
  // l . q = 0. Report the residual as pixel distance from the line in the
  // right image: |l . q| / (q_z * sqrt(l_0^2 + l_1^2)).
  const line = [
    epipole[1] * image[2] - epipole[2] * image[1],
    epipole[2] * image[0] - epipole[0] * image[2],
    epipole[0] * image[1] - epipole[1] * image[0],
  ];
  const lineNorm = Math.hypot(line[0], line[1]);
  const onLine = (p) => {
    const q = homogeneous(p);
    const residual = Math.abs(line[0] * q[0] + line[1] * q[1] + line[2] * q[2])
      / (Math.abs(q[2]) * lineNorm);
    return {
      point: p,
      u: q[2] > 0 ? q[0] / q[2] : null,
      v: q[2] > 0 ? q[1] / q[2] : null,
      residual,
    };
  };
  const rayDepths = [3, 6, 12, 24];
  const alongRay = rayDepths.map((depth) => {
    const k = depth / point[2];
    return { depth, ...onLine(point.map((c) => c * k)) };
  });
  // A point off the left ray (shifted vertically, out of the epipolar
  // plane) must miss the line.
  const offRay = onLine([point[0], point[1] + 0.3, point[2]]);
  return {
    baseline,
    yawDeg,
    epipole: {
      u: epipole[2] !== 0 ? epipole[0] / epipole[2] : null,
      v: epipole[2] !== 0 ? epipole[1] / epipole[2] : null,
      behindRightCamera: epipole[2] < 0,
    },
    alongRay,
    offRay,
  };
}

// NeRF volume rendering on one ray, exact toy: planted samples with density
// sigma and colour, segment length delta. alpha = 1 - exp(-sigma * delta),
// transmittance T_i = prod_{j<i} (1 - alpha_j), weight w_i = T_i * alpha_i,
// pixel = sum w_i c_i + T_final * background. Expected depth is the
// weight-normalised mean sample depth, undefined (null) when no weight
// lands anywhere -- an empty ray has no surface depth to report.
export const NERF_RAY = Object.freeze({
  background: Object.freeze([0.05, 0.05, 0.08]),
  samples: Object.freeze([
    Object.freeze({ t: 2, sigma: 0, colour: Object.freeze([0, 0, 0]) }),
    Object.freeze({ t: 3, sigma: 1.2, colour: Object.freeze([1, 0.6, 0.1]) }),
    Object.freeze({ t: 4, sigma: 0.4, colour: Object.freeze([0.1, 0.7, 1]) }),
    Object.freeze({ t: 5, sigma: 3, colour: Object.freeze([0.2, 1, 0.4]) }),
    Object.freeze({ t: 6, sigma: 0, colour: Object.freeze([0, 0, 0]) }),
  ]),
});

export function volumeRender(samples = NERF_RAY.samples, {
  delta = 1,
  background = NERF_RAY.background,
  densityScale = 1,
} = {}) {
  let transmittance = 1;
  const rows = samples.map((sample) => {
    const sigma = sample.sigma * densityScale;
    const alpha = 1 - Math.exp(-sigma * delta);
    const weight = transmittance * alpha;
    const row = {
      t: sample.t, sigma, alpha, transmittance, weight, colour: sample.colour,
    };
    transmittance *= 1 - alpha;
    return row;
  });
  const weightSum = rows.reduce((sum, r) => sum + r.weight, 0);
  const colour = [0, 1, 2].map((k) => (
    rows.reduce((sum, r) => sum + r.weight * r.colour[k], 0)
    + transmittance * background[k]
  ));
  return {
    rows,
    colour,
    finalTransmittance: transmittance,
    weightSum,
    expectedDepth: weightSum > 0
      ? rows.reduce((sum, r) => sum + r.weight * r.t, 0) / weightSum
      : null,
  };
}

// Gaussian splatting stand-in, disclosed: a few planted isotropic 3D
// Gaussians, projected radius approximated as f * s / Z pixels (the real
// method projects the full covariance through the Jacobian and evaluates
// view-dependent colour from spherical harmonics; neither is modelled
// here, and nothing is trained). What is exact is the shared part: each
// primitive contributes alpha = opacity * exp(-r^2 / (2 sigma_px^2)) at
// the pixel, composited front-to-back with the same transmittance product
// as the NeRF ray. Representation differs -- explicit primitives sorted
// and rasterised vs a density field queried along the ray -- compositing
// does not.
export const SPLATS = Object.freeze([
  Object.freeze({
    centre: Object.freeze([0.3, -0.15, 3]), radius: 0.15, opacity: 0.8,
    colour: Object.freeze([1, 0.6, 0.1]), pixelOffset: 20,
  }),
  Object.freeze({
    centre: Object.freeze([0.6, -0.3, 6]), radius: 0.3, opacity: 0.9,
    colour: Object.freeze([0.1, 0.7, 1]), pixelOffset: 10,
  }),
]);

export function splatPixel(splats = SPLATS, { background = NERF_RAY.background } = {}) {
  const sorted = [...splats].sort((a, b) => a.centre[2] - b.centre[2]);
  let transmittance = 1;
  const rows = sorted.map((splat) => {
    const sigmaPx = (CAMERA.focal * splat.radius) / splat.centre[2];
    const alpha = splat.opacity
      * Math.exp(-0.5 * (splat.pixelOffset / sigmaPx) ** 2);
    const weight = transmittance * alpha;
    const row = {
      depth: splat.centre[2], sigmaPx, alpha, transmittance, weight,
      colour: splat.colour,
    };
    transmittance *= 1 - alpha;
    return row;
  });
  const colour = [0, 1, 2].map((k) => (
    rows.reduce((sum, r) => sum + r.weight * r.colour[k], 0)
    + transmittance * background[k]
  ));
  return { rows, colour, finalTransmittance: transmittance };
}

// Headline lab at shipped settings, shared by the page and the tests.
export function buildGeometryLab() {
  const hero = [...TOY.hero];
  const pair = stereoPair(hero, TOY.baseline);
  return {
    hero,
    pair,
    ambiguity: scaleAmbiguity(hero),
    errorByDepth: [1.5, 3, 6, 12, 24].map((depth) => ({
      depth,
      disparity: disparityForDepth(depth, TOY.baseline),
      errorPerPixel: depthErrorPerPixel(depth, TOY.baseline),
      interval: quantizedDepthInterval(depth, TOY.baseline, 1),
    })),
    errorByBaseline: [0, 0.02, 0.06, 0.12, 0.25, 0.5].map((baseline) => ({
      baseline,
      disparity: disparityForDepth(hero[2], baseline),
      errorPerPixel: depthErrorPerPixel(hero[2], baseline),
      minDepth: minSearchableDepth(baseline),
    })),
    noise: triangulationNoise(),
    epipolar: epipolarLab(hero),
    nerf: volumeRender(),
    nerfEmpty: volumeRender(NERF_RAY.samples, { densityScale: 0 }),
    nerfOpaqueFront: volumeRender(
      NERF_RAY.samples.map((s, i) => (i === 1 ? { ...s, sigma: 20 } : s)),
    ),
    splat: splatPixel(),
    scene: plantedScene(),
  };
}
