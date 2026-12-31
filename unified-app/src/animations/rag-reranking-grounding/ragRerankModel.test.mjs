import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REL,
  buildClaims,
  calibrationBins,
  cosineSim,
  evaluatePipeline,
  groundingAt,
  mmrSelect,
  orderingEvidence,
  positionWeight,
  rankingMetrics,
  rrfOrder,
  sweepDepth,
  sweepThreshold,
} from './ragRerankModel.js';

const close = (actual, expected, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tol, `${actual} !~= ${expected}`);

test('ranking metrics on a hand-checked list', () => {
  const ranked = [
    { grade: 3, sub: 0, hard: false },
    { grade: 0, sub: -1, hard: true },
    { grade: 1, sub: 1, hard: false },
  ];
  const ideal = 7 / Math.log2(2) + 3 / Math.log2(3) + 1 / Math.log2(4);
  const m = rankingMetrics(ranked, 3, ideal);
  close(m.recall, 2 / REL);
  close(m.precision, 2 / 3);
  close(m.hardShare, 1 / 3);
  assert.ok(m.ndcg < 1);
});

test('reranking cannot beat the candidate recall ceiling', () => {
  for (const depth of [5, 10, 20, 50, 100]) {
    const r = evaluatePipeline({ depth, k: 8, quality: 0.55 });
    assert.ok(r.rerank.recall <= r.ceiling + 1e-12, `depth ${depth}`);
    assert.ok(r.oracle.recall <= r.ceiling + 1e-12);
    // Oracle is the best any reranker of this pool can do.
    assert.ok(r.oracle.ndcg >= r.rerank.ndcg - 1e-12);
  }
});

test('ceiling rises with depth and latency is linear in depth', () => {
  const sweep = sweepDepth({});
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].ceiling >= sweep[i - 1].ceiling);
    assert.ok(sweep[i].latencyMs > sweep[i - 1].latencyMs);
  }
  close(sweep[3].latencyMs, 6 + 50 * 1.1);
});

test('a weak reranker gets worse as the pool deepens', () => {
  const sweep = sweepDepth({ quality: 0.15 });
  const at20 = sweep.find((s) => s.depth === 20);
  const at200 = sweep.find((s) => s.depth === 200);
  assert.ok(at200.ceiling > at20.ceiling);
  assert.ok(at200.ndcg < at20.ndcg, `${at200.ndcg} !< ${at20.ndcg}`);
});

test('RRF pool has a higher ceiling than the bi-encoder pool alone', () => {
  const r = evaluatePipeline({ depth: 50, k: 8, quality: 0.55 });
  assert.ok(r.rrfCeiling > r.ceiling + 0.05, `${r.rrfCeiling} vs ${r.ceiling}`);
  assert.ok(r.rrfRerank.ndcg > r.rerank.ndcg);
});

test('RRF order is rank-based, not score-scale-based', () => {
  const docs = [
    { id: 'a', bi: 100, bm: 0 },
    { id: 'b', bi: 1, bm: 50 },
    { id: 'c', bi: 0, bm: 49 },
  ];
  // a: ranks 1,3 ; b: ranks 2,1 ; c: ranks 3,2 -> b first despite a's huge bi score.
  assert.equal(rrfOrder(docs, 'bi', 'bm')[0].id, 'b');
});

test('MMR at lambda=1 is pure relevance; lower lambda buys coverage', () => {
  const pure = evaluatePipeline({ lambda: 1 });
  close(pure.mmr.ndcg, pure.rerank.ndcg, 1e-9);
  const diverse = evaluatePipeline({ lambda: 0.8 });
  assert.ok(diverse.mmr.coverage > diverse.rerank.coverage);
  assert.ok(diverse.mmr.ndcg < diverse.rerank.ndcg);
});

test('MMR skips a near-duplicate for a new subtopic', () => {
  // Similarity comes from embeddings, not the planted subtopic labels.
  const pool = [
    { grade: 3, sub: 0, hard: false, ce: 3, emb: [2, 0, 0] },
    { grade: 3, sub: 0, hard: false, ce: 2.9, emb: [1.9, 0.1, 0] },
    { grade: 2, sub: 1, hard: false, ce: 2.0, emb: [0, 2, 0] },
  ];
  const selected = mmrSelect(pool, 2, 0.5);
  assert.equal(selected[1].sub, 1);
  assert.ok(cosineSim(pool[0].emb, pool[1].emb) > 0.99);
  assert.ok(Math.abs(cosineSim(pool[0].emb, pool[2].emb)) < 1e-9);
});

test('MMR lambda too low collapses nDCG at shipped settings', () => {
  const pure = evaluatePipeline({ lambda: 0.9 });
  const collapsed = evaluatePipeline({ lambda: 0.5 });
  assert.ok(collapsed.mmr.ndcg < pure.rerank.ndcg - 0.3,
    `${collapsed.mmr.ndcg} vs ${pure.rerank.ndcg}`);
});

test('cross-encoder sigmoid is badly miscalibrated as a probability', () => {
  const bins = calibrationBins({});
  const mid = bins[2];
  assert.ok(mid.predicted > 0.4);
  assert.ok(mid.empirical < 0.05, `empirical ${mid.empirical}`);
  const top = bins[bins.length - 1];
  assert.ok(top.empirical > 0.7);
});

test('sandwich ordering beats relevance-descending under U-shaped weights', () => {
  close(positionWeight(0, 8), 1);
  close(positionWeight(7, 8), 1);
  assert.ok(positionWeight(3, 8) < 0.6);
  const order = orderingEvidence({});
  assert.ok(order.sandwich > order.descending);
});

test('a citation does not prove the claim; verifier threshold trades abstention', () => {
  const naive = groundingAt(-Infinity);
  assert.ok(naive.naiveCitationPrecision < 0.65);
  close(naive.answeredShare, 1);
  const strict = groundingAt(1.5);
  assert.ok(strict.citationPrecision > 0.9);
  assert.ok(strict.abstainShare > 0.4);
  const sweep = sweepThreshold();
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].answeredShare <= sweep[i - 1].answeredShare);
  }
});

test('deterministic across calls', () => {
  const a = evaluatePipeline({ depth: 30, k: 6, quality: 0.4 });
  const b = evaluatePipeline({ depth: 30, k: 6, quality: 0.4 });
  close(a.rerank.ndcg, b.rerank.ndcg, 1e-15);
  close(a.ceiling, b.ceiling, 1e-15);
});

test('fusion beats the better single retriever; a noise list hurts', () => {
  const r = evaluatePipeline({ depth: 50, k: 8, quality: 0.55 });
  // BM25 alone already beats the bi-encoder pool in this toy.
  assert.ok(r.bmCeiling > r.ceiling, `${r.bmCeiling} vs ${r.ceiling}`);
  assert.ok(r.rrfCeiling > r.bmCeiling + 0.1);
  assert.ok(r.scoreFusionCeiling > r.bmCeiling + 0.1);
  assert.ok(r.scoreFusionRerank.ndcg > r.rerank.ndcg + 0.05);
  // Equal-weight fusion with a pure-noise list dilutes the good list.
  assert.ok(r.rrfNoiseCeiling < r.ceiling - 0.05,
    `${r.rrfNoiseCeiling} vs ${r.ceiling}`);
  assert.ok(r.rrfNoiseRerank.ndcg < r.rerank.ndcg);
});

test('depth gains saturate: marginal recall per 100 ms falls', () => {
  const sweep = sweepDepth({});
  const marginals = sweep.slice(1).map((row) => row.marginalRecallPer100Ms);
  for (let i = 1; i < marginals.length; i += 1) {
    assert.ok(marginals[i] < marginals[i - 1], `${marginals}`);
  }
  assert.ok(marginals[marginals.length - 1] < 0.02);
});

test('citation recall falls as precision rises with the threshold', () => {
  const sweep = sweepThreshold();
  close(groundingAt(-Infinity).citationRecall, 1);
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].citationRecall <= sweep[i - 1].citationRecall + 1e-12);
    assert.ok(sweep[i].citationPrecision >= sweep[i - 1].citationPrecision - 1e-12);
  }
  const mid = groundingAt(0.5);
  assert.ok(mid.citationPrecision > 0.8 && mid.citationRecall > 0.9);
  const strict = groundingAt(2);
  assert.ok(strict.citationPrecision > 0.95 && strict.citationRecall < 0.65);
});

test('a pool shallower than k cannot fill the context', () => {
  assert.equal(evaluatePipeline({ depth: 5, k: 20 }).contextTokens, 5 * 180);
  assert.equal(evaluatePipeline({ depth: 50, k: 8 }).contextTokens, 8 * 180);
});

test('buildClaims honours its size argument', () => {
  assert.equal(buildClaims(600).length, 600);
  assert.equal(buildClaims(50).length, 50);
  assert.equal(buildClaims(600).length, 600);
});
