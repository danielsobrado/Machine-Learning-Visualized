// Exact manifolds toy. Conventions disclosed: sphere/cylinder/saddle share
// radius scale R = 2 so Gaussian curvatures are +1/R^2, 0, -1/R^2. The Swiss
// roll is the Archimedean sheet r(theta) = r0 + b*theta, theta in
// [0, 2*pi*turns], height h in [0, height], embedded as
// (r cos theta, h, r sin theta). Its induced metric is
// ds^2 = (r^2 + b^2) dtheta^2 + dh^2, so (s(theta), h) with s the exact arc
// length is an isometric unrolling: intrinsic dimension 2 in ambient 3D,
// with known ground-truth coordinates. Seeded samples (mulberry32, no
// Math.random) only measure PCA / neighbour / local-PCA behaviour against
// that ground truth. No silent caps or fallbacks: a chart at its pole, a
// tangent projection at the origin, a non-positive radius and out-of-sheet
// parameters all throw RangeError.
export const SHIPPED = Object.freeze({
  radius: 2, angleDeg: 90, latitudeDeg: 60, seed: 71,
  rollN: 600, rollB: 0.08, rollR0: 1, rollTurns: 3, rollHeight: 3,
  noise: 0.05, neighbours: 10,
});

function check(cond, msg) { if (!cond) throw new RangeError(msg); }
function finite(x, name) { check(Number.isFinite(x), `${name} must be finite`); }
function positive(x, name) { finite(x, name); check(x > 0, `${name} must be positive`); }

// --- Sphere: geodesic vs chord, curvature, tangent space, charts ---
export function geodesicSphere(radius, theta) {
  positive(radius, 'radius'); finite(theta, 'theta');
  check(theta >= 0 && theta <= Math.PI, 'central angle theta must be in [0, pi]');
  return radius * theta;
}
export function chordSphere(radius, theta) {
  positive(radius, 'radius'); finite(theta, 'theta');
  check(theta >= 0 && theta <= Math.PI, 'central angle theta must be in [0, pi]');
  return 2 * radius * Math.sin(theta / 2);
}
export function gaussianCurvatureSphere(radius) {
  positive(radius, 'radius');
  return 1 / (radius * radius);
}
export function gaussianCurvatureCylinder(radius) {
  positive(radius, 'radius');
  // Principal curvatures 1/radius and 0: product is exactly 0. A cylinder
  // unrolls to a plane without stretching; it only looks curved from outside.
  return 0;
}
export function gaussianCurvatureSaddle(scale) {
  positive(scale, 'scale');
  // z = (x^2 - y^2) / (2*scale): principal curvatures +1/scale, -1/scale at
  // the origin, product -1/scale^2.
  return -1 / (scale * scale);
}
// Project an ambient vector onto the tangent plane of the sphere at point:
// subtract the normal (radial) component. The result is exactly orthogonal
// to point, which is the definition of the tangent space there.
export function tangentProjection(point, vector) {
  check(Array.isArray(point) && point.length === 3, 'point must be a 3-vector');
  check(Array.isArray(vector) && vector.length === 3, 'vector must be a 3-vector');
  point.forEach((v, i) => finite(v, `point[${i}]`));
  vector.forEach((v, i) => finite(v, `vector[${i}]`));
  const normSq = point.reduce((s, v) => s + v * v, 0);
  check(normSq > 0, 'tangent space at the origin is undefined: point must be nonzero');
  const radial = point.reduce((s, v, i) => s + v * vector[i], 0) / normSq;
  return vector.map((v, i) => v - radial * point[i]);
}
// Walk distance d = R*theta along a tangent line instead of the surface:
// radial height above the sphere and the angle after projecting back.
export function tangentWalkError(radius, theta) {
  positive(radius, 'radius'); finite(theta, 'theta');
  check(theta >= 0 && theta < Math.PI / 2, 'tangent walk theta must be in [0, pi/2)');
  const d = radius * theta;
  return {
    tangentDistance: d,
    heightAboveSurface: Math.sqrt(radius * radius + d * d) - radius,
    projectedAngle: Math.atan(d / radius),
    angleError: theta - Math.atan(d / radius),
    sagitta: radius * (1 - Math.cos(theta)),
  };
}
// Equirectangular (longitude/latitude) chart: map coordinates (lambda, phi).
// True area element on the unit sphere is cos(phi) dlambda dphi, the chart
// draws dlambda dphi, so areas inflate by sec(phi). At the poles longitude
// is undefined and distortion is infinite: throw, never cap.
export function chartAreaDistortion(latitudeDeg) {
  finite(latitudeDeg, 'latitudeDeg');
  check(Math.abs(latitudeDeg) < 90,
    'longitude/latitude chart is singular at the poles: no single chart covers the sphere');
  return 1 / Math.cos((latitudeDeg * Math.PI) / 180);
}
export function longitudeDegreeLength(radius, latitudeDeg) {
  positive(radius, 'radius'); finite(latitudeDeg, 'latitudeDeg');
  check(Math.abs(latitudeDeg) <= 90, 'latitude must be in [-90, 90]');
  return radius * Math.cos((latitudeDeg * Math.PI) / 180) * (Math.PI / 180);
}

// --- Swiss roll: exact arc length, isometric unroll, geodesic vs shortcut ---
export function rollPoint(theta, h, b = SHIPPED.rollB, r0 = SHIPPED.rollR0) {
  finite(theta, 'theta'); finite(h, 'h'); positive(b, 'b'); positive(r0, 'r0');
  check(theta >= 0, 'theta must be nonnegative');
  const r = r0 + b * theta;
  return [r * Math.cos(theta), h, r * Math.sin(theta)];
}
// s(theta) = integral_0^theta sqrt((r0 + b t)^2 + b^2) dt, closed form via
// u = r0 + b t: (1/(2b)) [u sqrt(u^2+b^2) + b^2 asinh(u/b)].
export function rollArcLength(theta, b = SHIPPED.rollB, r0 = SHIPPED.rollR0) {
  finite(theta, 'theta'); positive(b, 'b'); positive(r0, 'r0');
  check(theta >= 0, 'theta must be nonnegative');
  const antiderivative = (u) => (u * Math.sqrt(u * u + b * b)
    + b * b * Math.asinh(u / b)) / (2 * b);
  return antiderivative(r0 + b * theta) - antiderivative(r0);
}
export function rollGeodesic(theta1, h1, theta2, h2, b = SHIPPED.rollB, r0 = SHIPPED.rollR0) {
  finite(h1, 'h1'); finite(h2, 'h2');
  const ds = rollArcLength(theta2, b, r0) - rollArcLength(theta1, b, r0);
  return Math.hypot(ds, h2 - h1);
}
export function rollEuclidean(theta1, h1, theta2, h2, b = SHIPPED.rollB, r0 = SHIPPED.rollR0) {
  const p = rollPoint(theta1, h1, b, r0);
  const q = rollPoint(theta2, h2, b, r0);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

// --- Fisher metric: distributions form a manifold too ---
// Bernoulli(p) Fisher information g(p) = 1/(p(1-p)) is a Riemannian metric;
// its geodesic distance is 2 |asin(sqrt(p)) - asin(sqrt(q))|.
export function fisherGeodesicBernoulli(p, q) {
  [p, q].forEach((v, i) => {
    finite(v, i === 0 ? 'p' : 'q');
    check(v > 0 && v < 1, 'Bernoulli parameter must be in (0,1): Fisher metric blows up at the boundary');
  });
  return 2 * Math.abs(Math.asin(Math.sqrt(p)) - Math.asin(Math.sqrt(q)));
}

// --- Seeded measurement against ground truth ---
export function createSeededRandom(seed) {
  check(Number.isInteger(seed) && seed >= 0, 'seed must be a nonnegative integer');
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededRoll(n = SHIPPED.rollN, seed = SHIPPED.seed, b = SHIPPED.rollB) {
  check(Number.isInteger(n) && n > 0, 'n must be a positive integer');
  positive(b, 'b');
  const random = createSeededRandom(seed);
  const thetaMax = 2 * Math.PI * SHIPPED.rollTurns;
  return Array.from({ length: n }, () => {
    const theta = random() * thetaMax;
    const h = random() * SHIPPED.rollHeight;
    return {
      theta, h,
      point: rollPoint(theta, h, b),
      unrolled: [rollArcLength(theta, b), h],
    };
  });
}
// Eigenvalues/vectors of a symmetric 3x3 by cyclic Jacobi rotations.
export function symmetricEigen3(matrix) {
  const a = matrix.map((row) => [...row]);
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 100; sweep += 1) {
    const off = Math.hypot(a[0][1], a[0][2], a[1][2]);
    if (off < 1e-14) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const phi = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
      const c = Math.cos(phi); const s = Math.sin(phi);
      for (let k = 0; k < 3; k += 1) {
        const akp = a[k][p]; const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k += 1) {
        const apk = a[p][k]; const aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k += 1) {
        const vkp = v[k][p]; const vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: order.map((i) => [v[0][i], v[1][i], v[2][i]]),
  };
}
function covariance3(points) {
  const n = points.length;
  const mean = [0, 1, 2].map((k) => points.reduce((s, p) => s + p[k], 0) / n);
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) {
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) cov[i][j] += (p[i] - mean[i]) * (p[j] - mean[j]) / n;
    }
  }
  return { mean, cov };
}
function correlation(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0; let dx = 0; let dy = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2;
  }
  check(dx > 0 && dy > 0, 'correlation needs nonzero variance in both inputs');
  return num / Math.sqrt(dx * dy);
}
// PCA on the seeded roll, graded against the true (s, h) coordinates.
export function rollPcaReport(samples) {
  check(Array.isArray(samples) && samples.length > 2, 'need at least 3 samples');
  const points = samples.map((s) => s.point);
  const { mean, cov } = covariance3(points);
  const { values, vectors } = symmetricEigen3(cov);
  const total = values.reduce((s, v) => s + v, 0);
  check(total > 0, 'degenerate sample: total variance is zero');
  const coords = points.map((p) => vectors.map((vec) => vec.reduce(
    (s, component, k) => s + component * (p[k] - mean[k]), 0,
  )));
  const trueS = samples.map((s) => s.unrolled[0]);
  const trueH = samples.map((s) => s.unrolled[1]);
  return {
    eigenvalues: values,
    varianceExplained: values.map((v) => v / total),
    reconstructionRmse2d: Math.sqrt(Math.max(0, values[2])),
    correlationPc1TrueS: correlation(coords.map((c) => c[0]), trueS),
    correlationPc2TrueH: correlation(coords.map((c) => c[1]), trueH),
    correlationPc1TrueH: correlation(coords.map((c) => c[0]), trueH),
  };
}
// Fraction of each point's k Euclidean nearest neighbours (ambient 3D) that
// are also among its k geodesic nearest neighbours (true unrolled plane).
// Shortcuts across layers contaminate the Euclidean list: this is the number
// neighbourhood methods (t-SNE/UMAP/Isomap graphs) live or die by.
export function neighbourOverlap(samples, k = SHIPPED.neighbours) {
  check(Array.isArray(samples) && samples.length > k, 'need more samples than neighbours');
  check(Number.isInteger(k) && k > 0, 'k must be a positive integer');
  // Squared distances with bounded top-k insertion: O(n^2 k), no sorting.
  const topK = (points, i) => {
    const best = [];
    for (let j = 0; j < points.length; j += 1) {
      if (j === i) continue;
      let d = 0;
      for (let axis = 0; axis < points[j].length; axis += 1) {
        d += (points[j][axis] - points[i][axis]) ** 2;
      }
      if (best.length < k || d < best[best.length - 1][0]) {
        let at = best.length;
        while (at > 0 && best[at - 1][0] > d) at -= 1;
        best.splice(at, 0, [d, j]);
        if (best.length > k) best.pop();
      }
    }
    return best.map(([, j]) => j);
  };
  const ambient = samples.map((s) => s.point);
  const unrolled = samples.map((s) => s.unrolled);
  let overlap = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const geoSet = new Set(topK(unrolled, i));
    overlap += topK(ambient, i).filter((j) => geoSet.has(j)).length / k;
  }
  return overlap / samples.length;
}
// Local PCA on a small patch of the sheet (grid in theta/h around a centre),
// optionally with seeded isotropic noise. On the clean sheet the third
// eigenvalue is curvature leakage only; noise fills it at sigma^2. The ratio
// lambda3 / (lambda1 + lambda2) is the intrinsic-dimension signal, labelled
// an estimate: it depends on patch size and noise, unlike the exact toy.
export function localPcaReport({ noise = 0, seed = SHIPPED.seed, halfWidth = 0.35 } = {}) {
  finite(noise, 'noise'); check(noise >= 0, 'noise must be nonnegative');
  positive(halfWidth, 'halfWidth');
  const random = createSeededRandom(seed);
  const gaussian = () => {
    const u = Math.max(random(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  };
  const theta0 = 3 * Math.PI;
  const h0 = SHIPPED.rollHeight / 2;
  const points = [];
  const grid = 15;
  for (let i = 0; i < grid; i += 1) {
    for (let j = 0; j < grid; j += 1) {
      const theta = theta0 + (i / (grid - 1) - 0.5) * 2 * halfWidth;
      const h = h0 + (j / (grid - 1) - 0.5) * 2 * halfWidth;
      const p = rollPoint(theta, h);
      points.push(p.map((v) => v + noise * gaussian()));
    }
  }
  const { cov } = covariance3(points);
  const { values } = symmetricEigen3(cov);
  return {
    eigenvalues: values,
    thirdRatio: values[2] / (values[0] + values[1]),
  };
}

export function buildManifoldsLab() {
  const { radius, angleDeg, latitudeDeg } = SHIPPED;
  const theta = (angleDeg * Math.PI) / 180;
  const samples = seededRoll();
  const pca = rollPcaReport(samples);
  // Adjacent-layer pair at the same angle and height: the Euclidean shortcut
  // is exactly the layer gap 2*pi*b; the geodesic walks a full turn.
  const layerTheta = 2 * Math.PI;
  const layerGeodesic = rollGeodesic(layerTheta, 1.5, layerTheta + 2 * Math.PI, 1.5);
  const layerEuclidean = rollEuclidean(layerTheta, 1.5, layerTheta + 2 * Math.PI, 1.5);
  return {
    shipped: {
      geodesic: geodesicSphere(radius, theta),
      chord: chordSphere(radius, theta),
      ratio: geodesicSphere(radius, theta) / chordSphere(radius, theta),
      antipodalGeodesic: geodesicSphere(radius, Math.PI),
      antipodalChord: chordSphere(radius, Math.PI),
      curvatureSphere: gaussianCurvatureSphere(radius),
      curvatureCylinder: gaussianCurvatureCylinder(radius),
      curvatureSaddle: gaussianCurvatureSaddle(radius),
      chartDistortion: chartAreaDistortion(latitudeDeg),
      chartDistortion80: chartAreaDistortion(80),
      chartDistortion89: chartAreaDistortion(89),
      tangentWalk: tangentWalkError(radius, 0.5),
    },
    roll: {
      samples,
      pca,
      layerGeodesic,
      layerEuclidean,
      layerRatio: layerGeodesic / layerEuclidean,
      arcLengthTotal: rollArcLength(2 * Math.PI * SHIPPED.rollTurns),
      neighbourOverlap: neighbourOverlap(samples),
      neighbourOverlapSparse: neighbourOverlap(seededRoll(150, SHIPPED.seed)),
      localClean: localPcaReport({ noise: 0 }),
      localNoisy: localPcaReport({ noise: SHIPPED.noise }),
    },
    fisher: {
      geodesic: fisherGeodesicBernoulli(0.25, 0.75),
      euclidean: 0.5,
    },
  };
}
