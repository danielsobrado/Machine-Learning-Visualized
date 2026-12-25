// BERT, computed exactly where the lesson makes a claim.
//
// Sources/conventions (Devlin et al., arXiv:1810.04805, and the released
// bert-base-uncased / bert-large-uncased configs):
// - Base: L=12, H=768, A=12. Large: L=24, H=1024, A=16. Feed-forward
//   width 4H, learned positions for 512 places, 2 segment embeddings,
//   WordPiece vocabulary 30,522 (uncased; cased is 28,996).
// - Parameter counts include every bias and layer-norm gain/bias.
//   "Encoder + pooler" is the part fine-tuning keeps; the pretraining
//   total adds the MLM transform + tied-vocab bias and the NSP head.
//   That convention lands at 110.1M / 336.2M, which is what the paper's
//   rounded 110M / 340M headlines refer to.
// - MLM selects 15% of WordPiece tokens; of those, 80% become [MASK],
//   10% a random token, 10% stay unchanged. Loss is computed at every
//   selected position, including unchanged ones.
// - NSP pairs are 50% actual next sentence, 50% random sentence.
// - Pretraining: 1M steps, batch 256 sequences; first 90% of steps at
//   length 128, last 10% at length 512. Compute uses the 6*N*T rule
//   on padded tokens and is labelled an estimate on the page.
// - Toys (attention influence, NSP shortcut, joint-mask independence)
//   are seeded/planted and labelled as stand-ins; the identities they
//   show (future mass, shortcut accuracy, product-of-marginals error)
//   are exact properties of the toy, not measurements of BERT.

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

export const CONFIGS = [
  { id: 'base', label: 'BERT-base', layers: 12, hidden: 768, heads: 12, reported: 110e6 },
  { id: 'large', label: 'BERT-large', layers: 24, hidden: 1024, heads: 16, reported: 340e6 },
];
export const VOCAB_UNCASED = 30522;
export const VOCAB_CASED = 28996;
export const MAX_POSITIONS = 512;

export function parameterCount(config, { vocab = VOCAB_UNCASED } = {}) {
  const { layers: L, hidden: H } = config;
  const embeddings = vocab * H + MAX_POSITIONS * H + 2 * H + 2 * H; // token+pos+segment+LN
  // Per layer: Q,K,V,out (4H^2+4H), FF  H->4H->H (8H^2+5H), 2 LN (4H).
  const perLayer = 12 * H * H + 13 * H;
  const pooler = H * H + H;
  const encoderPooler = embeddings + L * perLayer + pooler;
  // MLM head: transform dense H->H + LN, decoder tied to embeddings, + vocab bias.
  const mlmHead = (H * H + H + 2 * H) + vocab;
  const nspHead = 2 * H + 2;
  return {
    embeddings,
    perLayer,
    layersTotal: L * perLayer,
    pooler,
    encoderPooler,
    mlmHead,
    nspHead,
    pretrainingTotal: encoderPooler + mlmHead + nspHead,
    embeddingShare: embeddings / encoderPooler,
    headDim: H / config.heads,
  };
}

/* MLM accounting: selection, visible corruption and loss are three
 * different sets. At the paper's rates, 12% of all tokens literally
 * show [MASK], 1.5% show a random token, 1.5% look untouched — and
 * all 15% carry loss. Fine-tuning inputs contain 0% [MASK]. */
export function mlmAccounting(n, { rate = 0.15, maskShare = 0.8, randomShare = 0.1 } = {}) {
  const selected = n * rate;
  return {
    n,
    selected,
    literalMask: selected * maskShare,
    random: selected * randomShare,
    unchanged: selected * (1 - maskShare - randomShare),
    lossTargets: selected,
    visibleUntouched: n - selected * (maskShare + randomShare),
    maskShareOfAll: rate * maskShare,
  };
}

const SENTENCE = ['the', 'cat', 'sat', 'on', 'the', 'warm', 'mat', 'and', 'watched', 'the', 'rain', 'fall', 'softly', 'outside', 'the', 'window', 'all', 'morning', 'long', 'today'];

/* Seeded corruption of one sentence. Selection is Bernoulli(rate) per
 * token (the original implementation's approach per sequence), then
 * each selected token rolls 80/10/10. */
export function corruptSentence({ rate = 0.15, seed = 5, tokens = SENTENCE } = {}) {
  const random = createRandom(seed);
  const cells = tokens.map((token, index) => {
    const selected = random() < rate;
    if (!selected) return { index, token, shown: token, kind: 'visible' };
    const roll = random();
    if (roll < 0.8) return { index, token, shown: '[MASK]', kind: 'mask' };
    if (roll < 0.9) {
      const replacement = tokens[Math.floor(random() * tokens.length)];
      return { index, token, shown: replacement, kind: 'random' };
    }
    return { index, token, shown: token, kind: 'unchanged' };
  });
  return {
    cells,
    selected: cells.filter((c) => c.kind !== 'visible').length,
    literalMask: cells.filter((c) => c.kind === 'mask').length,
  };
}

/* Showpiece plan: several seeded sentences, exact expected counts
 * beside the drawn ones. */
export function planMaskReveal({ rate = 0.15, seed = 5, rows = 6 } = {}) {
  const sentences = Array.from({ length: rows }, (_, r) => corruptSentence({ rate, seed: seed + r * 101 }));
  const total = rows * SENTENCE.length;
  const expected = mlmAccounting(total, { rate });
  return {
    sentences,
    tokensPerRow: SENTENCE.length,
    total,
    drawnSelected: sentences.reduce((s, x) => s + x.selected, 0),
    drawnMask: sentences.reduce((s, x) => s + x.literalMask, 0),
    expected,
    futureMass: attentionInfluence({ causal: false }).futureMass,
    causalFutureMass: attentionInfluence({ causal: true }).futureMass,
  };
}

/* WordPiece greedy longest-match-first, exactly as specified: try the
 * longest remaining substring (with ## prefix after the first piece);
 * if any position has no match, the whole word becomes [UNK]. The
 * vocabulary here is a small explicit stand-in, labelled on the page;
 * the algorithm and the all-or-nothing failure are the real ones. */
export const TOY_VOCAB = new Set([
  'un', '##aff', '##able', 'play', '##ing', '##ed', 'token', '##ization', '##s',
  'the', 'cat', 'sat', 'em', '##bed', '##ding', '##dings', 'work', '##er',
]);
export function wordPiece(word, vocab = TOY_VOCAB) {
  const w = word.toLowerCase();
  if (w.length > 200) return ['[UNK]'];
  const pieces = [];
  let start = 0;
  while (start < w.length) {
    let end = w.length;
    let found = null;
    while (start < end) {
      const candidate = (start > 0 ? '##' : '') + w.slice(start, end);
      if (vocab.has(candidate)) { found = candidate; break; }
      end -= 1;
    }
    if (!found) return ['[UNK]'];
    pieces.push(found);
    start = end;
  }
  return pieces;
}

/* NSP shortcut toy (planted, labelled): if actual-next pairs share a
 * topic with probability a and random pairs with probability b, a
 * classifier that only checks topic overlap — never order or
 * coherence — scores (a + 1 - b)/2 on balanced pairs. Sampling the
 * negative from the same document (sentence-order prediction) makes
 * topic uninformative: a = b, accuracy 1/2. */
export function nspShortcut({ sameTopicNext = 0.9, sameTopicRandom = 0.1 } = {}) {
  return {
    topicOnlyAccuracy: (sameTopicNext + (1 - sameTopicRandom)) / 2,
    sameDocumentAccuracy: (sameTopicNext + (1 - sameTopicNext)) / 2,
  };
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

/* One seeded attention layer. Bidirectional rows put mass on future
 * tokens; a causal mask makes future mass exactly zero. Segment and
 * position embeddings enter additively before any of this. */
export function attentionInfluence({ causal = false, n = 12, dim = 16, seed = 7 } = {}) {
  const random = createRandom(seed);
  const vectors = Array.from({ length: n }, () => Array.from({ length: dim }, () => random() * 2 - 1));
  const weights = vectors.map((q, i) => {
    const logits = vectors.map((k, j) => (causal && j > i ? -Infinity : dot(q, k) / Math.sqrt(dim)));
    const max = Math.max(...logits.filter(Number.isFinite));
    const exps = logits.map((x) => (Number.isFinite(x) ? Math.exp(x - max) : 0));
    const total = exps.reduce((a, b) => a + b, 0);
    return exps.map((x) => x / total);
  });
  const futureMass = weights
    .map((row, i) => row.slice(i + 1).reduce((a, b) => a + b, 0))
    .reduce((a, b) => a + b, 0) / n;
  return { weights, futureMass };
}

/* Joint-mask independence toy (planted): two masked slots must agree
 * (both "New York" style pairs). True joint puts mass only on agreeing
 * pairs; MLM predicts each slot from its marginal, so the product
 * distribution assigns mass to impossible mixed pairs. */
export function jointMaskToy({ agreeProb = 0.9 } = {}) {
  // True joint over (A,A),(B,B),(A,B),(B,A); marginals are 50/50 each.
  const joint = { AA: agreeProb / 2, BB: agreeProb / 2, AB: (1 - agreeProb) / 2, BA: (1 - agreeProb) / 2 };
  const product = { AA: 0.25, BB: 0.25, AB: 0.25, BA: 0.25 };
  const tv = 0.5 * Object.keys(joint).reduce((s, k) => s + Math.abs(joint[k] - product[k]), 0);
  return { joint, product, impossibleMass: product.AB + product.BA, trueImpossibleMass: joint.AB + joint.BA, tv };
}

/* Pretraining schedule and compute estimate. */
export function pretrainingCompute(config) {
  const steps = 1_000_000;
  const batch = 256;
  const shortSteps = 0.9 * steps;
  const longSteps = 0.1 * steps;
  const paddedTokens = batch * (shortSteps * 128 + longSteps * 512);
  const params = parameterCount(config).pretrainingTotal;
  const flops = 6 * params * paddedTokens;
  // Attention-core share of per-token MACs at each sequence length:
  // core = 2*n*H per layer vs projections+FF = 12H^2.
  const coreShare = (n) => (2 * n * config.hidden) / (12 * config.hidden ** 2 + 2 * n * config.hidden);
  return {
    steps, batch, paddedTokens, flops,
    avgSeqLen: paddedTokens / (steps * batch),
    lossTargets: paddedTokens * 0.15,
    coreShare128: coreShare(128),
    coreShare512: coreShare(512),
  };
}

/* Fine-tuning heads: new parameters only; the encoder is shared. */
export function headParams(config, { classes = 3 } = {}) {
  const H = config.hidden;
  return {
    classification: H * classes + classes, // on pooled [CLS]
    tokenClassification: H * classes + classes, // per token, same matrix
    qaSpan: 2 * H + 2, // start and end vectors
    multipleChoice: H + 1, // one score per choice encoding
    encoderPooler: parameterCount(config).encoderPooler,
  };
}
