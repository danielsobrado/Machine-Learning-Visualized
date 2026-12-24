import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  buildWorld, costModel, evaluateStrategies, latencyMs, thresholdSweep,
} from './ragModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const DOC_STEPS = [60, 150, 300, 600, 1200, 2500, 4000];
const STRATEGIES = [
  ['parametric', 'Parametric only', 'facts in the weights, as of the cutoff'],
  ['finetune', 'Fine-tuned snapshot', 'corpus baked into weights at train time'],
  ['longContext', 'Long context', 'whole corpus stuffed into the window'],
  ['rag', 'RAG', 'retrieve top-k chunks, then generate'],
];

export default function RagAnimation() {
  const [docStep, setDocStep] = useState(3);
  const [updateRate, setUpdateRate] = useState(0.35);
  const [privateShare, setPrivateShare] = useState(0.3);
  const [k, setK] = useState(5);
  const [accessFilter, setAccessFilter] = useState(true);
  const [indexLag, setIndexLag] = useState(0.25);
  const [threshold, setThreshold] = useState(0);

  const docs = DOC_STEPS[docStep];
  const world = useMemo(() => buildWorld({
    docs, queries: 200, updateRate, privateShare, k, accessFilter, indexLag, threshold,
  }), [docs, updateRate, privateShare, k, accessFilter, indexLag, threshold]);
  const results = useMemo(() => evaluateStrategies(world), [world]);
  const sweep = useMemo(() => thresholdSweep(world), [world]);
  const costs = costModel(results);
  const latency = latencyMs(results);
  const r = results.rag;

  return (
    <div className="space-y-6">
      <Plate
        label="The decision"
        title="Where do the facts live: weights, window, or index?"
        note="Retrieval-augmented generation is an architecture decision, not a pipeline diagram. The same seeded corpus of planted facts and the same 200 paired queries are answered four ways: from the weights alone, from a fine-tuned snapshot of the corpus, by stuffing the whole corpus into a long context window, and by retrieving the top-k chunks first. Embeddings are topic-plus-fact vectors with noise and the reader is a labelled stand-in — with current evidence in context it answers correctly 92% of the time, degraded by distraction as context grows. Retrieval scores, permissions, fact versions, token counts and costs are exact. Facts change after the training cutoff, some documents belong to one team only, and a query whose gold document the user may not see is unanswerable for that user — the honest outcome there is abstention, not a leak."
      >
        <Formula lines={[
          'index: chunk -> embed -> store with metadata (team, version, date)',
          'query: embed -> filter by permission -> top-k by cosine -> prompt -> generate with citations',
          'accuracy <= evidence in context <= recall@k <= corpus ceiling',
          'cost/query ~ prompt tokens + retrieval fixed charge; latency ~ retrieval + prefill(tokens)',
        ]} />
        <ControlBench label="Corpus and workload">
          <Slider label="Corpus documents" value={docStep} min={0} max={DOC_STEPS.length - 1} step={1} onChange={setDocStep} format={() => docs.toLocaleString()} help="160 tokens per chunk" />
          <Slider label="Facts changed since cutoff" value={updateRate} min={0} max={0.9} step={0.05} onChange={setUpdateRate} format={(v) => pct(v, 0)} />
          <Slider label="Private documents" value={privateShare} min={0} max={0.8} step={0.05} onChange={setPrivateShare} format={(v) => pct(v, 0)} help="restricted to one of four teams" />
          <Slider label="Retrieved chunks k" value={k} min={1} max={12} step={1} onChange={setK} />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Strategy</th><th className="py-1 pr-4">Accuracy</th>
                <th className="py-1 pr-4">Stale answers</th><th className="py-1 pr-4">Leaks</th>
                <th className="py-1 pr-4">Prompt tokens</th><th className="py-1 pr-4">Cost (token-equiv.)</th>
                <th className="py-1">Added latency</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {STRATEGIES.map(([id, name, gloss]) => (
                <tr key={id} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{name}<span className="block text-xs text-slate-500">{gloss}</span></td>
                  <td className="py-1 pr-4">{pct(results[id].accuracy)}</td>
                  <td className="py-1 pr-4">{pct(results[id].staleRate)}</td>
                  <td className="py-1 pr-4">{pct(results[id].leakRate)}</td>
                  <td className="py-1 pr-4">{Math.round(results[id].avgTokens).toLocaleString()}</td>
                  <td className="py-1 pr-4">{Math.round(costs[id]).toLocaleString()}</td>
                  <td className="py-1">{Math.round(latency[id]).toLocaleString()} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Reading the table">
          At the defaults RAG leads on accuracy while sending about
          {' '}{Math.round(results.longContext.avgTokens / Math.max(1, r.avgTokens))}×
          fewer prompt tokens than long context, and long context leaks on
          every query — there is no permission boundary inside a prompt.
          Shrink the corpus to 60 documents and long context wins outright:
          search only earns its keep when the text does not fit, or must
          not all be shown. Grow it to 4,000 and truncation cuts the gold
          document out of the window while retrieval still finds it.
          Only {pct(r.answerableShare, 0)} of queries are answerable for
          the asking user at all; RAG scores {pct(r.accuracyAnswerable ?? 0)}
          {' '}on those. Fine-tuning looks strong until facts move — then
          its knowledge is a snapshot, and it discloses private facts it
          memorised. Parametric memory never leaks, because it never saw
          the private corpus; it also cannot know it.
        </Note>
      </Plate>

      <Plate
        label="Freshness and access"
        title="Filter before you search, and date every chunk"
        note="Two operational details decide whether RAG is safe. First, permission filtering must happen before retrieval: filtering after the prompt is built is not filtering. Turn the filter off below and watch accuracy rise — that gain is private chunks leaking into prompts, measured, not hypothetical. Second, the index is a copy of the corpus with its own lag. A changed fact whose index copy is stale retrieves perfectly and answers wrongly; recall@k cannot see it, only version metadata and re-indexing can."
      >
        <ControlBench label="Access and index freshness">
          <div className="flex flex-wrap gap-2">
            {[true, false].map((value) => (
              <button
                key={String(value)}
                type="button"
                aria-pressed={accessFilter === value}
                onClick={() => setAccessFilter(value)}
                className={`rounded border px-3 py-1 text-sm ${accessFilter === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {value ? 'Filter before retrieval' : 'No access filter'}
              </button>
            ))}
          </div>
          <Slider label="Index lag on changed docs" value={indexLag} min={0} max={1} step={0.05} onChange={setIndexLag} format={(v) => pct(v, 0)} help="share whose index copy is still the old version" />
        </ControlBench>
        <Readouts
          items={[
            { label: 'RAG accuracy', value: pct(r.accuracy), detail: accessFilter ? 'with permission filter' : 'bought partly with leaks' },
            { label: 'Queries leaking a private chunk', value: pct(r.leakRate), detail: 'private chunk of another team in the prompt' },
            { label: 'Recall@k', value: pct(r.recallAtK), detail: 'gold chunk retrieved — stale copies count as hits' },
            { label: 'Stale answers', value: pct(r.staleRate), detail: 'retrieved evidence was the old version' },
          ]}
        />
        <BarTrack label="Accuracy" value={pct(r.accuracy)} width={r.accuracy * 100} />
        <BarTrack label="Leak rate" value={pct(r.leakRate)} width={r.leakRate * 100} tone="accent" />
        <Note label="Why this is architecture, not tuning">
          Access control, deletion and freshness are properties of where
          the facts live. In an index you can filter by team, delete a
          document and re-embed a changed one in seconds, and cite the
          chunk you used. In weights, a memorised private fact cannot be
          un-seen per user, and a changed fact waits for the next training
          run. That asymmetry — not raw accuracy — is usually the real
          argument for retrieval over fine-tuning for facts. Fine-tuning
          still wins for behaviour: format, style, and skills no chunk
          can teach.
        </Note>
      </Plate>

      <Plate
        label="Evidence and abstention"
        title="No evidence is an answer too"
        note="A retriever always returns a top-k, even when the corpus holds nothing relevant. The top score is the cheapest evidence signal you have: below a threshold, abstain or ask a clarifying question instead of letting the model improvise from parametric memory. The sweep below is measured on the same queries — raising the threshold trades coverage for accuracy when answered. Where to sit on that curve is a product decision about the cost of a wrong answer versus no answer, and it belongs in the design, not in a prompt begging the model to say it does not know."
      >
        <ControlBench label="Abstention threshold">
          <Slider label="Minimum top score" value={threshold} min={0} max={0.85} step={0.01} onChange={setThreshold} format={(v) => v.toFixed(2)} help={`mean top score ${r.meanTopScore.toFixed(2)}`} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Coverage', value: pct(1 - r.abstainRate), detail: 'queries answered at this threshold' },
            { label: 'Accuracy overall', value: pct(r.accuracy), detail: 'abstentions count as not correct' },
            { label: 'Wrong answers', value: pct(r.wrongRate), detail: 'the number abstention is buying down' },
          ]}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Threshold</th><th className="py-1 pr-4">Coverage</th>
                <th className="py-1 pr-4">Accuracy when answered</th><th className="py-1">Wrong when answered</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {sweep.map((row) => (
                <tr key={row.threshold} className="border-b border-slate-200">
                  <td className="py-1 pr-4">{row.threshold.toFixed(2)}</td>
                  <td className="py-1 pr-4">{pct(row.coverage)}</td>
                  <td className="py-1 pr-4">{row.accuracyWhenAnswered === null ? '—' : pct(row.accuracyWhenAnswered)}</td>
                  <td className="py-1">{row.wrongWhenAnswered === null ? '—' : pct(row.wrongWhenAnswered)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Check question">
          Your RAG system answers 95% of questions and is wrong 20% of the
          time. A threshold change drops coverage to 80% and wrong answers
          to 8%. Did accuracy improve? Overall correct answers fell —
          0.80 × 0.92 = 73.6% against 0.95 × 0.80 = 76% — but wrong
          answers more than halved. Whether that trade is good depends on
          what a wrong answer costs your users, which no benchmark can
          decide for you. Report coverage and wrong-rate together, never
          accuracy alone.
        </Note>
      </Plate>

      <Plate
        label="When not RAG"
        title="The simplest thing that fits the facts"
        note="RAG is the answer to a specific shape of problem: a corpus too large for the window, facts that change, permissions that differ per user, and answers that must cite sources. Outside that shape, simpler tools win. A handbook that fits in the prompt needs no index. A stable public fact needs no retrieval. A live value — a price, a balance, a booking — belongs to a tool call against the system of record, not to a chunk that was true when it was embedded. And a skill or style is fine-tuning's job; retrieval supplies facts, not behaviour."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Situation</th><th className="py-1 pr-4">Reach for</th><th className="py-1">Why</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Corpus fits the window, one audience', 'Long context', 'No index to build or keep fresh; measured above at 60 docs'],
                ['Large, changing, permissioned corpus', 'RAG', 'Filter, delete, re-index and cite per chunk'],
                ['Stable public knowledge', 'Parametric', 'Zero prompt tokens; retrieval adds cost, not facts'],
                ['Format, style, task skill', 'Fine-tuning', 'Behaviour lives in weights; chunks cannot teach it'],
                ['Live or transactional value', 'Tool call', 'The system of record is the only fresh copy'],
                ['Facts plus behaviour', 'Fine-tune + RAG', 'Weights for how, index for what'],
              ].map(([situation, reach, why]) => (
                <tr key={situation} className="border-b border-slate-200">
                  <td className="py-1 pr-4">{situation}</td>
                  <td className="py-1 pr-4">{reach}</td>
                  <td className="py-1">{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Siblings">
          This page owns the architecture decision. The mechanics live in
          rag-chunking-context (how chunks are cut and packed),
          rag-vector-indexing (ANN search at scale),
          rag-reranking-grounding (second-stage ranking and citation
          support), rag-retrieval-evaluation (recall, nDCG, judge
          agreement) and rag-failure-modes (localising which stage lost
          the answer). Embeddings supplies the vectors; long-context
          frontier models covers the window side of the trade.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="rag" title="RAG architecture check" />
    </div>
  );
}
