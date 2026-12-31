// Seeded toy corpus for the reranking & grounding lab.
//
// Ground truth is planted: every query has REL relevant documents with grades
// 1-3 across SUB subtopics (the top grades are near-duplicates of one
// subtopic), plus hard negatives that share vocabulary with the query but
// answer a different question. Three scorers see the same documents:
//   bi-encoder  - cheap, independent embeddings, fooled by hard negatives
//   BM25        - lexical, strong on exact-term documents, also fooled
//   cross-encoder - reads query+document together; quality scales its signal
//                   and shrinks its noise, but it only ever sees the candidate
//                   pool the first stage handed it. That pool is the ceiling.

export const QUERIES = 160;
export const CORPUS = 500;
export const REL = 14;
export const SUBTOPICS = 6;
export const HARD_NEGATIVES = 40;

// Stated latency assumptions (serial-equivalent, batched cross-encoder).
export const FIRST_STAGE_MS = 6;
export const CROSS_MS_PER_DOC = 1.1;
export const TOKENS_PER_CHUNK = 180;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rng) {
  let u = 0;
  let v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const SUBTOPIC_OF = [0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 5, 5];

let corpusCache = null;
export function buildCorpus() {
  if (corpusCache) return corpusCache;
  const rng = mulberry32(20261222);
  const queries = [];
  for (let q = 0; q < QUERIES; q += 1) {
    const docs = [];
    for (let i = 0; i < CORPUS; i += 1) {
      let grade = 0;
      let sub = -1;
      let hard = false;
      let exactTerm = false;
      if (i < REL) {
        grade = i < 5 ? 3 : i < 10 ? 2 : 1;
        sub = SUBTOPIC_OF[i];
        // A third of relevant docs match on exact terms (IDs, codes) that the
        // bi-encoder underweights; the rest are paraphrases BM25 misses.
        exactTerm = i % 3 === 0;
      } else if (i < REL + HARD_NEGATIVES) {
        hard = true;
      }
      docs.push({
        grade,
        sub,
        hard,
        exactTerm,
        zBi: gauss(rng),
        zBm: gauss(rng),
        zCe: gauss(rng),
      });
    }
    // Observable document embeddings for MMR similarity: subtopic centroid
    // plus noise, hard negatives sharing a vocabulary direction. Drawn from
    // a separate stream so the scorer noise above is unchanged. MMR must
    // never read the planted sub/hard labels directly.
    const embRng = mulberry32(999 + q);
    for (const doc of docs) {
      const emb = Array.from({ length: 8 }, () => 0.45 * gauss(embRng));
      if (doc.sub >= 0) emb[doc.sub] += 2;
      else if (doc.hard) emb[6] += 1.6;
      doc.emb = emb;
    }
    queries.push(docs);
  }
  corpusCache = queries;
  return queries;
}

export function scoreDoc(doc, quality) {
  const bi = 0.85 * doc.grade + (doc.hard ? 1.3 : 0) - (doc.exactTerm ? 0.7 : 0) + 0.85 * doc.zBi;
  const bm = 0.55 * doc.grade + (doc.hard ? 1.6 : 0) + (doc.exactTerm ? 2.0 : -0.4) + 0.9 * doc.zBm;
  const ce = (0.4 + 1.6 * quality) * doc.grade - (doc.hard ? 2.2 * quality : 0)
    + (1.5 - 1.1 * quality) * doc.zCe;
  return { bi, bm, ce };
}

const gain = (grade) => 2 ** grade - 1;

export function rankingMetrics(ranked, k, idealDcg) {
  const top = ranked.slice(0, k);
  const rel = top.filter((d) => d.grade > 0).length;
  const dcg = top.reduce((s, d, i) => s + gain(d.grade) / Math.log2(i + 2), 0);
  const subs = new Set(top.filter((d) => d.grade > 0).map((d) => d.sub));
  return {
    recall: rel / REL,
    precision: rel / k,
    ndcg: idealDcg ? dcg / idealDcg : 0,
    coverage: subs.size / SUBTOPICS,
    hardShare: top.filter((d) => d.hard).length / k,
  };
}

function idealDcgFor(scored, k) {
  return [...scored]
    .sort((a, b) => b.grade - a.grade)
    .slice(0, k)
    .reduce((s, d, i) => s + gain(d.grade) / Math.log2(i + 2), 0);
}

// Reciprocal rank fusion of two rankings of the same documents.
export function rrfOrder(scored, keyA, keyB, constant = 60) {
  const rankOf = (key) => {
    const order = [...scored].sort((a, b) => b[key] - a[key]);
    return new Map(order.map((d, i) => [d, i + 1]));
  };
  const rankA = rankOf(keyA);
  const rankB = rankOf(keyB);
  return [...scored].sort(
    (a, b) => 1 / (constant + rankA.get(b)) + 1 / (constant + rankB.get(b))
      - (1 / (constant + rankA.get(a)) + 1 / (constant + rankB.get(a))),
  );
}

export function cosineSim(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / Math.sqrt(na * nb);
}

// Maximal marginal relevance over the candidate pool. Similarity is the
// cosine between observable document embeddings (near-duplicates of one
// subtopic land close together); it never reads the planted labels.
export function mmrSelect(candidates, k, lambda) {
  const pool = [...candidates];
  const selected = [];
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  while (selected.length < Math.min(k, pool.length)) {
    let best = null;
    let bestScore = -Infinity;
    for (const doc of pool) {
      if (selected.includes(doc)) continue;
      const sim = selected.length
        ? Math.max(...selected.map((s) => cosineSim(doc.emb, s.emb)))
        : 0;
      const score = lambda * sigmoid(doc.ce / 1.5) - (1 - lambda) * sim;
      if (score > bestScore) {
        bestScore = score;
        best = doc;
      }
    }
    selected.push(best);
  }
  return selected;
}

// Equal-weight fusion of z-normalised scores. Normalisation is over the
// whole toy corpus per query (in production, over the retrieved lists);
// without it the two score scales are not comparable at all.
export function zScoreFusionOrder(scored, keyA, keyB, weightA = 0.5) {
  const stats = (key) => {
    const mu = scored.reduce((sum, d) => sum + d[key], 0) / scored.length;
    const sd = Math.sqrt(scored.reduce((sum, d) => sum + (d[key] - mu) ** 2, 0) / scored.length);
    return [mu, sd];
  };
  const [muA, sdA] = stats(keyA);
  const [muB, sdB] = stats(keyB);
  const fused = (d) => weightA * ((d[keyA] - muA) / sdA) + (1 - weightA) * ((d[keyB] - muB) / sdB);
  return [...scored].sort((a, b) => fused(b) - fused(a));
}

let preparedCache = null;
function prepare(quality) {
  if (preparedCache && preparedCache.quality === quality) return preparedCache.rows;
  const rows = buildCorpus().map((docs) => {
    const scored = docs.map((d) => ({ ...d, ...scoreDoc(d, quality) }));
    return {
      scored,
      byBi: [...scored].sort((a, b) => b.bi - a.bi),
      byBm: [...scored].sort((a, b) => b.bm - a.bm),
      rrf: rrfOrder(scored, 'bi', 'bm'),
      scoreFusion: zScoreFusionOrder(scored, 'bi', 'bm'),
      // Ablation: RRF of the bi-encoder with a pure-noise second list.
      // Equal-weight fusion with a useless list dilutes the good one.
      rrfNoise: rrfOrder(scored, 'bi', 'zBm'),
    };
  });
  preparedCache = { quality, rows };
  return rows;
}

const METRIC_KEYS = ['recall', 'precision', 'ndcg', 'coverage', 'hardShare'];
const emptyAgg = () => Object.fromEntries(METRIC_KEYS.map((key) => [key, 0]));

// Full pipeline evaluation at one operating point, averaged over queries.
// Every strategy sees identical documents and identical noise draws.
export function evaluatePipeline({ depth = 50, k = 8, quality = 0.55, lambda = 0.9 } = {}) {
  const rows = prepare(quality);
  const agg = {
    ceiling: 0,
    bmCeiling: 0,
    rrfCeiling: 0,
    scoreFusionCeiling: 0,
    rrfNoiseCeiling: 0,
    hardInPool: 0,
    first: emptyAgg(),
    rerank: emptyAgg(),
    bmRerank: emptyAgg(),
    rrfRerank: emptyAgg(),
    scoreFusionRerank: emptyAgg(),
    rrfNoiseRerank: emptyAgg(),
    oracle: emptyAgg(),
    mmr: emptyAgg(),
  };
  for (const { scored, byBi, byBm, rrf, scoreFusion, rrfNoise } of rows) {
    const ideal = idealDcgFor(scored, k);
    const pool = byBi.slice(0, depth);
    const rrfPool = rrf.slice(0, depth);
    const ceilingOf = (order) => order.slice(0, depth).filter((d) => d.grade > 0).length / REL / QUERIES;
    agg.ceiling += ceilingOf(byBi);
    agg.bmCeiling += ceilingOf(byBm);
    agg.rrfCeiling += ceilingOf(rrf);
    agg.scoreFusionCeiling += ceilingOf(scoreFusion);
    agg.rrfNoiseCeiling += ceilingOf(rrfNoise);
    agg.hardInPool += pool.filter((d) => d.hard).length / depth / QUERIES;
    const add = (name, ranked) => {
      const m = rankingMetrics(ranked, k, ideal);
      for (const key of METRIC_KEYS) agg[name][key] += m[key] / QUERIES;
    };
    add('first', byBi);
    add('rerank', [...pool].sort((a, b) => b.ce - a.ce));
    add('bmRerank', [...byBm.slice(0, depth)].sort((a, b) => b.ce - a.ce));
    add('rrfRerank', [...rrfPool].sort((a, b) => b.ce - a.ce));
    add('scoreFusionRerank', [...scoreFusion.slice(0, depth)].sort((a, b) => b.ce - a.ce));
    add('rrfNoiseRerank', [...rrfNoise.slice(0, depth)].sort((a, b) => b.ce - a.ce));
    add('oracle', [...pool].sort((a, b) => b.grade - a.grade || b.ce - a.ce));
    add('mmr', mmrSelect(pool, k, lambda));
  }
  agg.latencyMs = FIRST_STAGE_MS + depth * CROSS_MS_PER_DOC;
  // A pool shallower than k cannot fill the context.
  agg.contextTokens = Math.min(k, depth) * TOKENS_PER_CHUNK;
  return agg;
}

export function sweepDepth({ k = 8, quality = 0.55 } = {}) {
  const rows = [5, 10, 20, 50, 100, 200].map((depth) => {
    const r = evaluatePipeline({ depth, k, quality });
    return {
      depth,
      ceiling: r.ceiling,
      rrfCeiling: r.rrfCeiling,
      recall: r.rerank.recall,
      ndcg: r.rerank.ndcg,
      oracleNdcg: r.oracle.ndcg,
      latencyMs: r.latencyMs,
    };
  });
  // Marginal final-recall gain bought per extra 100 ms of latency.
  return rows.map((row, i) => ({
    ...row,
    marginalRecallPer100Ms: i === 0
      ? null
      : ((row.recall - rows[i - 1].recall) / (row.latencyMs - rows[i - 1].latencyMs)) * 100,
  }));
}

// Cross-encoder scores are logits, not probabilities. Bin candidates by
// sigmoid(ce) and compare with the empirical relevant rate: the gap is the
// miscalibration a raw-score threshold would inherit.
export function calibrationBins({ depth = 50, quality = 0.55, bins = 5 } = {}) {
  const rows = prepare(quality);
  const buckets = Array.from({ length: bins }, () => ({ n: 0, pred: 0, rel: 0 }));
  for (const { byBi } of rows) {
    const pool = byBi.slice(0, depth);
    for (const doc of pool) {
      const p = 1 / (1 + Math.exp(-doc.ce));
      const bucket = buckets[Math.min(bins - 1, Math.floor(p * bins))];
      bucket.n += 1;
      bucket.pred += p;
      bucket.rel += doc.grade > 0 ? 1 : 0;
    }
  }
  return buckets.map((b, i) => ({
    range: `${(i / bins).toFixed(1)}–${((i + 1) / bins).toFixed(1)}`,
    n: b.n,
    predicted: b.n ? b.pred / b.n : null,
    empirical: b.n ? b.rel / b.n : null,
  }));
}

// Lost-in-the-middle toy: position weight is U-shaped (ends read best).
// Stated stand-in weights, not a fitted curve.
export function positionWeight(index, k) {
  if (k <= 1) return 1;
  const t = (2 * index) / (k - 1) - 1;
  return 0.55 + 0.45 * t * t;
}

export function orderingEvidence({ depth = 50, k = 8, quality = 0.55 } = {}) {
  const rows = prepare(quality);
  let descending = 0;
  let sandwich = 0;
  let ascending = 0;
  const evidence = (ordered) => ordered.reduce(
    (s, d, i) => s + gain(d.grade) * positionWeight(i, ordered.length),
    0,
  );
  for (const { byBi } of rows) {
    const pool = byBi.slice(0, depth);
    const top = [...pool].sort((a, b) => b.ce - a.ce).slice(0, k);
    descending += evidence(top) / QUERIES;
    ascending += evidence([...top].reverse()) / QUERIES;
    // Best at both ends, weakest in the middle: assign the strongest
    // documents to the highest-weight positions.
    const positions = top.map((_, i) => i)
      .sort((a, b) => positionWeight(b, top.length) - positionWeight(a, top.length));
    const sand = new Array(top.length);
    positions.forEach((pos, rank) => { sand[pos] = top[rank]; });
    sandwich += evidence(sand) / QUERIES;
  }
  return { descending, sandwich, ascending };
}

// ---- Grounding: a citation is a pointer, not a proof. ----
// Seeded claims each carry a citation. The cited chunk may support, partly
// support, contradict, or be unrelated to the claim. A verifier scores
// entailment with noise; answering only above a threshold trades unsupported
// claims against abstentions.
export const CLAIM_MIX = [
  { label: 'supported', share: 0.55, mean: 2.2 },
  { label: 'partial', share: 0.15, mean: 0.6 },
  { label: 'contradicted', share: 0.1, mean: -1.8 },
  { label: 'unrelated', share: 0.2, mean: -0.6 },
];

let claimsCache = null;
export function buildClaims(n = 600) {
  if (claimsCache && claimsCache.n === n) return claimsCache.claims;
  const rng = mulberry32(777);
  const claims = [];
  for (let i = 0; i < n; i += 1) {
    const u = rng();
    let acc = 0;
    let kind = CLAIM_MIX[CLAIM_MIX.length - 1];
    for (const entry of CLAIM_MIX) {
      acc += entry.share;
      if (u < acc) {
        kind = entry;
        break;
      }
    }
    claims.push({ label: kind.label, verifier: kind.mean + gauss(rng) });
  }
  claimsCache = { n, claims };
  return claims;
}

export function groundingAt(threshold) {
  const claims = buildClaims();
  const answered = claims.filter((c) => c.verifier >= threshold);
  const supported = answered.filter((c) => c.label === 'supported').length;
  const totalSupported = claims.filter((c) => c.label === 'supported').length;
  return {
    answeredShare: answered.length / claims.length,
    abstainShare: 1 - answered.length / claims.length,
    // Among answered claims, how many the citation actually supports.
    citationPrecision: answered.length ? supported / answered.length : null,
    // Of all truly supported claims, how many survive the threshold.
    // Only fully supported counts: partial and contradicted are unsupported.
    citationRecall: totalSupported ? supported / totalSupported : null,
    unsupportedShare: answered.length ? 1 - supported / answered.length : null,
    // With no verifier at all, every claim ships with its citation.
    naiveCitationPrecision: claims.filter((c) => c.label === 'supported').length / claims.length,
  };
}

export function sweepThreshold() {
  return [-2, -1, 0, 0.5, 1, 1.5, 2, 3].map((threshold) => ({
    threshold,
    ...groundingAt(threshold),
  }));
}
