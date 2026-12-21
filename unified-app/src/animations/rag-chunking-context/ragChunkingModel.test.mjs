import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORPUS,
  QUERIES,
  assembleContext,
  bm25Rank,
  chunkCorpus,
  evaluate,
  mmrSelect,
  runPipeline,
  sweepChunkSizes,
} from './ragChunkingModel.js';

const totalSentences = CORPUS.reduce(
  (sum, doc) => sum + doc.sections.reduce((s, section) => s + section.sentences.length, 0),
  0,
);

test('fixed chunking covers every sentence; overlap duplicates sentences', () => {
  const noOverlap = chunkCorpus({ size: 2, overlap: 0 });
  const covered = new Set(noOverlap.flatMap((c) => c.sentenceIds));
  assert.equal(covered.size, totalSentences);
  const withOverlap = chunkCorpus({ size: 2, overlap: 1 });
  const slots = withOverlap.reduce((sum, c) => sum + c.sentenceIds.length, 0);
  assert.ok(withOverlap.length > noOverlap.length);
  assert.ok(slots > totalSentences, 'overlap pays for repeated sentences');
});

test('structural chunks never cross a section; semantic chunks never cross a topic', () => {
  for (const chunk of chunkCorpus({ size: 4, overlap: 1, strategy: 'structural' })) {
    const sections = new Set(chunk.sentenceIds.map((id) => {
      for (const doc of CORPUS) {
        for (const section of doc.sections) {
          if (section.sentences.some((s) => s.id === id)) return `${doc.id}/${section.name}`;
        }
      }
      return '?';
    }));
    assert.equal(sections.size, 1);
  }
  for (const chunk of chunkCorpus({ size: 4, strategy: 'semantic' })) {
    const topics = new Set();
    for (const doc of CORPUS) {
      for (const section of doc.sections) {
        section.sentences.forEach((s) => { if (chunk.sentenceIds.includes(s.id)) topics.add(s.topic); });
      }
    }
    assert.equal(topics.size, 1);
  }
});

test('BM25 ranks a gold-bearing chunk first for every query at size 2 overlap 1', () => {
  const chunks = chunkCorpus({ size: 2, overlap: 1 });
  for (const query of QUERIES) {
    const ranked = bm25Rank(chunks, query.text);
    assert.ok(
      query.goldSentenceIds.every((id) => ranked[0].sentenceIds.includes(id)),
      `${query.id}: top chunk ${ranked[0].sentenceIds} should contain the whole gold span`,
    );
    assert.ok(ranked[0].score > ranked[1].score);
  }
});

test('overlap rescues the split answer: intact at size 2 only with overlap', () => {
  for (const query of QUERIES.slice(1)) {
    const split = runPipeline({ query, size: 2, overlap: 0, strategy: 'fixed', topK: 3, budget: 55 });
    const rescued = runPipeline({ query, size: 2, overlap: 1, strategy: 'fixed', topK: 3, budget: 55 });
    assert.equal(split.metrics.intact, false, `${query.id} should be fragmented without overlap`);
    assert.equal(rescued.metrics.intact, true, `${query.id} should be intact with overlap`);
    assert.ok(rescued.metrics.redundancy > 0, 'the rescue is paid for in duplicated tokens');
  }
});

test('single-sentence chunks fragment every answer but stay precise', () => {
  const sweep = sweepChunkSizes({ overlap: 0, topK: 3, budget: 55 });
  assert.equal(sweep[0].intactRate, 0);
  assert.equal(sweep[0].coverage, 1);
  assert.ok(sweep[0].precision > sweep[3].precision);
});

test('oversized chunks blow the budget and coverage collapses', () => {
  const sweep = sweepChunkSizes({ overlap: 0, topK: 3, budget: 55 });
  const best = Math.max(...sweep.map((r) => r.coverage));
  assert.equal(best, 1);
  assert.ok(sweep[5].coverage < 0.5, `size 6 coverage ${sweep[5].coverage}`);
  assert.ok(sweep[2].intactRate === 1 && sweep[2].coverage === 1, 'size 3 is the sweet spot here');
});

test('budget packing drops chunks that do not fit and never overspends', () => {
  const query = QUERIES[0];
  const chunks = chunkCorpus({ size: 3, overlap: 1 });
  const ranked = bm25Rank(chunks, query.text);
  const assembly = assembleContext(ranked, { topK: 5, budget: 40 });
  assert.ok(assembly.usedTokens <= 40);
  assert.ok(assembly.packed.some((c) => !c.packed));
  const metrics = evaluate(query, assembly);
  assert.ok(metrics.precision <= 1 && metrics.coverage <= 1);
});

test('parent expansion removes redundancy and keeps coverage', () => {
  let plainPrecision = 0;
  let expandedPrecision = 0;
  for (const query of QUERIES) {
    const plain = runPipeline({ query, size: 2, overlap: 1, strategy: 'fixed', topK: 3, budget: 65 });
    const expanded = runPipeline({
      query, size: 2, overlap: 1, strategy: 'fixed', topK: 3, budget: 65, parentExpand: true,
    });
    assert.equal(expanded.metrics.redundancy, 0);
    assert.ok(expanded.metrics.coverage >= plain.metrics.coverage);
    plainPrecision += plain.metrics.precision;
    expandedPrecision += expanded.metrics.precision;
  }
  assert.ok(expandedPrecision > plainPrecision, 'mean precision improves with expansion');
});

test('MMR at lambda 0.8 reduces duplicated sentences in the selection', () => {
  const chunks = chunkCorpus({ size: 2, overlap: 1 });
  let plainDupes = 0;
  let mmrDupes = 0;
  for (const query of QUERIES) {
    const ranked = bm25Rank(chunks, query.text);
    const countDupes = (selection) => {
      const ids = selection.flatMap((c) => c.sentenceIds);
      return ids.length - new Set(ids).size;
    };
    plainDupes += countDupes(ranked.slice(0, 3));
    mmrDupes += countDupes(mmrSelect(ranked, 3, 0.8));
  }
  assert.ok(mmrDupes < plainDupes, `mmr ${mmrDupes} vs plain ${plainDupes}`);
});

test('metadata headers cost tokens', () => {
  const query = QUERIES[3];
  const plain = runPipeline({ query, size: 2, overlap: 1, strategy: 'fixed', topK: 3, budget: 90 });
  const meta = runPipeline({
    query, size: 2, overlap: 1, strategy: 'fixed', topK: 3, budget: 90, useMetadata: true,
  });
  assert.ok(meta.ranked[0].cost > meta.ranked[0].tokens);
  assert.equal(meta.metrics.coverage, 1);
  assert.equal(plain.metrics.coverage, 1);
});

test('sweep is deterministic and invalid inputs throw', () => {
  assert.deepEqual(sweepChunkSizes({}), sweepChunkSizes({}));
  assert.throws(() => chunkCorpus({ size: 0 }), RangeError);
  assert.throws(() => chunkCorpus({ size: 2, overlap: 2 }), RangeError);
  assert.throws(() => chunkCorpus({ strategy: 'nope' }), RangeError);
});
