/*
 * A seeded synthetic CLIP toy. Raw image/text features are planted:
 * a shared instance vector (class centre + instance detail) passed
 * through a fixed modality mixing matrix plus a modality offset and
 * noise. The only trained parameters are two linear projections into
 * an 8-d shared space, optimised by exact symmetric InfoNCE gradients.
 * Everything reported — loss, retrieval, zero-shot prompt accuracy,
 * modality gap, calibration — is measured on held-out pairs from the
 * same generator. It is a stand-in for trained encoders, labelled as
 * such on the page; the contrastive maths is the real thing.
 */

export const RAW_DIM = 24;
export const EMBED_DIM = 8;
export const CLASSES = 12;
export const CLASS_NAMES = [
  'dog', 'cat', 'car', 'boat', 'bird', 'horse',
  'plane', 'train', 'chair', 'table', 'tree', 'house',
];

export function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  // Box–Muller, seeded.
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
export const norm = (v) => Math.hypot(...v);
export const normalize = (v) => {
  const length = norm(v) || 1;
  return v.map((value) => value / length);
};
const matVec = (matrix, vector) => matrix.map((row) => dot(row, vector));

function randomMatrix(rng, rows, cols, scale) {
  return Array.from({ length: rows }, () => (
    Array.from({ length: cols }, () => gaussian(rng) * scale)
  ));
}

export function makeWorld(seed = 7) {
  const rng = createRng(seed);
  const centres = Array.from({ length: CLASSES }, () => (
    normalize(Array.from({ length: RAW_DIM }, () => gaussian(rng)))
  ));
  const mixing = () => {
    const noise = randomMatrix(rng, RAW_DIM, RAW_DIM, 0.7 / Math.sqrt(RAW_DIM));
    return noise.map((row, i) => row.map((value, j) => value + (i === j ? 1 : 0)));
  };
  const imageMix = mixing();
  const textMix = mixing();
  const offset = (sign) => Array.from(
    { length: RAW_DIM },
    () => sign * 0.9 * gaussian(rng) / Math.sqrt(RAW_DIM),
  );
  return {
    centres,
    imageMix,
    textMix,
    imageOffset: offset(1),
    textOffset: offset(-1),
  };
}

export function makePairs(world, count, seed) {
  const rng = createRng(seed);
  const pairs = [];
  for (let i = 0; i < count; i += 1) {
    const label = Math.floor(rng() * CLASSES);
    const shared = world.centres[label].map(
      (value) => 0.85 * value + 0.75 * gaussian(rng) / Math.sqrt(RAW_DIM),
    );
    const feature = (mix, offset) => matVec(mix, shared).map(
      (value, j) => value + offset[j] + 0.35 * gaussian(rng) / Math.sqrt(RAW_DIM),
    );
    pairs.push({
      label,
      image: feature(world.imageMix, world.imageOffset),
      text: feature(world.textMix, world.textOffset),
    });
  }
  return pairs;
}

export function initialProjections(seed = 5) {
  const rng = createRng(seed);
  return {
    image: randomMatrix(rng, EMBED_DIM, RAW_DIM, 1 / Math.sqrt(RAW_DIM)),
    text: randomMatrix(rng, EMBED_DIM, RAW_DIM, 1 / Math.sqrt(RAW_DIM)),
  };
}

export const embed = (projection, feature) => normalize(matVec(projection, feature));

export function similarityMatrix(images, texts) {
  return images.map((image) => texts.map((text) => dot(image, text)));
}

function softmaxRows(matrix) {
  return matrix.map((row) => {
    const top = Math.max(...row);
    const exps = row.map((value) => Math.exp(value - top));
    const total = exps.reduce((sum, value) => sum + value, 0);
    return exps.map((value) => value / total);
  });
}

/*
 * Symmetric InfoNCE. positives[i][j] marks acceptable matches; the
 * default is the identity (pair i with pair i). With duplicate
 * captions, extra positives can be marked (maskFalseNegatives) or
 * left as negatives, which is what standard CLIP training does.
 * Returns the loss and exact gradients wrt both projections.
 */
export function lossAndGradients(projections, batch, { scale = 7, positives = null } = {}) {
  const n = batch.length;
  const preImage = batch.map((pair) => matVec(projections.image, pair.image));
  const preText = batch.map((pair) => matVec(projections.text, pair.text));
  const images = preImage.map(normalize);
  const texts = preText.map(normalize);
  const logits = similarityMatrix(images, texts).map((row) => row.map((s) => scale * s));
  const pos = positives ?? batch.map((_, i) => batch.map((__, j) => (i === j ? 1 : 0)));

  const rowProbs = softmaxRows(logits);
  const colProbs = softmaxRows(logits[0].map((_, j) => logits.map((row) => row[j])))
    .reduce((cols, row, j) => {
      row.forEach((value, i) => { cols[i][j] = value; });
      return cols;
    }, batch.map(() => new Array(n).fill(0)));

  let loss = 0;
  for (let i = 0; i < n; i += 1) {
    const rowPos = pos[i].reduce((sum, value) => sum + value, 0);
    const colPos = pos.reduce((sum, row) => sum + row[i], 0);
    for (let j = 0; j < n; j += 1) {
      if (pos[i][j]) {
        loss -= (Math.log(Math.max(rowProbs[i][j], 1e-300)) / rowPos
          + Math.log(Math.max(colProbs[i][j], 1e-300)) / colPos) / (2 * n);
      }
    }
  }

  const gradImage = projections.image.map((row) => row.map(() => 0));
  const gradText = projections.text.map((row) => row.map(() => 0));
  const dImages = images.map(() => new Array(EMBED_DIM).fill(0));
  const dTexts = texts.map(() => new Array(EMBED_DIM).fill(0));
  for (let i = 0; i < n; i += 1) {
    const rowPos = pos[i].reduce((sum, value) => sum + value, 0);
    for (let j = 0; j < n; j += 1) {
      const colPos = pos.reduce((sum, row) => sum + row[j], 0);
      const dLogit = (rowProbs[i][j] - pos[i][j] / rowPos
        + colProbs[i][j] - pos[i][j] / colPos) / (2 * n);
      const dSim = scale * dLogit;
      for (let d = 0; d < EMBED_DIM; d += 1) {
        dImages[i][d] += dSim * texts[j][d];
        dTexts[j][d] += dSim * images[i][d];
      }
    }
  }
  const throughNormalize = (dOut, unit, pre) => {
    const length = norm(pre) || 1;
    const radial = dot(dOut, unit);
    return dOut.map((value, d) => (value - radial * unit[d]) / length);
  };
  batch.forEach((pair, i) => {
    const dPreImage = throughNormalize(dImages[i], images[i], preImage[i]);
    const dPreText = throughNormalize(dTexts[i], texts[i], preText[i]);
    for (let d = 0; d < EMBED_DIM; d += 1) {
      for (let j = 0; j < RAW_DIM; j += 1) {
        gradImage[d][j] += dPreImage[d] * pair.image[j];
        gradText[d][j] += dPreText[d] * pair.text[j];
      }
    }
  });
  return { loss, gradImage, gradText, rowProbs, colProbs };
}

export function contrastiveLoss(projections, batch, options = {}) {
  return lossAndGradients(projections, batch, options).loss;
}

/*
 * Train both projections by plain SGD on symmetric InfoNCE.
 * duplicateRate replaces that share of each batch with another image
 * of the same class paired with a near-copy of an existing caption:
 * a valid match the standard objective still treats as a negative.
 * maskFalseNegatives marks those extra matches as positives instead.
 * Snapshots of the projections are kept for the showpiece timeline.
 */
export function trainClip({
  batch = 64,
  scale = 7,
  duplicateRate = 0,
  maskFalseNegatives = false,
  totalPairs = 12800,
  learningRate = 1.2,
  seed = 3,
  world = makeWorld(),
  trainPairs = null,
} = {}) {
  const pairs = trainPairs ?? makePairs(world, 1200, 11);
  const rng = createRng(seed);
  let projections = initialProjections();
  const steps = Math.max(1, Math.round(totalPairs / batch));
  const snapshotAt = new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * steps)));
  const snapshots = [];
  const clone = (p) => ({
    image: p.image.map((row) => [...row]),
    text: p.text.map((row) => [...row]),
  });
  let firstLoss = null;
  let lastLoss = null;

  for (let step = 0; step <= steps; step += 1) {
    if (snapshotAt.has(step)) snapshots.push({ step, projections: clone(projections) });
    if (step === steps) break;
    const indices = new Set();
    while (indices.size < batch) indices.add(Math.floor(rng() * pairs.length));
    const chosen = [...indices].map((index) => ({ ...pairs[index] }));
    const positives = chosen.map((_, i) => chosen.map((__, j) => (i === j ? 1 : 0)));
    const duplicates = Math.round(batch * duplicateRate);
    for (let j = 0; j < duplicates; j += 1) {
      const dst = batch - 1 - j;
      const pool = pairs.filter((pair) => pair.label === chosen[j].label);
      const alt = pool[Math.floor(rng() * pool.length)];
      chosen[dst] = {
        label: chosen[j].label,
        image: alt.image,
        text: chosen[j].text.map(
          (value) => value + 0.25 * gaussian(rng) / Math.sqrt(RAW_DIM),
        ),
      };
      if (maskFalseNegatives) {
        positives[j][dst] = 1;
        positives[dst][j] = 1;
      }
    }
    const { loss, gradImage, gradText } = lossAndGradients(
      projections, chosen, { scale, positives },
    );
    if (firstLoss === null) firstLoss = loss;
    lastLoss = loss;
    projections = {
      image: projections.image.map((row, d) => row.map(
        (value, j) => value - learningRate * gradImage[d][j],
      )),
      text: projections.text.map((row, d) => row.map(
        (value, j) => value - learningRate * gradText[d][j],
      )),
    };
  }
  return { projections, snapshots, steps, firstLoss, lastLoss, world };
}

export function promptEmbeddings(world, projections, templates) {
  const rng = createRng(99);
  return world.centres.map((centre) => {
    const embeddings = [];
    for (let t = 0; t < templates; t += 1) {
      // A template ("a photo of a {}", "a sketch of a {}", ...) shifts
      // the class vector before the text encoder sees it.
      const raw = matVec(world.textMix, centre.map((value) => 0.85 * value)).map(
        (value, j) => value + world.textOffset[j]
          + 0.8 * gaussian(rng) / Math.sqrt(RAW_DIM),
      );
      embeddings.push(embed(projections.text, raw));
    }
    const mean = embeddings[0].map((_, d) => (
      embeddings.reduce((sum, e) => sum + e[d], 0) / templates
    ));
    return normalize(mean);
  });
}

export function zeroShotAccuracy(world, projections, templates) {
  const test = makePairs(world, 500, 12);
  const prompts = promptEmbeddings(world, projections, templates);
  const correct = test.filter((pair) => {
    const image = embed(projections.image, pair.image);
    const scores = prompts.map((prompt) => dot(image, prompt));
    return scores.indexOf(Math.max(...scores)) === pair.label;
  }).length;
  return correct / test.length;
}

export function evaluateClip(world, projections, { centreModalities = false } = {}) {
  const test = makePairs(world, 500, 12);
  let images = test.map((pair) => embed(projections.image, pair.image));
  let texts = test.map((pair) => embed(projections.text, pair.text));
  const meanOf = (rows) => rows[0].map((_, d) => (
    rows.reduce((sum, row) => sum + row[d], 0) / rows.length
  ));
  const imageMean = meanOf(images);
  const textMean = meanOf(texts);
  const modalityGap = norm(imageMean.map((value, d) => value - textMean[d]));
  if (centreModalities) {
    images = images.map((row) => normalize(row.map((value, d) => value - imageMean[d])));
    texts = texts.map((row) => normalize(row.map((value, d) => value - textMean[d])));
  }
  const sims = similarityMatrix(images, texts);
  const argmax = (row) => row.indexOf(Math.max(...row));
  const imageToText = sims.filter((row, i) => argmax(row) === i).length / test.length;
  const textToImage = test.filter((_, j) => (
    argmax(sims.map((row) => row[j])) === j
  )).length / test.length;
  const matchedCosine = sims.reduce((sum, row, i) => sum + row[i], 0) / test.length;
  const zeroShot = {};
  [1, 4, 16, 80].forEach((templates) => {
    const prompts = promptEmbeddings(world, projections, templates);
    const correct = test.filter((pair, i) => (
      argmax(prompts.map((prompt) => dot(images[i], prompt))) === pair.label
    )).length;
    zeroShot[templates] = correct / test.length;
  });
  return {
    imageToText,
    textToImage,
    matchedCosine,
    modalityGap,
    zeroShot,
    testLoss: contrastiveLoss(projections, test.slice(0, 128), { scale: 7 }),
  };
}

/*
 * Zero-shot softmax is not a calibrated probability: the same cosine
 * becomes near-certain or near-uniform depending on the logit scale
 * and on how many candidate prompts it competes with.
 */
export function calibration(world, projections, { scale = 7, templates = 16 } = {}) {
  const test = makePairs(world, 500, 12);
  const prompts = promptEmbeddings(world, projections, templates);
  let confidence = 0;
  let correct = 0;
  let ece = 0;
  const bins = Array.from({ length: 10 }, () => ({ count: 0, conf: 0, right: 0 }));
  test.forEach((pair) => {
    const image = embed(projections.image, pair.image);
    const logits = prompts.map((prompt) => scale * dot(image, prompt));
    const probs = softmaxRows([logits])[0];
    const best = probs.indexOf(Math.max(...probs));
    confidence += probs[best];
    if (best === pair.label) correct += 1;
    const bin = Math.min(9, Math.floor(probs[best] * 10));
    bins[bin].count += 1;
    bins[bin].conf += probs[best];
    if (best === pair.label) bins[bin].right += 1;
  });
  bins.forEach((bin) => {
    if (bin.count) {
      ece += (bin.count / test.length)
        * Math.abs(bin.conf / bin.count - bin.right / bin.count);
    }
  });
  return {
    accuracy: correct / test.length,
    meanConfidence: confidence / test.length,
    ece,
  };
}

export const falseNegativeStats = (batch, prevalence) => ({
  expected: (batch - 1) * prevalence,
  atLeastOne: 1 - (1 - prevalence) ** (batch - 1),
  chanceLoss: Math.log(batch),
});

/*
 * Bag-of-concepts: if a caption embedding is built by adding concept
 * vectors, swapping who does what to whom changes nothing — the sum
 * is identical, so both captions score exactly the same.
 */
export function compositionality(seed = 21) {
  const rng = createRng(seed);
  const concept = () => normalize(
    Array.from({ length: EMBED_DIM }, () => gaussian(rng)),
  );
  const dog = concept();
  const man = concept();
  const bites = concept();
  const image = normalize(dog.map((value, d) => value + bites[d] + man[d]));
  const captionA = normalize(dog.map((value, d) => value + bites[d] + man[d]));
  const captionB = normalize(man.map((value, d) => value + bites[d] + dog[d]));
  return {
    dogBitesMan: dot(image, captionA),
    manBitesDog: dot(image, captionB),
  };
}

/*
 * Showpiece plan: training snapshots projected to a sphere. The 8-d
 * embeddings are mapped to 3-d by a fixed seeded projection and
 * renormalised — disclosed in the caption. Image points (sky) and
 * caption points (gold) for 48 held-out pairs, plus class prompts.
 */
export function planClipSphere({ batch = 64, scale = 7, duplicateRate = 0 } = {}) {
  const world = makeWorld();
  const trained = trainClip({ batch, scale, duplicateRate, world });
  const rng = createRng(31);
  const projector = randomMatrix(rng, 3, EMBED_DIM, 1);
  const toSphere = (embedding) => normalize(matVec(projector, embedding));
  const shown = makePairs(world, 48, 41);
  const frames = trained.snapshots.map(({ step, projections }) => ({
    step,
    images: shown.map((pair) => toSphere(embed(projections.image, pair.image))),
    texts: shown.map((pair) => toSphere(embed(projections.text, pair.text))),
    prompts: promptEmbeddings(world, projections, 16).map(toSphere),
  }));
  const metrics = evaluateClip(world, trained.projections);
  const initial = evaluateClip(world, trained.snapshots[0].projections);
  return { frames, metrics, initial, steps: trained.steps, labels: shown.map((p) => p.label) };
}
