import React, { useMemo, useState } from 'react';
import { CheckCircle2, PackageOpen, RotateCcw, Scissors, SlidersHorizontal } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  CORPUS,
  QUERIES,
  SENTENCE_INDEX,
  runPipeline,
  sweepChunkSizes,
} from './ragChunkingModel';

const DEFAULTS = {
  queryId: 'q-deletion',
  strategy: 'fixed',
  size: 2,
  overlap: 0,
  topK: 3,
  budget: 55,
  useMetadata: false,
  useMmr: false,
  parentExpand: false,
  edgeOrder: false,
};

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-700">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-orange-600" />
      {label}
    </label>
  );
}

function SweepChart({ rows }) {
  const width = 560;
  const height = 210;
  const pad = { left: 44, right: 14, top: 14, bottom: 34 };
  const scaleX = (size) => pad.left + ((size - 1) / 5) * (width - pad.left - pad.right);
  const scaleY = (value) => height - pad.bottom - value * (height - pad.top - pad.bottom);
  const series = [
    { label: 'coverage', color: '#ea580c', points: rows.map((r) => [r.size, r.coverage]) },
    { label: 'answer intact', color: '#0f766e', points: rows.map((r) => [r.size, r.intactRate]) },
    { label: 'precision', color: '#64748b', points: rows.map((r) => [r.size, r.precision]) },
  ];
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[480px] w-full" role="img" aria-label="Coverage, intactness and precision by chunk size">
        {[0, 0.5, 1].map((value) => (
          <g key={value}>
            <line x1={pad.left} x2={width - pad.right} y1={scaleY(value)} y2={scaleY(value)} stroke="#e2e8f0" />
            <text x={pad.left - 6} y={scaleY(value) + 4} textAnchor="end" fontSize="11" fill="#64748b">{value.toFixed(1)}</text>
          </g>
        ))}
        {series.map((item) => (
          <g key={item.label}>
            <polyline fill="none" stroke={item.color} strokeWidth="2.5" points={item.points.map(([x, y]) => `${scaleX(x)},${scaleY(y)}`).join(' ')} />
            {item.points.map(([x, y]) => <circle key={x} cx={scaleX(x)} cy={scaleY(y)} r="3.5" fill={item.color} />)}
          </g>
        ))}
        {rows.map((row) => (
          <text key={row.size} x={scaleX(row.size)} y={height - 12} textAnchor="middle" fontSize="11" fill="#64748b">{row.size}</text>
        ))}
        <text x={width - pad.right} y={height - 12} textAnchor="end" fontSize="11" fill="#64748b">sentences / chunk</text>
      </svg>
      <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-700">
        {series.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-2">
            <span className="inline-block h-1 w-6 rounded" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

const CONCEPTS = [
  {
    title: 'Chunking strategies',
    body: 'Fixed windows are simple and predictable. Structural chunking respects headings, tables and code blocks. Semantic chunking breaks where embedding similarity drops. Recursive splitters try large separators first, then smaller ones. All of them trade answer intactness against dilution.',
  },
  {
    title: 'Small-to-big (parent-child)',
    body: 'Index small child chunks so retrieval scores stay sharp, then expand each hit to its parent section for generation. The toggle above deduplicates expanded sentences, so redundancy drops to zero while coverage holds.',
  },
  {
    title: 'Metadata and headers',
    body: 'Prepending document title and section heading helps chunks match queries that name the topic, and gives the generator provenance. It also costs tokens on every chunk. In this toy it helps the rate-limit query and hurts precision elsewhere.',
  },
  {
    title: 'Hybrid retrieval and reranking',
    body: 'BM25 catches exact terms, codes and numbers; dense embeddings catch paraphrase. Production systems usually fuse both, retrieve a wide candidate set, then rerank. That machinery sits on top of chunking: it cannot recover an answer the chunks split apart.',
    href: '../rag-reranking-grounding/',
    link: 'Reranking and grounding',
  },
  {
    title: 'Lost in the middle',
    body: 'Generators use evidence at the start and end of a long context more reliably than evidence buried in the middle. Ordering packed chunks best-at-the-edges is a cheap mitigation; shrinking the context is the real fix.',
  },
  {
    title: 'What to measure',
    body: 'Recall@k asks whether gold evidence was retrieved. Context coverage asks whether it survived packing. Precision asks how much of the paid context is evidence. Faithfulness asks whether the generated answer actually used it. These fail independently, so measure them separately.',
    href: '../rag-retrieval-evaluation/',
    link: 'Retrieval evaluation',
  },
];

export default function RagChunkingContextAnimation() {
  const [state, setState] = useState(DEFAULTS);
  const [answer, setAnswer] = useState(null);
  const set = (patch) => setState((prev) => ({ ...prev, ...patch }));
  const query = QUERIES.find((q) => q.id === state.queryId);
  const overlap = Math.min(state.overlap, state.size - 1);

  const result = useMemo(() => runPipeline({
    query,
    size: state.size,
    overlap,
    strategy: state.strategy,
    topK: state.topK,
    budget: state.budget,
    useMetadata: state.useMetadata,
    useMmr: state.useMmr,
    parentExpand: state.parentExpand,
  }), [query, state, overlap]);

  const sweep = useMemo(
    () => sweepChunkSizes({ overlap, strategy: state.strategy, topK: state.topK, budget: state.budget }),
    [overlap, state.strategy, state.topK, state.budget],
  );

  const rescue = useMemo(() => ({
    without: runPipeline({ query, size: 2, overlap: 0, strategy: 'fixed', topK: 3, budget: 55 }).metrics,
    with: runPipeline({ query, size: 2, overlap: 1, strategy: 'fixed', topK: 3, budget: 55 }).metrics,
  }), [query]);

  const goldDoc = CORPUS.find((doc) => doc.id === query.goldDoc);
  const docChunks = result.chunks.filter((chunk) => chunk.docId === query.goldDoc);
  const packedChunks = result.packed.filter((chunk) => chunk.packed);
  const orderedContext = state.edgeOrder
    ? [...packedChunks.filter((_, i) => i % 2 === 0), ...packedChunks.filter((_, i) => i % 2 === 1).reverse()]
    : packedChunks;
  const { metrics } = result;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-orange-700">RAG document preparation</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">RAG Chunking And Context Packing</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              Chunking decides what retrieval can find intact. Packing decides which retrieved chunks survive the
              token budget. This toy corpus has five short documents, planted two-sentence answer spans and
              keyword-rich distractors. Retrieval is real BM25 over whatever chunks your settings produce, so every
              metric below is measured, not scripted. Token counts are word counts.
            </p>
          </div>
          <button type="button" onClick={() => setState(DEFAULTS)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
            <RotateCcw size={16} />
            Reset
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {QUERIES.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => set({ queryId: q.id })}
              className={`rounded-lg border px-3 py-2 text-sm font-bold ${q.id === state.queryId ? 'border-orange-600 bg-orange-50 text-orange-900' : 'border-slate-300 bg-white text-slate-700'}`}
            >
              “{q.text}”
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-600">{query.note}</p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <SlidersHorizontal size={16} />
          Pipeline controls
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Strategy
            <select value={state.strategy} onChange={(event) => set({ strategy: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="fixed">Fixed window (crosses headings)</option>
              <option value="structural">Structural (respect headings)</option>
              <option value="semantic">Semantic (break on topic change)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Chunk size: {state.size} sentence{state.size > 1 ? 's' : ''}
            <input min="1" max="6" step="1" type="range" value={state.size} onChange={(event) => set({ size: Number(event.target.value) })} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Overlap: {overlap} sentence{overlap === 1 ? '' : 's'}{state.strategy === 'semantic' ? ' (ignored)' : ''}
            <input min="0" max="2" step="1" type="range" value={state.overlap} onChange={(event) => set({ overlap: Number(event.target.value) })} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Top-k retrieved: {state.topK}
            <input min="1" max="5" step="1" type="range" value={state.topK} onChange={(event) => set({ topK: Number(event.target.value) })} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Context budget: {state.budget} tokens
            <input min="30" max="100" step="5" type="range" value={state.budget} onChange={(event) => set({ budget: Number(event.target.value) })} />
          </label>
          <div className="grid content-start gap-2">
            <Toggle label="Metadata headers (title > section)" checked={state.useMetadata} onChange={(v) => set({ useMetadata: v })} />
            <Toggle label="MMR diversity (λ = 0.8)" checked={state.useMmr} onChange={(v) => set({ useMmr: v })} />
            <Toggle label="Parent expansion (small-to-big)" checked={state.parentExpand} onChange={(v) => set({ parentExpand: v })} />
            <Toggle label="Best-at-the-edges ordering" checked={state.edgeOrder} onChange={(v) => set({ edgeOrder: v })} />
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="Recall@k" value={`${Math.round(metrics.recallAtK * 100)}%`} detail="gold sentences retrieved" />
        <Stat label="Coverage" value={`${Math.round(metrics.coverage * 100)}%`} detail="gold sentences packed" />
        <Stat label="Answer intact" value={metrics.intact ? 'yes' : 'no'} detail="one chunk holds both halves" />
        <Stat label="Precision" value={`${Math.round(metrics.precision * 100)}%`} detail="paid tokens that are evidence" />
        <Stat label="Redundancy" value={`${Math.round(metrics.redundancy * 100)}%`} detail="paid tokens duplicated" />
        <Stat label="Context" value={`${metrics.contextTokens}/${state.budget}`} detail={`${result.chunks.length} chunks indexed`} />
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Context budget</h3>
        <div className="mt-3 flex h-8 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50" role="img" aria-label={`${metrics.contextTokens} of ${state.budget} tokens used`}>
          {packedChunks.map((chunk, index) => (
            <div
              key={`${chunk.id}-${index}`}
              className={chunk.sentenceIds.some((id) => query.goldSentenceIds.includes(id)) ? 'bg-orange-500' : 'bg-slate-300'}
              style={{ width: `${(chunk.cost / state.budget) * 100}%` }}
              title={`${chunk.docTitle}: ${chunk.cost} tokens`}
            />
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Orange segments contain gold evidence. The rest is paid context the generator must read past — and answer
          space, instructions and the question still have to fit in the real window.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold text-slate-700">
          {orderedContext.map((chunk, index) => (
            <span key={`${chunk.id}-${index}`} className="rounded border border-slate-300 bg-white px-2 py-1">
              {index + 1}. {chunk.docTitle} · {chunk.section} ({chunk.cost} tok)
            </span>
          ))}
          {orderedContext.length === 0 && <span>Nothing packed — every retrieved chunk exceeded the budget.</span>}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Scissors size={16} />
            Chunk boundaries in “{goldDoc.title}”
          </h3>
          <div className="mt-4 grid gap-3">
            {docChunks.map((chunk) => (
              <div key={chunk.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-black uppercase tracking-wide text-slate-500">
                  {chunk.section} · {chunk.tokens} tokens
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-800">
                  {chunk.sentenceIds.map((id) => (
                    <span key={id} className={query.goldSentenceIds.includes(id) ? 'rounded bg-orange-100 px-1 font-semibold text-orange-950' : ''}>
                      {SENTENCE_INDEX.get(id).text}{' '}
                    </span>
                  ))}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-600">
            Highlighted sentences are the planted answer. If no single chunk contains both, retrieval must surface
            two chunks and the generator must stitch them — possible, but fragile.
          </p>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <PackageOpen size={16} />
            Retrieved and packed (BM25)
          </h3>
          <div className="mt-4 space-y-3">
            {result.packed.map((chunk, index) => (
              <div key={`${chunk.id}-${index}`} className={`rounded-lg border p-3 ${chunk.packed ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                <p className="text-xs font-black uppercase tracking-wide">
                  #{index + 1} · score {chunk.score.toFixed(2)} · {chunk.cost} tokens · {chunk.packed ? 'packed' : 'dropped: over budget'}
                  {chunk.duplicate ? ' · already in context' : ''}
                </p>
                <p className="mt-1 text-xs font-bold text-slate-500">{chunk.header}</p>
                <p className="mt-2 text-sm leading-6">
                  {chunk.sentenceIds.map((id) => SENTENCE_INDEX.get(id).text).join(' ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
            Chunk-size sweep, all four queries (overlap {overlap}, k={state.topK}, budget {state.budget})
          </h3>
          <div className="mt-3">
            <SweepChart rows={sweep} />
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            At the default budget the sweet spot is around three sentences: one-sentence chunks are precise but
            fragment every answer, and six-sentence chunks are so expensive that coverage collapses when they do
            not fit. The optimum moves with budget, top-k and answer length — sweep it on your own corpus, with
            labelled queries, instead of copying a number from a blog post.
          </p>
        </div>
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-5 text-orange-950">
          <h3 className="text-sm font-black uppercase tracking-wide text-orange-700">Boundary rescue, measured</h3>
          <p className="mt-3 text-sm leading-6">
            For this query at chunk size 2, fixed windows, k=3, budget 55:
          </p>
          <ul className="mt-3 space-y-2 text-sm leading-6">
            <li>
              <strong>Overlap 0:</strong> coverage {Math.round(rescue.without.coverage * 100)}%, answer intact{' '}
              {rescue.without.intact ? 'yes' : 'no'}, redundancy {Math.round(rescue.without.redundancy * 100)}%.
            </li>
            <li>
              <strong>Overlap 1:</strong> coverage {Math.round(rescue.with.coverage * 100)}%, answer intact{' '}
              {rescue.with.intact ? 'yes' : 'no'}, redundancy {Math.round(rescue.with.redundancy * 100)}%.
            </li>
          </ul>
          <p className="mt-3 text-sm leading-6">
            Overlap buys intactness by indexing some sentences twice and paying for duplicates in context. MMR and
            parent expansion attack that cost from the selection side; structural boundaries often remove the need
            for overlap in the first place.
          </p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CONCEPTS.map((concept) => (
          <div key={concept.title} className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-700">{concept.title}</h3>
            <p className="mt-3 text-sm leading-6 text-slate-700">{concept.body}</p>
            {concept.href && (
              <a href={concept.href} className="mt-3 inline-block text-sm font-bold text-orange-700 underline">
                {concept.link}
              </a>
            )}
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-800">
          Recall@k is 100% but the answer is still wrong. Which packing-stage quantity could explain it?
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            'Coverage: the gold chunk was retrieved but dropped by the token budget',
            'Embedding dimension: the vectors are too short',
            'Temperature: sampling is too random',
          ].map((option, index) => (
            <button
              key={option}
              type="button"
              onClick={() => setAnswer(index)}
              className={`rounded-lg border px-3 py-2 text-left text-sm font-bold ${answer === index ? (index === 0 ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-rose-400 bg-rose-50 text-rose-900') : 'border-slate-300 bg-white text-slate-700'}`}
            >
              {option}
            </button>
          ))}
        </div>
        {answer !== null && (
          <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-slate-700">
            <CheckCircle2 size={16} className="mt-1 shrink-0 text-emerald-600" />
            Retrieval and packing are separate gates. Evidence can rank in top-k and still never reach the generator
            if larger or duplicated chunks exhaust the budget first — which is why coverage, not just recall@k, is
            the number to watch.
          </p>
        )}
        <p className="mt-4 text-sm text-slate-600">
          Sibling pages:{' '}
          <a href="../rag/" className="font-bold text-orange-700 underline">RAG overview</a>,{' '}
          <a href="../rag-vector-indexing/" className="font-bold text-orange-700 underline">vector indexing</a>,{' '}
          <a href="../rag-failure-modes/" className="font-bold text-orange-700 underline">failure modes</a>.
        </p>
      </section>

      <AssessmentPanel lessonId="rag-chunking-context" title="RAG Chunking And Context Packing check" />
    </div>
  );
}
