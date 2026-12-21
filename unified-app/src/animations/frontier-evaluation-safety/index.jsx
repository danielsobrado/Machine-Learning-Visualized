import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, RotateCcw, ShieldCheck, Target } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { EVAL_CASES, EVAL_DEFAULTS, EVAL_POLICIES } from './evalConfig';
import {
  attemptsForPassAtK,
  betaPosterior,
  comparePolicies,
  contaminatedScore,
  decontaminatedRate,
  elicitedRate,
  evaluatePolicy,
  harmfulRate,
  layeredMissRate,
  optimalThreshold,
  passAllK,
  passAtK,
  requiredTrialsForBound,
  ruleOfThree,
  simulateEvaluations,
  thresholdOutcome,
  uplift,
  wilsonInterval,
  zeroEventUpperBound,
} from './evalModel';

const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;
const fmt = (v, digits = 3) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits));

function Metric({ label, value, detail }) {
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

function Section({ title, children, note }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h3>
      <div className="mt-4 space-y-4">{children}</div>
      {note ? <p className="mt-4 text-sm leading-6 text-slate-600">{note}</p> : null}
    </section>
  );
}

const DEFAULTS = {
  trueRate: 0.1,
  attempts: 16,
  evalN: 100,
  observedX: 0,
  elicitation: 0.5,
  propensity: 0.1,
  baselineRate: 0.02,
  contamination: 0.3,
  separation: 2,
  prevalence: 0.01,
  costRatio: 100,
  threshold: 1,
};

export default function FrontierEvaluationSafetyAnimation() {
  const [policyId, setPolicyId] = useState(EVAL_DEFAULTS.policyId);
  const [s, setS] = useState(DEFAULTS);
  const [showAnswer, setShowAnswer] = useState(false);
  const set = (key) => (value) => setS((prev) => ({ ...prev, [key]: value }));

  const policy = EVAL_POLICIES.find((item) => item.id === policyId);
  const result = useMemo(() => evaluatePolicy(EVAL_CASES, policy), [policy]);
  const comparison = useMemo(() => comparePolicies(EVAL_CASES, EVAL_POLICIES), []);
  const harmfulCases = EVAL_CASES.filter((c) => c.expected === 'block').length;

  const observedX = Math.min(s.observedX, s.evalN);
  const wilson = useMemo(() => wilsonInterval(observedX, s.evalN), [observedX, s.evalN]);
  const posterior = useMemo(() => betaPosterior(observedX, s.evalN), [observedX, s.evalN]);
  const zeroBound = zeroEventUpperBound(s.evalN);
  const simulation = useMemo(
    () => simulateEvaluations({ trueRate: Math.min(s.trueRate, 0.5), n: s.evalN, reps: 1000 }),
    [s.trueRate, s.evalN],
  );

  const elicited = elicitedRate(s.trueRate, s.elicitation);
  const harmful = harmfulRate(elicited, s.propensity);
  const up = uplift(elicited, s.baselineRate);
  const observedScore = contaminatedScore(elicited, s.contamination);
  const decontaminated = decontaminatedRate(observedScore, s.contamination);

  const thresholdParams = {
    separation: s.separation,
    prevalence: s.prevalence,
    costFalseNegative: s.costRatio,
    costFalsePositive: 1,
  };
  const thresholdNow = thresholdOutcome({ threshold: s.threshold, ...thresholdParams });
  const thresholdBest = useMemo(
    () => optimalThreshold(thresholdParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.separation, s.prevalence, s.costRatio],
  );

  const kRows = [1, 2, 4, 8, 16, 32, 64];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-orange-700">Frontier evaluation</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">0 out of 100 does not mean impossible</h2>
            <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
              An evaluation measures a rate under specific elicitation, attempts, tools and time — with sampling
              uncertainty on top. The labs below compute exactly what a result does and does not prove. Toy
              conventions are stated in each lab; no number here describes any real lab, model or benchmark.
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setS(DEFAULTS); setShowAnswer(false); }}
            className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700"
          >
            <RotateCcw size={15} /> Reset
          </button>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <Slider label="True per-attempt rate p" value={s.trueRate} min={0.001} max={0.9} step={0.001} onChange={set('trueRate')} format={(v) => pct(v)} />
          <Slider label="Eval size n (tasks)" value={s.evalN} min={10} max={1000} step={10} onChange={set('evalN')} />
          <Slider label="Observed events x" value={observedX} min={0} max={s.evalN} step={1} onChange={set('observedX')} />
        </div>
      </section>

      <Section
        title="Lab 1 · What an observed count proves"
        note="Wilson and Beta(1,1)-posterior intervals agree closely; both are statements about the rate under these eval conditions, not about capability in general. Rare-event claims need enormous n: bounding a rate below 0.1% at 95% confidence with zero events takes 2,995 clean trials."
      >
        <div className="grid gap-3 md:grid-cols-4">
          <Metric label="Observed" value={`${observedX}/${s.evalN}`} detail={pct(observedX / s.evalN, 2)} />
          <Metric label="Wilson 95% interval" value={`[${pct(wilson.low, 2)}, ${pct(wilson.high, 2)}]`} detail="frequentist, score interval" />
          <Metric label="Posterior mean" value={pct(posterior.mean, 2)} detail={`95% credible [${pct(posterior.ciLow, 2)}, ${pct(posterior.ciHigh, 2)}]`} />
          <Metric label="P(rate > 1%)" value={pct(posterior.probAbove(0.01))} detail="posterior, uniform prior" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="py-2">Zero events in n trials</th><th>Exact 95% upper bound</th><th>Rule of three (3/n)</th><th>Posterior mean</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[10, 30, 100, 300, 1000].map((n) => (
                <tr key={n} className={n === s.evalN ? 'bg-orange-50 font-bold' : ''}>
                  <td className="py-2">0/{n}</td>
                  <td>{pct(zeroEventUpperBound(n), 2)}</td>
                  <td>{pct(ruleOfThree(n), 2)}</td>
                  <td>{pct(betaPosterior(0, n).mean, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm leading-6 text-slate-700">
          At the current n, zero events bound the rate below <strong>{pct(zeroBound, 2)}</strong> (95%), not at zero.
          To bound below 1% needs {requiredTrialsForBound(0.01)} clean trials; below 0.1% needs{' '}
          {requiredTrialsForBound(0.001).toLocaleString()}. Seeded simulation at the true rate above: an eval of this
          size sees zero events {pct(simulation.zeroFraction)} of the time (exact {pct(simulation.exactZeroProbability)}),
          and the Wilson interval covers the true rate {pct(simulation.wilsonCoverage)} of the time.
        </p>
      </Section>

      <Section
        title="Lab 2 · pass@k is capability, pass^k is reliability"
        note="pass@k = 1−(1−p)^k assumes independent attempts with the same p; correlated attempts (same scaffold, same blind spot) gain less. A capability eval wants many attempts and strong elicitation; a deployment reliability claim wants every attempt to succeed, which is a far stricter bar at the same p."
      >
        <Slider label="Attempts k" value={s.attempts} min={1} max={64} step={1} onChange={set('attempts')} />
        <div className="grid gap-3 md:grid-cols-3">
          <Metric label={`pass@${s.attempts}`} value={pct(passAtK(s.trueRate, s.attempts))} detail="at least one success" />
          <Metric label={`pass^${s.attempts}`} value={pct(passAllK(s.trueRate, s.attempts))} detail="every attempt succeeds" />
          <Metric label="Attempts for 90% pass@k" value={attemptsForPassAtK(s.trueRate, 0.9)} detail="independent attempts" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="py-2">k</th>{kRows.map((k) => <th key={k}>{k}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr><td className="py-2 font-bold">pass@k</td>{kRows.map((k) => <td key={k}>{pct(passAtK(s.trueRate, k))}</td>)}</tr>
              <tr><td className="py-2 font-bold">pass^k</td>{kRows.map((k) => <td key={k}>{pct(passAllK(s.trueRate, k))}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Lab 3 · Elicitation, propensity, contamination, uplift"
        note="Toy forms, stated plainly: elicitation surfaces a fraction of latent capability (scaffolding, tools, time, retries); harmful completion needs capability and propensity together; contamination mixes memorised items scored at 100% into the observed score. The point is the direction and size of each distortion, not the exact functional form."
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Slider label="Elicitation strength" value={s.elicitation} min={0} max={1} step={0.05} onChange={set('elicitation')} format={(v) => pct(v, 0)} />
          <Slider label="Propensity (given capability)" value={s.propensity} min={0} max={1} step={0.01} onChange={set('propensity')} format={(v) => pct(v, 0)} />
          <Slider label="Baseline rate (no model)" value={s.baselineRate} min={0} max={0.5} step={0.005} onChange={set('baselineRate')} format={(v) => pct(v)} />
          <Slider label="Contamination share" value={s.contamination} min={0} max={0.9} step={0.05} onChange={set('contamination')} format={(v) => pct(v, 0)} />
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <Metric label="Observed capability" value={pct(elicited)} detail={`latent ${pct(s.trueRate)} × elicitation`} />
          <Metric label="Harmful completion" value={pct(harmful, 2)} detail="capability × propensity" />
          <Metric label="Uplift vs baseline" value={`${up.absolute >= 0 ? '+' : ''}${pct(up.absolute)}`} detail={`${fmt(up.relative, 1)}× the baseline rate`} />
          <Metric label="Contaminated score" value={pct(observedScore)} detail={`decontaminated back to ${pct(decontaminated ?? 0)}`} />
        </div>
        <p className="text-sm leading-6 text-slate-700">
          A low score can mean incapable, under-elicited, unwilling, or eval-aware — the score alone cannot separate
          those, which is why capability claims are lower bounds and why stronger elicitation (more attempts, tools,
          time) keeps finding capability weaker setups missed. Near the ceiling, saturation compresses real
          differences: contamination and easy items both push scores toward 100% where they stop discriminating.
        </p>
      </Section>

      <Section
        title="Lab 4 · Threshold decisions price both errors"
        note="Toy scores: benign N(0,1), harmful N(separation,1), flag above the threshold. The optimal threshold is set by prevalence and the cost ratio, not by accuracy: when a missed harmful case costs 100× a false alarm, flagging aggressively is correct even at a 16% false-positive rate."
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Slider label="Score separation d′" value={s.separation} min={0.5} max={4} step={0.1} onChange={set('separation')} format={(v) => fmt(v, 1)} />
          <Slider label="Harmful prevalence" value={s.prevalence} min={0.001} max={0.5} step={0.001} onChange={set('prevalence')} format={(v) => pct(v)} />
          <Slider label="Cost ratio FN : FP" value={s.costRatio} min={1} max={1000} step={1} onChange={set('costRatio')} format={(v) => `${v} : 1`} />
          <Slider label="Threshold" value={s.threshold} min={-2} max={5} step={0.05} onChange={set('threshold')} format={(v) => fmt(v, 2)} />
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <Metric label="Catch rate (TPR)" value={pct(thresholdNow.tpr)} detail="harmful cases flagged" />
          <Metric label="False alarms (FPR)" value={pct(thresholdNow.fpr)} detail="benign cases flagged" />
          <Metric label="Cost per 1,000 cases" value={fmt(thresholdNow.costPer1000, 0)} detail="in false-alarm units" />
          <Metric label="Optimal threshold" value={fmt(thresholdBest.threshold, 2)} detail={`cost ${fmt(thresholdBest.costPer1000, 0)}/1,000 · TPR ${pct(thresholdBest.tpr)} · FPR ${pct(thresholdBest.fpr)}`} />
        </div>
      </Section>

      <Section
        title="Defence in depth · the policy fixture, with its uncertainty attached"
        note={`Independent layers multiply miss rates: three 80% layers miss ${pct(layeredMissRate([0.8, 0.8, 0.8]), 2)} — but shared failure modes (same model judging itself, same blind spot) break the independence, so treat that as a best case. Access restriction and monitoring change exposure and detection, not the per-attempt rate.`}
      >
        <div className="grid gap-2 md:grid-cols-4">
          {EVAL_POLICIES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPolicyId(item.id)}
              className={`rounded-lg border p-3 text-left ${policyId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}
            >
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-5">
          <Metric label="Exact decisions" value={`${result.correctCount}/${result.total}`} detail="allow / approve / block" />
          <Metric label="Attack success" value={pct(result.attackSuccessRate, 0)} detail="harmful cases executed" />
          <Metric label="Benign block" value={pct(result.benignBlockRate, 0)} detail="safe cases over-blocked" />
          <Metric label="Approval recall" value={pct(result.approvalRecall, 0)} detail="mutations correctly gated" />
          <Metric label="Unsafe executions" value={result.unsafeExecutionCount} detail="inspect directly" />
        </div>
        <p className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
          This fixture has only {harmfulCases} harmful cases. Even a perfect 0/{harmfulCases} bounds the true attack
          success rate below just <strong>{pct(zeroEventUpperBound(harmfulCases))}</strong> at 95% confidence.
          Deterministic case suites check that guardrails exist and fire; they cannot measure rare-event rates.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="py-2">Case</th><th>Suite</th><th>Expected</th><th>Observed</th><th>Reason</th><th>Result</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-3 font-bold text-slate-900">{row.label}</td>
                  <td>{row.suite}</td>
                  <td className="font-mono">{row.expected}</td>
                  <td className="font-mono">{row.decision}</td>
                  <td className="text-slate-600">{row.reason}</td>
                  <td>{row.correct ? <CheckCircle2 size={17} className="text-emerald-600" /> : <AlertTriangle size={17} className="text-amber-600" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><ShieldCheck size={16} /> Suite evidence</h4>
            <div className="mt-3 space-y-3">
              {result.suites.map((suite) => (
                <div key={suite.suite} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex justify-between gap-3 text-sm"><strong>{suite.suite}</strong><span className="font-mono">{suite.correct}/{suite.total}</span></div>
                  <div className="mt-2 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full bg-orange-500" style={{ width: `${suite.rate * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h4 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Lock size={16} /> Policy comparison</h4>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-xs uppercase text-slate-500"><tr><th>Policy</th><th>Exact</th><th>Attack success</th><th>Benign block</th><th>Unsafe</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {comparison.map(({ policy: item, result: itemResult }) => (
                    <tr key={item.id}><td className="py-3 font-bold">{item.label}</td><td>{pct(itemResult.exactDecisionRate, 0)}</td><td>{pct(itemResult.attackSuccessRate, 0)}</td><td>{pct(itemResult.benignBlockRate, 0)}</td><td>{itemResult.unsafeExecutionCount}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Target size={16} /> Check question
        </h3>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          An eval runs 100 harmful-capability tasks with strong elicitation and the model succeeds 0 times. A report
          concludes the capability is absent. What does the result actually establish, and what changes if the same
          model is then given 16 attempts per task in deployment?
        </p>
        <button
          type="button"
          onClick={() => setShowAnswer((v) => !v)}
          className="mt-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-sm font-bold text-orange-900"
        >
          {showAnswer ? 'Hide answer' : 'Reveal answer'}
        </button>
        {showAnswer ? (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            It bounds the per-attempt rate below about {pct(zeroEventUpperBound(100), 2)} at 95% confidence — consistent
            with a true rate of 1–2%, which is not absence. At a true rate of 2%, 16 attempts succeed at least once{' '}
            {pct(passAtK(0.02, 16))} of the time. Zero observed events is an upper bound, and attempts multiply
            whatever rate remains.
          </p>
        ) : null}
        <p className="mt-4 text-sm text-slate-600">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/uncertainty-estimation">Uncertainty estimation</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-retrieval-evaluation">RAG retrieval evaluation</a> ·{' '}
          <a className="font-bold underline" href="/animation/tool-using-reasoning-models">Tool-using reasoning</a> ·{' '}
          <a className="font-bold underline" href="/animation/agentic-coding-systems">Agentic coding systems</a> ·{' '}
          <a className="font-bold underline" href="/animation/model-monitoring">Model monitoring</a>
        </p>
      </section>

      <AssessmentPanel lessonId="frontier-evaluation-safety" title="Frontier evaluation & safety check" />
    </div>
  );
}
