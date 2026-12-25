// Exact, seeded toy for the embeddings lesson.
//
// The corpus is synthetic and planted: topic words share contexts, relation
// pairs share role contexts, and one word ("bank") has two senses. That is
// disclosed on the page. Everything reported from it — PMI, shifted-PMI
// factorisation, SGNS training, neighbours, analogies, pooling — is computed
// from the generated counts, never typed in.

export function createRandom(seed = 1) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

const GROUPS = {
  royaltyMale: ['king', 'prince', 'duke', 'emperor'],
  royaltyFemale: ['queen', 'princess', 'duchess', 'empress'],
  familyMale: ['man', 'boy', 'father', 'son'],
  familyFemale: ['woman', 'girl', 'mother', 'daughter'],
  countries: ['france', 'japan', 'italy', 'spain'],
  capitals: ['paris', 'tokyo', 'rome', 'madrid'],
  animals: ['dog', 'cat', 'horse', 'cow', 'zebra'],
  food: ['bread', 'cheese', 'apple', 'banana'],
  tech: ['computer', 'software', 'robot', 'network'],
  base: ['big', 'small', 'fast', 'slow'],
  comparative: ['bigger', 'smaller', 'faster', 'slower'],
  present: ['walk', 'swim', 'run', 'jump'],
  past: ['walked', 'swam', 'ran', 'jumped'],
};
const CONTEXT = {
  royalty: ['crown', 'throne', 'palace'],
  male: ['he', 'his'],
  female: ['she', 'her'],
  place: ['capital', 'city', 'nation'],
  animals: ['fur', 'tail', 'wild'],
  food: ['eat', 'taste', 'meal'],
  tech: ['screen', 'code', 'machine'],
  compare: ['more', 'than'],
  motion: ['steps', 'move'],
  river: ['river', 'water', 'shore'],
  money: ['money', 'loan', 'account'],
};

export const VOCAB = [...new Set([
  ...Object.values(GROUPS).flat(),
  ...Object.values(CONTEXT).flat(),
  'bank',
])];
const INDEX = new Map(VOCAB.map((w, i) => [w, i]));
export const CATEGORY = new Map();
for (const [group, words] of Object.entries(GROUPS)) {
  const category = group.replace(/Male|Female/, '').replace(/countries|capitals/, 'place')
    .replace(/base|comparative/, 'size').replace(/present|past/, 'motion');
  words.forEach((w) => CATEGORY.set(w, category));
}

function pick(random, list) { return list[Math.floor(random() * list.length)]; }
function sample(random, list, n) {
  const out = [];
  while (out.length < n) {
    const w = pick(random, list);
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** Seeded synthetic corpus: arrays of words. `sentences` scales every block. */
export function generateCorpus({ seed = 7, sentences = 2400 } = {}) {
  const random = createRandom(seed);
  const corpus = [];
  const add = (words) => corpus.push(words);
  const per = Math.max(10, Math.round(sentences / 24));

  // Topic blocks: words of one group share context words.
  const topics = [
    [['animals'], CONTEXT.animals], [['food'], CONTEXT.food], [['tech'], CONTEXT.tech],
    [['royaltyMale', 'royaltyFemale'], CONTEXT.royalty],
    [['countries', 'capitals'], CONTEXT.place],
  ];
  for (const [groups, context] of topics) {
    const words = groups.flatMap((g) => GROUPS[g]);
    for (let i = 0; i < per * 2; i += 1) {
      // zebra is planted rare: it is sampled far less often than its peers.
      const pool = words.filter((w) => w !== 'zebra' || random() < 0.08);
      add([...sample(random, pool, 3), ...sample(random, context, 2), pick(random, VOCAB)]);
    }
  }
  // Gender role contexts, shared across royalty and family.
  const male = [...GROUPS.royaltyMale, ...GROUPS.familyMale];
  const female = [...GROUPS.royaltyFemale, ...GROUPS.familyFemale];
  for (let i = 0; i < per * 2; i += 1) add([pick(random, male), ...sample(random, CONTEXT.male, 1 + Math.floor(random()*2)), pick(random, CONTEXT.royalty), pick(random, VOCAB)]);
  for (let i = 0; i < per * 2; i += 1) add([pick(random, female), ...sample(random, CONTEXT.female, 1 + Math.floor(random()*2)), pick(random, CONTEXT.royalty), pick(random, VOCAB)]);
  // Relation pairs in shared frames.
  const pairBlocks = [
    [GROUPS.countries, GROUPS.capitals, CONTEXT.place],
    [GROUPS.base, GROUPS.comparative, CONTEXT.compare],
    [GROUPS.present, GROUPS.past, CONTEXT.motion],
  ];
  for (const [left, right, context] of pairBlocks) {
    for (let i = 0; i < per * 2; i += 1) {
      const k = Math.floor(random() * left.length);
      add([left[k], right[k], ...sample(random, context, 2), pick(random, VOCAB)]);
    }
    // Each side also appears in its own frame, so the offset is learnable
    // from context, not only from direct co-occurrence.
    for (let i = 0; i < per; i += 1) add([pick(random, left), ...sample(random, context, 2), pick(random, VOCAB)]);
    for (let i = 0; i < per; i += 1) add([pick(random, right), ...sample(random, context, 2), pick(random, VOCAB)]);
  }
  // Polysemy: one static type, two sense contexts.
  for (let i = 0; i < per; i += 1) add(['bank', ...sample(random, CONTEXT.river, 2)]);
  for (let i = 0; i < per; i += 1) add(['bank', ...sample(random, CONTEXT.money, 2)]);
  for (let i = 0; i < per; i += 1) add(sample(random, CONTEXT.river, 3));
  for (let i = 0; i < per; i += 1) add(sample(random, CONTEXT.money, 3));
  return corpus;
}

/** Symmetric window co-occurrence counts (whole sentence is the window). */
export function cooccurrence(corpus) {
  const n = VOCAB.length;
  const counts = Array.from({ length: n }, () => new Float64Array(n));
  const freq = new Float64Array(n);
  let pairs = 0;
  for (const sentence of corpus) {
    const ids = [...new Set(sentence.map((w) => INDEX.get(w)))];
    ids.forEach((id) => { freq[id] += 1; });
    for (const a of ids) for (const b of ids) {
      if (a !== b) { counts[a][b] += 1; pairs += 1; }
    }
  }
  return { counts, freq, pairs };
}

export function pmiMatrix({ counts, freq, pairs }, { shift = 0 } = {}) {
  const n = VOCAB.length;
  const totalFreq = freq.reduce((s, x) => s + x, 0);
  return counts.map((row, a) => Array.from(row, (count, b) => {
    if (!count) return 0;
    const pmi = Math.log((count / pairs) / ((freq[a] / totalFreq) * (freq[b] / totalFreq)));
    return Math.max(0, pmi - shift);
  }));
}

/** Jacobi eigendecomposition of a symmetric matrix. Returns sorted eigenpairs. */
export function jacobiEigen(matrix, sweeps = 80) {
  const n = matrix.length;
  const a = matrix.map((row) => [...row]);
  const v = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) off += a[p][q] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) {
      if (Math.abs(a[p][q]) < 1e-14) continue;
      const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
      const c = Math.cos(theta); const s = Math.sin(theta);
      const app = a[p][p]; const aqq = a[q][q]; const apq = a[p][q];
      a[p][p] = c * c * app - 2 * c * s * apq + s * s * aqq;
      a[q][q] = s * s * app + 2 * c * s * apq + c * c * aqq;
      a[p][q] = 0; a[q][p] = 0;
      for (let k = 0; k < n; k += 1) {
        if (k === p || k === q) continue;
        const akp = a[k][p]; const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[p][k] = a[k][p];
        a[k][q] = s * akp + c * akq;
        a[q][k] = a[k][q];
      }
      for (let k = 0; k < n; k += 1) {
        const vkp = v[k][p]; const vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return Array.from({ length: n }, (_, i) => ({
    value: a[i][i],
    vector: v.map((row) => row[i]),
  })).sort((x, y) => y.value - x.value);
}

/** Embeddings as U·sqrt(Σ) from the SVD of shifted PMI, truncated to `dim`. */
const factorCache = new WeakMap();
export function factorizeEmbeddings(stats, { dim = 16, negatives = 1 } = {}) {
  let byNegatives = factorCache.get(stats);
  if (!byNegatives) { byNegatives = new Map(); factorCache.set(stats, byNegatives); }
  if (!byNegatives.has(negatives)) {
    const sppmi = pmiMatrix(stats, { shift: Math.log(negatives) });
    const n = VOCAB.length;
    const gram = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) =>
      sppmi.reduce((sum, row) => sum + row[i] * row[j], 0)));
    const singular = jacobiEigen(gram).map((e) => ({ ...e, sigma: Math.sqrt(Math.max(0, e.value)) }));
    const left = singular.map(({ sigma, vector }) => (sigma < 1e-12
      ? new Array(n).fill(0)
      : sppmi.map((row) => row.reduce((sum, x, j) => sum + x * vector[j], 0) / sigma)));
    byNegatives.set(negatives, { sppmi, singular, left });
  }
  const { sppmi, singular, left } = byNegatives.get(negatives);
  const n = VOCAB.length;
  const kept = singular.slice(0, dim);
  const vectors = VOCAB.map((_, row) => kept.map(({ sigma }, k) => left[k][row] * Math.sqrt(sigma)));
  const totalEnergy = singular.reduce((s, e) => s + e.sigma ** 2, 0);
  const keptEnergy = kept.reduce((s, e) => s + e.sigma ** 2, 0);
  let err = 0; let norm = 0;
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
    const approx = kept.reduce((s, e, k) => s + e.sigma * left[k][i] * e.vector[j], 0);
    err += (sppmi[i][j] - approx) ** 2;
    norm += sppmi[i][j] ** 2;
  }
  return {
    vectors, eigen: singular, sppmi,
    energyShare: totalEnergy ? keptEnergy / totalEnergy : 0,
    relativeError: norm ? Math.sqrt(err / norm) : 0,
  };
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));
export function cosine(a, b) {
  const d = norm(a) * norm(b);
  return d === 0 ? null : dot(a, b) / d;
}

export function nearest(vectors, word, { count = 5, exclude = [] } = {}) {
  const target = typeof word === 'string' ? vectors[INDEX.get(word)] : word;
  const banned = new Set(exclude.map((w) => (typeof w === 'string' ? INDEX.get(w) : w)));
  if (typeof word === 'string') banned.add(INDEX.get(word));
  return vectors
    .map((vector, index) => ({ index, word: VOCAB[index], similarity: cosine(target, vector) ?? -Infinity }))
    .filter(({ index }) => !banned.has(index))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, count);
}

/** Share of top-k neighbours sharing the planted category. */
export function neighbourPurity(vectors, { count = 5 } = {}) {
  const words = [...CATEGORY.keys()];
  const perWord = words.map((word) => {
    const near = nearest(vectors, word, { count });
    return near.filter(({ word: w }) => CATEGORY.get(w) === CATEGORY.get(word)).length / count;
  });
  return perWord.reduce((s, x) => s + x, 0) / perWord.length;
}

export const ANALOGIES = [
  ...GROUPS.royaltyMale.map((m, i) => ({ a: 'man', b: m, c: 'woman', expected: GROUPS.royaltyFemale[i], kind: 'gender' })),
  ...GROUPS.countries.map((country, i) => ({ a: country, b: GROUPS.capitals[i], c: GROUPS.countries[(i + 1) % 4], expected: GROUPS.capitals[(i + 1) % 4], kind: 'capital' })),
  ...GROUPS.base.map((base, i) => ({ a: base, b: GROUPS.comparative[i], c: GROUPS.base[(i + 1) % 4], expected: GROUPS.comparative[(i + 1) % 4], kind: 'comparative' })),
  ...GROUPS.present.map((verb, i) => ({ a: verb, b: GROUPS.past[i], c: GROUPS.present[(i + 1) % 4], expected: GROUPS.past[(i + 1) % 4], kind: 'tense' })),
];

export function analogy(vectors, { a, b, c }, { excludeInputs = true } = {}) {
  const target = vectors[INDEX.get(b)].map((x, k) => x - vectors[INDEX.get(a)][k] + vectors[INDEX.get(c)][k]);
  const ranked = nearest(vectors, target, { count: 3, exclude: excludeInputs ? [a, b, c] : [] });
  return { target, ranked, top: ranked[0] };
}

export function analogyAccuracy(vectors, { excludeInputs = true } = {}) {
  const results = ANALOGIES.map((item) => ({ ...item, top: analogy(vectors, item, { excludeInputs }).top.word }));
  return {
    accuracy: results.filter((r) => r.top === r.expected).length / results.length,
    results,
  };
}

/** SGNS trained by seeded SGD on the same corpus. Returns input vectors. */
export function trainSgns(corpus, { dim = 16, negatives = 5, epochs = 12, rate = 0.03, seed = 11 } = {}) {
  const random = createRandom(seed);
  const n = VOCAB.length;
  const init = () => Array.from({ length: n }, () => Array.from({ length: dim }, () => (random() - 0.5) / dim));
  const input = init();
  const output = init();
  const freq = new Float64Array(n);
  const pairs = [];
  for (const sentence of corpus) {
    const ids = [...new Set(sentence.map((w) => INDEX.get(w)))];
    ids.forEach((id) => { freq[id] += 1; });
    for (const a of ids) for (const b of ids) if (a !== b) pairs.push([a, b]);
  }
  const weights = [...freq].map((f) => f ** 0.75);
  const totalWeight = weights.reduce((s, x) => s + x, 0);
  const drawNegative = () => {
    let r = random() * totalWeight;
    for (let i = 0; i < n; i += 1) { r -= weights[i]; if (r <= 0) return i; }
    return n - 1;
  };
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  let loss = 0; let updates = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    loss = 0; updates = 0;
    // Deterministic shuffle each epoch.
    for (let i = pairs.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
    }
    for (const [centre, context] of pairs) {
      const targets = [[context, 1]];
      for (let k = 0; k < negatives; k += 1) targets.push([drawNegative(), 0]);
      const gradCentre = new Array(dim).fill(0);
      for (const [target, label] of targets) {
        const score = dot(input[centre], output[target]);
        const p = sigmoid(score);
        loss += -(label ? Math.log(Math.max(p, 1e-12)) : Math.log(Math.max(1 - p, 1e-12)));
        updates += 1;
        const g = rate * (p - label);
        for (let d = 0; d < dim; d += 1) {
          gradCentre[d] += g * output[target][d];
          output[target][d] -= g * input[centre][d];
        }
      }
      for (let d = 0; d < dim; d += 1) input[centre][d] -= gradCentre[d];
    }
  }
  return { vectors: input, outputVectors: output, meanLoss: loss / Math.max(1, updates), pairs: pairs.length };
}

/** Levy–Goldberg identity: SGNS optimum dot for a pair is PMI − log k. */
export function sgnsOptimum({ joint, marginalA, marginalB, negatives }) {
  return Math.log(joint / (marginalA * marginalB)) - Math.log(negatives);
}

export function tableCost({ vocab, dim, bytesPerNumber = 2, tied = false }) {
  const params = vocab * dim;
  return {
    params,
    megabytes: (params * bytesPerNumber) / 1e6,
    untiedMegabytes: (2 * params * bytesPerNumber) / 1e6,
    savedByTying: tied ? (params * bytesPerNumber) / 1e6 : 0,
  };
}

export const COST_EXAMPLES = [
  { label: 'BERT base table', vocab: 30522, dim: 768 },
  { label: 'GPT-2 table', vocab: 50257, dim: 768 },
  { label: 'Large decoder table', vocab: 128256, dim: 4096 },
];

/** Mean pooling, padding, order and the static/contextual bank contrast. */
export function poolingLab(vectors) {
  const vec = (w) => vectors[INDEX.get(w)];
  const mean = (words) => words[0] && vec(words[0]).map((_, d) => words.reduce((s, w) => s + vec(w)[d], 0) / words.length);
  const sentence = ['king', 'crown', 'palace'];
  const reordered = ['palace', 'king', 'crown'];
  const pad = new Array(vectors[0].length).fill(0.5);
  const withPad = vec('king').map((x, d) => (x + 3 * pad[d]) / 4);
  const riverContext = mean(['bank', 'river', 'water']);
  const moneyContext = mean(['bank', 'money', 'loan']);
  const riverCentroid = mean(CONTEXT.river);
  const moneyCentroid = mean(CONTEXT.money);
  const sense = (v) => (cosine(v, riverCentroid) > cosine(v, moneyCentroid) ? 'river' : 'money');
  return {
    orderCosine: cosine(mean(sentence), mean(reordered)),
    padCosine: cosine(vec('king'), withPad),
    staticBankNeighbours: nearest(vectors, 'bank', { count: 6 }).map(({ word }) => word),
    staticSense: sense(vec('bank')),
    riverSense: sense(riverContext),
    moneySense: sense(moneyContext),
    riverMargin: cosine(riverContext, riverCentroid) - cosine(riverContext, moneyCentroid),
    moneyMargin: cosine(moneyContext, moneyCentroid) - cosine(moneyContext, riverCentroid),
  };
}

/** Rows touched by one batch: embedding gradients are sparse. */
export function lookupSparsity({ vocab, batchTokens, uniqueTokens }) {
  return {
    touchedShare: uniqueTokens / vocab,
    untouchedRows: vocab - uniqueTokens,
    denseFlops: vocab * batchTokens,
    lookupRows: batchTokens,
  };
}

export function planEmbeddings(config = {}) {
  const dim = config.dim ?? 16;
  const negatives = config.negatives ?? 1;
  const corpus = generateCorpus({ seed: config.seed ?? 7, sentences: config.sentences ?? 2400 });
  const stats = cooccurrence(corpus);
  const factor = factorizeEmbeddings(stats, { dim, negatives });
  const sgns = trainSgns(corpus, { dim, negatives, epochs: config.epochs ?? 12 });
  const dims = [2, 4, 8, 16, 32].map((d) => {
    const f = factorizeEmbeddings(stats, { dim: d, negatives });
    return { dim: d, purity: neighbourPurity(f.vectors), relativeError: f.relativeError, energyShare: f.energyShare };
  });
  return {
    vocabSize: VOCAB.length,
    sentences: corpus.length,
    pairs: stats.pairs,
    factorPurity: neighbourPurity(factor.vectors),
    sgnsPurity: neighbourPurity(sgns.vectors),
    factorAnalogy: analogyAccuracy(factor.vectors).accuracy,
    factorAnalogyNoExclude: analogyAccuracy(factor.vectors, { excludeInputs: false }).accuracy,
    sgnsAnalogy: analogyAccuracy(sgns.vectors).accuracy,
    kingNeighbours: nearest(factor.vectors, 'king', { count: 5 }),
    coffeeLike: nearest(factor.vectors, 'dog', { count: 5 }),
    zebraFreq: stats.freq[INDEX.get('zebra')],
    dogFreq: stats.freq[INDEX.get('dog')],
    zebraNeighbours: nearest(factor.vectors, 'zebra', { count: 5 }).map(({ word }) => word),
    dims,
    pooling: poolingLab(factor.vectors),
    sgnsLoss: sgns.meanLoss,
    factor,
    sgns,
    stats,
  };
}

/** Margin between the best and runner-up analogy candidate. */
export function analogyMargin(ranked) {
  if (!ranked || ranked.length < 2) return null;
  return ranked[0].similarity - ranked[1].similarity;
}
