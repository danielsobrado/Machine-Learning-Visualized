// Byte-level BPE, computed exactly on a small weighted corpus.
//
// Conventions (stated on the page):
// - A token is a byte sequence, stored here as a latin-1 string whose char
//   codes are the bytes. Base vocabulary is all 256 bytes, so any valid
//   Unicode text round-trips; there is no <unk>.
// - Pretokenization splits text before BPE and merges never cross a
//   pretoken boundary: an optional single leading space attaches to a run
//   of letters, a digit chunk, or a punctuation run; other whitespace is
//   its own pretoken. Digit chunk size is configurable.
// - Training repeatedly merges the most frequent adjacent pair (weighted
//   by corpus counts; overlapping occurrences in "aaa" count twice, even
//   though one merge pass saves only one token). Ties break
//   lexicographically by byte pair, so training is deterministic. Other
//   implementations break ties by first sighting and get a different,
//   equally valid vocabulary with different IDs.
// - Encoding applies merges in learned rank order, lowest rank first,
//   repeatedly. It never recounts frequencies in the new text and it is
//   not greedy longest-match.

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: false });

export const BASE_VOCAB = 256;

export function textToBytes(text) {
  return [...encoder.encode(text)];
}

export function bytesToToken(bytes) {
  return String.fromCharCode(...bytes);
}

export function tokenToBytes(token) {
  return [...token].map((ch) => ch.charCodeAt(0));
}

export function decodeTokens(tokens) {
  return decoder.decode(new Uint8Array(tokens.flatMap(tokenToBytes)));
}

// Human-readable form: space shown as ␣, newline/tab escaped, partial
// UTF-8 sequences shown as \xNN so nothing is silently replaced.
export function displayToken(token) {
  const bytes = tokenToBytes(token);
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const rest = bytes.slice(i);
    const text = decoder.decode(new Uint8Array(rest));
    if (!text.includes('\uFFFD')) {
      out += text;
      break;
    }
    // Find the longest prefix that decodes cleanly.
    let ok = 0;
    for (let k = 1; k <= rest.length; k += 1) {
      if (!decoder.decode(new Uint8Array(rest.slice(0, k))).includes('\uFFFD')) ok = k;
    }
    if (ok > 0) {
      out += decoder.decode(new Uint8Array(rest.slice(0, ok)));
      i += ok;
    } else {
      out += `\\x${bytes[i].toString(16).padStart(2, '0')}`;
      i += 1;
    }
  }
  return out.replaceAll(' ', '␣').replaceAll('\n', '\\n').replaceAll('\t', '\\t');
}

export function pretokenize(text, digitChunk = 3) {
  const digits = digitChunk === Infinity ? '\\p{N}+' : `\\p{N}{1,${digitChunk}}`;
  const pattern = new RegExp(` ?\\p{L}+| ?${digits}| ?[^\\s\\p{L}\\p{N}]+|\\s+`, 'gu');
  return text.match(pattern) ?? [];
}

function initialTokens(text, digitChunk) {
  return pretokenize(text, digitChunk).map((piece) => textToBytes(piece).map((b) => String.fromCharCode(b)));
}

function mergePairInSequence(tokens, left, right) {
  const out = [];
  let saved = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] === left && tokens[i + 1] === right) {
      out.push(left + right);
      saved += 1;
      i += 1;
    } else {
      out.push(tokens[i]);
    }
  }
  return { tokens: out, saved };
}

function pairCounts(sequences) {
  // sequences: [{ tokens, weight }]
  const counts = new Map();
  for (const { tokens, weight } of sequences) {
    for (let i = 0; i + 1 < tokens.length; i += 1) {
      const key = `${tokens[i]}\u0000${tokens[i + 1]}`;
      counts.set(key, (counts.get(key) ?? 0) + weight);
    }
  }
  return counts;
}

function comparePairKeys(a, b) {
  const [al, ar] = a.split('\u0000');
  const [bl, br] = b.split('\u0000');
  if (al !== bl) return al < bl ? -1 : 1;
  if (ar !== br) return ar < br ? -1 : 1;
  return 0;
}

// corpus: [{ text, weight }]. Returns merges with training history.
export function trainBPE(corpus, maxMerges, { digitChunk = 3 } = {}) {
  const byPiece = new Map();
  for (const { text, weight = 1 } of corpus) {
    for (const piece of pretokenize(text, digitChunk)) {
      byPiece.set(piece, (byPiece.get(piece) ?? 0) + weight);
    }
  }
  let sequences = [...byPiece].map(([piece, weight]) => ({
    tokens: textToBytes(piece).map((b) => String.fromCharCode(b)),
    weight,
  }));
  const merges = [];
  const history = [];
  for (let rank = 0; rank < maxMerges; rank += 1) {
    const counts = pairCounts(sequences);
    if (counts.size === 0) break;
    let bestKey = null;
    let bestCount = -1;
    let tied = 0;
    for (const [key, count] of counts) {
      if (count > bestCount) {
        bestKey = key;
        bestCount = count;
        tied = 1;
      } else if (count === bestCount) {
        tied += 1;
        if (comparePairKeys(key, bestKey) < 0) bestKey = key;
      }
    }
    const [left, right] = bestKey.split('\u0000');
    let saved = 0;
    sequences = sequences.map(({ tokens, weight }) => {
      const merged = mergePairInSequence(tokens, left, right);
      saved += merged.saved * weight;
      return { tokens: merged.tokens, weight };
    });
    merges.push([left, right]);
    history.push({
      rank,
      left,
      right,
      token: left + right,
      pairCount: bestCount,
      tiedPairs: tied,
      tokensSaved: saved,
      corpusTokens: sequences.reduce((sum, s) => sum + s.tokens.length * s.weight, 0),
    });
  }
  return { merges, history, digitChunk };
}

// Encode one pretoken's byte tokens by repeatedly merging the lowest-rank
// adjacent pair present. Returns tokens plus the trace of applied ranks.
export function encodePretoken(tokens, rankOf) {
  let current = tokens.slice();
  const trace = [];
  for (;;) {
    let bestRank = Infinity;
    let bestIndex = -1;
    for (let i = 0; i + 1 < current.length; i += 1) {
      const rank = rankOf.get(`${current[i]}\u0000${current[i + 1]}`);
      if (rank !== undefined && rank < bestRank) {
        bestRank = rank;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) break;
    const left = current[bestIndex];
    const right = current[bestIndex + 1];
    current = mergePairInSequence(current, left, right).tokens;
    trace.push({ rank: bestRank, left, right, token: left + right });
  }
  return { tokens: current, trace };
}

export function makeRankOf(merges, mergeLimit = merges.length) {
  const rankOf = new Map();
  merges.slice(0, mergeLimit).forEach(([left, right], rank) => {
    rankOf.set(`${left}\u0000${right}`, rank);
  });
  return rankOf;
}

export function encode(text, merges, { digitChunk = 3, mergeLimit = merges.length } = {}) {
  const rankOf = makeRankOf(merges, mergeLimit);
  const pieces = pretokenize(text, digitChunk);
  const perPiece = pieces.map((piece) => {
    const bytes = textToBytes(piece).map((b) => String.fromCharCode(b));
    return { piece, ...encodePretoken(bytes, rankOf) };
  });
  return {
    pieces,
    perPiece,
    tokens: perPiece.flatMap((p) => p.tokens),
    trace: perPiece.flatMap((p) => p.trace),
  };
}

// Greedy longest-match over the same vocabulary: a different algorithm
// that sometimes disagrees with rank-order BPE encoding.
export function greedyLongestEncode(text, merges, { digitChunk = 3, mergeLimit = merges.length } = {}) {
  const vocab = new Set(
    Array.from({ length: BASE_VOCAB }, (_, i) => String.fromCharCode(i))
      .concat(merges.slice(0, mergeLimit).map(([l, r]) => l + r)),
  );
  const tokens = [];
  for (const piece of pretokenize(text, digitChunk)) {
    let rest = bytesToToken(textToBytes(piece));
    while (rest.length > 0) {
      let best = rest[0];
      for (const candidate of vocab) {
        if (candidate.length > best.length && rest.startsWith(candidate)) best = candidate;
      }
      tokens.push(best);
      rest = rest.slice(best.length);
    }
  }
  return tokens;
}

// Token IDs: bytes are 0-255, merge rank r creates id 256 + r. Reserved
// special tokens would sit above that and are never produced by encoding
// ordinary text, even text that spells their name.
export function tokenId(token, merges) {
  if (token.length === 1) return token.charCodeAt(0);
  const rank = merges.findIndex(([l, r]) => l + r === token);
  return rank < 0 ? null : BASE_VOCAB + rank;
}

export function fertility(text, tokenCount) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return {
    words,
    tokensPerWord: words ? tokenCount / words : null,
    bytesPerToken: tokenCount ? textToBytes(text).length / tokenCount : null,
  };
}

// Weighted training corpus: mostly English, some Spanish/German/code/numbers.
export const TRAIN_CORPUS = [
  { text: 'the quick brown fox jumps over the lazy dog', weight: 30 },
  { text: 'the model learns from the data and the data teaches the model', weight: 28 },
  { text: 'tokenization turns text into tokens and tokens into numbers', weight: 26 },
  { text: 'a token is not a word and a word is not always a token', weight: 24 },
  { text: 'the training data contains the common words of the language', weight: 22 },
  { text: 'learning the merges from the corpus makes common pieces cheap', weight: 20 },
  { text: 'the cat sat on the mat and the dog sat on the log', weight: 18 },
  { text: 'she sells sea shells by the sea shore', weight: 16 },
  { text: 'lower lower lowest slow slower slowest', weight: 14 },
  { text: 'the number of tokens depends on the vocabulary size', weight: 18 },
  { text: 'common subwords are merged first and rare words stay split', weight: 16 },
  { text: 'the embedding table grows with the vocabulary', weight: 14 },
  { text: ' el modelo aprende de los datos y los datos enseñan al modelo', weight: 6 },
  { text: ' la tokenización convierte el texto en tokens', weight: 5 },
  { text: ' das Modell lernt aus den Daten und die Daten lehren das Modell', weight: 5 },
  { text: ' die Tokenisierung verwandelt Text in Tokens', weight: 4 },
  { text: 'def tokenize(text): return text.split()', weight: 10 },
  { text: 'for token in tokens: print(token)', weight: 10 },
  { text: 'import numpy as np  x = np.array([1, 2, 3])', weight: 8 },
  { text: 'the year 2024 and the year 2025 and 1234567 tokens', weight: 10 },
  { text: 'in 1999 there were 42 models and 1000 tokens', weight: 8 },
  { text: '2024 2025 2026 2023 123 456 789 100 200 42 42 42', weight: 12 },
  { text: '0123456789 0123456789 2024 2024 2025 2025', weight: 8 },
  { text: 'hello world hello tokenizer hello', weight: 12 },
];

export const HELDOUT = [
  { id: 'english', label: 'English (held out)', text: 'the tokenizer merges the common pieces of the language first' },
  { id: 'spanish', label: 'Spanish', text: 'el tokenizador fusiona primero las piezas comunes del idioma' },
  { id: 'german', label: 'German', text: 'der Tokenizer verschmilzt zuerst die häufigsten Teile der Sprache' },
  { id: 'finnish', label: 'Finnish (unseen language)', text: 'tokenisoija yhdistää ensin kielen yleisimmät palat' },
  { id: 'code', label: 'Code', text: 'def encode(text): return [vocab[t] for t in tokenize(text)]' },
  { id: 'numbers', label: 'Numbers', text: 'in 2026 there were 1234567 tokens and 42 models' },
  { id: 'emoji', label: 'Emoji and rare script', text: 'hello 🌍 tokenization 𐍈𐍈' },
];

export function compareSchemes(text, merges, { digitChunk = 3, mergeLimit = merges.length } = {}) {
  const encoded = encode(text, merges, { digitChunk, mergeLimit });
  const wordVocab = new Set();
  for (const { text: line } of TRAIN_CORPUS) {
    for (const word of line.trim().split(/\s+/)) wordVocab.add(word);
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  const unknownWords = words.filter((w) => !wordVocab.has(w)).length;
  return {
    bytes: textToBytes(text).length,
    codePoints: [...text].length,
    words: words.length,
    unknownWords,
    bpeTokens: encoded.tokens.length,
    tokens: encoded.tokens,
    fertility: fertility(text, encoded.tokens.length),
  };
}

export function vocabSweep(sizes, { digitChunk = 3, hidden = 4096 } = {}) {
  const maxMerges = Math.max(...sizes) - BASE_VOCAB;
  const { merges, history } = trainBPE(TRAIN_CORPUS, maxMerges, { digitChunk });
  const heldoutText = HELDOUT.map((h) => h.text).join(' ');
  let previous = null;
  return sizes.map((vocab) => {
    const mergeLimit = Math.min(vocab - BASE_VOCAB, merges.length);
    const tokens = encode(heldoutText, merges, { digitChunk, mergeLimit }).tokens.length;
    const usedTokens = new Set(encode(heldoutText, merges, { digitChunk, mergeLimit }).tokens);
    const learned = merges.slice(0, mergeLimit).map(([l, r]) => l + r);
    const dead = learned.filter((t) => !usedTokens.has(t)).length;
    const row = {
      vocab,
      merges: mergeLimit,
      heldoutTokens: tokens,
      bytesPerToken: textToBytes(heldoutText).length / tokens,
      embeddingParams: vocab * hidden,
      deadShare: mergeLimit ? dead / mergeLimit : 0,
      lastMergeCount: mergeLimit ? history[mergeLimit - 1].pairCount : null,
      savedPerThousandParams: previous
        ? ((previous.heldoutTokens - tokens) / ((vocab - previous.vocab) * hidden)) * 1000
        : null,
    };
    previous = row;
    return row;
  });
}

// Frames for the showpiece: train merges on the reader's own text (each
// occurrence weight 1) and show the pretoken token lists after each merge.
export function planMerges(text, maxMerges) {
  const pieces = pretokenize(text, 3);
  let words = pieces.map((piece) => textToBytes(piece).map((b) => String.fromCharCode(b)));
  const frames = [{ words, pair: null, count: 0 }];
  const { merges, history } = trainBPE([{ text, weight: 1 }], maxMerges, { digitChunk: 3 });
  merges.forEach(([left, right], rank) => {
    if (history[rank].pairCount < 2) return;
    words = words.map((word) => mergePairInSequence(word, left, right).tokens);
    frames.push({ words, pair: [left, right], count: history[rank].pairCount });
  });
  return frames;
}
