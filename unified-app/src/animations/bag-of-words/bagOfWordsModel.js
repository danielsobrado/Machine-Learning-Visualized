export const ORDER_COLLISION_SENTENCES = {
  first: 'dog bites man',
  second: 'man bites dog',
};

function validateNgramSize(ngramSize) {
  if (!Number.isInteger(ngramSize) || ngramSize < 1) {
    throw new RangeError('ngramSize must be a positive integer.');
  }
}

export function tokenizeText(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string.');
  }

  return text
    .toLowerCase()
    .match(/[\p{L}\p{N}']+/gu) || [];
}

export function toNgrams(tokens, ngramSize = 1) {
  if (!Array.isArray(tokens) || tokens.some((token) => typeof token !== 'string')) {
    throw new TypeError('tokens must be an array of strings.');
  }
  validateNgramSize(ngramSize);

  if (tokens.length < ngramSize) return [];

  return Array.from(
    { length: tokens.length - ngramSize + 1 },
    (_, index) => tokens.slice(index, index + ngramSize).join(' '),
  );
}

export function buildVocabulary(documents, ngramSize = 1) {
  if (!Array.isArray(documents) || documents.some((document) => typeof document !== 'string')) {
    throw new TypeError('documents must be an array of strings.');
  }
  validateNgramSize(ngramSize);

  return [...new Set(documents.flatMap((document) => (
    toNgrams(tokenizeText(document), ngramSize)
  )))].sort();
}

export function countVector(text, vocabulary, ngramSize = 1) {
  if (!Array.isArray(vocabulary) || vocabulary.some((term) => typeof term !== 'string')) {
    throw new TypeError('vocabulary must be an array of strings.');
  }
  validateNgramSize(ngramSize);

  const counts = new Map();
  for (const term of toNgrams(tokenizeText(text), ngramSize)) {
    counts.set(term, (counts.get(term) || 0) + 1);
  }

  return vocabulary.map((term) => counts.get(term) || 0);
}

export function vectorsEqual(first, second) {
  if (!Array.isArray(first) || !Array.isArray(second)) {
    throw new TypeError('vectors must be arrays.');
  }
  return first.length === second.length && first.every((value, index) => value === second[index]);
}

export function orderCollisionExperiment(
  firstSentence = ORDER_COLLISION_SENTENCES.first,
  secondSentence = ORDER_COLLISION_SENTENCES.second,
) {
  const documents = [firstSentence, secondSentence];
  const unigramVocabulary = buildVocabulary(documents, 1);
  const bigramVocabulary = buildVocabulary(documents, 2);
  const firstUnigram = countVector(firstSentence, unigramVocabulary, 1);
  const secondUnigram = countVector(secondSentence, unigramVocabulary, 1);
  const firstBigram = countVector(firstSentence, bigramVocabulary, 2);
  const secondBigram = countVector(secondSentence, bigramVocabulary, 2);

  return {
    unigramVocabulary,
    bigramVocabulary,
    firstUnigram,
    secondUnigram,
    firstBigram,
    secondBigram,
    unigramCollision: vectorsEqual(firstUnigram, secondUnigram),
    bigramCollision: vectorsEqual(firstBigram, secondBigram),
  };
}

// --- Audit additions: negation, length, n-gram sparsity, hashing, leakage ---

function cosine(first, second) {
  const dot = first.reduce((sum, value, index) => sum + value * second[index], 0);
  const norm = (vector) => Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  const denominator = norm(first) * norm(second);
  return denominator === 0 ? null : dot / denominator;
}

// "not good, very bad" vs "not bad, very good": unigrams collide exactly,
// bigrams separate. Removing the stop word "not" makes "not good" identical
// to "good" — the negation was the signal.
export function negationCollision() {
  const first = 'not good very bad';
  const second = 'not bad very good';
  const unigramVocabulary = buildVocabulary([first, second], 1);
  const bigramVocabulary = buildVocabulary([first, second], 2);
  const firstUnigram = countVector(first, unigramVocabulary, 1);
  const secondUnigram = countVector(second, unigramVocabulary, 1);
  const firstBigram = countVector(first, bigramVocabulary, 2);
  const secondBigram = countVector(second, bigramVocabulary, 2);
  const stopWords = new Set(['not', 'very']);
  const strip = (text) => tokenizeText(text).filter((token) => !stopWords.has(token)).join(' ');
  const strippedVocabulary = buildVocabulary([strip('not good'), strip('good')], 1);
  return {
    first,
    second,
    unigramCosine: cosine(firstUnigram, secondUnigram),
    bigramCosine: cosine(firstBigram, secondBigram),
    strippedNegation: strip('not good'),
    strippedCollision: vectorsEqual(
      countVector(strip('not good'), strippedVocabulary, 1),
      countVector(strip('good'), strippedVocabulary, 1),
    ),
  };
}

// Length and repetition: duplicating a document doubles every raw count
// (euclidean distance equals the original norm) while cosine stays 1.
// Sublinear tf, 1 + ln(count), turns a 100x repetition into a 5.6x weight.
export function lengthEffects(repetitions = 100) {
  if (!Number.isInteger(repetitions) || repetitions < 1) {
    throw new RangeError('repetitions must be a positive integer.');
  }
  const vocabulary = ['cat', 'dog', 'fish'];
  const base = countVector('cat cat dog', vocabulary, 1);
  const doubled = base.map((value) => value * 2);
  const euclidean = Math.sqrt(base.reduce(
    (sum, value, index) => sum + (doubled[index] - value) ** 2, 0,
  ));
  return {
    base,
    doubled,
    cosine: cosine(base, doubled),
    euclidean,
    baseNorm: Math.sqrt(base.reduce((sum, value) => sum + value * value, 0)),
    rawRatio: repetitions,
    sublinearRatio: (1 + Math.log(repetitions)) / (1 + Math.log(1)),
  };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seeded synthetic corpus: tokens drawn independently from a Zipf law over
// 2,000 words. Real text repeats phrases, so held-out bigram novelty here is
// an upper bound; the ordering across n is the mechanism.
export function ngramSparsity(seed = 7) {
  const vocabularySize = 2000;
  const weights = Array.from({ length: vocabularySize }, (_, index) => 1 / (index + 1));
  const total = weights.reduce((sum, value) => sum + value, 0);
  const cumulative = [];
  let running = 0;
  for (const weight of weights) {
    running += weight / total;
    cumulative.push(running);
  }
  const random = mulberry32(seed);
  const sample = () => {
    const draw = random();
    let low = 0;
    let high = vocabularySize - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (cumulative[middle] < draw) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const makeDocuments = (count) => Array.from(
    { length: count },
    () => Array.from({ length: 20 }, sample),
  );
  const train = makeDocuments(500);
  const test = makeDocuments(200);
  const statsFor = (n) => {
    const counts = new Map();
    let trainTokens = 0;
    for (const document of train) {
      for (let index = 0; index + n <= document.length; index += 1) {
        const key = document.slice(index, index + n).join(',');
        counts.set(key, (counts.get(key) || 0) + 1);
        trainTokens += 1;
      }
    }
    let unseen = 0;
    let testTokens = 0;
    for (const document of test) {
      for (let index = 0; index + n <= document.length; index += 1) {
        testTokens += 1;
        if (!counts.has(document.slice(index, index + n).join(','))) unseen += 1;
      }
    }
    const singletons = [...counts.values()].filter((count) => count === 1).length;
    return {
      distinct: counts.size,
      trainTokens,
      singletonShare: singletons / counts.size,
      heldOutUnseenShare: unseen / testTokens,
    };
  };
  return { unigram: statsFor(1), bigram: statsFor(2), trigram: statsFor(3) };
}

// Hashing trick, exact birthday arithmetic: expected occupied buckets and
// the chance a given term shares its bucket with at least one other term.
export function hashingCollisions(vocabularySize = 50000, buckets = 262144) {
  if (!Number.isInteger(vocabularySize) || vocabularySize < 1
    || !Number.isInteger(buckets) || buckets < 1) {
    throw new RangeError('vocabularySize and buckets must be positive integers.');
  }
  const occupied = buckets * (1 - (1 - 1 / buckets) ** vocabularySize);
  return {
    vocabularySize,
    buckets,
    occupied,
    collidingTerms: vocabularySize - occupied,
    collidingShare: (vocabularySize - occupied) / vocabularySize,
    shareProbability: 1 - (1 - 1 / buckets) ** (vocabularySize - 1),
    expectedPairs: (vocabularySize * (vocabularySize - 1)) / (2 * buckets),
  };
}

// Vocabulary leakage: fitting vocabulary/idf on train+test reports 0% OOV on
// the test set by construction and moves every idf. Honest fit leaves the
// held-out unseen share visible.
export function vocabularyLeakage() {
  const sparsity = ngramSparsity(7);
  const trainDocuments = 1000;
  const testDocuments = 1000;
  const trainDf = 10;
  const totalDf = 100;
  return {
    honestOovShare: sparsity.unigram.heldOutUnseenShare,
    leakyOovShare: 0,
    honestIdf: Math.log(trainDocuments / trainDf),
    leakyIdf: Math.log((trainDocuments + testDocuments) / totalDf),
  };
}
