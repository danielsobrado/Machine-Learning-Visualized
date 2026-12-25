/*
 * Pure model for the VAE-for-diffusion lesson and its showpiece.
 *
 * Two different objects live here, kept apart on purpose:
 *  - the latent-diffusion workspace arithmetic (compression, latent scale,
 *    signal-to-noise when scaling is forgotten), which is exact;
 *  - measurements on the shipped toy asset: a small trained VAE that squeezes
 *    a whole 8x8 digit into two numbers (KL weight 0.35, see
 *    scripts/showpiece-data/config.yaml). It is a stand-in you can draw, not
 *    Stable Diffusion's spatial f8 autoencoder.
 *
 * Nothing here is random: every number is a deterministic function of the
 * shipped assets, so the lesson, the showpiece and the tests cannot drift.
 */

export const SD_PRESETS = [
  { id: 'sd1', label: 'Stable Diffusion 1.x · 512 px', side: 512, factor: 8, channels: 4 },
  { id: 'sd3', label: 'Stable Diffusion 3 · 1024 px', side: 1024, factor: 8, channels: 16 },
];

/** The famous constant, and the latent spread it implies. */
export const SD_SCALE = 0.18215;
export const SD_LATENT_STD = 1 / SD_SCALE;
/** KL weight of the toy digit VAE vs the near-zero weight of SD's VAE. */
export const TOY_KL_WEIGHT = 0.35;
export const SD_KL_WEIGHT = 1e-6;

/**
 * Workspace arithmetic for a square image compressed by `factor` per side
 * into `channels` latent channels. `ratio` is how many times fewer numbers
 * the denoiser has to clean than the pixel grid holds.
 */
export function compression(side, factor, channels, colourChannels = 3) {
  const latentSide = side / factor;
  const pixelNumbers = side * side * colourChannels;
  const latentNumbers = latentSide * latentSide * channels;
  const tokens = (latentSide / 2) ** 2; // 2x2 patches, as in DiT/SD3
  return {
    side,
    factor,
    channels,
    latentSide,
    pixelNumbers,
    latentNumbers,
    ratio: pixelNumbers / latentNumbers,
    positionsRatio: factor * factor,
    tokens,
    attentionPairs: tokens * tokens,
  };
}

/** Multiply codes by this before diffusion so their spread is about 1. */
export function latentScale(latentStd) {
  return 1 / latentStd;
}

/**
 * Signal-to-noise of the noising mix sqrt(a)*z + sqrt(1-a)*noise when the
 * codes have standard deviation `latentStd` instead of 1. Forgetting the
 * scale multiplies the SNR by latentStd^2 at every step: the schedule thinks
 * it is at alphaBar, but the signal share is really `effectiveAlphaBar`.
 */
export function snrComparison(alphaBar, latentStd) {
  const scaled = alphaBar / (1 - alphaBar);
  const unscaled = (alphaBar * latentStd * latentStd) / (1 - alphaBar);
  return {
    scaled,
    unscaled,
    ratio: unscaled / scaled,
    scaledShare: alphaBar,
    unscaledShare: unscaled / (1 + unscaled),
    effectiveAlphaBar: unscaled / (1 + unscaled),
    scale: latentScale(latentStd),
  };
}

/* ------------------------------------------------------------------ */
/* Shipped toy asset: quantised tensors, decoder, neighbour votes      */
/* ------------------------------------------------------------------ */

const ARRAY_TYPES = { 8: Int8Array, 16: Int16Array };

export function decodeTensor({ data, scale, bits }) {
  const binary = atob(data);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return Float32Array.from(new ARRAY_TYPES[bits](bytes.buffer), (value) => value * scale);
}

/** The toy decoder: 2 -> 64 -> 64 -> 64 pixels, tanh hidden, sigmoid out. */
export function createDecoder(asset) {
  const layers = asset.decoder.map(({ weight, bias }) => ({
    weight: decodeTensor(weight),
    bias: decodeTensor(bias),
    rows: weight.shape[0],
    cols: weight.shape[1],
  }));
  return (point) => layers.reduce((state, { weight, bias, rows, cols }, index) => {
    const out = new Float32Array(rows);
    for (let row = 0; row < rows; row += 1) {
      let sum = bias[row];
      for (let col = 0; col < cols; col += 1) sum += weight[row * cols + col] * state[col];
      out[row] = index < layers.length - 1
        ? Math.tanh(sum)
        : 1 / (1 + Math.exp(-sum));
    }
    return out;
  }, Float32Array.from(point));
}

/**
 * Vote of the k nearest real codes: winning label, its share of the vote,
 * and the distance to the nearest real code, so "far from everything the
 * encoder ever produced" is a number, not a vibe.
 */
export function neighbourVote(point, means, labels, neighbours) {
  const nearest = labels
    .map((label, index) => ({
      label,
      distance: Math.hypot(means[index * 2] - point[0], means[index * 2 + 1] - point[1]),
    }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, neighbours);
  const votes = new Map();
  nearest.forEach(({ label }) => votes.set(label, (votes.get(label) ?? 0) + 1));
  const [label, count] = [...votes].reduce((best, vote) => (vote[1] > best[1] ? vote : best));
  return {
    label,
    votes: count,
    neighbours,
    share: count / neighbours,
    nearestDistance: nearest[0].distance,
  };
}

export function classCentroids(means, labels) {
  const sums = new Map();
  labels.forEach((label, index) => {
    const entry = sums.get(label) ?? { x: 0, y: 0, count: 0 };
    entry.x += means[index * 2];
    entry.y += means[index * 2 + 1];
    entry.count += 1;
    sums.set(label, entry);
  });
  return [...sums.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([label, { x, y, count }]) => ({ label, point: [x / count, y / count] }));
}

/**
 * Aggregate-posterior spread of the toy codes. The encoder's per-digit
 * deviations are part of the aggregate: Var(z) = Var(mu) + E[sigma^2].
 * Also the mean KL(q(z|x) || N(0,I)) the 0.35 weight was fighting.
 */
export function aggregateStats(asset) {
  const means = decodeTensor(asset.means);
  const deviations = decodeTensor(asset.deviations);
  const count = asset.labels.length;
  let meanX = 0;
  let meanY = 0;
  for (let index = 0; index < count; index += 1) {
    meanX += means[index * 2] / count;
    meanY += means[index * 2 + 1] / count;
  }
  let variance = 0;
  let deviationVariance = 0;
  let kl = 0;
  for (let index = 0; index < count; index += 1) {
    variance += ((means[index * 2] - meanX) ** 2 + (means[index * 2 + 1] - meanY) ** 2) / (2 * count);
    const [sx, sy] = [deviations[index * 2], deviations[index * 2 + 1]];
    deviationVariance += (sx * sx + sy * sy) / (2 * count);
    kl += (-0.5 * (1 + 2 * Math.log(sx) - means[index * 2] ** 2 - sx * sx)
      - 0.5 * (1 + 2 * Math.log(sy) - means[index * 2 + 1] ** 2 - sy * sy)) / count;
  }
  const aggregateStd = Math.sqrt(variance + deviationVariance);
  return {
    count,
    mean: [meanX, meanY],
    meansStd: Math.sqrt(variance),
    meanDeviation: Math.sqrt(deviationVariance),
    aggregateStd,
    scale: latentScale(aggregateStd),
    kl,
  };
}

function nearestCentroidLabel(picture, centroids) {
  let best = 0;
  let bestDistance = Infinity;
  centroids.forEach((centroid, label) => {
    let distance = 0;
    for (let index = 0; index < picture.length; index += 1) {
      distance += (picture[index] - centroid[index]) ** 2;
    }
    if (distance < bestDistance) {
      bestDistance = distance;
      best = label;
    }
  });
  return best;
}

function centroidsFrom(images, labels, pixels) {
  const centroids = Array.from({ length: 10 }, () => new Float64Array(pixels));
  const counts = Array(10).fill(0);
  labels.forEach((label, index) => {
    counts[label] += 1;
    for (let pixel = 0; pixel < pixels; pixel += 1) {
      centroids[label][pixel] += images[index * pixels + pixel];
    }
  });
  centroids.forEach((centroid, label) => {
    for (let pixel = 0; pixel < pixels; pixel += 1) centroid[pixel] /= counts[label];
  });
  return centroids;
}

/** Class centroids of the real digit pictures in digits.json. */
export function digitCentroids(digitsAsset) {
  return centroidsFrom(
    decodeTensor(digitsAsset.images),
    digitsAsset.labels,
    digitsAsset.side * digitsAsset.side,
  );
}

/**
 * Measured behaviour of the toy code, against ground truth labels:
 *  - decodeAgreement: decode each real digit's mean code and classify the
 *    picture by nearest real-digit centroid; how often the label survives
 *    the two-number bottleneck.
 *  - oneNnPurity: leave-one-out 1-nearest-neighbour label agreement in code
 *    space.
 *  - gridAgreement: over the showpiece floor grid, how often the decoded
 *    picture's centroid class matches the neighbour-vote colour of the cell.
 *    The gap is cells where the floor's colour and its picture disagree.
 */
export function agreementStats(asset, digitsAsset, { grid, reach, neighbours }) {
  const means = decodeTensor(asset.means);
  const { labels } = asset;
  const decode = createDecoder(asset);
  const centroids = digitCentroids(digitsAsset);

  let survived = 0;
  labels.forEach((label, index) => {
    const picture = decode([means[index * 2], means[index * 2 + 1]]);
    if (nearestCentroidLabel(picture, centroids) === label) survived += 1;
  });

  let pure = 0;
  labels.forEach((label, index) => {
    let bestDistance = Infinity;
    let bestLabel = -1;
    labels.forEach((other, otherIndex) => {
      if (otherIndex === index) return;
      const distance = (means[otherIndex * 2] - means[index * 2]) ** 2
        + (means[otherIndex * 2 + 1] - means[index * 2 + 1]) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestLabel = other;
      }
    });
    if (bestLabel === label) pure += 1;
  });

  const [columns, rows] = grid;
  const [reachX, reachY] = reach;
  let agreed = 0;
  for (let index = 0; index < columns * rows; index += 1) {
    const cell = [
      ((index % columns) / (columns - 1)) * 2 * reachX - reachX,
      reachY - (Math.floor(index / columns) / (rows - 1)) * 2 * reachY,
    ];
    const vote = neighbourVote(cell, means, labels, neighbours).label;
    if (nearestCentroidLabel(decode(cell), centroids) === vote) agreed += 1;
  }

  return {
    decodeAgreement: survived / labels.length,
    oneNnPurity: pure / labels.length,
    gridAgreement: agreed / (columns * rows),
  };
}

/* ------------------------------------------------------------------ */
/* Reconstruction ceiling: a crude block-average codec on real digits  */
/* ------------------------------------------------------------------ */

/**
 * Encode each 8x8 digit by averaging block x block squares, decode by
 * repeating each average over its block. A deliberately crude stand-in
 * codec: whatever it destroys, no diffusion model sampling its latents can
 * restore, because the information never entered the code. Measured on the
 * 900 real digits in digits.json: restoration MSE, nearest-centroid
 * accuracy and leave-one-out 1NN accuracy of the restored pictures.
 */
export function blockAverageCeiling(digitsAsset, block) {
  const side = digitsAsset.side;
  const images = decodeTensor(digitsAsset.images);
  const { labels } = digitsAsset;
  const pixels = side * side;
  const restored = new Float32Array(images.length);
  let squaredError = 0;
  labels.forEach((_, index) => {
    const base = index * pixels;
    for (let row = 0; row < side; row += block) {
      for (let col = 0; col < side; col += block) {
        let sum = 0;
        for (let dr = 0; dr < block; dr += 1) {
          for (let dc = 0; dc < block; dc += 1) sum += images[base + (row + dr) * side + col + dc];
        }
        const average = sum / (block * block);
        for (let dr = 0; dr < block; dr += 1) {
          for (let dc = 0; dc < block; dc += 1) {
            restored[base + (row + dr) * side + col + dc] = average;
          }
        }
      }
    }
    for (let pixel = 0; pixel < pixels; pixel += 1) {
      squaredError += (images[base + pixel] - restored[base + pixel]) ** 2;
    }
  });

  const centroids = centroidsFrom(images, labels, pixels);

  let centroidCorrect = 0;
  let neighbourCorrect = 0;
  labels.forEach((label, index) => {
    const picture = restored.subarray(index * pixels, (index + 1) * pixels);
    if (nearestCentroidLabel(picture, centroids) === label) centroidCorrect += 1;
    let bestDistance = Infinity;
    let bestLabel = -1;
    labels.forEach((other, otherIndex) => {
      if (otherIndex === index) return;
      let distance = 0;
      for (let pixel = 0; pixel < pixels; pixel += 1) {
        distance += (restored[otherIndex * pixels + pixel] - picture[pixel]) ** 2;
      }
      if (distance < bestDistance) {
        bestDistance = distance;
        bestLabel = other;
      }
    });
    if (bestLabel === label) neighbourCorrect += 1;
  });

  return {
    block,
    latentSide: side / block,
    latentNumbers: (side / block) ** 2,
    mse: squaredError / images.length,
    centroidAccuracy: centroidCorrect / labels.length,
    oneNnAccuracy: neighbourCorrect / labels.length,
  };
}

/** One real digit and its block-average restoration, for display. */
export function digitExample(digitsAsset, index, block) {
  const side = digitsAsset.side;
  const images = decodeTensor(digitsAsset.images);
  const pixels = side * side;
  const original = images.subarray(index * pixels, (index + 1) * pixels);
  const restored = new Float32Array(pixels);
  for (let row = 0; row < side; row += block) {
    for (let col = 0; col < side; col += block) {
      let sum = 0;
      for (let dr = 0; dr < block; dr += 1) {
        for (let dc = 0; dc < block; dc += 1) sum += original[(row + dr) * side + col + dc];
      }
      const average = sum / (block * block);
      for (let dr = 0; dr < block; dr += 1) {
        for (let dc = 0; dc < block; dc += 1) restored[(row + dr) * side + col + dc] = average;
      }
    }
  }
  return { label: digitsAsset.labels[index], original: [...original], restored: [...restored] };
}
