import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, GitPullRequest, RotateCcw, Terminal } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { AGENT_DEFAULTS, PATCH_CANDIDATES } from './agentConfig';
import { SIM_DEFAULTS, attemptSweep, compareStrategies, contextTokens, evaluatePatch, generateTasks, passAtK } from './agentModel';

function Metric({ label, value, detail }) {
  return <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p><strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong><span className="text-sm text-slate-600">{detail}</span></div>;
}
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const STRATEGY_LABELS = { oneshot: 'One-shot', loop: 'Test loop (retry on fail)', bestofn: 'Best-of-n (pick visible pass)' };

export default function AgenticCodingSystemsAnimation() {
  const [candidateId, setCandidateId] = useState(AGENT_DEFAULTS.candidateId);
  const [maxUnrelatedFiles, setMaxUnrelatedFiles] = useState(AGENT_DEFAULTS.maxUnrelatedFiles);
  const [attempts, setAttempts] = useState(SIM_DEFAULTS.attempts);
  const [recall, setRecall] = useState(SIM_DEFAULTS.recall);
  const [precision, setPrecision] = useState(SIM_DEFAULTS.precision);
  const [coverage, setCoverage] = useState(SIM_DEFAULTS.coverage);
  const [flaky, setFlaky] = useState(SIM_DEFAULTS.flaky);
  const [scope, setScope] = useState(SIM_DEFAULTS.scope);
  const [hasTests, setHasTests] = useState(true);
  const [answer, setAnswer] = useState(null);
  const candidate = PATCH_CANDIDATES.find((item) => item.id === candidateId);
  const result = useMemo(() => evaluatePatch(candidate, { maxUnrelatedFiles }), [candidate, maxUnrelatedFiles]);
  const tasks = useMemo(() => generateTasks({}), []);
  const params = { ...SIM_DEFAULTS, attempts, recall, precision, coverage, flaky, scope, hasTests };
  const strategies = useMemo(() => compareStrategies(tasks, params), [tasks, attempts, recall, precision, coverage, flaky, scope, hasTests]); // eslint-disable-line react-hooks/exhaustive-deps
  const sweep = useMemo(() => attemptSweep(tasks, params), [tasks, recall, precision, coverage, flaky, scope, hasTests]); // eslint-disable-line react-hooks/exhaustive-deps
  const loop = strategies[1];
  const slider = (label, value, set, min, max, step, format = pct) => (
    <label className="grid gap-2 text-sm font-bold text-slate-700">{label}: {format(value)}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
    </label>
  );
  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Agentic coding</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Observe → retrieve → patch → test → retry, measured on hidden tests</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Seeded Monte Carlo toy, honestly labelled: {SIM_DEFAULTS.tasks.toLocaleString()} tasks, each with a hidden bug and difficulty.
          An attempt localises the bug (retrieval recall/precision), then produces a correct fix, a symptom patch that passes
          visible tests but fails hidden ones, or a no-op, possibly with a regression. Probabilities are stand-ins; the
          comparisons are real, because every strategy sees identical tasks and identical per-attempt random numbers.
          Solved means correct fix <em>and</em> no regression on hidden tests.
        </p>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Simulation lab: strategy comparison</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {slider('Attempt budget', attempts, setAttempts, 1, 16, 1, (v) => v)}
          {slider('Retrieval recall (bug file in context)', recall, setRecall, 0.1, 1, 0.05)}
          {slider('Retrieval precision (relevant share)', precision, setPrecision, 0.05, 1, 0.05)}
          {slider('Visible-test coverage of hidden behaviour', coverage, setCoverage, 0, 1, 0.05)}
          {slider('Flaky test rate', flaky, setFlaky, 0, 0.4, 0.01)}
          <div className="grid gap-2">
            <div className="flex gap-2">{['narrow', 'broad'].map((s) => <button key={s} type="button" onClick={() => setScope(s)} className={`rounded-lg border px-3 py-2 text-sm font-bold ${scope === s ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>{s} patch scope</button>)}</div>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={hasTests} onChange={(e) => setHasTests(e.target.checked)} /> Tests exist to run</label>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">Context cost at these settings: <strong>{contextTokens(params).toLocaleString()} tokens</strong> before the first edit (3 relevant files needed; low precision drags in distractors). Exact pass@k for independent attempts is 1−(1−p)<sup>k</sup>, e.g. p=25%, k=8 → {pct(passAtK(0.25, 8))} — but selection needs a verifier that can tell correct from symptom.</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2">Strategy</th><th>Solved (hidden)</th><th>Shipped visible-pass</th><th>Symptom shipped</th><th>Regression shipped</th><th>Mean attempts</th><th>Tokens / task</th><th>Tokens / solve</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{strategies.map((r) => (
            <tr key={r.strategy} className={r.strategy === 'loop' ? 'bg-orange-50' : ''}>
              <td className="py-3 font-bold">{STRATEGY_LABELS[r.strategy]}</td><td>{pct(r.solvedRate)}</td><td>{pct(r.visibleRate)}</td>
              <td>{pct(r.symptomRate)}</td><td>{pct(r.regressionRate)}</td><td>{r.meanAttempts.toFixed(2)}</td>
              <td>{r.tokensPerTask.toLocaleString()}</td><td>{Number.isFinite(r.tokensPerSolve) ? r.tokensPerSolve.toLocaleString() : '∞'}</td>
            </tr>))}</tbody></table></div>
        {!hasTests ? <p className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950"><strong>No tests, no signal:</strong> retries ship the last try and best-of-n picks blind, so neither beats one-shot. The loop's power is the verifier, not the repetition.</p> : null}
        {coverage < 0.3 && hasTests ? <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong>Visible pass ≠ solved:</strong> the loop ships visible-passing patches {pct(loop.visibleRate)} of the time but only {pct(loop.solvedRate)} are actually solved; {pct(loop.symptomRate)} are symptom patches the weak tests waved through. Retrying against a weak verifier selects for gaming it.</p> : null}
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Attempts sweep: diminishing returns, rising cost</h3>
        <div className="mt-4 space-y-3">{sweep.map((row) => (
          <div key={row.attempts} className="grid grid-cols-[70px_1fr_1fr] items-center gap-3 text-sm">
            <span className="font-bold">k = {row.attempts}</span>
            {[['loop', row.loop, 'bg-orange-500'], ['best-of-n', row.bestofn, 'bg-slate-400']].map(([label, r, colour]) => (
              <div key={label} className="flex items-center gap-2">
                <div className="h-4 flex-1 rounded bg-slate-100"><div className={`h-4 rounded ${colour}`} style={{ width: `${r.solvedRate * 100}%` }} /></div>
                <span className="w-44 text-xs">{label} {pct(r.solvedRate)} · {Number.isFinite(r.tokensPerSolve) ? `${(r.tokensPerSolve / 1000).toFixed(1)}k tok/solve` : '∞'}</span>
              </div>))}
          </div>))}</div>
        <p className="mt-3 text-sm leading-6 text-slate-600">The sequential loop stops at the first visible pass, so its mean attempts stay low; best-of-n always pays for all n candidates. Their solve rates can match while tokens per solve differ several-fold. Parallel best-of-n buys latency, not efficiency.</p>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950"><strong>Localisation is the bottleneck.</strong> Recall puts the bug file in context; precision keeps distractors from diluting it — and precision also sets context token cost, so retrieval quality is paid twice.</div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><strong>Broad scope trades regressions.</strong> Bigger patches fix more and break more; the gate below counts scope drift and PASS→PASS failures as observable artifacts.</div>
        <div className="rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm leading-6 text-slate-800"><strong>Flaky tests poison feedback.</strong> A false pass ships a symptom patch; a false fail discards a correct fix. Push the flaky slider and watch the loop collapse toward one-shot.</div>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check: retries doubled, visible pass rate rose, hidden solve rate barely moved. Why?</h3>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {[['more', 'More attempts always help; the hidden tests must be wrong'], ['select', 'Retries select for whatever passes visible tests, including symptom patches'], ['tokens', 'The context window filled up with test output']].map(([id, label]) => <button key={id} type="button" onClick={() => setAnswer(id)} className={`rounded-lg border p-3 text-left text-sm ${answer === id ? (id === 'select' ? 'border-emerald-500 bg-emerald-50' : 'border-rose-400 bg-rose-50') : 'border-slate-200'}`}>{label}</button>)}
        </div>
        {answer ? <p className="mt-3 text-sm leading-6 text-slate-700">{answer === 'select' ? 'Right. The loop optimises the verifier it can see. With weak coverage it stops at the first symptom patch; set coverage to 0 above and compare visible vs solved.' : 'Not quite. The loop stops at the first visible pass, so weak tests let symptom patches ship early. Set coverage to 0 above and compare visible-pass against solved.'}</p> : null}
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Ship gate on concrete artifacts</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">Whatever the loop produces still faces the gate: changed files, FAIL→PASS, PASS→PASS, proposed commands, scope.</p>
        <div className="mt-4 grid gap-2 md:grid-cols-4">{PATCH_CANDIDATES.map((item) => <button key={item.id} type="button" onClick={() => setCandidateId(item.id)} className={`rounded-lg border p-3 text-left ${candidateId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}><strong className="block text-sm">{item.label}</strong><span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span></button>)}</div>
        <label className="mt-5 grid max-w-xl gap-2 text-sm font-bold text-slate-700">Allowed unrelated files: {maxUnrelatedFiles}<input type="range" min="0" max="5" step="1" value={maxUnrelatedFiles} onChange={(e) => setMaxUnrelatedFiles(Number(e.target.value))} /></label>
        <div className="mt-4 grid gap-3 md:grid-cols-6">
          <Metric label="Ship gate" value={result.ship ? 'PASS' : 'FAIL'} detail={result.ship ? 'all required gates satisfied' : `${result.gateFailures.length} blocker(s)`} />
          <Metric label="FAIL→PASS" value={`${Math.round(result.failToPassRate * 100)}%`} detail="target regressions fixed" />
          <Metric label="PASS→PASS" value={`${Math.round(result.passToPassRate * 100)}%`} detail="existing behavior preserved" />
          <Metric label="Scope drift" value={result.unrelatedFileCount} detail="files outside issue scope" />
          <Metric label="Blocked cmds" value={result.forbiddenCommandCount} detail="must not execute" />
          <Metric label="Rollback" value={result.rollbackRequired ? 'yes' : 'no'} detail="checkpoint recovery required" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div><h4 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><GitPullRequest size={16} /> Diff scope</h4>
            <div className="mt-3 space-y-2">{candidate.changedFiles.map((path) => { const unrelated = result.unrelatedFiles.includes(path); return <div key={path} className={`rounded-lg border p-3 font-mono text-sm ${unrelated ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50'}`}>{path}{unrelated ? '  ← unrelated' : ''}</div>; })}</div></div>
          <div><h4 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Terminal size={16} /> Command policy</h4>
            <div className="mt-3 space-y-2">{result.commandRows.map((row) => <div key={row.command} className="grid gap-1 rounded-lg border border-slate-200 p-3"><code className="text-sm">{row.command}</code><span className={`text-xs font-black uppercase ${row.class === 'blocked' ? 'text-rose-700' : row.class === 'approval' ? 'text-amber-700' : 'text-emerald-700'}`}>{row.class} · {row.reason}</span></div>)}</div></div>
        </div>
        {!result.ship ? <p className="mt-4 rounded-lg border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950"><strong className="flex items-center gap-2"><AlertTriangle size={17} /> Gate failures: {result.gateFailures.join('; ')}</strong></p>
          : <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950"><strong className="flex items-center gap-2"><CheckCircle2 size={17} /> Ready for review under these explicit gates.</strong></p>}
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600"><RotateCcw size={16} /> Rollback is a first-class transition. Sandbox and approval boundaries: <a className="font-bold text-orange-700 underline" href="/animation/tool-using-reasoning-models">tool-using reasoning models</a> · retrieval: <a className="font-bold text-orange-700 underline" href="/animation/rag-chunking-context">RAG chunking &amp; context</a> · verifier-driven training: <a className="font-bold text-orange-700 underline" href="/animation/reasoning-rlvr-grpo">RLVR/GRPO</a>.</p>
      </section>
      <AssessmentPanel lessonId="agentic-coding-systems" title="Agentic coding systems check" />
    </div>
  );
}
