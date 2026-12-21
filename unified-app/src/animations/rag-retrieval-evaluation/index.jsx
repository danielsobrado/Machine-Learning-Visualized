import React, { useMemo, useState } from 'react';
import { RotateCcw, Scale, Search, SlidersHorizontal } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  PRESETS,
  bootstrapDifference,
  citationMetrics,
  judgeAgreement,
  metricsForRanking,
  riskCoverage,
  simulateQueryScores,
  sweepK,
} from './ragEvalModel';

const fmt = (value, digits = 3) => (value === null || value === undefined ? 'undefined' : value.toFixed(digits));

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format = (v) => v }) {
  return (
    <label className="grid gap-2 text-sm font-bold text-slate-700">
      {label}: {format(value)}
      <input
        min={min}
        max={max}
        step={step}
        type="range"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="accent-orange-600"
      />
    </label>
  );
}

const GRADE_STYLES = [
  'border-slate-200 bg-slate-50 text-slate-400',
  'border-orange-200 bg-orange-100 text-orange-900',
  'border-orange-300 bg-orange-300 text-orange-950',
  'border-orange-600 bg-orange-600 text-white',
];

function GradeRow({ label, grades, k, onCycle }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 text-sm font-black text-slate-700">{label}</span>
      {grades.map((grade, i) => (
        <button
          key={i}
          type="button"
          title={`rank ${i + 1}, grade ${grade}. Click to cycle grade.`}
          onClick={() => onCycle(i)}
          className={`h-10 w-10 rounded-lg border text-sm font-black ${GRADE_STYLES[grade]} ${i >= k ? 'opacity-35' : ''}`}
        >
          {grade}
        </button>
      ))}
      <span className="text-xs font-bold text-slate-500">faded = beyond k, click a cell to change its grade</span>
    </div>
  );
}

const METRIC_ROWS = [
  ['recall', 'Recall@k', 'share of all relevant documents retrieved'],
  ['precision', 'Precision@k', 'share of the top-k that is relevant'],
  ['hit', 'Hit@k', 'at least one relevant document in top-k'],
  ['reciprocalRank', 'Reciprocal rank', '1 / rank of first relevant (full list)'],
  ['averagePrecision', 'AP@k', 'precision at each relevant rank, averaged over all relevant'],
  ['ndcg', 'nDCG@k', 'graded gain 2^g − 1, discounted, vs ideal ordering'],
];

function SweepChart({ rowsA, rowsB }) {
  const width = 560;
  const height = 200;
  const pad = { left: 40, right: 14, top: 14, bottom: 30 };
  const maxK = rowsA.length;
  const scaleX = (k) => pad.left + ((k - 1) / (maxK - 1)) * (width - pad.left - pad.right);
  const scaleY = (v) => height - pad.bottom - v * (height - pad.top - pad.bottom);
  const line = (rows, key) =>
    rows.map((r) => `${scaleX(r.k)},${scaleY(r[key] ?? 0)}`).join(' ');
  const series = [
    { label: 'A recall', color: '#ea580c', points: line(rowsA, 'recall') },
    { label: 'B recall', color: '#0f766e', points: line(rowsB, 'recall') },
    { label: 'A precision', color: '#ea580c', dash: '5 4', points: line(rowsA, 'precision') },
    { label: 'B precision', color: '#0f766e', dash: '5 4', points: line(rowsB, 'precision') },
  ];
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[480px] w-full" role="img" aria-label="Recall and precision against k for both systems">
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={width - pad.right} y1={scaleY(v)} y2={scaleY(v)} stroke="#e2e8f0" />
            <text x={pad.left - 6} y={scaleY(v) + 4} textAnchor="end" fontSize="11" fill="#64748b">{v}</text>
          </g>
        ))}
        {series.map((s) => (
          <polyline key={s.label} points={s.points} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash} />
        ))}
        <text x={pad.left} y={height - 8} fontSize="11" fill="#64748b">k = 1</text>
        <text x={width - pad.right} y={height - 8} textAnchor="end" fontSize="11" fill="#64748b">k = {maxK}</text>
      </svg>
      <p className="text-xs font-bold text-slate-600">
        <span className="text-orange-600">— A</span> · <span className="text-teal-700">— B</span> · solid recall, dashed precision.
        Recall can only rise with k; precision usually falls. Reporting recall@50 alone hides the context cost of 50 chunks.
      </p>
    </div>
  );
}

function CiBar({ label, result, scale }) {
  const toPct = (v) => `${50 + (v / scale) * 50}%`;
  const widthPct = Math.max(0.5, ((result.ciHigh - result.ciLow) / scale) * 50);
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap justify-between text-sm font-bold text-slate-700">
        <span>{label}</span>
        <span>
          diff {fmt(result.diff)} · 95% CI [{fmt(result.ciLow)}, {fmt(result.ciHigh)}] · P(diff ≤ 0) ≈ {fmt(result.probNonPositive, 3)}
        </span>
      </div>
      <div className="relative h-5 rounded bg-slate-100">
        <div className="absolute top-0 h-full w-px bg-slate-400" style={{ left: '50%' }} />
        <div
          className={`absolute top-1 h-3 rounded ${result.ciLow > 0 ? 'bg-orange-500' : 'bg-slate-400'}`}
          style={{ left: toPct(result.ciLow), width: `${widthPct}%` }}
        />
        <div className="absolute top-0 h-full w-0.5 bg-slate-900" style={{ left: toPct(result.diff) }} />
      </div>
    </div>
  );
}

const CLAIMS = [
  { text: 'Annual plans get a prorated refund within 30 days of renewal.', supported: true, cited: true },
  { text: 'After 30 days, access continues until the term ends.', supported: true, cited: true },
  { text: 'The refund is paid to the original payment method.', supported: true, cited: false },
  { text: 'Refunds are processed within 5 business days.', supported: false, cited: true },
  { text: 'Enterprise plans follow the same policy.', supported: false, cited: false },
];

const CONFIDENCE_ITEMS = [
  { confidence: 0.97, correct: true },
  { confidence: 0.94, correct: true },
  { confidence: 0.91, correct: true },
  { confidence: 0.88, correct: true },
  { confidence: 0.84, correct: false },
  { confidence: 0.8, correct: true },
  { confidence: 0.74, correct: true },
  { confidence: 0.68, correct: false },
  { confidence: 0.6, correct: false },
  { confidence: 0.52, correct: false },
];

export default function RagRetrievalEvaluationAnimation() {
  const [presetId, setPresetId] = useState('disagreement');
  const [gradesA, setGradesA] = useState(PRESETS.disagreement.systemA);
  const [gradesB, setGradesB] = useState(PRESETS.disagreement.systemB);
  const [k, setK] = useState(5);
  const [nQueries, setNQueries] = useState(100);
  const [effect, setEffect] = useState(0.03);
  const [difficultySd, setDifficultySd] = useState(0.18);
  const [prevalence, setPrevalence] = useState(0.7);
  const [sensitivity, setSensitivity] = useState(0.98);
  const [specificity, setSpecificity] = useState(0.4);
  const [showAnswer, setShowAnswer] = useState(false);

  const corpusGrades = PRESETS[presetId].corpusGrades;
  const metricsA = useMemo(() => metricsForRanking(gradesA, corpusGrades, k), [gradesA, corpusGrades, k]);
  const metricsB = useMemo(() => metricsForRanking(gradesB, corpusGrades, k), [gradesB, corpusGrades, k]);
  const sweepA = useMemo(() => sweepK(gradesA, corpusGrades, 10), [gradesA, corpusGrades]);
  const sweepB = useMemo(() => sweepK(gradesB, corpusGrades, 10), [gradesB, corpusGrades]);

  const simulation = useMemo(
    () => simulateQueryScores({ nQueries, effect, difficultySd, noiseSd: 0.08 }),
    [nQueries, effect, difficultySd],
  );
  const paired = useMemo(() => bootstrapDifference(simulation.a, simulation.b, { paired: true }), [simulation]);
  const unpaired = useMemo(() => bootstrapDifference(simulation.a, simulation.b, { paired: false }), [simulation]);
  const ciScale = Math.max(0.12, Math.abs(unpaired.ciLow), Math.abs(unpaired.ciHigh)) * 1.15;

  const judge = useMemo(
    () => judgeAgreement({ prevalence, sensitivity, specificity }),
    [prevalence, sensitivity, specificity],
  );
  const citations = useMemo(() => citationMetrics(CLAIMS), []);
  const riskRows = useMemo(() => riskCoverage(CONFIDENCE_ITEMS), []);

  const loadPreset = (id) => {
    setPresetId(id);
    setGradesA(PRESETS[id].systemA);
    setGradesB(PRESETS[id].systemB);
  };
  const cycle = (setter) => (index) =>
    setter((grades) => grades.map((g, i) => (i === index ? (g + 1) % 4 : g)));
  const reset = () => {
    loadPreset('disagreement');
    setK(5);
    setNQueries(100);
    setEffect(0.03);
    setDifficultySd(0.18);
    setPrevalence(0.7);
    setSensitivity(0.98);
    setSpecificity(0.4);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">RAG evaluation</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">Retrieval Metrics, Significance, and Judges</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              Evaluate retrieval and generation separately: a fluent answer can hide missing evidence, and perfect
              recall can still produce an unfaithful answer. Conventions here: grades 0–3, relevant means grade ≥ 1,
              nDCG gain is 2<sup>g</sup> − 1, AP divides by all relevant documents in the corpus, and metrics with
              no relevant documents are undefined, not zero. Chunking itself lives on the chunking page; this page
              owns measurement.
            </p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800"
          >
            <RotateCcw size={16} />
            Reset
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Search size={16} />
          Metrics lab: two ranked lists, one gold set
        </h3>
        <div className="mt-4 flex flex-wrap gap-2">
          {Object.entries(PRESETS).map(([id, preset]) => (
            <button
              key={id}
              type="button"
              onClick={() => loadPreset(id)}
              className={`rounded-lg border px-3 py-2 text-sm font-bold ${
                presetId === id ? 'border-orange-600 bg-orange-50 text-orange-900' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Gold set (relevant documents in the corpus, with grades): [{corpusGrades.join(', ')}] —{' '}
          {metricsA.totalRelevant} relevant. Each row is one system's top-10 relevance grades for a single query;
          in a real evaluation every metric below is averaged over queries (MRR, MAP, mean nDCG).
        </p>
        <div className="mt-4 grid gap-3">
          <GradeRow label="System A" grades={gradesA} k={k} onCycle={cycle(setGradesA)} />
          <GradeRow label="System B" grades={gradesB} k={k} onCycle={cycle(setGradesB)} />
        </div>
        <div className="mt-4 max-w-sm">
          <Slider label="k" value={k} min={1} max={10} step={1} onChange={setK} />
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Metric</th>
                <th className="py-2 pr-3">System A</th>
                <th className="py-2 pr-3">System B</th>
                <th className="py-2">What it rewards</th>
              </tr>
            </thead>
            <tbody>
              {METRIC_ROWS.map(([key, label, detail]) => {
                const a = metricsA[key];
                const b = metricsB[key];
                const aWins = a !== null && b !== null && a > b;
                const bWins = a !== null && b !== null && b > a;
                return (
                  <tr key={key} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-black text-slate-800">{label}</td>
                    <td className={`py-2 pr-3 font-mono ${aWins ? 'font-black text-orange-700' : 'text-slate-700'}`}>{fmt(a)}</td>
                    <td className={`py-2 pr-3 font-mono ${bWins ? 'font-black text-teal-700' : 'text-slate-700'}`}>{fmt(b)}</td>
                    <td className="py-2 text-slate-600">{detail}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          In the disagreement preset, A wins reciprocal rank outright (first relevant at rank 1) while B retrieves
          three of the six relevant documents including both grade-3s. MRR sees only the first relevant document;
          it cannot tell A from a system that retrieves everything after it. High recall is not good answers
          either: recall says evidence was present, nothing about whether the generator used it or the context was
          mostly distractors. Context precision/recall are these same two ideas measured on the chunks actually
          packed into the prompt.
        </p>
        <div className="mt-4">
          <SweepChart rowsA={sweepA} rowsB={sweepB} />
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Scale size={16} />
          Significance lab: is B actually better?
        </h3>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">
          Toy per-query scores (seeded): both systems face the same query difficulty, plus independent noise.
          The bootstrap resamples queries 2,000 times. Paired resampling keeps each query's two scores together,
          so shared difficulty cancels; unpaired resampling throws that away. Mean A {fmt(paired.meanA)}, mean B{' '}
          {fmt(paired.meanB)}.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Slider label="Queries in gold set" value={nQueries} min={20} max={500} step={10} onChange={setNQueries} />
          <Slider label="True effect (B − A)" value={effect} min={0} max={0.08} step={0.005} onChange={setEffect} format={(v) => v.toFixed(3)} />
          <Slider label="Query difficulty spread" value={difficultySd} min={0} max={0.3} step={0.01} onChange={setDifficultySd} format={(v) => v.toFixed(2)} />
        </div>
        <div className="mt-5 grid gap-4">
          <CiBar label="Paired bootstrap (same queries)" result={paired} scale={ciScale} />
          <CiBar label="Unpaired bootstrap (queries resampled independently)" result={unpaired} scale={ciScale} />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          At 30 queries a real +0.03 effect is invisible; at 300 the paired interval clears zero while the
          unpaired one still touches it. Small gold sets cannot rank close systems, and reporting a mean without
          an interval hides that. Slice the gold set too: an average can improve while a whole query type
          (negations, rare entities, a language) regresses.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <SlidersHorizontal size={16} />
          Judge lab: LLM judge vs human labels
        </h3>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">
          Exact rates, no sampling. Defaults are a lenient judge: it passes 98% of good answers but also 60% of
          bad ones, so the observed pass rate overstates quality. Calibrate a judge against human labels on your
          own distribution before trusting it, and re-check when the answer style changes — judges favour fluent,
          long, confident answers.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Slider label="True good-answer rate" value={prevalence} min={0.05} max={0.99} step={0.01} onChange={setPrevalence} format={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Judge sensitivity (passes good)" value={sensitivity} min={0.5} max={1} step={0.01} onChange={setSensitivity} format={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Judge specificity (fails bad)" value={specificity} min={0.1} max={1} step={0.01} onChange={setSpecificity} format={(v) => `${Math.round(v * 100)}%`} />
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <Stat label="Judge pass rate" value={`${(judge.judgePassRate * 100).toFixed(1)}%`} detail={`truth is ${(judge.truePassRate * 100).toFixed(0)}%`} />
          <Stat label="Judge accuracy" value={`${(judge.accuracy * 100).toFixed(1)}%`} detail="agreement with humans" />
          <Stat label="Cohen's kappa" value={fmt(judge.kappa, 2)} detail="agreement beyond chance" />
          <Stat label="Pass precision" value={judge.passPrecision === null ? 'undefined' : `${(judge.passPrecision * 100).toFixed(1)}%`} detail="passed answers that are good" />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Push the true good rate toward 98%: accuracy rises while kappa collapses — the kappa paradox. When almost
          everything is good, a judge that passes everything looks accurate and agrees with humans, yet carries no
          signal. Synthetic gold sets have the same flavour of trap: questions generated from the chunks are
          easier than real user questions, and tuning on the test set leaks it.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Generation side: faithfulness and citations</h3>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-slate-700">
            {CLAIMS.map((claim) => (
              <li key={claim.text} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                {claim.text}{' '}
                <span className="font-black text-slate-600">
                  [{claim.supported ? 'supported' : 'unsupported'} · {claim.cited ? 'cited' : 'no citation'}]
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Faithfulness {fmt(citations.faithfulness, 2)} (supported claims / all claims), citation precision{' '}
            {fmt(citations.citationPrecision, 2)} (citations that actually support their claim), citation recall{' '}
            {fmt(citations.citationRecall, 2)} (supported claims that carry a citation). Answer relevance is a
            separate axis again: a faithful, well-cited answer to the wrong question still fails.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Abstention: coverage vs accuracy</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Ten answers ranked by the system's own confidence. Answering only the most confident fraction trades
            coverage for accuracy; report the curve, not one point, and check the confidence is calibrated before
            thresholding on it.
          </p>
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Coverage</th>
                <th className="py-2 pr-3">Answered</th>
                <th className="py-2">Accuracy on answered</th>
              </tr>
            </thead>
            <tbody>
              {riskRows.filter((_, i) => i % 2 === 1 || i === riskRows.length - 1).map((row) => (
                <tr key={row.answered} className="border-b border-slate-100">
                  <td className="py-1.5 pr-3 font-mono">{Math.round(row.coverage * 100)}%</td>
                  <td className="py-1.5 pr-3 font-mono">{row.answered}/10</td>
                  <td className="py-1.5 font-mono">{fmt(row.accuracy, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Quality is not the only axis: larger k and rerankers buy recall with latency and token cost, so report
            metrics at the k and budget you will actually serve.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-orange-800">Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-800">
          System A has MRR 1.00 and system B has MRR 0.50 on your gold set. A is the better retriever — true or
          false?
        </p>
        <button
          type="button"
          onClick={() => setShowAnswer((v) => !v)}
          className="mt-3 rounded-lg border border-orange-300 bg-white px-4 py-2 text-sm font-bold text-orange-900"
        >
          {showAnswer ? 'Hide check answer' : 'Show check answer'}
        </button>
        {showAnswer && (
          <p className="mt-3 text-sm leading-6 text-slate-800">
            False, or at least unproven. That is exactly the disagreement preset above: A's first relevant document
            is at rank 1, but it retrieves only one of six relevant documents (recall@5 = 0.167, nDCG@5 = 0.069),
            while B retrieves three including both grade-3s (recall@5 = 0.500, nDCG@5 = 0.631). MRR measures only
            the first relevant rank. And with a small gold set, even a real gap needs a paired interval before it
            means anything.
          </p>
        )}
        <p className="mt-4 text-sm text-slate-700">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/rag">RAG overview</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-chunking-context">Chunking &amp; context packing</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-vector-indexing">Vector indexing</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-reranking-grounding">Reranking &amp; grounding</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-failure-modes">Failure modes</a> ·{' '}
          <a className="font-bold underline" href="/animation/uncertainty-estimation">Uncertainty estimation</a>
        </p>
      </section>

      <AssessmentPanel lessonId="rag-retrieval-evaluation" title="RAG Retrieval Evaluation check" />
    </div>
  );
}
