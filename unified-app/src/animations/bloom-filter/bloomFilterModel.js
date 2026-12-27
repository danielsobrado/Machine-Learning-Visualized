import { BLOOM_DEFAULTS } from './bloomFilterConstants.js';

function requireSize(size) {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError('size must be a positive integer');
}

function requireItem(item) {
  if (typeof item !== 'string' || item.length === 0) throw new TypeError('item must be a non-empty string');
}

function hash1(item) {
  let hash = 0;
  for (let index = 0; index < item.length; index += 1) {
    hash = (Math.imul(hash, 31) + item.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function hash2(item) {
  let hash = 5381;
  for (let index = 0; index < item.length; index += 1) {
    hash = (Math.imul(hash, 33) ^ item.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

export function bloomIndices(item, size = BLOOM_DEFAULTS.size) {
  requireItem(item);
  requireSize(size);
  return [hash1(item) % size, hash2(item) % size];
}

export function insertIntoBits(bits, item) {
  if (!Array.isArray(bits) || bits.some((value) => value !== 0 && value !== 1)) throw new TypeError('bits must contain only 0/1');
  const next = [...bits];
  bloomIndices(item, bits.length).forEach((index) => { next[index] = 1; });
  return next;
}

export function queryBits(bits, item) {
  if (!Array.isArray(bits) || bits.length === 0) throw new TypeError('bits must be non-empty');
  return bloomIndices(item, bits.length).every((index) => bits[index] === 1);
}

export function naiveDeleteBits(bits, item) {
  if (!Array.isArray(bits) || bits.length === 0) throw new TypeError('bits must be non-empty');
  const next = [...bits];
  bloomIndices(item, bits.length).forEach((index) => { next[index] = 0; });
  return next;
}

export function insertIntoCounts(counts, item) {
  if (!Array.isArray(counts) || counts.some((value) => !Number.isInteger(value) || value < 0)) throw new TypeError('counts must contain non-negative integers');
  const next = [...counts];
  bloomIndices(item, counts.length).forEach((index) => { next[index] += 1; });
  return next;
}

export function deleteFromCounts(counts, item) {
  if (!Array.isArray(counts) || counts.some((value) => !Number.isInteger(value) || value < 0)) throw new TypeError('counts must contain non-negative integers');
  const next = [...counts];
  bloomIndices(item, counts.length).forEach((index) => { next[index] = Math.max(0, next[index] - 1); });
  return next;
}

export function queryCounts(counts, item) {
  if (!Array.isArray(counts) || counts.length === 0) throw new TypeError('counts must be non-empty');
  return bloomIndices(item, counts.length).every((index) => counts[index] > 0);
}

export function deletionExperiment({
  size = BLOOM_DEFAULTS.size,
  deletedItem = BLOOM_DEFAULTS.deletedItem,
  protectedItem = BLOOM_DEFAULTS.protectedItem,
} = {}) {
  requireSize(size);
  let bits = Array(size).fill(0);
  bits = insertIntoBits(bits, deletedItem);
  bits = insertIntoBits(bits, protectedItem);
  const beforeBits = [...bits];
  const afterNaiveDelete = naiveDeleteBits(bits, deletedItem);

  let counts = Array(size).fill(0);
  counts = insertIntoCounts(counts, deletedItem);
  counts = insertIntoCounts(counts, protectedItem);
  const beforeCounts = [...counts];
  const afterCountingDelete = deleteFromCounts(counts, deletedItem);

  return {
    size,
    deletedItem,
    protectedItem,
    deletedIndices: bloomIndices(deletedItem, size),
    protectedIndices: bloomIndices(protectedItem, size),
    beforeBits,
    afterNaiveDelete,
    protectedPresentBefore: queryBits(beforeBits, protectedItem),
    protectedPresentAfterNaiveDelete: queryBits(afterNaiveDelete, protectedItem),
    beforeCounts,
    afterCountingDelete,
    protectedPresentAfterCountingDelete: queryCounts(afterCountingDelete, protectedItem),
  };
}

export function falsePositiveApproximation({ bits, items, hashes }) {
  [bits, items, hashes].forEach((value) => {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Bloom tuning values must be positive');
  });
  return (1 - Math.exp((-hashes * items) / bits)) ** hashes;
}

export function optimalHashCount(bits, items) {
  if (!(bits > 0 && items > 0)) throw new RangeError('bits and items must be positive');
  const continuous = (bits / items) * Math.LN2;
  const candidates = [...new Set([1, Math.floor(continuous), Math.ceil(continuous)])].filter((k) => k >= 1);
  const best = candidates.map((k) => ({ k, rate: falsePositiveApproximation({ bits, items, hashes: k }) }))
    .sort((a, b) => a.rate - b.rate)[0];
  return { continuous, ...best };
}

export function saturationAtLoad({ bits = 10000, designItems = 1000, hashes = 7, loadMultiple = 1 } = {}) {
  const items = designItems * loadMultiple;
  return {
    items,
    fill: 1 - Math.exp((-hashes * items) / bits),
    rate: falsePositiveApproximation({ bits, items, hashes }),
  };
}

export function countingOverflow({ inserts = 20, deletes = 15, cap = 15 } = {}) {
  const stored = Math.max(0, Math.min(cap, inserts) - deletes);
  const remaining = inserts - deletes;
  return { stored, remaining, falseNegative: remaining > 0 && stored === 0, memoryMultiple: 4 };
}

export function setOperationAudit({ hashes = 7, fill = 0.5 } = {}) {
  const unionFill = 1 - (1 - fill) ** 2;
  const intersectionFill = fill ** 2;
  return {
    unionFill,
    unionRate: unionFill ** hashes,
    intersectionFill,
    randomIntersectionRate: intersectionFill ** hashes,
    memberOfOneOnlyRate: fill ** hashes,
  };
}

function seededHash(value, seed) {
  let x = (value ^ Math.imul(seed + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return (x ^ (x >>> 15)) >>> 0;
}

export function adversarialSearch({ bits = 1000, items = 100, hashes = 7, seed = 42 } = {}) {
  const set = new Uint8Array(bits);
  for (let item = 0; item < items; item += 1) {
    for (let h = 0; h < hashes; h += 1) set[seededHash(item, seed + h) % bits] = 1;
  }
  let trials = 0;
  for (let candidate = items; ; candidate += 1) {
    trials += 1;
    let present = true;
    for (let h = 0; h < hashes; h += 1) {
      if (!set[seededHash(candidate, seed + h) % bits]) { present = false; break; }
    }
    if (present) break;
  }
  const rate = falsePositiveApproximation({ bits, items, hashes });
  return { trials, rate, expectedTrials: 1 / rate, fill: set.reduce((a, b) => a + b, 0) / bits };
}

export function cacheAudit({ bits = 1000000, items = 100000, hashes = 7, lineBits = 512 } = {}) {
  const lines = Math.ceil(bits / lineBits);
  const fill = 1 - Math.exp((-hashes * items) / bits);
  const meanPerBlock = items / lines;
  let blockedRate = 0;
  for (let blockItems = 0; blockItems < meanPerBlock + 80; blockItems += 1) {
    const logP = -meanPerBlock + blockItems * Math.log(meanPerBlock)
      - Array.from({ length: blockItems }, (_, i) => Math.log(i + 1)).reduce((a, b) => a + b, 0);
    blockedRate += Math.exp(logP) * (1 - Math.exp((-hashes * blockItems) / lineBits)) ** hashes;
  }
  return {
    lines,
    fill,
    distinctLines: lines * (1 - (1 - 1 / lines) ** hashes),
    expectedNegativeProbes: Array.from({ length: hashes }, (_, j) => fill ** j).reduce((a, b) => a + b, 0),
    standardRate: falsePositiveApproximation({ bits, items, hashes }),
    blockedRate,
  };
}
