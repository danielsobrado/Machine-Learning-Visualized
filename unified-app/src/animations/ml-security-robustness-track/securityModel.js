// Exact seeded toy for ML security: a logistic classifier on planted
// Gaussian data (d = 8; class signal in the first two coordinates,
// nuisance noise in the rest), attacked and defended for real.
// Nothing here is a benchmark of a real system; every number is
// measured on this toy, with attacks and defenses sharing the same
// test set and the same perturbation budget.

export function createRandom(seed = 7) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussian(random) {
  let u = 0; let v = 0;
  while (u === 0) u = random();
  while (v === 0) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937
    + t * (-1.821255978 + t * 1.330274429))));
  const upper = 1 - Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * poly;
  return x >= 0 ? upper : 1 - upper;
}

export function normInv(p) {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416];
  const plow = 0.02425;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - plow) return -normInv(1 - p);
  const q = p - 0.5; const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export const DIM = 8;

export function generateData({ n = 600, seed = 7, separation = 1.15 } = {}) {
  const random = createRandom(seed);
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const y = i % 2 === 0 ? 1 : -1;
    const x = Array.from({ length: DIM }, (_, j) => {
      const mean = j === 0 ? y * separation : j === 1 ? y * separation * 0.55 : 0;
      return mean + gaussian(random);
    });
    rows.push({ x, y });
  }
  return rows;
}

// One-hidden-layer MLP (tanh), trained by full-batch gradient descent
// from a seeded init. Nonlinear on purpose: on a linear model FGSM is
// already the optimal L-infinity attack and adversarial training is
// nearly free, which would teach the wrong lesson.
export const HIDDEN = 24;
const dot = (w, x) => w.reduce((sum, wi, i) => sum + wi * x[i], 0);

export function forward(model, x) {
  const hidden = model.W1.map((row, h) => Math.tanh(dot(row, x) + model.b1[h]));
  return { hidden, out: dot(model.W2, hidden) + model.b2 };
}
export const score = (model, x) => forward(model, x).out;
export const predict = (model, x) => (score(model, x) >= 0 ? 1 : -1);

export function trainClassifier(rows, {
  epochs = 350, lr = 0.6, l2 = 0.002, augment = null, seed = 5,
} = {}) {
  const random = createRandom(seed);
  const model = {
    W1: Array.from({ length: HIDDEN }, () => Array.from({ length: DIM }, () => gaussian(random) * 0.55)),
    b1: new Array(HIDDEN).fill(0),
    W2: Array.from({ length: HIDDEN }, () => gaussian(random) * 0.35),
    b2: 0,
  };
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const data = augment ? rows.map((row) => augment(model, row)) : rows;
    const gW1 = model.W1.map((row) => row.map(() => 0));
    const gb1 = new Array(HIDDEN).fill(0);
    const gW2 = new Array(HIDDEN).fill(0);
    let gb2 = 0;
    data.forEach(({ x, y }) => {
      const { hidden, out } = forward(model, x);
      const coeff = -y / (1 + Math.exp(y * out));
      hidden.forEach((h, j) => { gW2[j] += coeff * h; });
      gb2 += coeff;
      for (let j = 0; j < HIDDEN; j += 1) {
        const delta = coeff * model.W2[j] * (1 - hidden[j] * hidden[j]);
        gb1[j] += delta;
        x.forEach((xi, k) => { gW1[j][k] += delta * xi; });
      }
    });
    const n = data.length;
    for (let j = 0; j < HIDDEN; j += 1) {
      for (let k = 0; k < DIM; k += 1) {
        model.W1[j][k] -= lr * (gW1[j][k] / n + l2 * model.W1[j][k]);
      }
      model.b1[j] -= lr * gb1[j] / n;
      model.W2[j] -= lr * (gW2[j] / n + l2 * model.W2[j]);
    }
    model.b2 -= lr * gb2 / n;
  }
  return model;
}

export function accuracy(model, rows, transform = (x) => x) {
  return rows.filter(({ x, y }) => predict(model, transform(x)) === y).length / rows.length;
}

export function lossGradient(model, x, y) {
  const { hidden, out } = forward(model, x);
  const coeff = -y / (1 + Math.exp(y * out));
  const grad = new Array(DIM).fill(0);
  for (let j = 0; j < HIDDEN; j += 1) {
    const delta = coeff * model.W2[j] * (1 - hidden[j] * hidden[j]);
    for (let k = 0; k < DIM; k += 1) grad[k] += delta * model.W1[j][k];
  }
  return grad;
}

export function fgsm(model, x, y, epsilon, { masked = false } = {}) {
  if (masked) return [...x];
  const grad = lossGradient(model, x, y);
  return x.map((xi, j) => xi + epsilon * Math.sign(grad[j]));
}

export function pgd(model, x, y, epsilon, {
  steps = 20, transform = (v) => v, randomStart = null,
} = {}) {
  const alpha = (2.5 * epsilon) / steps;
  let current = randomStart
    ? x.map((xi) => xi + (randomStart() * 2 - 1) * epsilon)
    : [...x];
  let best = [...current];
  let bestMargin = y * score(model, transform(current));
  for (let step = 0; step < steps; step += 1) {
    const grad = lossGradient(model, transform(current), y);
    current = current.map((xi, j) => {
      const moved = xi + alpha * Math.sign(grad[j]);
      return Math.min(x[j] + epsilon, Math.max(x[j] - epsilon, moved));
    });
    const margin = y * score(model, transform(current));
    if (margin < bestMargin) { bestMargin = margin; best = [...current]; }
  }
  return best;
}

export function randomSearch(model, x, y, epsilon, {
  queries = 200, transform = (v) => v, seed = 99,
} = {}) {
  const random = createRandom(seed);
  let best = [...x];
  let bestMargin = y * score(model, transform(x));
  for (let q = 0; q < queries; q += 1) {
    const candidate = x.map((xi) => xi + (random() * 2 - 1) * epsilon);
    const margin = y * score(model, transform(candidate));
    if (margin < bestMargin) { bestMargin = margin; best = candidate; }
  }
  return best;
}

export const quantize = (grid) => (x) => x.map((xi) => Math.round(xi / grid) * grid);

export function robustAccuracy(model, rows, attack, transform = (v) => v) {
  let correctClean = 0; let correctAfter = 0; let flips = 0;
  rows.forEach(({ x, y }) => {
    const clean = predict(model, transform(x)) === y;
    const attacked = attack(x, y);
    const after = predict(model, transform(attacked)) === y;
    if (clean) correctClean += 1;
    if (after) correctAfter += 1;
    if (clean && !after) flips += 1;
  });
  return {
    clean: correctClean / rows.length,
    robust: correctAfter / rows.length,
    attackSuccess: correctClean ? flips / correctClean : 0,
  };
}

export function normGeometry({ dim = 784, epsilon = 0.03, weight = 0.01 } = {}) {
  return {
    linfBallL2Radius: epsilon * Math.sqrt(dim),
    maxScoreShiftLinf: epsilon * dim * weight,
    maxScoreShiftL2: epsilon * Math.sqrt(dim) * weight,
    perCoordinate: epsilon * weight,
  };
}

export function robustRadius(weights, margin) {
  const l1 = weights.reduce((sum, wi) => sum + Math.abs(wi), 0);
  const l2 = Math.sqrt(weights.reduce((sum, wi) => sum + wi * wi, 0));
  return { margin, linf: margin / l1, l2: margin / l2 };
}

export function smoothingCertificate(model, x, y, sigma, {
  samples = 2000, alpha = 0.001, seed = 31,
} = {}) {
  const random = createRandom(seed);
  let hits = 0;
  for (let i = 0; i < samples; i += 1) {
    const noisy = x.map((xi) => xi + sigma * gaussian(random));
    if (predict(model, noisy) === y) hits += 1;
  }
  const pA = hits / samples;
  const z = normInv(1 - alpha);
  const pLower = pA - z * Math.sqrt(Math.max(pA * (1 - pA), 0) / samples);
  const abstain = pLower <= 0.5;
  return {
    pA,
    pLower,
    abstain,
    radius: abstain ? 0 : sigma * normInv(Math.min(pLower, 0.999999)),
  };
}

export function smoothingSweep(model, rows, sigma, samples = 2000) {
  let certified = 0; let abstained = 0; let radiusSum = 0;
  rows.forEach(({ x, y }) => {
    const cert = smoothingCertificate(model, x, y, sigma, { samples });
    if (cert.abstain) abstained += 1;
    else if (cert.radius > 0) { certified += 1; radiusSum += cert.radius; }
  });
  return {
    sigma,
    certifiedShare: certified / rows.length,
    abstainShare: abstained / rows.length,
    meanRadius: certified ? radiusSum / certified : 0,
  };
}

export function labelFlipPoisoning(trainRows, testRows, flipShare, seed = 11) {
  const random = createRandom(seed);
  const poisoned = trainRows.map((row) => (
    random() < flipShare ? { x: row.x, y: -row.y } : row
  ));
  const model = trainClassifier(poisoned);
  return { model, clean: accuracy(model, testRows) };
}

export const TRIGGER = [0, 0, 0, 0, 0, 0, 2.2, 2.2];
export const applyTrigger = (x) => x.map((xi, j) => xi + TRIGGER[j]);

export function backdoor(trainRows, testRows, poisonShare, seed = 13) {
  const random = createRandom(seed);
  const poisoned = trainRows.map((row) => (
    random() < poisonShare ? { x: applyTrigger(row.x), y: 1 } : row
  ));
  const model = trainClassifier(poisoned);
  const negatives = testRows.filter((row) => row.y === -1);
  const triggered = negatives.map((row) => ({ x: applyTrigger(row.x), y: row.y }));
  return {
    model,
    clean: accuracy(model, testRows),
    triggerSuccess: 1 - accuracy(model, triggered),
    triggerWeight: model.W1.reduce((sum,row,j)=>sum+Math.abs(model.W2[j])*(Math.abs(row[6])+Math.abs(row[7])),0),
  };
}

export function membershipInference({ memorization = 0.8, threshold = 0.4 } = {}) {
  const auc = normCdf(memorization / Math.SQRT2);
  const tpr = 1 - normCdf(threshold - memorization);
  const fpr = 1 - normCdf(threshold);
  return { auc, tpr, fpr, advantage: tpr - fpr };
}

export function extraction(victim, queries, { seed = 17, scores = false } = {}) {
  const random = createRandom(seed);
  const rows = [];
  for (let i = 0; i < queries; i += 1) {
    const x = Array.from({ length: DIM }, () => gaussian(random) * 1.6);
    const label = predict(victim, x);
    const repeats = scores ? Math.max(1, Math.round(Math.abs(score(victim, x)))) : 1;
    for (let r = 0; r < repeats; r += 1) rows.push({ x, y: label });
  }
  const surrogate = trainClassifier(rows, { epochs: 200 });
  const probe = generateData({ n: 400, seed: 23 });
  const agreement = probe.filter(({ x }) => predict(surrogate, x) === predict(victim, x)).length
    / probe.length;
  return { agreement, surrogate };
}

const labCache = new Map();
export function buildLab({ epsilon = 0.3, seed = 7 } = {}) {
  const key = `${epsilon}:${seed}`;
  if (labCache.has(key)) return labCache.get(key);
  const lab = buildLabUncached({ epsilon, seed });
  labCache.set(key, lab);
  return lab;
}

function buildLabUncached({ epsilon = 0.3, seed = 7 } = {}) {
  const train = generateData({ n: 600, seed });
  const test = generateData({ n: 300, seed: seed + 1000 });
  const standard = trainClassifier(train);
  const advTrained = trainClassifier(train, {
    epochs: 90,
    augment: (model, row) => ({ x: pgd(model, row.x, row.y, epsilon, { steps: 7 }), y: row.y }),
  });
  const grid = 0.5;
  const quant = quantize(grid);

  const attacksOn = (model, transform = (v) => v) => ({
    fgsm: robustAccuracy(model, test, (x, y) => fgsm(model, x, y, epsilon), transform),
    pgd: robustAccuracy(model, test, (x, y) => pgd(model, x, y, epsilon, { transform }), transform),
    random: robustAccuracy(model, test,
      (x, y) => randomSearch(model, x, y, epsilon, { transform, queries: 200 }), transform),
  });

  return {
    epsilon,
    train,
    test,
    standard: { model: standard, ...attacksOn(standard) },
    advTrained: { model: advTrained, ...attacksOn(advTrained) },
    quantized: {
      model: standard,
      grid,
      clean: accuracy(standard, test, quant),
      naiveFgsm: robustAccuracy(standard, test,
        (x, y) => fgsm(standard, x, y, epsilon, { masked: true }), quant),
      adaptivePgd: robustAccuracy(standard, test,
        (x, y) => pgd(standard, x, y, epsilon, { transform: quant }), quant),
      random: robustAccuracy(standard, test,
        (x, y) => randomSearch(standard, x, y, epsilon, { transform: quant, queries: 200 }), quant),
      transferPgd: robustAccuracy(standard, test,
        (x, y) => pgd(standard, x, y, epsilon), quant),
    },
  };
}

export function planAttackPaths({ epsilon = 0.3, seed = 7, points = 42 } = {}) {
  const lab = buildLab({ epsilon, seed });
  const { model } = lab.standard;
  const quant = quantize(lab.quantized.grid);
  const shown = lab.test.slice(0, points);
  const paths = shown.map(({ x, y }) => {
    const attacked = pgd(model, x, y, epsilon);
    const adaptive = pgd(model, x, y, epsilon, { transform: quant });
    return {
      x: [x[0], x[1]],
      y,
      pgdEnd: [attacked[0], attacked[1]],
      adaptiveEnd: [adaptive[0], adaptive[1]],
      pgdFlipped: predict(model, attacked) !== y,
      adaptiveFlipped: predict(model, quant(adaptive)) !== y,
      cleanCorrect: predict(model, x) === y,
    };
  });
  const grad = lossGradient(model, new Array(DIM).fill(0), 1).map((v) => -v);
  return {
    paths,
    boundary: { w: [grad[0], grad[1]], b: score(model, new Array(DIM).fill(0)) },
    epsilon,
    standardRobust: lab.standard.pgd.robust,
    quantizedNaive: lab.quantized.naiveFgsm.robust,
    quantizedAdaptive: lab.quantized.adaptivePgd.robust,
    clean: lab.standard.pgd.clean,
  };
}
