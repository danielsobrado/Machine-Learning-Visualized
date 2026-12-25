// Tokenization granularity, computed exactly on one small weighted corpus.
//
// Conventions (stated on the page):
// - Every scheme is trained on the same corpus (the BPE sibling's
//   TRAIN_CORPUS: mostly English, some Spanish/German/code/numbers) and
//   graded on the same held-out lines (HELDOUT), so counts compare
//   schemes, not data. The corpus is a disclosed toy; the shapes of the
//   trade-offs are the lesson, not the absolute fertilities.
// - Word: whitespace words seen in training; anything else is [UNK], and
//   distinct unknown words collapse to the same id (information destroyed).
// - Character: Unicode code points. Byte: UTF-8 bytes, vocabulary 256.
// - BPE: the sibling lesson's byte-level BPE, merges applied by rank.
// - WordPiece-style: greedy longest match over a substring vocabulary
//   (initial forms plus ## continuations) with BERT's rule that one
//   unmatched position discards the whole word to [UNK]. The vocabulary
//   is frequency-thresholded substrings, a stand-in for BERT's
//   likelihood-trained vocabulary; the encoding rule is the real one.
// - Unigram: a unigram language model over pieces, trained by EM
//   (forward-backward) on corpus pretokens, decoded by Viterbi.
// - Fertility is tokens per whitespace word: a property of the
//   (tokenizer, text) pair, never of a language alone.

import {
  HELDOUT, TRAIN_CORPUS, decodeTokens, displayToken, encode, fertility,
  pretokenize, textToBytes, trainBPE,
} from '../tokenizer-bpe/bpeModel.js';

export { HELDOUT, TRAIN_CORPUS, displayToken };

const MAX_MERGES = 320;
let cachedMerges = null;
export function bpeMerges() {
  if (!cachedMerges) cachedMerges = trainBPE(TRAIN_CORPUS, MAX_MERGES).merges;
  return cachedMerges;
}

export function wordsOf(text) {
  return text.trim().split(/\s+/).filter(Boolean);
}

let cachedWordVocab = null;
export function wordVocabulary() {
  if (!cachedWordVocab) {
    cachedWordVocab = new Set();
    for (const { text } of TRAIN_CORPUS) for (const w of wordsOf(text)) cachedWordVocab.add(w);
  }
  return cachedWordVocab;
}

export function encodeWord(text) {
  const vocab = wordVocabulary();
  const words = wordsOf(text);
  const tokens = words.map((w) => (vocab.has(w) ? w : '[UNK]'));
  const unknown = words.filter((w) => !vocab.has(w));
  return {
    tokens, count: tokens.length, unknownCount: unknown.length,
    unknownDistinct: new Set(unknown).size,
    unknownShare: words.length ? unknown.length / words.length : 0,
  };
}

export function encodeChar(text) {
  const tokens = [...text];
  return { tokens, count: tokens.length };
}

export function encodeByte(text) {
  const bytes = textToBytes(text);
  return { tokens: bytes.map((b) => String.fromCharCode(b)), count: bytes.length, bytes };
}

export function encodeBPE(text, merges = 192) {
  const { tokens } = encode(text, bpeMerges(), { mergeLimit: merges });
  return { tokens, display: tokens.map(displayToken), count: tokens.length };
}

// --- WordPiece-style -----------------------------------------------------
let cachedWordPiece = null;
export function wordPieceVocabulary(threshold = 8) {
  if (cachedWordPiece && cachedWordPiece.threshold === threshold) return cachedWordPiece.vocab;
  const counts = new Map();
  for (const { text, weight = 1 } of TRAIN_CORPUS) {
    for (const word of wordsOf(text)) {
      const chars = [...word];
      for (let i = 0; i < chars.length; i += 1) {
        for (let len = 1; len <= Math.min(6, chars.length - i); len += 1) {
          const piece = (i === 0 ? '' : '##') + chars.slice(i, i + len).join('');
          counts.set(piece, (counts.get(piece) ?? 0) + weight);
        }
      }
    }
  }
  const vocab = new Set(['[UNK]']);
  for (const [piece, count] of counts) {
    if (count >= threshold || [...piece.replace('##', '')].length === 1) vocab.add(piece);
  }
  cachedWordPiece = { threshold, vocab };
  return vocab;
}

export function encodeWordPiece(text, threshold = 8) {
  const vocab = wordPieceVocabulary(threshold);
  const tokens = [];
  let unknownWords = 0;
  for (const word of wordsOf(text)) {
    const chars = [...word];
    const pieces = [];
    let pos = 0;
    let failed = false;
    while (pos < chars.length) {
      let match = null;
      for (let len = Math.min(6, chars.length - pos); len >= 1; len -= 1) {
        const candidate = (pos === 0 ? '' : '##') + chars.slice(pos, pos + len).join('');
        if (vocab.has(candidate)) { match = candidate; break; }
      }
      if (!match) { failed = true; break; }
      pieces.push(match);
      pos += [...match.replace('##', '')].length;
    }
    if (failed) { unknownWords += 1; tokens.push('[UNK]'); } else tokens.push(...pieces);
  }
  return { tokens, count: tokens.length, unknownWords, vocabSize: vocab.size };
}

// --- Unigram -------------------------------------------------------------
const UNK_LOG_PENALTY = -12;
let cachedUnigram = null;

function unigramPretokens() {
  const counts = new Map();
  for (const { text, weight = 1 } of TRAIN_CORPUS) {
    for (const piece of pretokenize(text)) {
      const marked = piece.replace(/^ /, '▁');
      counts.set(marked, (counts.get(marked) ?? 0) + weight);
    }
  }
  return [...counts.entries()].map(([text, weight]) => ({ text, chars: [...text], weight }));
}

const logAdd = (a, b) => {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  const max = Math.max(a, b);
  return max + Math.log1p(Math.exp(-Math.abs(a - b)));
};

export function trainUnigram({ maxPiece = 6, minCount = 6, iterations = 40 } = {}) {
  if (cachedUnigram) return cachedUnigram;
  const pretokens = unigramPretokens();
  const counts = new Map();
  for (const { chars, weight } of pretokens) {
    for (let i = 0; i < chars.length; i += 1) {
      for (let len = 1; len <= Math.min(maxPiece, chars.length - i); len += 1) {
        const piece = chars.slice(i, i + len).join('');
        counts.set(piece, (counts.get(piece) ?? 0) + weight);
      }
    }
  }
  const pieces = [...counts.entries()]
    .filter(([piece, count]) => count >= minCount || [...piece].length === 1)
    .map(([piece]) => piece);
  const index = new Map(pieces.map((p, i) => [p, i]));
  const candidates = pretokens.map(({ chars }) => chars.map((_, i) => {
    const list = [];
    for (let len = 1; len <= Math.min(maxPiece, chars.length - i); len += 1) {
      const piece = chars.slice(i, i + len).join('');
      if (index.has(piece)) list.push([index.get(piece), len]);
    }
    return list;
  }));
  const normalise = (lp) => {
    const max = Math.max(...lp);
    const sum = lp.reduce((s, v) => s + Math.exp(v - max), 0);
    return lp.map((v) => v - max - Math.log(sum));
  };
  let logProb = normalise(pieces.map((p) => Math.log(counts.get(p))));
  const history = [];
  for (let iter = 0; iter < iterations; iter += 1) {
    const expected = new Array(pieces.length).fill(0);
    let logLik = 0;
    pretokens.forEach(({ chars, weight }, t) => {
      const n = chars.length;
      const alpha = new Array(n + 1).fill(-Infinity);
      alpha[0] = 0;
      for (let i = 0; i < n; i += 1) {
        if (alpha[i] === -Infinity) continue;
        for (const [pi, len] of candidates[t][i]) {
          alpha[i + len] = logAdd(alpha[i + len], alpha[i] + logProb[pi]);
        }
      }
      const beta = new Array(n + 1).fill(-Infinity);
      beta[n] = 0;
      for (let i = n - 1; i >= 0; i -= 1) {
        for (const [pi, len] of candidates[t][i]) {
          if (beta[i + len] === -Infinity) continue;
          beta[i] = logAdd(beta[i], logProb[pi] + beta[i + len]);
        }
      }
      logLik += weight * alpha[n];
      for (let i = 0; i < n; i += 1) {
        for (const [pi, len] of candidates[t][i]) {
          expected[pi] += weight * Math.exp(alpha[i] + logProb[pi] + beta[i + len] - alpha[n]);
        }
      }
    });
    history.push(logLik);
    logProb = normalise(expected.map((c) => Math.log(Math.max(c, 1e-9))));
  }
  cachedUnigram = {
    pieces, index, logProb, history, vocabSize: pieces.length,
    finalLogLik: history[history.length - 1],
  };
  return cachedUnigram;
}

export function encodeUnigram(text) {
  const model = trainUnigram();
  const tokens = [];
  let unknowns = 0;
  for (const raw of pretokenize(text)) {
    const chars = [...raw.replace(/^ /, '▁')];
    const n = chars.length;
    const best = new Array(n + 1).fill(-Infinity);
    const back = new Array(n + 1).fill(null);
    best[0] = 0;
    for (let i = 0; i < n; i += 1) {
      if (best[i] === -Infinity) continue;
      for (let len = 1; len <= Math.min(6, n - i); len += 1) {
        const piece = chars.slice(i, i + len).join('');
        const pi = model.index.get(piece);
        if (pi === undefined) continue;
        const v = best[i] + model.logProb[pi];
        if (v > best[i + len]) { best[i + len] = v; back[i + len] = [i, piece]; }
      }
      const v = best[i] + UNK_LOG_PENALTY;
      if (v > best[i + 1]) { best[i + 1] = v; back[i + 1] = [i, null]; }
    }
    const pieces = [];
    for (let pos = n; pos > 0;) {
      const [prev, piece] = back[pos];
      if (piece === null) { pieces.unshift('[UNK]'); unknowns += 1; } else pieces.unshift(piece);
      pos = prev;
    }
    tokens.push(...pieces);
  }
  return { tokens, count: tokens.length, unknowns, vocabSize: model.vocabSize };
}

// --- Comparison ----------------------------------------------------------
export function schemeComparison(text, { merges = 192 } = {}) {
  const word = encodeWord(text);
  const bpe = encodeBPE(text, merges);
  const wordPiece = encodeWordPiece(text);
  const unigram = encodeUnigram(text);
  const row = (id, label, vocabSize, enc, extra = {}) => ({
    id, label, vocabSize, count: enc.count, tokens: enc.tokens,
    fertility: fertility(text, enc.count).tokensPerWord,
    bytesPerToken: fertility(text, enc.count).bytesPerToken,
    ...extra,
  });
  return [
    row('word', 'Word', wordVocabulary().size, word,
      { unknownShare: word.unknownShare, unknownDistinct: word.unknownDistinct }),
    row('char', 'Character', new Set(TRAIN_CORPUS.flatMap(({ text: t }) => [...t])).size, encodeChar(text)),
    row('byte', 'Byte', 256, encodeByte(text)),
    row('bpe', 'BPE (byte-level)', 256 + merges, bpe, { display: bpe.display }),
    row('wordpiece', 'WordPiece-style', wordPiece.vocabSize, wordPiece,
      { unknownWords: wordPiece.unknownWords }),
    row('unigram', 'Unigram', unigram.vocabSize, unigram, { unknowns: unigram.unknowns }),
  ];
}

export function fertilityTable({ merges = 192 } = {}) {
  return HELDOUT.map((line) => {
    const bpe = encodeBPE(line.text, merges);
    const word = encodeWord(line.text);
    return {
      ...line,
      words: wordsOf(line.text).length,
      bytes: textToBytes(line.text).length,
      bpeTokens: bpe.count,
      fertility: fertility(line.text, bpe.count).tokensPerWord,
      wordUnknownShare: word.unknownShare,
      display: bpe.display,
    };
  });
}

export function granularitySweep({ sizes = [0, 32, 64, 128, 192, 256, 320], dim = 4096 } = {}) {
  const heldoutText = HELDOUT.map((h) => h.text).join(' ');
  return sizes.map((merges) => {
    const count = encodeBPE(heldoutText, merges).count;
    return {
      merges, vocab: 256 + merges, heldoutTokens: count,
      bytesPerToken: textToBytes(heldoutText).length / count,
      embeddingParams: (256 + merges) * dim,
    };
  });
}

// --- Reversibility -------------------------------------------------------
export function roundTrips() {
  const samples = [
    'Hello world!', 'café', 'cafe\u0301', 'hello 🌍 tokenization 𐍈𐍈',
    '  double  spaces\tand\ttabs\n', 'SolidGoldMagikarp',
  ];
  return samples.map((text) => {
    const bpe = encode(text, bpeMerges(), { mergeLimit: MAX_MERGES }).tokens;
    const decoded = decodeTokens(bpe);
    const normalised = text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
    return {
      text, bpeTokens: bpe.length, decoded, exact: decoded === text,
      normalised, normalisationLossy: normalised !== text,
    };
  });
}

// --- Boundary and glitch -------------------------------------------------
export function boundaryCases({ merges = 192 } = {}) {
  const cases = [
    ['hello world', 'no leading space'],
    [' hello world', 'leading space'],
    ['hello  world', 'double space'],
    ['hello world ', 'trailing space'],
    ['Hello World', 'capitalised'],
    ['HELLO WORLD', 'all caps'],
    ['hello-world', 'hyphenated'],
    ['1234567', 'seven digits'],
    ['1 2 3 4 5 6 7', 'digits spaced'],
  ];
  return cases.map(([text, label]) => {
    const enc = encodeBPE(text, merges);
    return { text, label, count: enc.count, display: enc.display };
  });
}

// Vocabulary tokens a fine-tuning corpus never uses keep whatever their
// embedding initialisation gave them: the glitch-token mechanism.
export function glitchShare({ merges = 320 } = {}) {
  const vocab = new Set();
  for (let b = 0; b < 256; b += 1) vocab.add(String.fromCharCode(b));
  for (const [l, r] of bpeMerges().slice(0, merges)) vocab.add(l + r);
  const seen = (texts) => {
    const set = new Set();
    for (const text of texts) {
      for (const t of encode(text, bpeMerges(), { mergeLimit: merges }).tokens) set.add(t);
    }
    return set;
  };
  const seenInTrain = seen(TRAIN_CORPUS.map(({ text }) => text));
  const seenHeldout = seen(HELDOUT.map(({ text }) => text));
  const neverInHeldout = [...vocab].filter((t) => !seenHeldout.has(t));
  return {
    vocabSize: vocab.size,
    seenInTrain: seenInTrain.size,
    seenHeldout: seenHeldout.size,
    neverInHeldout: neverInHeldout.length,
    neverShare: neverInHeldout.length / vocab.size,
  };
}

// --- Cost ----------------------------------------------------------------
export function contextCost({ merges = 192, layers = 32, kvHeads = 8, headDim = 128 } = {}) {
  const table = fertilityTable({ merges });
  const english = table.find((r) => r.id === 'english');
  return table.map((row) => {
    const tokens = Math.round(row.fertility * 10000);
    return {
      id: row.id, label: row.label, fertility: row.fertility,
      tokensPer10kWords: tokens,
      attentionPairs: tokens * tokens,
      kvBytes: tokens * layers * kvHeads * headDim * 2 * 2,
      costRatioVsEnglish: row.fertility / english.fertility,
    };
  });
}

// --- Showpiece plan ------------------------------------------------------
export function planFertility({ merges = 192 } = {}) {
  const rows = fertilityTable({ merges }).map((row) => ({
    id: row.id, label: row.label, fertility: row.fertility,
    tokens: row.display.map((display) => ({
      display,
      bytes: Math.max(1, textToBytes(display.replaceAll('␣', ' ')).length),
    })),
    count: row.bpeTokens, words: row.words,
  }));
  const english = rows.find((r) => r.id === 'english');
  const finnish = rows.find((r) => r.id === 'finnish');
  return {
    rows, merges,
    englishFertility: english.fertility,
    finnishFertility: finnish.fertility,
    ratio: finnish.fertility / english.fertility,
  };
}

export function planTokenization({ merges = 192, text = HELDOUT[0].text } = {}) {
  const unigram = trainUnigram();
  return {
    schemes: schemeComparison(text, { merges }),
    fertility: fertilityTable({ merges }),
    sweep: granularitySweep(),
    roundTrips: roundTrips(),
    boundary: boundaryCases({ merges }),
    glitch: glitchShare(),
    cost: contextCost({ merges }),
    unigram: { vocabSize: unigram.vocabSize, history: unigram.history },
  };
}
