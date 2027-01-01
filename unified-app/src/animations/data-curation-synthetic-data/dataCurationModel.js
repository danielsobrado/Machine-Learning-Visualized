// Exact seeded toy for data curation and synthetic data. Nothing here is a
// trained model or a real corpus: documents are planted shingle sets with
// known overlaps, the benchmark has planted contamination, quality scores
// are planted quantiles per stratum, and the synthetic-data loop samples
// from a planted categorical distribution. Every readout is computed from
// those planted objects so each claim can be checked against ground truth.

export const TOY = Object.freeze({
  seed: 20270101,
  shinglesPerDoc: 100,
  minHashK: 128,
  corpusUnique: 120,
  corpusExactCopies: 30,
  corpusNearCopies: 30,
  corpusParaphraseCopies: 20,
  corpusDocShingles: 80,
  benchmarkItems: 200,
  trueSkill: 0.6,
  categories: 24,
  zipfExponent: 1.1,
  collapseSampleSize: 600,
  collapseSharpen: 1.08,
  repeatDecay: 0.5,
});

export function createRandom(seed) {
  if (!Number.isInteger(seed)) throw new Error(`seed must be an integer, got ${seed}`);
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function requireUnitInterval(name, value) {
  if (!(value >= 0 && value <= 1)) throw new Error(`${name} must be in [0, 1], got ${value}`);
}

export function jaccard(a, b) {
  const setA = a instanceof Set ? a : new Set(a);
  const setB = b instanceof Set ? b : new Set(b);
  if (setA.size === 0 && setB.size === 0) {
    throw new Error('Jaccard of two empty sets is undefined, not 1');
  }
  let intersection = 0;
  for (const item of setA) if (setB.has(item)) intersection += 1;
  return intersection / (setA.size + setB.size - intersection);
}

// MinHash with a seeded universal hash family over shingle ids:
// h_i(x) = (a_i * x + b_i) mod p, signature = per-hash minimum.
// P(minima agree) = Jaccard exactly, so the agreeing fraction estimates it.
const HASH_PRIME = 2147483647; // 2^31 - 1
export function minHashSignature(shingles, k = TOY.minHashK, seed = TOY.seed) {
  const set = shingles instanceof Set ? shingles : new Set(shingles);
  if (set.size === 0) throw new Error('MinHash signature of an empty document is undefined');
  if (!Number.isInteger(k) || k <= 0) throw new Error(`k must be a positive integer, got ${k}`);
  const rng = createRandom(seed);
  const signature = new Array(k).fill(Infinity);
  for (let i = 0; i < k; i += 1) {
    const a = 1 + Math.floor(rng() * (HASH_PRIME - 1));
    const b = Math.floor(rng() * HASH_PRIME);
    for (const x of set) {
      const h = (a * (x + 1) + b) % HASH_PRIME;
      if (h < signature[i]) signature[i] = h;
    }
  }
  return signature;
}

export function minHashEstimate(signatureA, signatureB) {
  if (signatureA.length !== signatureB.length || signatureA.length === 0) {
    throw new Error('MinHash signatures must be non-empty and equal length');
  }
  let agree = 0;
  for (let i = 0; i < signatureA.length; i += 1) {
    if (signatureA[i] === signatureB[i]) agree += 1;
  }
  return agree / signatureA.length;
}

export function minHashStdErr(jaccardValue, k = TOY.minHashK) {
  requireUnitInterval('jaccard', jaccardValue);
  if (!Number.isInteger(k) || k <= 0) throw new Error(`k must be a positive integer, got ${k}`);
  return Math.sqrt((jaccardValue * (1 - jaccardValue)) / k);
}

// LSH banding: b bands of r rows; a pair becomes a candidate when at least
// one band agrees completely. P(candidate) = 1 - (1 - J^r)^b.
export function lshCandidateProb(jaccardValue, bands, rows) {
  requireUnitInterval('jaccard', jaccardValue);
  if (!Number.isInteger(bands) || bands <= 0 || !Number.isInteger(rows) || rows <= 0) {
    throw new Error(`bands and rows must be positive integers, got ${bands}x${rows}`);
  }
  return 1 - (1 - jaccardValue ** rows) ** bands;
}

function rangeSet(start, count) {
  return new Set(Array.from({ length: count }, (_, i) => start + i));
}

// Planted pairs against document A (shingles 0..99): an exact copy, a
// near-duplicate sharing 90, a paraphrase sharing 70, an unrelated document
// sharing 5. Exact Jaccard is known by construction.
export function plantedPairs(k = TOY.minHashK) {
  const a = rangeSet(0, TOY.shinglesPerDoc);
  const definitions = [
    ['exact copy', rangeSet(0, 100)],
    ['near-duplicate (90 shared)', new Set([...rangeSet(0, 90), ...rangeSet(100, 10)])],
    ['paraphrase (70 shared)', new Set([...rangeSet(0, 70), ...rangeSet(200, 30)])],
    ['unrelated (5 shared)', new Set([...rangeSet(0, 5), ...rangeSet(300, 95)])],
  ];
  const signatureA = minHashSignature(a, k);
  return definitions.map(([label, doc]) => {
    const exact = jaccard(a, doc);
    const estimate = minHashEstimate(signatureA, minHashSignature(doc, k));
    return {
      label,
      exact,
      estimate,
      error: estimate - exact,
      stdErr: minHashStdErr(exact, k),
      lsh16x4: lshCandidateProb(exact, 16, 4),
    };
  });
}

// Planted corpus: 120 unique documents with disjoint shingle pools, plus
// 30 exact copies, 30 near copies (8 of 80 shingles replaced, J = 72/88)
// and 20 paraphrase copies (32 replaced, J = 48/112) of the first documents.
export function plantedCorpus() {
  const docs = [];
  const size = TOY.corpusDocShingles;
  for (let d = 0; d < TOY.corpusUnique; d += 1) {
    docs.push({ id: `unique-${d}`, kind: 'unique', shingles: rangeSet(d * 1000, size) });
  }
  for (let d = 0; d < TOY.corpusExactCopies; d += 1) {
    docs.push({ id: `exact-${d}`, kind: 'exact copy', shingles: new Set(docs[d].shingles) });
  }
  for (let d = 0; d < TOY.corpusNearCopies; d += 1) {
    const base = [...docs[30 + d].shingles];
    const shingles = new Set([...base.slice(0, size - 8), ...rangeSet(900000 + d * 100, 8)]);
    docs.push({ id: `near-${d}`, kind: 'near copy', shingles });
  }
  for (let d = 0; d < TOY.corpusParaphraseCopies; d += 1) {
    const base = [...docs[60 + d].shingles];
    const shingles = new Set([...base.slice(0, size - 32), ...rangeSet(950000 + d * 100, 32)]);
    docs.push({ id: `paraphrase-${d}`, kind: 'paraphrase copy', shingles });
  }
  return docs;
}

// Greedy dedup in corpus order: keep a document unless its exact Jaccard
// against an already-kept document reaches the threshold.
export function dedupCorpus(threshold, docs = plantedCorpus()) {
  requireUnitInterval('threshold', threshold);
  const kept = [];
  const removed = [];
  for (const doc of docs) {
    const duplicateOf = kept.find((other) => jaccard(doc.shingles, other.shingles) >= threshold);
    if (duplicateOf) removed.push({ ...doc, duplicateOf: duplicateOf.id });
    else kept.push(doc);
  }
  const byKind = {};
  for (const doc of removed) byKind[doc.kind] = (byKind[doc.kind] ?? 0) + 1;
  return {
    threshold,
    total: docs.length,
    kept: kept.length,
    removed: removed.length,
    removedByKind: byKind,
    keptParaphrases: kept.filter((d) => d.kind === 'paraphrase copy').length,
    uniqueFraction: kept.length / docs.length,
  };
}

// Benchmark contamination: a fraction c of items leaked into training and
// is answered from memory; the rest measure true skill. Expected observed
// score is exact; the seeded draw shows one finite benchmark realisation.
export function contamination({
  fraction = 0.3, items = TOY.benchmarkItems, trueSkill = TOY.trueSkill, seed = TOY.seed,
} = {}) {
  requireUnitInterval('fraction', fraction);
  requireUnitInterval('trueSkill', trueSkill);
  if (!Number.isInteger(items) || items <= 0) throw new Error(`items must be a positive integer, got ${items}`);
  const contaminated = Math.round(fraction * items);
  const rng = createRandom(seed);
  let correct = 0;
  for (let i = 0; i < items; i += 1) {
    if (i < contaminated || rng() < trueSkill) correct += 1;
  }
  const expected = fraction + (1 - fraction) * trueSkill;
  return {
    fraction,
    items,
    contaminated,
    trueSkill,
    expected,
    inflation: expected - trueSkill,
    seededScore: correct / items,
  };
}

// Decontamination filter: removes a share of contaminated items
// (sensitivity) and a share of clean items (false positives). What remains
// still inflates, and the clean benchmark shrinks.
export function decontaminate({ fraction = 0.3, sensitivity = 0.9, falsePositiveRate = 0.05, trueSkill = TOY.trueSkill } = {}) {
  requireUnitInterval('fraction', fraction);
  requireUnitInterval('sensitivity', sensitivity);
  requireUnitInterval('falsePositiveRate', falsePositiveRate);
  requireUnitInterval('trueSkill', trueSkill);
  const remainingContaminated = fraction * (1 - sensitivity);
  const remainingClean = (1 - fraction) * (1 - falsePositiveRate);
  const remaining = remainingContaminated + remainingClean;
  if (remaining <= 0) throw new Error('decontamination removed the whole benchmark; score is undefined');
  const residualFraction = remainingContaminated / remaining;
  const expected = residualFraction + (1 - residualFraction) * trueSkill;
  return {
    remainingFraction: remaining,
    residualFraction,
    expected,
    inflation: expected - trueSkill,
    cleanRemoved: falsePositiveRate,
  };
}

// Quality filter over planted strata. Scores are deterministic quantiles:
// junk scores low, common good data scores high, rare-but-good tail data
// scores in between because a perplexity-style filter penalises rarity.
// Topics: junk covers 2, common covers 5, tail covers 20 distinct topics.
const STRATA = Object.freeze([
  { kind: 'junk', count: 300, lo: 0, hi: 0.55, topics: 2 },
  { kind: 'common', count: 500, lo: 0.45, hi: 0.95, topics: 5 },
  { kind: 'tail', count: 200, lo: 0.25, hi: 0.75, topics: 20 },
]);

export function qualityCorpus() {
  const docs = [];
  for (const stratum of STRATA) {
    for (let i = 0; i < stratum.count; i += 1) {
      docs.push({
        kind: stratum.kind,
        score: stratum.lo + ((i + 0.5) / stratum.count) * (stratum.hi - stratum.lo),
        topic: `${stratum.kind}-${i % stratum.topics}`,
      });
    }
  }
  return docs;
}

export function entropyOfCounts(counts) {
  const total = counts.reduce((sum, c) => sum + c, 0);
  if (total <= 0) throw new Error('entropy of an empty distribution is undefined');
  let entropy = 0;
  for (const count of counts) {
    if (count <= 0) continue;
    const p = count / total;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

export function qualityFilter(threshold, docs = qualityCorpus()) {
  requireUnitInterval('threshold', threshold);
  const kept = docs.filter((d) => d.score >= threshold);
  if (kept.length === 0) throw new Error(`quality filter at ${threshold} kept nothing; shares are undefined`);
  const retained = {};
  const totals = {};
  for (const doc of docs) totals[doc.kind] = (totals[doc.kind] ?? 0) + 1;
  for (const doc of kept) retained[doc.kind] = (retained[doc.kind] ?? 0) + 1;
  const topicCounts = new Map();
  for (const doc of kept) topicCounts.set(doc.topic, (topicCounts.get(doc.topic) ?? 0) + 1);
  return {
    threshold,
    kept: kept.length,
    keptFraction: kept.length / docs.length,
    junkShare: (retained.junk ?? 0) / kept.length,
    junkRetained: (retained.junk ?? 0) / totals.junk,
    commonRetained: (retained.common ?? 0) / totals.common,
    tailRetained: (retained.tail ?? 0) / totals.tail,
    topicsKept: topicCounts.size,
    topicEntropy: entropyOfCounts([...topicCounts.values()]),
  };
}

// Repeated data is not fresh data: each extra epoch over the same unique
// tokens is worth a decayed fraction of the first (disclosed toy decay,
// standing in for the measured saturation of repeated-data scaling).
export function repeatedData(epochs, decay = TOY.repeatDecay) {
  if (!Number.isInteger(epochs) || epochs <= 0) throw new Error(`epochs must be a positive integer, got ${epochs}`);
  requireUnitInterval('decay', decay);
  let effective = 0;
  for (let e = 0; e < epochs; e += 1) effective += decay ** e;
  return {
    epochs,
    decay,
    effectiveMultiplier: effective,
    freshMultiplier: epochs,
    valueRatio: effective / epochs,
    ceiling: decay === 1 ? Infinity : 1 / (1 - decay),
  };
}

export function originalDistribution() {
  const weights = Array.from(
    { length: TOY.categories },
    (_, i) => 1 / (i + 1) ** TOY.zipfExponent,
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  return weights.map((w) => w / total);
}

function distributionStats(p) {
  const tailStart = Math.floor(p.length / 2);
  return {
    entropy: entropyOfCounts(p.map((x) => x * 1e9)),
    support: p.filter((x) => x > 0).length,
    tailMass: p.slice(tailStart).reduce((sum, x) => sum + x, 0),
    headMass: p[0],
  };
}

// Recursive synthetic data: each generation samples a finite dataset from
// the current distribution and the next model is that empirical
// distribution. Categories sampled zero times are extinct forever unless
// real data is mixed back in. Seeded, so the trajectory is reproducible.
export function syntheticCollapse({
  generations = 10,
  sampleSize = TOY.collapseSampleSize,
  realMix = 0,
  sharpen = TOY.collapseSharpen,
  seed = TOY.seed,
} = {}) {
  if (!(sharpen > 0)) throw new Error(`sharpen must be positive, got ${sharpen}`);
  if (!Number.isInteger(generations) || generations < 0) {
    throw new Error(`generations must be a non-negative integer, got ${generations}`);
  }
  if (!Number.isInteger(sampleSize) || sampleSize <= 0) {
    throw new Error(`sampleSize must be a positive integer, got ${sampleSize}`);
  }
  requireUnitInterval('realMix', realMix);
  const original = originalDistribution();
  const rng = createRandom(seed);
  let current = [...original];
  const history = [{ generation: 0, distribution: [...current], ...distributionStats(current) }];
  for (let g = 1; g <= generations; g += 1) {
    // The fitted generator sharpens before sampling: p -> p^sharpen,
    // renormalised. This disclosed exponent stands in for the combined
    // tail-thinning of model fit, truncation decoding and selection;
    // sharpen = 1 is pure resampling.
    const sharpenedRaw = current.map((p) => p ** sharpen);
    const sharpenedTotal = sharpenedRaw.reduce((sum, x) => sum + x, 0);
    const sharpened = sharpenedRaw.map((x) => x / sharpenedTotal);
    const counts = new Array(current.length).fill(0);
    const cumulative = [];
    let acc = 0;
    for (const p of sharpened) { acc += p; cumulative.push(acc); }
    for (let s = 0; s < sampleSize; s += 1) {
      const u = rng();
      let idx = cumulative.findIndex((c) => u < c);
      if (idx < 0) idx = current.length - 1;
      counts[idx] += 1;
    }
    current = counts.map(
      (count, i) => (1 - realMix) * (count / sampleSize) + realMix * original[i],
    );
    history.push({ generation: g, distribution: [...current], ...distributionStats(current) });
  }
  return { generations, sampleSize, realMix, sharpen, seed, original, history };
}

export function buildDataLab() {
  const pairs = plantedPairs();
  const dedup80 = dedupCorpus(0.8);
  const dedup40 = dedupCorpus(0.4);
  const contaminated = contamination({ fraction: 0.3 });
  const cleaned = decontaminate({ fraction: 0.3, sensitivity: 0.9, falsePositiveRate: 0.05 });
  const filterSweep = [0, 0.3, 0.5, 0.7].map((t) => qualityFilter(t));
  const repeats = [1, 2, 4, 8, 16].map((e) => repeatedData(e));
  const collapse = syntheticCollapse({ generations: 10, realMix: 0 });
  const collapseMixed = syntheticCollapse({ generations: 10, realMix: 0.2 });
  const collapsePureResample = syntheticCollapse({ generations: 10, realMix: 0, sharpen: 1 });
  return {
    pairs,
    dedup80,
    dedup40,
    contaminated,
    cleaned,
    filterSweep,
    repeats,
    collapse,
    collapseMixed,
    collapsePureResample,
  };
}
