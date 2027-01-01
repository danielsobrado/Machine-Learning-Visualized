// Masked autoencoding / DINO / JEPA toy model.
//
// Honestly disclosed stand-in, not a trained ViT. Each planted "image" is an
// 8x8 grid of scalar patches
//   x_i = c * a * p_i + b_{block(i)} + eps_i
// where c in {-1,+1} is the downstream class, p_i = +/-1 is a fixed spatial
// shape pattern (column parity), b is a per-2x2-block texture level shared by
// neighbouring patches, and eps is per-patch noise. Two candidate features
// compete to reconstruct the masked patches from the visible ones only:
//   texture feature: posterior mean of each block level b (shape treated as
//     a nuisance and discarded), so it can copy local texture but carries no
//     class information;
//   shape feature: m = mean over visible patches of p_i x_i, a shrunk
//     estimate of c*a, so it can reconstruct the global shape but none of
//     the texture.
// Whichever feature gives the lower masked-patch MSE is the one the
// reconstruction loss rewards at that masking ratio; a linear probe trained
// on that feature (train/test split, paired images and nested masks across
// ratios) measures what downstream signal survives. Neither predictor ever
// reads c, the block levels, or a masked patch value; evaluation does.
// DINO below is exact softmax arithmetic on planted logits, not training.

export const TOY = Object.freeze({
  grid: 8,
  patches: 64,
  blockSize: 2,
  blocks: 16,
  shapeAmplitude: 0.6, // a
  sigmaBlock: 1.0, // texture level sd
  sigmaNoise: 0.8, // per-patch noise sd
  seed: 20270101,
  images: 2400,
  ratios: [0.15, 0.25, 0.5, 0.65, 0.75, 0.85, 0.9, 0.95],
});

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  while (u === 0) u = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

export const patchPattern = (i) => ((i % TOY.grid) % 2 === 0 ? 1 : -1);
export const blockOf = (i) => {
  const row = Math.floor(i / TOY.grid);
  const col = i % TOY.grid;
  return Math.floor(row / TOY.blockSize) * (TOY.grid / TOY.blockSize)
    + Math.floor(col / TOY.blockSize);
};

export function maskedCount(ratio, patches = TOY.patches) {
  if (!(ratio >= 0 && ratio <= 1)) throw new RangeError(`masking ratio ${ratio} outside [0, 1]`);
  return Math.round(ratio * patches);
}

// Nested masks: one permutation per image, mask its first k entries, so the
// sweep is paired -- raising the ratio only ever hides more of the same image.
export function generateDataset({ seed = TOY.seed, images = TOY.images } = {}) {
  const random = createRandom(seed);
  const data = [];
  for (let n = 0; n < images; n += 1) {
    const c = random() < 0.5 ? -1 : 1;
    const blockLevels = Array.from({ length: TOY.blocks }, () => gaussian(random) * TOY.sigmaBlock);
    const x = Array.from({ length: TOY.patches }, (_, i) => (
      c * TOY.shapeAmplitude * patchPattern(i)
      + blockLevels[blockOf(i)]
      + gaussian(random) * TOY.sigmaNoise
    ));
    const permutation = Array.from({ length: TOY.patches }, (_, i) => i);
    for (let i = permutation.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
    }
    data.push({ c, blockLevels, x, permutation });
  }
  return data;
}

export function maskSet(permutation, ratio) {
  return new Set(permutation.slice(0, maskedCount(ratio)));
}

// Predict every patch from the visible ones only, both ways.
export function predictImage(x, masked) {
  const { shapeAmplitude: a, sigmaBlock, sigmaNoise } = TOY;
  const visible = [];
  for (let i = 0; i < TOY.patches; i += 1) if (!masked.has(i)) visible.push(i);

  // Texture: per block, posterior mean of [block level, shape level] under
  // Gaussian priors; keep the block level, discard the shape estimate.
  const blockEstimate = new Array(TOY.blocks).fill(0);
  for (let blk = 0; blk < TOY.blocks; blk += 1) {
    let n = 0; let sp = 0; let sx = 0; let spx = 0;
    for (const i of visible) {
      if (blockOf(i) !== blk) continue;
      const p = patchPattern(i);
      n += 1; sp += p; sx += x[i]; spx += p * x[i];
    }
    if (n === 0) { blockEstimate[blk] = 0; continue; }
    const noiseVar = sigmaNoise ** 2;
    const a00 = n / noiseVar + 1 / sigmaBlock ** 2;
    const a11 = n / noiseVar + 1 / a ** 2;
    const a01 = sp / noiseVar;
    const det = a00 * a11 - a01 ** 2;
    blockEstimate[blk] = (a11 * (sx / noiseVar) - a01 * (spx / noiseVar)) / det;
  }
  const texturePrediction = x.map((_, i) => blockEstimate[blockOf(i)]);

  // Shape: m estimates c*a; shrink by its exact conditional variance given
  // the visible set (block levels cancel where both pattern signs are seen).
  let shapeEstimate = null;
  let shapePrediction = null;
  let shapeVariance = null;
  if (visible.length > 0) {
    const m = visible.reduce((sum, i) => sum + patchPattern(i) * x[i], 0) / visible.length;
    const blockSignSums = new Array(TOY.blocks).fill(0);
    for (const i of visible) blockSignSums[blockOf(i)] += patchPattern(i);
    shapeVariance = (
      sigmaBlock ** 2 * blockSignSums.reduce((sum, s) => sum + s ** 2, 0)
      + sigmaNoise ** 2 * visible.length
    ) / visible.length ** 2;
    const shrink = a ** 2 / (a ** 2 + shapeVariance);
    shapeEstimate = m;
    shapePrediction = x.map((_, i) => patchPattern(i) * shrink * m);
  }
  return {
    visibleCount: visible.length,
    blockEstimate,
    texturePrediction,
    shapeEstimate,
    shapeVariance,
    shapePrediction,
  };
}

// MAE loss: mean squared error over masked patches only. Undefined (null),
// not zero, when nothing is masked.
export function reconstructionLoss(prediction, target, masked) {
  if (masked.size === 0) return null;
  let sum = 0;
  for (const i of masked) sum += (prediction[i] - target[i]) ** 2;
  return sum / masked.size;
}

function solveLinear(matrix, vector) {
  const n = vector.length;
  const rows = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const divisor = rows[col][col];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = rows[r][col] / divisor;
      for (let k = col; k <= n; k += 1) rows[r][k] -= factor * rows[col][k];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

// Ridge linear probe, trained on the first half, scored on the second.
export function linearProbeAccuracy(features, labels, ridge = 1) {
  const half = Math.floor(features.length / 2);
  const dim = features[0].length + 1;
  const gram = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const rhs = new Array(dim).fill(0);
  const withBias = (row) => [...row, 1];
  for (let n = 0; n < half; n += 1) {
    const row = withBias(features[n]);
    for (let i = 0; i < dim; i += 1) {
      rhs[i] += row[i] * labels[n];
      for (let j = 0; j < dim; j += 1) gram[i][j] += row[i] * row[j];
    }
  }
  for (let i = 0; i < dim; i += 1) gram[i][i] += ridge;
  const weights = solveLinear(gram, rhs);
  let correct = 0;
  for (let n = half; n < features.length; n += 1) {
    const row = withBias(features[n]);
    const score = row.reduce((sum, v, i) => sum + v * weights[i], 0);
    if ((score > 0 ? 1 : -1) === labels[n]) correct += 1;
  }
  return correct / (features.length - half);
}

export function evaluateRatio(dataset, ratio) {
  const maskedTotal = maskedCount(ratio);
  let textureError = 0;
  let shapeError = 0;
  let latentError = 0;
  const textureFeatures = [];
  const shapeFeatures = [];
  const labels = [];
  for (const image of dataset) {
    const masked = maskSet(image.permutation, ratio);
    const predicted = predictImage(image.x, masked);
    if (maskedTotal > 0) {
      textureError += reconstructionLoss(predicted.texturePrediction, image.x, masked);
      if (predicted.shapePrediction) {
        shapeError += reconstructionLoss(predicted.shapePrediction, image.x, masked);
      }
    }
    if (predicted.shapeEstimate !== null) {
      latentError += (predicted.shapeEstimate - image.c * TOY.shapeAmplitude) ** 2;
      shapeFeatures.push([predicted.shapeEstimate]);
    }
    textureFeatures.push(predicted.blockEstimate);
    labels.push(image.c);
  }
  const n = dataset.length;
  const textureMse = maskedTotal === 0 ? null : textureError / n;
  const shapeMse = maskedTotal === 0 || shapeFeatures.length === 0 ? null : shapeError / n;
  const chosen = textureMse !== null && shapeMse !== null
    ? (textureMse <= shapeMse ? 'texture' : 'shape')
    : null;
  const textureProbe = linearProbeAccuracy(textureFeatures, labels);
  const shapeProbe = shapeFeatures.length === n
    ? linearProbeAccuracy(shapeFeatures, labels)
    : null;
  return {
    ratio,
    masked: maskedTotal,
    visible: TOY.patches - maskedTotal,
    textureMse,
    shapeMse,
    chosen,
    chosenMse: chosen === 'texture' ? textureMse : shapeMse,
    textureProbe,
    shapeProbe,
    chosenProbe: chosen === 'texture' ? textureProbe : shapeProbe,
    // JEPA-style latent target: predict c*a itself, no texture/noise in target.
    latentMse: shapeFeatures.length === n ? latentError / n : null,
  };
}

// Visible-only encoder compute. Attention pairs scale as visible^2, per-token
// MLP/projection work as visible; the mix fraction is a stated assumption.
export function encoderCompute(tokens, ratio, attentionFraction = 0.5) {
  const visible = tokens - maskedCount(ratio, tokens);
  const attentionRatio = (visible / tokens) ** 2;
  const tokenRatio = visible / tokens;
  const totalRatio = attentionFraction * attentionRatio
    + (1 - attentionFraction) * tokenRatio;
  return {
    tokens,
    visible,
    masked: tokens - visible,
    attentionPairs: visible ** 2,
    fullAttentionPairs: tokens ** 2,
    attentionRatio,
    tokenRatio,
    totalRatio,
    speedup: totalRatio === 0 ? null : 1 / totalRatio,
  };
}

// --- DINO: exact softmax arithmetic on planted logits ---------------------
export const DINO = Object.freeze({
  prototypes: 8,
  batch: 512,
  signal: 2,
  dominantBias: 2,
  seed: 20270102,
});

export function softmaxTemperature(logits, temperature, center = null) {
  if (!(temperature > 0)) throw new RangeError(`temperature ${temperature} must be positive`);
  const scaled = logits.map((z, i) => (z - (center ? center[i] : 0)) / temperature);
  const max = Math.max(...scaled);
  const exps = scaled.map((z) => Math.exp(z - max));
  const total = exps.reduce((sum, v) => sum + v, 0);
  return exps.map((v) => v / total);
}

export function centeringUpdate(center, batchMeanLogits, momentum) {
  return center.map((c, i) => momentum * c + (1 - momentum) * batchMeanLogits[i]);
}

export function dinoRegimes() {
  const random = createRandom(DINO.seed);
  const rows = [];
  for (let n = 0; n < DINO.batch; n += 1) {
    const truth = n % DINO.prototypes;
    const logits = Array.from({ length: DINO.prototypes }, (_, k) => (
      (k === truth ? DINO.signal : 0)
      + (k === 0 ? DINO.dominantBias : 0)
      + gaussian(random) * 0.3
    ));
    rows.push({ truth, logits });
  }
  const batchMean = Array.from({ length: DINO.prototypes }, (_, k) => (
    rows.reduce((sum, row) => sum + row.logits[k], 0) / rows.length
  ));
  const regime = (id, label, temperature, useCenter) => {
    const center = useCenter ? batchMean : null;
    let entropy = 0;
    let maxProb = 0;
    let correct = 0;
    const usage = new Array(DINO.prototypes).fill(0);
    for (const row of rows) {
      const probs = softmaxTemperature(row.logits, temperature, center);
      probs.forEach((p, k) => {
        usage[k] += p / rows.length;
        if (p > 0) entropy -= (p * Math.log(p)) / rows.length;
      });
      maxProb += Math.max(...probs) / rows.length;
      if (probs.indexOf(Math.max(...probs)) === row.truth) correct += 1;
    }
    return {
      id,
      label,
      temperature,
      centered: useCenter,
      entropy,
      maxEntropy: Math.log(DINO.prototypes),
      meanMaxProb: maxProb,
      maxUsage: Math.max(...usage),
      usage,
      argmaxAccuracy: correct / rows.length,
    };
  };
  return {
    batchMean,
    regimes: [
      regime('sharpen-only', 'Sharpening only (tau 0.1, no centering)', 0.1, false),
      regime('center-only', 'Centering only (tau 1.0)', 1.0, true),
      regime('both', 'Centering + sharpening (tau 0.1)', 0.1, true),
      regime('uniform', 'Centering, temperature 100 (uniform limit)', 100, true),
    ],
  };
}

export function buildMaeLab() {
  const dataset = generateDataset();
  const sweep = TOY.ratios.map((ratio) => evaluateRatio(dataset, ratio));
  const hero = dataset.find((image) => image.c === 1);
  return {
    sweep,
    hero,
    dino: dinoRegimes(),
    compute196: encoderCompute(196, 0.75, 0.5),
    // Irreducible pixel-target variance even with the shape known exactly:
    // texture level plus per-patch noise, which no predictor can remove.
    pixelFloor: TOY.sigmaBlock ** 2 + TOY.sigmaNoise ** 2,
    latentVariance: TOY.shapeAmplitude ** 2,
  };
}
