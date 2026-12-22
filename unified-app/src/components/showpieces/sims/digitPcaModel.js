const SWEEPS = 12;
const CONVERGED = 1e-10;

// Jacobi rotations: returns eigenpairs of a symmetric matrix, largest first.
export function symmetricEigen(matrix) {
  const n = matrix.length;
  const a = matrix.map((row) => Float64Array.from(row));
  const vectors = Array.from({ length: n }, (_, row) => Float64Array.from({ length: n }, (__, column) => Number(row === column)));
  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) off += a[p][q] ** 2;
    if (off < CONVERGED) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-14) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k += 1) {
          const [kp, kq] = [a[k][p], a[k][q]];
          a[k][p] = c * kp - s * kq;
          a[k][q] = s * kp + c * kq;
        }
        for (let k = 0; k < n; k += 1) {
          const [pk, qk] = [a[p][k], a[q][k]];
          a[p][k] = c * pk - s * qk;
          a[q][k] = s * pk + c * qk;
          const [vp, vq] = [vectors[p][k], vectors[q][k]];
          vectors[p][k] = c * vp - s * vq;
          vectors[q][k] = s * vp + c * vq;
        }
      }
    }
  }
  return a
    .map((row, index) => ({ value: row[index], vector: vectors[index] }))
    .sort((left, right) => right.value - left.value);
}

export function fitPca(images, width) {
  const count = images.length / width;
  const mean = new Float64Array(width);
  images.forEach((value, index) => { mean[index % width] += value / count; });
  const centred = Float64Array.from(images, (value, index) => value - mean[index % width]);
  const covariance = Array.from({ length: width }, () => new Float64Array(width));
  for (let row = 0; row < count; row += 1) {
    for (let i = 0; i < width; i += 1) {
      const left = centred[row * width + i];
      if (left === 0) continue;
      for (let j = i; j < width; j += 1) covariance[i][j] += (left * centred[row * width + j]) / (count - 1);
    }
  }
  for (let i = 0; i < width; i += 1) for (let j = 0; j < i; j += 1) covariance[i][j] = covariance[j][i];
  const eigen = symmetricEigen(covariance);
  const variances = eigen.map(({ value }) => Math.max(0, value));
  const components = eigen.map(({ vector }) => vector);
  const scores = new Float64Array(images.length);
  for (let row = 0; row < count; row += 1) {
    components.forEach((component, k) => {
      let sum = 0;
      for (let i = 0; i < width; i += 1) sum += component[i] * centred[row * width + i];
      scores[row * width + k] = sum;
    });
  }
  const total = variances.reduce((sum, value) => sum + value, 0);
  return { count, width, mean, centred, covariance, variances, components, scores, total };
}

export function reconstruct({ count, width, mean, components, scores }, kept) {
  const images = new Float64Array(count * width);
  for (let row = 0; row < count; row += 1) {
    const start = row * width;
    images.set(mean, start);
    for (let k = 0; k < kept; k += 1) {
      const score = scores[start + k];
      const component = components[k];
      for (let i = 0; i < width; i += 1) images[start + i] += score * component[i];
    }
  }
  return images;
}

export function orthonormalise(axes) {
  return axes.reduce((basis, axis) => {
    const free = basis.reduce((vector, unit) => {
      const overlap = vector.reduce((sum, value, i) => sum + value * unit[i], 0);
      return vector.map((value, i) => value - overlap * unit[i]);
    }, axis);
    const length = Math.hypot(...free);
    return [...basis, free.map((value) => value / length)];
  }, []);
}

export function varianceAlong(covariance, axis) {
  return axis.reduce((sum, left, i) => sum + left * axis.reduce((inner, right, j) => inner + right * covariance[i][j], 0), 0);
}
