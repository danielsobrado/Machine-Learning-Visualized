// Joint attention (MMDiT-style) exact toy + SD3-scale accounting.
// Architecture facts follow Esser et al. 2024 (arXiv:2403.03206): image and
// text streams keep separate QKV/MLP/modulation weights, then Q/K/V are
// concatenated and one softmax runs over the joint sequence.

export const SD3 = {
  imageTokens: 4096, // 1024px, VAE /8, patch 2 -> 64x64
  textTokens: 333, // 77 CLIP + 256 T5 sequence tokens
  width: 1536,
  layers: 24,
  heads: 24,
};

export function createRandom(seed = 6) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
const gaussian = (rng) => {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
};
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));
const matVec = (x, m) => m[0].map((_, j) => x.reduce((s, v, i) => s + v * m[i][j], 0));
const softmax = (xs) => {
  const top = Math.max(...xs);
  const e = xs.map((x) => Math.exp(x - top));
  const total = e.reduce((s, x) => s + x, 0);
  return e.map((x) => x / total);
};

// One joint attention step. Streams have separate projection matrices;
// concatenation happens only for Q, K, V. Returns split outputs and the
// four block masses (mean row mass in each query/key block).
export function jointAttention(text, image, weights) {
  const project = (tokens, w) => ({
    q: tokens.map((x) => matVec(x, w.q)),
    k: tokens.map((x) => matVec(x, w.k)),
    v: tokens.map((x) => matVec(x, w.v)),
  });
  const t = project(text, weights.text);
  const im = project(image, weights.image);
  const q = [...t.q, ...im.q];
  const k = [...t.k, ...im.k];
  const v = [...t.v, ...im.v];
  const scale = Math.sqrt(k[0].length);
  const rows = q.map((query) => softmax(k.map((key) => dot(query, key) / scale)));
  const out = rows.map((row) => v[0].map((_, j) => row.reduce((s, w, i) => s + w * v[i][j], 0)));
  const T = text.length;
  const block = (qFrom, qTo, kFrom, kTo) => {
    let sum = 0;
    for (let i = qFrom; i < qTo; i += 1) {
      for (let j = kFrom; j < kTo; j += 1) sum += rows[i][j];
    }
    return sum / Math.max(1, qTo - qFrom);
  };
  return {
    text: out.slice(0, T),
    image: out.slice(T),
    weights: rows,
    masses: {
      textToText: block(0, T, 0, T),
      textToImage: block(0, T, T, T + image.length),
      imageToText: block(T, T + image.length, 0, T),
      imageToImage: block(T, T + image.length, T, T + image.length),
    },
  };
}

// Cross-attention baseline: image queries read text keys/values; text rows
// are returned unchanged (that is the architectural difference).
export function crossAttention(text, image, weights) {
  const q = image.map((x) => matVec(x, weights.image.q));
  const k = text.map((x) => matVec(x, weights.text.k));
  const v = text.map((x) => matVec(x, weights.text.v));
  const scale = Math.sqrt(k[0].length);
  const rows = q.map((query) => softmax(k.map((key) => dot(query, key) / scale)));
  return {
    text: text.map((x) => [...x]),
    image: rows.map((row) => v[0].map((_, j) => row.reduce((s, w, i) => s + w * v[i][j], 0))),
    weights: rows,
  };
}

function randomMatrix(rng, rows, cols, scale = 1) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => gaussian(rng) * scale / Math.sqrt(rows)));
}

// Seeded random-projection probe: with untrained separate QKV weights, where
// does softmax mass go, and how much do text rows move?
export function randomProbe({ seed = 6, textTokens = 12, imageTokens = 96, dim = 16 } = {}) {
  const rng = createRandom(seed);
  const tokens = (n) => Array.from({ length: n }, () => Array.from({ length: dim }, () => gaussian(rng)));
  const text = tokens(textTokens);
  const image = tokens(imageTokens);
  const stream = () => ({ q: randomMatrix(rng, dim, dim), k: randomMatrix(rng, dim, dim), v: randomMatrix(rng, dim, dim) });
  const weights = { text: stream(), image: stream() };
  const joint = jointAttention(text, image, weights);
  const cross = crossAttention(text, image, weights);
  const meanMove = (before, after) => before.reduce((s, x, i) => s + norm(after[i].map((v, j) => v - x[j])), 0) / before.length;
  return {
    masses: joint.masses,
    textMoveJoint: meanMove(text, joint.text),
    textMoveCross: meanMove(text, cross.text),
    imageMoveJoint: meanMove(image, joint.image),
    tokenShareText: textTokens / (textTokens + imageTokens),
  };
}

// Mass dilution law. If every text key beats every image key by the same
// logit advantage delta for an image query (equal logits within a block),
// text mass is exactly T e^delta / (T e^delta + I).
export function textMass({ imageTokens, textTokens, delta = 0 }) {
  const a = textTokens * Math.exp(delta);
  return a / (a + imageTokens);
}
export function deltaForMass({ imageTokens, textTokens, mass = 0.5 }) {
  return Math.log((mass / (1 - mass)) * (imageTokens / textTokens));
}

// Unmasked padding: blank text tokens with the same logits as real text
// steal mass in proportion to their count.
export function paddingMass({ imageTokens, textTokens, padTokens, delta = 0 }) {
  const real = textTokens * Math.exp(delta);
  const pad = padTokens * Math.exp(delta);
  return { real: real / (real + pad + imageTokens), pad: pad / (real + pad + imageTokens) };
}

// Pair and MAC accounting. Core MACs = 2 * pairs * width (scores + mixing).
// Linear MACs per token per stream = 12 d^2 (QKV+out 4d^2, MLP 8d^2);
// modulation is per-sample and excluded, as in the SD3 lesson.
export function accounting({ imageTokens = SD3.imageTokens, textTokens = SD3.textTokens, width = SD3.width, layers = SD3.layers } = {}) {
  const I = imageTokens;
  const T = textTokens;
  const d = width;
  const jointPairs = (I + T) ** 2;
  const selfPlusCrossPairs = I * I + I * T; // image self-attention + image->text
  const crossOnlyPairs = I * T;
  const core = (pairs) => 2 * pairs * d * layers;
  const linearJoint = (I + T) * 12 * d * d * layers;
  // Cross baseline: image stream linears + text K/V projections each layer.
  const linearCross = (I * 12 + T * 2) * d * d * layers;
  return {
    jointPairs,
    selfPlusCrossPairs,
    crossOnlyPairs,
    blocks: {
      imageImage: (I * I) / jointPairs,
      imageText: (I * T) / jointPairs,
      textImage: (T * I) / jointPairs,
      textText: (T * T) / jointPairs,
    },
    jointCoreMacs: core(jointPairs),
    selfPlusCrossCoreMacs: core(selfPlusCrossPairs),
    crossOnlyCoreMacs: core(crossOnlyPairs),
    jointTotalMacs: core(jointPairs) + linearJoint,
    crossTotalMacs: core(selfPlusCrossPairs) + linearCross,
    // Block parameters in units of d^2: stream = QKV/out 4 + MLP 8 + adaLN 6.
    jointParamsPerLayerD2: 36,
    crossParamsPerLayerD2: 22, // image stream 18 + cross-attention QKV/out 4
  };
}

// AdaLN modulation, per stream: norm(x) * (1+scale) + shift, residual gated.
// Gate 0 is exactly identity regardless of scale/shift (adaLN-Zero start).
export function modulate(x, { scale, shift, gate }) {
  const mean = x.reduce((s, v) => s + v, 0) / x.length;
  const sd = Math.sqrt(x.reduce((s, v) => s + (v - mean) ** 2, 0) / x.length) || 1;
  return x.map((v, i) => v + gate * (((v - mean) / sd) * (1 + scale[i]) + shift[i]));
}

// Planted binding task. Each scene has 4 patches: one cube and one sphere with
// independent colours, plus background, shuffled. Prompt tokens ask "cube" and "sphere"; the readout is the
// colour carried by each text token after attention. Joint text queries can
// bind to the shape-matching patch; frozen cross-attention text cannot know
// the colour at all. Embeddings are planted: dims [red, blue, cube, sphere],
// patch value carries colour, text query selects shape. Noise is seeded.
export function bindingTask({ seed = 6, scenes = 400, logitScale = 4, noise = 0.35 } = {}) {
  const rng = createRandom(seed);
  let jointCorrect = 0;
  let crossCorrect = 0;
  let questions = 0;
  let jointMassOnTarget = 0;
  for (let s = 0; s < scenes; s += 1) {
    const patches = [];
    // One cube and one sphere, colours drawn independently, plus two
    // background patches carrying neither colour nor shape.
    for (const shape of [0, 1]) {
      const colour = rng() < 0.5 ? 0 : 1;
      const x = [0, 0, 0, 0];
      x[colour] = 1;
      x[2 + shape] = 1;
      patches.push({ colour, shape, x: x.map((v) => v + gaussian(rng) * noise) });
    }
    for (let b = 0; b < 2; b += 1) {
      patches.push({ colour: -1, shape: -1, x: [0, 0, 0, 0].map((v) => v + gaussian(rng) * noise) });
    }
    // Shuffle patch order (seeded Fisher-Yates).
    for (let i = patches.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [patches[i], patches[j]] = [patches[j], patches[i]];
    }
    for (const shape of [0, 1]) {
      const query = [0, 0, 0, 0];
      query[2 + shape] = logitScale;
      const scores = patches.map((p) => dot(query, p.x));
      const weights = softmax(scores);
      const colourScore = [0, 1].map((c) => patches.reduce(
        (sum, p, i) => sum + weights[i] * p.x[c], 0,
      ));
      const target = patches.find((p) => p.shape === shape);
      if ((colourScore[0] > colourScore[1] ? 0 : 1) === target.colour) jointCorrect += 1;
      jointMassOnTarget += weights[patches.indexOf(target)];
      // Frozen text: readout sees only the shape query, colour is a coin flip
      // fixed by the seeded draw, independent of the scene.
      if (rng() < 0.5) crossCorrect += 1;
      questions += 1;
    }
  }
  return {
    jointAccuracy: jointCorrect / questions,
    crossAccuracy: crossCorrect / questions,
    massOnTarget: jointMassOnTarget / questions,
    questions,
  };
}

// Gradient flow check by finite differences: loss = sum of squared text
// outputs; perturb one image token coordinate. Joint text depends on image
// tokens, cross text does not.
export function textGradientWrtImage({ seed = 6 } = {}) {
  const rng = createRandom(seed);
  const dim = 4;
  const text = Array.from({ length: 2 }, () => Array.from({ length: dim }, () => gaussian(rng)));
  const image = Array.from({ length: 3 }, () => Array.from({ length: dim }, () => gaussian(rng)));
  const stream = () => ({ q: randomMatrix(rng, dim, dim), k: randomMatrix(rng, dim, dim), v: randomMatrix(rng, dim, dim) });
  const weights = { text: stream(), image: stream() };
  const loss = (fn, img) => fn(text, img, weights).text.flat().reduce((s, v) => s + v * v, 0);
  const eps = 1e-6;
  const grad = (fn) => {
    const plus = image.map((row) => [...row]);
    const minus = image.map((row) => [...row]);
    plus[0][0] += eps;
    minus[0][0] -= eps;
    return (loss(fn, plus) - loss(fn, minus)) / (2 * eps);
  };
  return { joint: grad(jointAttention), cross: grad(crossAttention) };
}

export function planJoint(config = {}) {
  const imageTokens = config.imageTokens ?? SD3.imageTokens;
  const textTokens = config.textTokens ?? SD3.textTokens;
  const acct = accounting({ imageTokens, textTokens });
  const binding = bindingTask({ seed: config.seed ?? 6 });
  return {
    imageTokens,
    textTokens,
    jointPairs: acct.jointPairs,
    imageTextShare: acct.blocks.imageText,
    equalLogitTextMass: textMass({ imageTokens, textTokens }),
    deltaForHalf: deltaForMass({ imageTokens, textTokens }),
    coreOverheadVsSelfCross: acct.jointCoreMacs / acct.selfPlusCrossCoreMacs - 1,
    jointAccuracy: binding.jointAccuracy,
    crossAccuracy: binding.crossAccuracy,
  };
}
