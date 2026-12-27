import { RAW_POINTS } from './pcaConstants.js';

const EPSILON = 1e-12;

export function rotate([x, y], angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos - y * sin, x * sin + y * cos];
}

export function makePoints(correlation, noise, rawPoints = RAW_POINTS) {
  const angle = correlation * 0.65;
  const spreadY = 0.35 + (1 - Math.abs(correlation)) * 0.75 + noise * 0.35;

  return rawPoints.map(([x, y], index) => {
    const jitter = Math.sin(index * 2.3) * noise;
    return rotate([x, y * spreadY + jitter], angle);
  });
}

export function covariance(points) {
  if (points.length < 2) {
    throw new RangeError('PCA requires at least two points.');
  }

  const mean = points
    .reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0])
    .map((value) => value / points.length);
  const centered = points.map(([x, y]) => [x - mean[0], y - mean[1]]);
  const [xx, xy, yy] = centered
    .reduce((acc, [x, y]) => [acc[0] + x * x, acc[1] + x * y, acc[2] + y * y], [0, 0, 0])
    .map((value) => value / (points.length - 1));
  const trace = xx + yy;
  const determinant = xx * yy - xy * xy;
  const root = Math.sqrt(Math.max(0, trace * trace - 4 * determinant));
  const lambda1 = (trace + root) / 2;
  const lambda2 = (trace - root) / 2;
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);

  return { mean, centered, lambda1, lambda2, angle, covariance: { xx, xy, yy } };
}

export function explainedVarianceRatio(pca) {
  const total = pca.lambda1 + pca.lambda2;
  return total <= EPSILON ? 0 : pca.lambda1 / total;
}

export function principalLoadings(angle) {
  return [Math.cos(angle), Math.sin(angle)];
}

export function project(point, mean, angle) {
  const unit = principalLoadings(angle);
  const centered = [point[0] - mean[0], point[1] - mean[1]];
  const score = centered[0] * unit[0] + centered[1] * unit[1];
  return [mean[0] + score * unit[0], mean[1] + score * unit[1]];
}

export function componentScore(point, mean, angle) {
  const unit = principalLoadings(angle);
  return (point[0] - mean[0]) * unit[0] + (point[1] - mean[1]) * unit[1];
}

export function standardize(points) {
  if (points.length < 2) {
    throw new RangeError('Standardization requires at least two points.');
  }

  const mean = [0, 1].map((dimension) => (
    points.reduce((sum, point) => sum + point[dimension], 0) / points.length
  ));
  const standardDeviation = [0, 1].map((dimension) => {
    const variance = points.reduce(
      (sum, point) => sum + (point[dimension] - mean[dimension]) ** 2,
      0,
    ) / (points.length - 1);
    return Math.sqrt(variance);
  });

  return points.map((point) => point.map((value, dimension) => (
    standardDeviation[dimension] <= EPSILON
      ? 0
      : (value - mean[dimension]) / standardDeviation[dimension]
  )));
}

export function classMeanGapOnComponent(labeledPoints, angle) {
  const groups = new Map();
  const points = labeledPoints.map((item) => item.point);
  const pca = covariance(points);

  labeledPoints.forEach((item) => {
    const scores = groups.get(item.label) ?? [];
    scores.push(componentScore(item.point, pca.mean, angle));
    groups.set(item.label, scores);
  });

  const means = [...groups.values()].map((scores) => (
    scores.reduce((sum, score) => sum + score, 0) / scores.length
  ));

  if (means.length !== 2) {
    throw new RangeError('Class-gap diagnostic expects exactly two labels.');
  }

  return Math.abs(means[0] - means[1]);
}

export function toScreen([x, y], size = 360, scale = 58) {
  return [size / 2 + x * scale, size / 2 - y * scale];
}

// --- Audit additions: centering, ambiguity, eigenvalue spread, whitening ---

export function uncenteredTrap(meanMagnitude) {
  // True covariance diag(1, 4): real PC1 is vertical, 80% of variance.
  // Uncentered second moment adds mu mu^T with mu = (m, 0).
  const xx = meanMagnitude ** 2 + 1;
  const yy = 4;
  const horizontal = xx >= yy;
  return {
    horizontal,
    flipAt: Math.sqrt(3),
    claimedShare: Math.max(xx, yy) / (xx + yy),
    trueVarianceShare: (horizontal ? 1 : 4) / 5,
  };
}

export function varianceAlongIsotropic(angle) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return c * c + s * s; // covariance = I: every direction has variance 1
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function jacobiEigenvalues(matrix) {
  const n = matrix.length;
  const a = matrix.map((row) => [...row]);
  for (let sweep = 0; sweep < 100; sweep += 1) {
    let off = 0;
    for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) off += a[i][j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
        const [c, s] = [Math.cos(theta), Math.sin(theta)];
        for (let k = 0; k < n; k += 1) {
          const [akp, akq] = [a[k][p], a[k][q]];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const [apk, aqk] = [a[p][k], a[q][k]];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
      }
    }
  }
  return a.map((row, i) => row[i]).sort((x, y) => y - x);
}

export function sampleEigenSpread(p = 40, n = 80, seed = 7) {
  // True covariance is the identity: every population eigenvalue is 1.
  const rand = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const cov = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let row = 0; row < n; row += 1) {
    const x = Array.from({ length: p }, gauss);
    for (let i = 0; i < p; i += 1) for (let j = i; j < p; j += 1) cov[i][j] += (x[i] * x[j]) / n;
  }
  for (let i = 0; i < p; i += 1) for (let j = 0; j < i; j += 1) cov[i][j] = cov[j][i];
  const eigenvalues = jacobiEigenvalues(cov);
  const ratio = p / n;
  return {
    eigenvalues,
    top: eigenvalues[0],
    bottom: eigenvalues[p - 1],
    mpTop: (1 + Math.sqrt(ratio)) ** 2,
    mpBottom: (1 - Math.sqrt(ratio)) ** 2,
    topShare: eigenvalues[0] / p,
  };
}

export function whiteningScales(eigenvalues) {
  return eigenvalues.map((lambda) => 1 / Math.sqrt(lambda));
}

export function bestThresholdAccuracy(labeledPoints, angle) {
  const points = labeledPoints.map((item) => item.point);
  const pca = covariance(points);
  const scored = labeledPoints.map((item) => ({
    score: componentScore(item.point, pca.mean, angle),
    label: item.label,
  }));
  const labels = [...new Set(scored.map((s) => s.label))];
  const cuts = [...new Set(scored.map((s) => s.score))].sort((a, b) => a - b);
  let best = 0;
  for (const cut of [cuts[0] - 1, ...cuts]) {
    for (const flip of [false, true]) {
      const correct = scored.filter((s) => ((s.score > cut) !== flip ? labels[1] : labels[0]) === s.label).length;
      best = Math.max(best, correct / scored.length);
    }
  }
  return best;
}
