// Exact audit numbers for word2vec: SGNS optimum, noise exponent,
// subsampling, dynamic window, analogy/polysemy geometry, costs.
export function sgnsOptimum({ joint = 100, centre = 1000, context = 2000, pairs = 100000, k = 5 } = {}) {
  const pmi = Math.log((joint * pairs) / (centre * context));
  return { pmi, optimum: pmi - Math.log(k), k };
}
export function noiseShift(counts = { the: 1000, model: 100, tensor: 25, quokka: 1 }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const wTotal = Object.values(counts).reduce((a, c) => a + c ** 0.75, 0);
  return Object.entries(counts).map(([word, count]) => {
    const p = count / total; const pn = count ** 0.75 / wTotal;
    return { word, count, p, pn, shift: Math.log(p / pn) };
  });
}
export function subsampleKeep(f, t = 1e-5) {
  return Math.min(1, (Math.sqrt(f / t) + 1) * (t / f));
}
export function dynamicWindow(c = 5) {
  const weights = Array.from({ length: c }, (_, i) => (c - i) / c);
  return { weights, expectedPairs: c + 1 }; // 2*E[R], R uniform 1..c -> c+1
}
export function analogyAudit() {
  const emb = { king: [0.8, 0.9], queen: [0.85, 0.3], man: [0.2, 0.8], woman: [0.25, 0.2], princess: [0.65, 0.25] };
  const v = [emb.king[0] - emb.man[0] + emb.woman[0], emb.king[1] - emb.man[1] + emb.woman[1]];
  const cos = (a, b) => (a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b);
  return { v, queen: emb.queen, cosQueen: cos(v, emb.queen), cosPrincess: cos(v, emb.princess), cosKing: cos(v, emb.king) };
}
export function polysemy() {
  // Two orthogonal unit senses averaged into one vector.
  return { norm: Math.SQRT1_2, cosToEachSense: Math.SQRT1_2 };
}
export function costs({ vocab = 1e6, dim = 300, k = 5 } = {}) {
  return {
    fullSoftmaxScores: vocab,
    sgnsScores: k + 1,
    hierarchicalDepth: Math.ceil(Math.log2(vocab)),
    paramsBoth: 2 * vocab * dim,
    paramsInputOnly: vocab * dim,
  };
}
export function buildWord2vecAudit({ k = 5, window = 5, freqPercent = 1 } = {}) {
  return {
    sgns: sgnsOptimum({ k }),
    noise: noiseShift(),
    keep: subsampleKeep(freqPercent / 100),
    dyn: dynamicWindow(window),
    analogy: analogyAudit(),
    poly: polysemy(),
    cost: costs({ k }),
  };
}
