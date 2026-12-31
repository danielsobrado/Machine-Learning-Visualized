import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack,
  ControlBench,
  Formula,
  Note,
  NoteRow,
  Plate,
  Readouts,
  Slider,
} from '../_shared/notebook';
import {
  CORPUS,
  REL,
  calibrationBins,
  evaluatePipeline,
  groundingAt,
  orderingEvidence,
  sweepDepth,
  sweepThreshold,
} from './ragRerankModel.js';

const pct = (v) => `${(v * 100).toFixed(1)}%`;
const num = (v) => v.toFixed(3);

const DEFAULTS = { depth: 50, k: 8, quality: 0.55, lambda: 0.9, threshold: 0.5 };

function StrategyRow({ label, m, ceiling }) {
  return (
    <tr className="border-b border-slate-200">
      <td className="py-2 pr-3 font-semibold">{label}</td>
      <td className="py-2 pr-3 tabular-nums">{pct(m.recall)}</td>
      <td className="py-2 pr-3 tabular-nums">{pct(m.precision)}</td>
      <td className="py-2 pr-3 tabular-nums">{num(m.ndcg)}</td>
      <td className="py-2 pr-3 tabular-nums">{pct(m.coverage)}</td>
      <td className="py-2 tabular-nums">{pct(m.hardShare)}</td>
      {ceiling !== undefined && <td className="py-2 tabular-nums">{pct(ceiling)}</td>}
    </tr>
  );
}

export default function RagRerankingGroundingAnimation() {
  const [params, setParams] = useState(DEFAULTS);
  const update = (key, value) => setParams((c) => ({ ...c, [key]: value }));
  const { depth, k, quality, lambda, threshold } = params;

  const result = useMemo(
    () => evaluatePipeline({ depth, k, quality, lambda }),
    [depth, k, quality, lambda],
  );
  const depthSweep = useMemo(() => sweepDepth({ k, quality }), [k, quality]);
  const bins = useMemo(() => calibrationBins({ depth, quality }), [depth, quality]);
  const ordering = useMemo(
    () => orderingEvidence({ depth, k, quality }),
    [depth, k, quality],
  );
  const grounding = useMemo(() => groundingAt(threshold), [threshold]);
  const thresholdSweep = useMemo(() => sweepThreshold(), []);

  return (
    <div className="nb-lesson">
      <Plate
        label="Two-stage retrieval lab"
        title="RAG Reranking & Grounding"
        note={`Seeded toy: 160 queries over a ${CORPUS}-document corpus, ${REL} relevant documents each (grades 1–3, top grades near-duplicates of one subtopic) plus hard negatives that share vocabulary but answer a different question. The three scorers are planted-signal stand-ins, not trained models; every strategy sees identical documents and noise draws, and only the labelled oracle sees the grades.`}
      >
        <NoteRow>
          <Note label="Stage 1" title="Bi-encoder retrieves cheaply">
            <p>Query and document are embedded separately, so the whole corpus is searchable — but the scorer never reads them together and hard negatives look relevant.</p>
          </Note>
          <Note label="Stage 2" title="Cross-encoder reads pairs">
            <p>Query and document go through one model together: far more accurate per document, far too slow for the whole corpus. It only reorders the candidate pool.</p>
          </Note>
          <Note label="Ceiling" title="A reranker cannot fix recall">
            <p>Final recall is bounded by candidate recall. A relevant document stage 1 missed is not in the pool, and no reranker quality brings it back.</p>
          </Note>
        </NoteRow>
      </Plate>

      <ControlBench
        label="Pipeline controls"
        actions={<button type="button" className="nb-reset" onClick={() => setParams(DEFAULTS)}>Reset</button>}
      >
        <Slider label="Candidate depth" value={depth} min={5} max={200} step={5} help="Pool size handed to the cross-encoder. Latency grows linearly." onChange={(v) => update('depth', v)} />
        <Slider label="Final context k" value={k} min={3} max={20} step={1} help="Chunks that reach the generator." onChange={(v) => update('k', v)} />
        <Slider label="Reranker quality" value={quality} min={0} max={1} step={0.05} format={(v) => v.toFixed(2)} help="Scales cross-encoder signal, shrinks its noise. Even 0 keeps weak signal." onChange={(v) => update('quality', v)} />
        <Slider label="MMR λ (relevance weight)" value={lambda} min={0.5} max={1} step={0.05} format={(v) => v.toFixed(2)} help="λ=1 is pure relevance; lower trades nDCG for subtopic coverage." onChange={(v) => update('lambda', v)} />
        <Slider label="Verifier threshold τ" value={threshold} min={-2} max={3} step={0.25} format={(v) => v.toFixed(2)} help="Answer only claims whose citation entailment score clears τ." onChange={(v) => update('threshold', v)} />
      </ControlBench>

      <Plate label="1 · The ceiling" title="What the pool allows, what the reranker achieves">
        <Readouts columns={4} items={[
          { label: 'Candidate recall (ceiling)', value: pct(result.ceiling), detail: `relevant docs inside the top-${depth} pool` },
          { label: 'Final recall@k', value: pct(result.rerank.recall), detail: 'cannot exceed the ceiling' },
          { label: 'Oracle nDCG@k', value: num(result.oracle.ndcg), detail: 'best possible ordering of this pool' },
          { label: 'Latency (stated model)', value: `${result.latencyMs.toFixed(0)} ms`, detail: `6 ms stage 1 + ${depth} × 1.1 ms cross-encoder · ${result.contextTokens} context tokens` },
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left">
                <th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Recall@k</th>
                <th className="py-2 pr-3">Precision@k</th><th className="py-2 pr-3">nDCG@k</th>
                <th className="py-2 pr-3">Subtopic coverage</th><th className="py-2">Hard negatives in top-k</th>
              </tr>
            </thead>
            <tbody>
              <StrategyRow label="First stage only" m={result.first} />
              <StrategyRow label="Cross-encoder rerank" m={result.rerank} />
              <StrategyRow label="RRF pool + rerank" m={result.rrfRerank} />
              <StrategyRow label="MMR after rerank" m={result.mmr} />
              <StrategyRow label="Oracle ordering of pool" m={result.oracle} />
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Hard negatives are {pct(result.hardInPool)} of the candidate pool and {pct(result.first.hardShare)} of the
          first-stage top-{k}; the cross-encoder cuts them to {pct(result.rerank.hardShare)} because it reads the
          query and document together and can see the negation, the wrong entity, the different question.
        </p>
      </Plate>

      <div className="nb-split">
        <Plate label="2 · Depth sweep" title="Deeper pool, linear latency, saturating gains">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left">
                  <th className="py-2 pr-3">Depth</th><th className="py-2 pr-3">Ceiling</th>
                  <th className="py-2 pr-3">RRF ceiling</th><th className="py-2 pr-3">Recall@k</th>
                  <th className="py-2 pr-3">nDCG@k</th><th className="py-2 pr-3">Latency</th>
                  <th className="py-2">Recall gain / +100 ms</th>
                </tr>
              </thead>
              <tbody>
                {depthSweep.map((row) => (
                  <tr key={row.depth} className={`border-b border-slate-200 ${row.depth === depth ? 'font-bold' : ''}`}>
                    <td className="py-2 pr-3 tabular-nums">{row.depth}</td>
                    <td className="py-2 pr-3 tabular-nums">{pct(row.ceiling)}</td>
                    <td className="py-2 pr-3 tabular-nums">{pct(row.rrfCeiling)}</td>
                    <td className="py-2 pr-3 tabular-nums">{pct(row.recall)}</td>
                    <td className="py-2 pr-3 tabular-nums">{num(row.ndcg)}</td>
                    <td className="py-2 pr-3 tabular-nums">{row.latencyMs.toFixed(0)} ms</td>
                    <td className="py-2 tabular-nums">{row.marginalRecallPer100Ms === null ? '—' : pct(row.marginalRecallPer100Ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Drop reranker quality to ~0.15 and deepen the pool: nDCG falls as depth grows. A weak reranker given
            more candidates mostly gets more chances to promote noise. Depth and reranker quality are one decision.
          </p>
        </Plate>

        <Plate label="3 · Fusion" title="RRF raises the ceiling before reranking">
          <Formula lines={[
            'RRF(d) = Σ_lists 1 / (60 + rank_list(d))',
            'rank-based: BM25 and cosine scores never share a scale',
          ]} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left">
                  <th className="py-2 pr-3">Candidate pool (top-{depth})</th>
                  <th className="py-2 pr-3">Ceiling</th><th className="py-2">nDCG@k after rerank</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Bi-encoder only', result.ceiling, result.rerank.ndcg],
                  ['BM25 only', result.bmCeiling, result.bmRerank.ndcg],
                  ['RRF (bi + BM25)', result.rrfCeiling, result.rrfRerank.ndcg],
                  ['z-score fusion (bi + BM25)', result.scoreFusionCeiling, result.scoreFusionRerank.ndcg],
                  ['RRF (bi + pure-noise list)', result.rrfNoiseCeiling, result.rrfNoiseRerank.ndcg],
                ].map(([label, ceiling, ndcg]) => (
                  <tr key={label} className="border-b border-slate-200">
                    <td className="py-2 pr-3 font-semibold">{label}</td>
                    <td className="py-2 pr-3 tabular-nums">{pct(ceiling)}</td>
                    <td className="py-2 tabular-nums">{num(ndcg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Exact-term documents (IDs, error codes) are weak in embedding space and strong lexically; paraphrases
            are the reverse, so fusion beats even the better single retriever here — BM25 alone already beats the
            bi-encoder pool. Score fusion needs each list z-normalised first (here over the toy corpus; in
            production over the retrieved lists) and then matches RRF. But fusion is not free insurance: fusing
            the bi-encoder with a pure-noise list at equal weight drags the ceiling below the bi-encoder alone.
            A weak second retriever needs a small weight or none. Same depth means the same cross-encoder cost;
            the extra first-stage list is cheap, not free.
          </p>
        </Plate>
      </div>

      <div className="nb-split">
        <Plate label="4 · Diversity" title="MMR: duplicates crowd out subtopics">
          <Formula lines={['MMR(d) = λ·rel(d) − (1−λ)·max_{s∈selected} sim(d, s)']} />
          <Readouts columns={3} items={[
            { label: 'Coverage, pure rerank', value: pct(result.rerank.coverage), detail: 'subtopics present in top-k' },
            { label: 'Coverage, MMR', value: pct(result.mmr.coverage), detail: `at λ=${lambda.toFixed(2)}` },
            { label: 'nDCG cost', value: num(result.rerank.ndcg - result.mmr.ndcg), detail: 'relevance paid for coverage' },
          ]} />
          <p className="mt-3 text-sm leading-6 text-slate-700">
            The highest-graded documents here are near-duplicates of one subtopic, so pure relevance fills the
            context with copies. Similarity is the cosine between document embeddings, never the planted
            subtopic labels. Whether coverage is worth the nDCG depends on the question: one fact needed, or
            a survey of aspects? Push λ towards 0.5 and watch nDCG collapse: the similarity penalty then
            outweighs relevance differences and MMR starts picking merely-different documents. λ only means
            something relative to the scales of its two terms.
          </p>
        </Plate>

        <Plate label="5 · Context order" title="Lost in the middle">
          <Readouts columns={2} items={[
            { label: 'Evidence, relevance-descending', value: ordering.descending.toFixed(1), detail: 'grade mass × U-shaped position weight' },
            { label: 'Evidence, best at both ends', value: ordering.sandwich.toFixed(1), detail: 'same chunks, reordered only' },
          ]} />
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Generators use the start and end of a long context more reliably than the middle (stated toy weights:
            1.0 at the ends, 0.55 in the centre). Ordering the same top-{k} with the strongest chunks at both ends
            recovers evidence that descending order buries.
          </p>
        </Plate>
      </div>

      <Plate label="6 · Score calibration" title="A cross-encoder logit is not a probability">
        <div className="nb-bar-stack">
          {bins.map((bin) => (
            <BarTrack
              key={bin.range}
              label={`sigmoid(ce) ${bin.range} · n=${bin.n} · predicted ${bin.predicted === null ? '—' : pct(bin.predicted)}`}
              value={bin.empirical === null ? '—' : pct(bin.empirical)}
              width={(bin.empirical ?? 0) * 100}
              tone="accent"
            />
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Bars are the empirical relevant rate inside each sigmoid(score) bin. A score that reads as “50% likely
          relevant” is relevant far less often — the pool base rate is low and the logit was never trained as a
          probability. Thresholding raw scores for abstention inherits this gap; calibrate on labelled data first,
          and expect the right threshold to move with the pool.
        </p>
      </Plate>

      <Plate
        label="7 · Grounding"
        title="A citation does not prove the claim"
        note="Seeded claims each carry a citation. The cited chunk supports 55% of them, partly supports 15%, contradicts 10%, and is unrelated to 20%. A noisy verifier scores entailment; τ decides which claims ship."
      >
        <Readouts columns={4} items={[
          { label: 'Citation precision, no verifier', value: pct(grounding.naiveCitationPrecision), detail: 'every claim ships with its citation' },
          { label: 'Citation precision at τ', value: grounding.citationPrecision === null ? '—' : pct(grounding.citationPrecision), detail: 'answered claims actually supported' },
          { label: 'Citation recall at τ', value: grounding.citationRecall === null ? '—' : pct(grounding.citationRecall), detail: 'supported claims that survive τ' },
          { label: 'Answered', value: pct(grounding.answeredShare), detail: `${pct(grounding.abstainShare)} abstained for lack of support` },
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left">
                <th className="py-2 pr-3">τ</th><th className="py-2 pr-3">Answered</th>
                <th className="py-2 pr-3">Citation precision</th><th className="py-2 pr-3">Citation recall</th>
                <th className="py-2">Unsupported among answered</th>
              </tr>
            </thead>
            <tbody>
              {thresholdSweep.map((row) => (
                <tr key={row.threshold} className={`border-b border-slate-200 ${row.threshold === threshold ? 'font-bold' : ''}`}>
                  <td className="py-2 pr-3 tabular-nums">{row.threshold.toFixed(1)}</td>
                  <td className="py-2 pr-3 tabular-nums">{pct(row.answeredShare)}</td>
                  <td className="py-2 pr-3 tabular-nums">{row.citationPrecision === null ? '—' : pct(row.citationPrecision)}</td>
                  <td className="py-2 pr-3 tabular-nums">{row.citationRecall === null ? '—' : pct(row.citationRecall)}</td>
                  <td className="py-2 tabular-nums">{row.unsupportedShare === null ? '—' : pct(row.unsupportedShare)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <NoteRow>
          <Note label="Entailment" title="Check the claim against the chunk">
            <p>Grounding is a claim-level entailment test, not the presence of a bracketed number. Partial support and contradiction both wear citations.</p>
          </Note>
          <Note label="Abstention" title="Refusing is a feature">
            <p>Raising τ buys citation precision with abstentions and lost citation recall — supported claims withheld too. Coverage against accuracy: the right point depends on the cost of a wrong claim against the cost of no answer. Only fully supported counts as supported here; partial support is unsupported.</p>
          </Note>
          <Note label="Upstream" title="Missing evidence stays missing">
            <p>If no chunk in the pool supports the claim, the verifier can only abstain. Fixing that is a recall problem — depth, fusion, chunking — not a grounding problem.</p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “Our answers cite sources and we added a strong reranker, so grounding is handled.” Both halves fail:
          the reranker only reorders what stage 1 found (recall ceiling, section 1), and a citation only points at
          a chunk — whether that chunk entails the claim is a separate test with its own error rate (section 7).
        </p>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Cluster: <a className="font-bold underline" href="../rag-chunking-context/">Chunking &amp; context</a> ·{' '}
          <a className="font-bold underline" href="../rag-retrieval-evaluation/">Retrieval evaluation</a> ·{' '}
          <a className="font-bold underline" href="../cosine-similarity/">Cosine similarity</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="rag-reranking-grounding" title="RAG Reranking &amp; Grounding check" />
    </div>
  );
}
