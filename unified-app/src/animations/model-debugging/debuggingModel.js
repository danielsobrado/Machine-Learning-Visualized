// Seeded debugging lab: one known data-generating process, faults injected
// into an otherwise identical pipeline. Every readout is measured from data
// actually generated and a logistic model actually trained in the page.

export const FAULTS = [
  { id: 'none', label: 'No fault (control)', stage: '—' },
  { id: 'leakage', label: 'Target leakage', stage: 'data / evaluation' },
  { id: 'label-noise', label: 'Label noise in training', stage: 'data' },
  { id: 'shift', label: 'Distribution shift in production', stage: 'data / serving' },
  { id: 'underfit', label: 'Underfitting (one feature, strong penalty)', stage: 'training' },
  { id: 'overfit', label: 'Overfitting (memorizing 1-NN, noise dimensions)', stage: 'training' },
  { id: 'slice', label: 'Slice failure (group B sensor flips)', stage: 'data / serving' },
  { id: 'pipeline', label: 'Serving pipeline bug (features swapped/scaled)', stage: 'serving' },
  { id: 'training-bug', label: 'Training bug (gradient sign flipped)', stage: 'training code' },
];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gaussian(rand) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

// True process: logit depends on x1, x2 and their interaction. Group B is a
// slice label only; it does not enter the true logit.
function drawRows(rand, n) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const x1 = gaussian(rand);
    const x2 = gaussian(rand);
    const group = rand() < 0.3 ? 'B' : 'A';
    const p = sigmoid(-0.2 + 1.5 * x1 + 1.0 * x2 + 0.8 * x1 * x2);
    rows.push({ x1, x2, group, y: rand() < p ? 1 : 0, noiseSeed: rand() });
  }
  return rows;
}

// Feature vector the pipeline hands the model, per fault and split.
// `serving` applies the production transform; offline replay uses 'offline'.
function features(row, fault, severity, split, rand) {
  let { x1, x2 } = row;
  if (fault === 'shift' && split === 'prod') {
    x1 += 2.2 * severity;
    x2 -= 1.6 * severity;
  }
  if (fault === 'slice' && split === 'prod' && row.group === 'B') {
    x1 *= Math.max(-1.4, 1 - 3.2 * severity);
    x2 *= Math.max(-1.2, 1 - 2.4 * severity);
  }
  if (fault === 'pipeline' && split === 'prod') {
    const swapped1 = x2 * (1 + 3 * severity);
    const swapped2 = x1;
    x1 = swapped1;
    x2 = swapped2;
  }
  if (fault === 'underfit') return [x1];
  const base = [x1, x2, x1 * x2];
  if (fault === 'leakage') {
    // A post-outcome field: in train/val it encodes the label, in production
    // it is not yet known and arrives as noise around zero.
    const leak = split === 'prod'
      ? gaussian(rand) * 0.4
      : (2 * row.y - 1) * (0.4 + 2.4 * severity) + gaussian(rand) * 0.35;
    base.push(leak);
  }
  if (fault === 'overfit') {
    const noiseCount = Math.round(24 * severity);
    const noiseRand = rng(Math.floor(row.noiseSeed * 1e9) + 17);
    for (let j = 0; j < noiseCount; j += 1) base.push(gaussian(noiseRand));
  }
  return base;
}

function trainLogistic(X, y, { l2 = 1e-3, steps = 260, lr = 0.6, signFlip = 0 } = {}) {
  const d = X[0].length;
  const mean = Array(d).fill(0);
  const sd = Array(d).fill(0);
  X.forEach((row) => row.forEach((v, j) => { mean[j] += v / X.length; }));
  X.forEach((row) => row.forEach((v, j) => { sd[j] += ((v - mean[j]) ** 2) / X.length; }));
  for (let j = 0; j < d; j += 1) sd[j] = Math.sqrt(sd[j]) || 1;
  const Z = X.map((row) => row.map((v, j) => (v - mean[j]) / sd[j]));
  const w = Array(d).fill(0);
  let b = 0;
  const lossHistory = [];
  const n = Z.length;
  for (let step = 0; step < steps; step += 1) {
    const grad = Array(d).fill(0);
    let gradB = 0;
    let loss = 0;
    for (let i = 0; i < n; i += 1) {
      const row = Z[i];
      let z = b;
      for (let j = 0; j < d; j += 1) z += row[j] * w[j];
      const p = sigmoid(z);
      const err = p - y[i];
      if (step === 0 || step === steps - 1) {
        loss += -(y[i] * Math.log(Math.max(p, 1e-12)) + (1 - y[i]) * Math.log(Math.max(1 - p, 1e-12)));
      }
      for (let j = 0; j < d; j += 1) grad[j] += err * row[j];
      gradB += err;
    }
    if (step === 0 || step === steps - 1) lossHistory.push(loss / n);
    const direction = signFlip > 0 ? -1 : 1;
    for (let j = 0; j < d; j += 1) w[j] -= direction * lr * (grad[j] / n + l2 * w[j]);
    b -= direction * lr * (gradB / n);
  }
  const predict = (row) => {
    const z = b + row.reduce((s, v, j) => s + ((v - mean[j]) / sd[j]) * w[j], 0);
    return sigmoid(z);
  };
  return { predict, weights: w, lossHistory };
}

// Memorizing model: 1-nearest-neighbour. Training accuracy is 100% by
// construction; the question is what validation pays for it.
function trainKnn(X, y) {
  const d = X[0].length;
  const mean = Array(d).fill(0);
  const sd = Array(d).fill(0);
  X.forEach((row) => row.forEach((v, j) => { mean[j] += v / X.length; }));
  X.forEach((row) => row.forEach((v, j) => { sd[j] += ((v - mean[j]) ** 2) / X.length; }));
  for (let j = 0; j < d; j += 1) sd[j] = Math.sqrt(sd[j]) || 1;
  const Z = X.map((row) => row.map((v, j) => (v - mean[j]) / sd[j]));
  const predict = (row) => {
    let best = Infinity;
    let bestY = 0;
    for (let i = 0; i < Z.length; i += 1) {
      let dist = 0;
      for (let j = 0; j < d; j += 1) {
        const diff = (row[j] - mean[j]) / sd[j] - Z[i][j];
        dist += diff * diff;
      }
      if (dist < best) { best = dist; bestY = y[i]; }
    }
    return bestY;
  };
  return { predict, weights: [], lossHistory: [Math.LN2, 0] };
}

function accuracy(predict, X, y) {
  let correct = 0;
  X.forEach((row, i) => { if ((predict(row) >= 0.5 ? 1 : 0) === y[i]) correct += 1; });
  return correct / X.length;
}

function auc(scores, y) {
  const pos = scores.filter((_, i) => y[i] === 1);
  const neg = scores.filter((_, i) => y[i] === 0);
  if (!pos.length || !neg.length) return 0.5;
  let wins = 0;
  pos.forEach((p) => neg.forEach((n) => { wins += p > n ? 1 : p === n ? 0.5 : 0; }));
  return wins / (pos.length * neg.length);
}

const meanOf = (rows, key) => rows.reduce((s, r) => s + r[key], 0) / rows.length;
const sdOf = (rows, key) => {
  const m = meanOf(rows, key);
  return Math.sqrt(rows.reduce((s, r) => s + (r[key] - m) ** 2, 0) / rows.length) || 1;
};

// One fault, fully measured. Identical base rows for every fault at a given
// (severity, trainSize): only the injected fault differs.
export function runFault({ fault = 'none', severity = 0.7, trainSize = 800 } = {}) {
  const rand = rng(20261224);
  const train = drawRows(rand, trainSize);
  const val = drawRows(rand, 1000);
  const prod = drawRows(rand, 2000);

  // Shift changes the production inputs before labels are drawn in reality;
  // here labels were drawn from the original rows, so re-draw prod labels
  // from shifted inputs to model covariate shift with the same P(y|x) plus
  // a rotated boundary the linear-plus-interaction model extrapolates badly.
  const prodRows = prod.map((row) => ({ ...row }));
  if (fault === 'shift') {
    const shiftRand = rng(991);
    prodRows.forEach((row) => {
      const x1 = row.x1 + 2.2 * severity;
      const x2 = row.x2 - 1.6 * severity;
      const p = sigmoid(-0.2 + 1.5 * x1 + 1.0 * x2 + 0.8 * x1 * x2 - 2.4 * severity * x2);
      row.y = shiftRand() < p ? 1 : 0;
    });
  }

  const featRand = rng(4242);
  const XTrain = train.map((r) => features(r, fault, severity, 'train', featRand));
  const XVal = val.map((r) => features(r, fault, severity, 'val', featRand));
  const XProd = prodRows.map((r) => features(r, fault, severity, 'prod', featRand));
  // Offline replay: same production rows through the training transform.
  const XProdOffline = fault === 'pipeline'
    ? prodRows.map((r) => features(r, 'none', severity, 'offline', featRand))
    : XProd;

  const flipRand = rng(777);
  // Asymmetric noise: positives are missed far more often than negatives
  // are invented, which moves the learned boundary (symmetric noise mostly
  // would not).
  const yTrainObserved = train.map((r) => {
    if (fault !== 'label-noise') return r.y;
    const flipP = r.y === 1 ? 0.6 * severity : 0.1 * severity;
    return flipRand() < flipP ? 1 - r.y : r.y;
  });
  const yVal = val.map((r) => r.y);
  const yProd = prodRows.map((r) => r.y);

  const l2 = fault === 'underfit' ? 0.02 + 0.6 * severity : fault === 'overfit' ? 1e-6 : 1e-3;
  const signFlip = fault === 'training-bug' ? severity : 0;
  const model = fault === 'overfit'
    ? trainKnn(XTrain, yTrainObserved)
    : trainLogistic(XTrain, yTrainObserved, { l2, signFlip });

  const trainAcc = accuracy(model.predict, XTrain, yTrainObserved);
  const valAcc = accuracy(model.predict, XVal, yVal);
  const prodAcc = accuracy(model.predict, XProd, yProd);
  const sliceAcc = (group) => {
    const idx = prodRows.map((r, i) => (r.group === group ? i : -1)).filter((i) => i >= 0);
    const correct = idx.filter((i) => (model.predict(XProd[i]) >= 0.5 ? 1 : 0) === yProd[i]).length;
    return { acc: correct / idx.length, n: idx.length };
  };
  const sliceA = sliceAcc('A');
  const sliceB = sliceAcc('B');

  // Diagnostics, each measured, none told the fault.
  const majority = Math.max(meanOf(val, 'y'), 1 - meanOf(val, 'y'));

  // Shuffle-labels probe: same features, permuted training labels.
  const shuffleRand = rng(31337);
  const shuffled = [...yTrainObserved];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(shuffleRand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  // Re-run the whole feature pipeline after shuffling: a target-derived
  // feature is then derived from the shuffled label, which is exactly how
  // leakage survives this probe in a real pipeline.
  const XTrainShuffled = fault === 'leakage'
    ? XTrain.map((row, i) => [...row.slice(0, 3), (2 * shuffled[i] - 1) * (0.4 + 2.4 * severity) + gaussian(featRand) * 0.35])
    : XTrain;
  const shuffleModel = fault === 'overfit'
    ? trainKnn(XTrainShuffled, shuffled)
    : trainLogistic(XTrainShuffled, shuffled, { l2, signFlip, steps: 160 });
  const shuffleValAcc = accuracy(shuffleModel.predict, XVal, yVal);

  // Simple baseline: one feature, correctly trained reference pipeline.
  const simpleModel = trainLogistic(train.map((r) => [r.x1]), train.map((r) => r.y), { steps: 160 });
  const simpleValAcc = accuracy(simpleModel.predict, val.map((r) => [r.x1]), yVal);
  const simpleProdAcc = accuracy(simpleModel.predict, prodRows.map((r) => [r.x1]), yProd);

  // Hand-audit: 200 training rows re-labelled by the true process owner.
  const auditAgreement = train.slice(0, 200)
    .filter((r, i) => yTrainObserved[i] === r.y).length / Math.min(200, train.length);

  // Distribution check on raw inputs, train vs production as served.
  const servedProd = prodRows.map((r) => {
    let { x1, x2 } = r;
    if (fault === 'shift') { x1 += 2.2 * severity; x2 -= 1.6 * severity; }
    if (fault === 'slice' && r.group === 'B') { x1 *= Math.max(-1.4, 1 - 3.2 * severity); x2 *= Math.max(-1.2, 1 - 2.4 * severity); }
    if (fault === 'pipeline') { const t = x2 * (1 + 3 * severity); x2 = x1; x1 = t; }
    return { x1, x2 };
  });
  const smd = (key) => Math.abs(meanOf(servedProd, key) - meanOf(train, key)) / sdOf(train, key);
  const maxSmd = Math.max(smd('x1'), smd('x2'));

  // Replay parity: offline transform vs serving transform, same rows.
  let agree = 0;
  XProd.forEach((row, i) => {
    const a = model.predict(row) >= 0.5;
    const b = model.predict(XProdOffline[i]) >= 0.5;
    if (a === b) agree += 1;
  });
  const replayAgreement = agree / XProd.length;

  // Strongest single feature in validation (leak detector).
  const featureCount = XVal[0].length;
  let maxFeatureAuc = 0.5;
  for (let j = 0; j < featureCount; j += 1) {
    maxFeatureAuc = Math.max(maxFeatureAuc, auc(XVal.map((r) => r[j]), yVal));
  }

  // Overfit-one-batch capacity probe: random-feature head on 12 examples,
  // trained with the same update rule (including a flipped sign).
  const batch = train.slice(0, 12);
  const projRand = rng(555);
  const projections = Array.from({ length: 48 }, () => [gaussian(projRand), gaussian(projRand), gaussian(projRand)]);
  const batchX = batch.map((r) => projections.map(([a, b, c]) => Math.tanh(a * r.x1 + b * r.x2 + c)));
  const batchModel = trainLogistic(batchX, batch.map((r) => r.y), { steps: 400, lr: 0.8, l2: 1e-5, signFlip });
  const batchAcc = accuracy(batchModel.predict, batchX, batch.map((r) => r.y));

  return {
    fault,
    severity,
    trainSize,
    trainAcc,
    valAcc,
    prodAcc,
    trainValGap: trainAcc - valAcc,
    valProdGap: valAcc - prodAcc,
    sliceA,
    sliceB,
    sliceGap: sliceA.acc - sliceB.acc,
    majority,
    shuffleValAcc,
    simpleValAcc,
    simpleProdAcc,
    auditAgreement,
    maxSmd,
    replayAgreement,
    maxFeatureAuc,
    batchAcc,
    initialLoss: model.lossHistory[0],
    finalLoss: model.lossHistory[model.lossHistory.length - 1],
    featureCount,
  };
}

export function signatureMatrix({ severity = 0.7, trainSize = 800 } = {}) {
  return FAULTS.map(({ id }) => runFault({ fault: id, severity, trainSize }));
}

// Rule-based verdict from measured diagnostics only. Order matters: cheap
// code checks first, then leakage, then serving, then data, then capacity.
export function diagnose(r) {
  if (r.batchAcc < 0.9) {
    return { verdict: 'Training code', evidence: `one-batch probe only reaches ${(r.batchAcc * 100).toFixed(0)}% — the update rule cannot fit 12 examples, so data checks are premature` };
  }
  if (r.shuffleValAcc > r.majority + 0.08) {
    return { verdict: 'Leakage or duplicates', evidence: `shuffled-label training still scores ${(r.shuffleValAcc * 100).toFixed(1)}% on validation vs ${(r.majority * 100).toFixed(1)}% majority — something in the features carries the label` };
  }
  if (r.replayAgreement < 0.92) {
    return { verdict: 'Serving pipeline', evidence: `offline replay disagrees with serving on ${((1 - r.replayAgreement) * 100).toFixed(1)}% of identical rows — train/serve transforms differ` };
  }
  if (r.auditAgreement < 0.92) {
    return { verdict: 'Label noise', evidence: `hand-audit agrees with only ${(r.auditAgreement * 100).toFixed(0)}% of training labels` };
  }
  if (r.sliceGap > 0.12) {
    return { verdict: 'Slice failure', evidence: `group A ${(r.sliceA.acc * 100).toFixed(1)}% vs group B ${(r.sliceB.acc * 100).toFixed(1)}% in production (n=${r.sliceB.n})` };
  }
  if (r.maxSmd > 0.5) {
    return { verdict: 'Distribution shift', evidence: `largest train→production standardized mean difference is ${r.maxSmd.toFixed(2)} SD` };
  }
  if (r.trainValGap > 0.07) {
    return { verdict: 'Overfitting', evidence: `train−validation gap is ${(r.trainValGap * 100).toFixed(1)} points (${r.featureCount} features, ${r.trainSize} rows) — the model fits training data it cannot generalize from` };
  }
  if (r.valAcc <= r.simpleValAcc + 0.01 && r.trainAcc < 0.85) {
    return { verdict: 'Underfitting / capacity', evidence: `full model ${(r.valAcc * 100).toFixed(1)}% does not beat the one-feature baseline ${(r.simpleValAcc * 100).toFixed(1)}%, and training accuracy is also low` };
  }
  return { verdict: 'No fault localized', evidence: 'all probes are within their healthy ranges; widen slices or collect labelled production data' };
}
