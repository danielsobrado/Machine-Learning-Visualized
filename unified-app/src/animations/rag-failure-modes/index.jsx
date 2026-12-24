import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  FAULTS, diagnose, probeDeltas, signatureMatrix,
} from './ragFailureModel';

const pct = (v) => `${(v * 100).toFixed(0)}%`;
const pts = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)} pts`;

function SignatureTable({ rows, selected, onSelect, severity, k }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-1 pr-3 font-bold">Injected fault</th>
            <th className="py-1 pr-3 font-bold">Corpus current</th>
            <th className="py-1 pr-3 font-bold">Chunk intact</th>
            <th className="py-1 pr-3 font-bold">In pool</th>
            <th className="py-1 pr-3 font-bold">In context</th>
            <th className="py-1 pr-3 font-bold">Answer</th>
            <th className="py-1 pr-3 font-bold">Citation</th>
            <th className="py-1 pr-3 font-bold">Wrong</th>
            <th className="py-1 pr-3 font-bold">Verdict from probes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const label = FAULTS.find((f) => f.id === row.fault)?.label || row.fault;
            const isSelected = row.fault === selected;
            return (
              <tr key={row.fault} className={`border-t border-slate-200 ${isSelected ? 'bg-slate-100' : ''}`}>
                <td className="py-1.5 pr-3">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelect(row.fault)}
                    className={`text-left font-semibold underline-offset-2 hover:underline ${isSelected ? 'text-slate-950' : 'text-slate-700'}`}
                  >
                    {label}
                  </button>
                </td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.corpus)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.chunk)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.pool)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.context)}</td>
                <td className="py-1.5 pr-3 font-mono font-bold">{pct(row.answer)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.citation)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.wrong)}</td>
                <td className="py-1.5 pr-3 font-semibold text-slate-800">
                  {diagnose({ fault: row.fault, severity, k }).verdict}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function RagFailureModes() {
  const [fault, setFault] = useState('missing');
  const [severity, setSeverity] = useState(0.7);
  const [k, setK] = useState(5);

  const rows = useMemo(() => signatureMatrix({ severity, k }), [severity, k]);
  const selected = rows.find((r) => r.fault === fault) || rows[0];
  const control = rows.find((r) => r.fault === 'none');
  const probes = useMemo(
    () => probeDeltas({ fault, severity, k }),
    [fault, severity, k],
  );
  const verdict = useMemo(
    () => diagnose({ fault, severity, k }),
    [fault, severity, k],
  );
  const faultMeta = FAULTS.find((f) => f.id === fault);

  const ceilings = [
    ['Corpus: current document exists', selected.corpus],
    ['Chunking: evidence survives intact', selected.chunk],
    ['Candidate pool: gold retrieved (top 30)', selected.pool],
    [`Context: usable evidence in top-${k}`, selected.context],
    ['Answer correct (abstain counts for unanswerable)', selected.answer],
    ['Citation supports the answer', selected.citation],
  ];

  return (
    <div className="space-y-6">
      <Plate
        label="RAG failure localization"
        title="Same wrong answer, different stage"
        note={`400 seeded queries with planted gold evidence and scored distractors. One fault at a time is injected into identical inputs; the control answers ${pct(control.answer)} correctly with ${pct(control.citation)} supported citations. Missing documents, stale text, injection and an ignoring generator can all produce a similar wrong-answer rate — the stage ceilings and oracle probes are what tell them apart. The generator is an explicit stand-in, not a trained model.`}
      >
        <Formula lines={[
          'answer ceiling ≤ context ceiling ≤ pool ceiling ≤ chunk ceiling ≤ corpus ceiling',
          'localize = first ceiling that collapses, confirmed by the probe that repairs only that stage',
        ]} />
        <ControlBench label="Injected fault">
          <div className="flex flex-wrap gap-2">
            {FAULTS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={fault === f.id}
                onClick={() => setFault(f.id)}
                className={`rounded border px-3 py-1.5 text-sm font-semibold ${
                  fault === f.id
                    ? 'border-orange-600 bg-orange-600 text-white'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Slider label="Fault severity" value={severity} min={0.1} max={1} step={0.05} onChange={setSeverity} format={(v) => v.toFixed(2)} />
          <Slider label="Context top-k" value={k} min={1} max={12} step={1} onChange={setK} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Answer correct', value: pct(selected.answer), detail: `control ${pct(control.answer)}` },
            { label: 'Citation correct', value: pct(selected.citation), detail: `control ${pct(control.citation)}` },
            { label: 'Wrong answer', value: pct(selected.wrong), detail: `abstains ${pct(selected.abstain)}` },
            { label: 'Stage implicated', value: faultMeta?.stage, detail: 'injected fault; verdict below is not told' },
          ]}
        />
        <div className="mt-4 space-y-2">
          {ceilings.map(([label, value]) => (
            <BarTrack key={label} label={label} value={pct(value)} width={value * 100} />
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Read the ceilings top to bottom. The first collapse bounds everything below
          it: no reranker, prompt, or larger model can answer from evidence that
          never reached the context — and a high context ceiling with a low answer
          rate acquits retrieval entirely.
        </p>
      </Plate>

      <Plate
        label="Signature matrix"
        title="Every fault, same queries, measured ceilings"
        note="Each row re-runs the pipeline with one fault injected into the same seeded queries. Stale evidence is the row with confident wrong answers and a healthy chunk ceiling; citation mismatch is the only row where answers stay right while citations rot; unanswerable queries reward abstention instead of retrieval. Click a row to inspect its probes."
      >
        <SignatureTable rows={rows} selected={fault} onSelect={setFault} severity={severity} k={k} />
      </Plate>

      <Plate
        label="Diagnostic probes"
        title={`Probes for: ${faultMeta?.label}`}
        note="Each probe changes exactly one stage on the same queries. A probe that repairs the answer localizes the fault to its stage; a probe that does nothing — or hurts — is equally informative. Tripling k under injection or lost-in-the-middle admits more hostile or diluting text and makes answers worse."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-bold">Probe (one stage changed)</th>
                <th className="py-1 pr-3 font-bold">Δ answer</th>
                <th className="py-1 pr-3 font-bold">Δ citation</th>
                <th className="py-1 pr-3 font-bold">Δ wrong</th>
                <th className="py-1 pr-3 font-bold">What it discriminates</th>
              </tr>
            </thead>
            <tbody>
              {probes.map((probe) => (
                <tr key={probe.id} className="border-t border-slate-200 align-top">
                  <td className="py-2 pr-3 font-semibold text-slate-800">{probe.label}</td>
                  <td className="py-2 pr-3 font-mono font-bold text-slate-900">{pts(probe.dAnswer)}</td>
                  <td className="py-2 pr-3 font-mono">{pts(probe.dCitation)}</td>
                  <td className="py-2 pr-3 font-mono">{pts(probe.dWrong)}</td>
                  <td className="py-2 pr-3 leading-6 text-slate-700">{probe.reads}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note tone="warning" label="Verdict from ceilings and probes">
          <strong>{verdict.verdict}.</strong> {verdict.evidence}. The verdict is computed
          from the measured ceilings and probe deltas by fixed rules — it is never told
          which fault was injected.
        </Note>
      </Plate>

      <Plate label="Failure modes" title="Where the probes themselves mislead">
        <NoteRow>
          <Note label="Oracle probes over-claim">
            Injecting oracle evidence repairs every upstream stage at once, so it
            separates retrieval from generation but cannot choose between corpus,
            chunking, index, and packing. The stage-specific probes do that.
          </Note>
          <Note label="Freshness without replacement">
            Filtering stale text converts wrong answers into abstentions, not correct
            answers, until current evidence is indexed. Judge it on the wrong-answer
            column, not the answer column.
          </Note>
          <Note label="Abstention trades coverage">
            An abstention threshold is the correct fix for unanswerable queries and a
            coverage tax on answerable ones with weak-position evidence. Report both
            rates; a single accuracy number hides the trade.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “Answers are wrong, so increase k and use a bigger model.” At the default
          settings tripling k does nothing for a missing document, admits more
          injected instructions under prompt injection, and pushes evidence deeper
          into the middle under lost-in-the-middle — answers get worse, measured
          above. A bigger generator cannot cite evidence that never reached its
          context, and may ignore evidence that did. Localize first: find the first
          ceiling that collapses, confirm with the probe that repairs only that
          stage, then spend on that stage.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="../rag/">RAG</a> ·{' '}
          <a className="font-bold underline" href="../rag-chunking-context/">Chunking and context</a> ·{' '}
          <a className="font-bold underline" href="../rag-vector-indexing/">Vector indexing</a> ·{' '}
          <a className="font-bold underline" href="../rag-reranking-grounding/">Reranking and grounding</a> ·{' '}
          <a className="font-bold underline" href="../rag-retrieval-evaluation/">Retrieval evaluation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="rag-failure-modes" title="RAG failure modes check" />
    </div>
  );
}
