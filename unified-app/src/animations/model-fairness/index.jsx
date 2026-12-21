import React, { useMemo, useState } from 'react';
import { RotateCcw, Scale } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  calibratedPosterior,
  groupMetrics,
  labelBias,
  ppvFromRates,
  selectiveLabels,
  thresholdPolicies,
  thresholdSweep,
  tprGapUncertainty,
} from './fairnessModel.js';

const DEFAULTS = {
  prevalenceA: 30, prevalenceB: 10, separationA: 1.5, separationB: 1.2,
  threshold: 0.75, fnCost: 5, proxyShift: -0.4, recordRate: 50, subgroupN: 1000,
};

function pct(value, digits = 1) {
  return value === null || value === undefined ? '—' : `${(value * 100).toFixed(digits)}%`;
}
function signedPct(value, digits = 1) {
  if (value === null || value === undefined) return '—';
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(digits)} pts`;
}

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <div className="mt-1 text-sm text-slate-600">{detail}</div>
    </div>
  );
}

function Control({ id, label, display, min, max, step, value, onChange }) {
  return (
    <label htmlFor={id} className="grid gap-2 text-sm font-bold text-slate-700">
      <span className="flex items-center justify-between gap-3">
        <span>{label}</span><strong>{display}</strong>
      </span>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-orange-600" />
    </label>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  );
}

export default function ModelFairness() {
  const [s, setS] = useState(DEFAULTS);
  const [constraint, setConstraint] = useState('demographic-parity');
  const [revealed, setRevealed] = useState(false);
  const set = (key) => (value) => setS((prev) => ({ ...prev, [key]: value }));

  const groupA = { prevalence: s.prevalenceA / 100, separation: s.separationA };
  const groupB = { prevalence: s.prevalenceB / 100, separation: s.separationB };

  const policies = useMemo(() => thresholdPolicies({
    groupA, groupB, referenceThreshold: s.threshold, fnCost: s.fnCost,
  }), [s.prevalenceA, s.prevalenceB, s.separationA, s.separationB, s.threshold, s.fnCost]);
  const shared = policies[0];
  const chosen = policies.find((p) => p.id === constraint) ?? shared;

  const sweep = useMemo(() => thresholdSweep({
    groupA, groupB, referenceThreshold: s.threshold, points: 17,
  }), [s.prevalenceA, s.prevalenceB, s.separationA, s.separationB, s.threshold]);

  // Equal-quality counterfactual: B with A's separation, shared threshold.
  const equalQualityB = groupMetrics({
    prevalence: groupB.prevalence, separation: s.separationA, threshold: s.threshold,
  });
  const proxyB = groupMetrics({
    prevalence: groupA.prevalence, separation: s.separationA,
    shift: s.proxyShift, threshold: s.threshold,
  });
  const bias = labelBias({
    prevalence: groupB.prevalence, separation: s.separationB,
    threshold: s.threshold, recordRate: s.recordRate / 100,
  });
  const selective = selectiveLabels(shared.b);
  const uncertainty = tprGapUncertainty({
    a: shared.a, b: shared.b, nA: s.subgroupN, nB: s.subgroupN,
  });
  const posteriorA = calibratedPosterior({ ...groupA, score: s.threshold });
  const posteriorB = calibratedPosterior({ ...groupB, score: s.threshold });

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">Responsible ML</p>
            <h1 className="mt-1 text-2xl font-black text-slate-950">Model Fairness</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              All fairness metrics cannot hold at once when base rates differ and prediction is
              imperfect — that is arithmetic, not a modelling failure. Exact Gaussian score toy:
              in each group, scores are N(0, 1) for negatives and N(d, 1) for positives, selected
              above a threshold. Every rate below is a closed form, so every gap is exact.
            </p>
          </div>
          <button type="button" onClick={() => setS(DEFAULTS)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
            <RotateCcw size={16} /> Reset
          </button>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Scale size={16} /> Groups and decision
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Control id="pa" label="Group A base rate" display={`${s.prevalenceA}%`} min={2} max={60} step={1} value={s.prevalenceA} onChange={set('prevalenceA')} />
            <Control id="pb" label="Group B base rate" display={`${s.prevalenceB}%`} min={2} max={60} step={1} value={s.prevalenceB} onChange={set('prevalenceB')} />
            <Control id="da" label="Score separation A (d)" display={s.separationA.toFixed(2)} min={0.2} max={3} step={0.1} value={s.separationA} onChange={set('separationA')} />
            <Control id="db" label="Score separation B (d)" display={s.separationB.toFixed(2)} min={0.2} max={3} step={0.1} value={s.separationB} onChange={set('separationB')} />
            <Control id="t" label="Reference threshold (A)" display={s.threshold.toFixed(2)} min={-1} max={2.5} step={0.05} value={s.threshold} onChange={set('threshold')} />
            <Control id="fn" label="False-negative cost (FP = 1)" display={`${s.fnCost}×`} min={1} max={20} step={1} value={s.fnCost} onChange={set('fnCost')} />
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            Separation d is score quality: d = 0 is chance, large d is near-perfect. Group A keeps
            the reference threshold; each policy below solves group B&apos;s threshold to satisfy
            one named constraint exactly. Accuracy and cost average the two groups equally.
          </p>
        </div>
        <div className="grid gap-3">
          <Stat label="Group A at reference threshold"
            value={`${pct(shared.a.selectionRate)} selected`}
            detail={`TPR ${pct(shared.a.tpr)} · FPR ${pct(shared.a.fpr)} · PPV ${pct(shared.a.ppv)} · accuracy ${pct(shared.a.accuracy)}`} />
          <Stat label="Group B, same threshold"
            value={`${pct(shared.b.selectionRate)} selected`}
            detail={`TPR ${pct(shared.b.tpr)} · FPR ${pct(shared.b.fpr)} · PPV ${pct(shared.b.ppv)} · accuracy ${pct(shared.b.accuracy)}`} />
          <Stat label="Chosen constraint"
            value={chosen.thresholdB === null ? 'unreachable' : `B threshold ${chosen.thresholdB.toFixed(2)}`}
            detail={chosen.b
              ? `accuracy ${pct(chosen.accuracy)} · expected cost ${chosen.cost.toFixed(3)} per person (shared: ${pct(shared.accuracy)}, ${shared.cost.toFixed(3)})`
              : 'No threshold in B reaches this target.'} />
        </div>
      </section>

      <Section title="Five policies: pick a constraint, pay somewhere else">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Policy for B</th><th className="py-2 pr-3">t_B</th>
                <th className="py-2 pr-3">Selection gap</th><th className="py-2 pr-3">TPR gap</th>
                <th className="py-2 pr-3">FPR gap</th><th className="py-2 pr-3">PPV gap</th>
                <th className="py-2 pr-3">Accuracy</th><th className="py-2">Cost</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.id}
                  onClick={() => setConstraint(p.id)}
                  className={`cursor-pointer border-b border-slate-100 ${p.id === constraint ? 'bg-orange-50 font-bold' : ''}`}>
                  <td className="py-2 pr-3">{p.label}</td>
                  <td className="py-2 pr-3">{p.thresholdB === null ? '—' : p.thresholdB.toFixed(2)}</td>
                  <td className="py-2 pr-3">{signedPct(p.gaps?.selectionRate)}</td>
                  <td className="py-2 pr-3">{signedPct(p.gaps?.tpr)}</td>
                  <td className="py-2 pr-3">{signedPct(p.gaps?.fpr)}</td>
                  <td className="py-2 pr-3">{signedPct(p.gaps?.ppv)}</td>
                  <td className="py-2 pr-3">{p.b ? pct(p.accuracy) : '—'}</td>
                  <td className="py-2">{p.b ? p.cost.toFixed(3) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Gaps are B minus A; click a row to choose that constraint. Each solved row zeroes its own
          gap exactly and leaves the others where arithmetic puts them. Note predictive parity:
          it can raise accuracy by rejecting almost everyone in the low-base-rate group while its
          TPR collapses — accuracy rewards saying no to a rare positive. Equal opportunity and
          equal FPR are the two halves of equalized odds; one threshold generally cannot deliver
          both unless score quality matches.
        </p>
      </Section>

      <Section title="Why: the base-rate identity">
        <p>
          PPV is not a free parameter. For any group,
          PPV = 1 / (1 + ((1−p)/p)·(FPR/TPR)). Fix TPR and FPR equal across groups (equalized
          odds) and PPV is forced to move with prevalence p. Give B the same score quality as A
          (d = {s.separationA.toFixed(2)}) and the same threshold: TPR and FPR match A exactly
          ({pct(shared.a.tpr)} and {pct(shared.a.fpr)}), yet PPV is {pct(equalQualityB.ppv)} in B
          against {pct(shared.a.ppv)} in A, and selection is {pct(equalQualityB.selectionRate)}{' '}
          against {pct(shared.a.selectionRate)}. The identity checks:{' '}
          {pct(ppvFromRates({ prevalence: groupB.prevalence, tpr: equalQualityB.tpr, fpr: equalQualityB.fpr }))}.
        </p>
        <p>
          The exceptions are exactly the degenerate ones: equal base rates, or perfect prediction
          (try d = 3 in both groups and watch the gaps shrink toward zero; selection then tracks
          prevalence itself). Demographic parity, equalized odds and predictive parity are three
          different contracts; with different base rates you choose which to sign.
        </p>
        <p>
          Calibration says the same thing per score: at score {s.threshold.toFixed(2)} the calibrated
          probability of being positive is {pct(posteriorA)} in A but {pct(posteriorB)} in B.
          One pooled calibration curve cannot be calibrated inside both groups at once.
        </p>
      </Section>

      <Section title="Pareto sweep: B's threshold against every gap">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">t_B</th><th className="py-2 pr-3">Selection gap</th>
                <th className="py-2 pr-3">TPR gap</th><th className="py-2 pr-3">FPR gap</th>
                <th className="py-2 pr-3">PPV gap</th><th className="py-2">Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {sweep.filter((_, i) => i % 2 === 0).map((r) => (
                <tr key={r.thresholdB} className="border-b border-slate-100">
                  <td className="py-1.5 pr-3">{r.thresholdB.toFixed(2)}</td>
                  <td className="py-1.5 pr-3">{signedPct(r.selectionGap)}</td>
                  <td className="py-1.5 pr-3">{signedPct(r.tprGap)}</td>
                  <td className="py-1.5 pr-3">{signedPct(r.fprGap)}</td>
                  <td className="py-1.5 pr-3">{signedPct(r.ppvGap)}</td>
                  <td className="py-1.5">{pct(r.accuracy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Each gap crosses zero at a different threshold. There is no row — and no threshold
          between rows — where they cross together, unless the base rates match. Choosing a
          threshold is choosing which gap to live with; the sweep is the price list.
        </p>
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Removing the group feature does not remove the gap">
          <Control id="proxy" label="Proxy shift on B's scores" display={s.proxyShift.toFixed(2)}
            min={-1} max={0.5} step={0.05} value={s.proxyShift} onChange={set('proxyShift')} />
          <p>
            Give B the same base rate and score quality as A, but let a correlated feature (postcode,
            school, device) shift every B score by {s.proxyShift.toFixed(2)}. The group label is
            never an input. At the shared threshold, B gets TPR {pct(proxyB.tpr)} against A&apos;s{' '}
            {pct(shared.a.tpr)} and selection {pct(proxyB.selectionRate)} against{' '}
            {pct(shared.a.selectionRate)} — while B&apos;s PPV rises to {pct(proxyB.ppv)}, so a
            precision audit alone would call B better served. Fairness through unawareness fails
            whenever a proxy carries the group signal.
          </p>
        </Section>

        <Section title="Biased and selective labels corrupt the audit itself">
          <Control id="record" label="B positives recorded" display={`${s.recordRate}%`}
            min={10} max={100} step={5} value={s.recordRate} onChange={set('recordRate')} />
          <p>
            If only {s.recordRate}% of B&apos;s true positives are recorded as positive (arrests
            versus offences, treated versus ill), recorded prevalence reads{' '}
            {pct(bias.recordedPrevalence)} instead of {pct(groupB.prevalence)}, measured PPV reads{' '}
            {pct(bias.measuredPpv)} instead of the true {pct(bias.truth.ppv)}, and measured FPR
            reads {pct(bias.measuredFpr)} instead of {pct(bias.truth.fpr)}. The model did not
            change; the ruler did.
          </p>
          <p>
            Selective labels are worse: outcomes exist only for the selected. In B under the shared
            threshold you would observe outcomes for {pct(selective.observedShare)} of people, see
            a positive rate of {pct(selective.observedPositiveRate)} (that is PPV, not the{' '}
            {pct(selective.truePrevalence)} prevalence), and never learn that{' '}
            {pct(selective.hiddenPositiveRate)} of the rejected were positive. Retraining on that
            data teaches the model its own past decisions — the feedback loop.
          </p>
        </Section>
      </div>

      <Section title="Small subgroups: the gap estimate is mostly noise">
        <Control id="n" label="People per group in the audit" display={s.subgroupN.toLocaleString()}
          min={100} max={20000} step={100} value={s.subgroupN} onChange={set('subgroupN')} />
        <p>
          The true TPR gap under the shared threshold is {signedPct(uncertainty.gap)}. With{' '}
          {s.subgroupN.toLocaleString()} people per group, the audit contains about{' '}
          {Math.round(uncertainty.positivesA)} positives in A and {Math.round(uncertainty.positivesB)}{' '}
          in B, so the estimated gap carries a 95% half-width of ±{pct(uncertainty.halfWidth95)}.
          {uncertainty.halfWidth95 > Math.abs(uncertainty.gap)
            ? ' The interval is wider than the gap itself: this audit cannot tell whether the gap exists.'
            : ' The interval is narrower than the gap: this audit can detect it.'}{' '}
          TPR denominators are positives, not people — a low base rate makes the effective sample
          small even in a large audit.
        </p>
      </Section>

      <Section title="Check: two common claims">
        <p>
          Claim 1: “We removed the protected attribute, so the model cannot discriminate.”
          Claim 2: “We will satisfy demographic parity, equalized odds and predictive parity
          together.” Are either true here?
        </p>
        <button type="button" onClick={() => setRevealed((v) => !v)}
          className="rounded-lg border border-orange-300 bg-orange-50 px-4 py-2 font-bold text-orange-900">
          {revealed ? 'Hide answer' : 'Reveal answer'}
        </button>
        {revealed && (
          <p>
            Neither. Claim 1 fails through the proxy shift above: identical base rates and score
            quality still produced a TPR gap of {signedPct(proxyB.tpr - shared.a.tpr)} with no group
            input. Claim 2 fails by the PPV identity whenever base rates differ and prediction is
            imperfect; the sweep shows each gap crossing zero at a different threshold. The honest
            deliverable is a chosen constraint, its measured price in the other gaps, accuracy and
            cost — and an audit sample large enough to see the gap you claim to control.
          </p>
        )}
        <p className="text-slate-600">
          Related:{' '}
          <a className="font-bold underline" href="/animation/conditional-probability">Conditional probability</a> ·{' '}
          <a className="font-bold underline" href="/animation/calibration">Calibration</a> ·{' '}
          <a className="font-bold underline" href="/animation/bayes-rule-ml">Bayes rule ML</a> ·{' '}
          <a className="font-bold underline" href="/animation/confounding-simpsons-paradox">Confounding &amp; Simpson&apos;s paradox</a> ·{' '}
          <a className="font-bold underline" href="/animation/model-monitoring">Model monitoring</a>
        </p>
      </Section>

      <AssessmentPanel lessonId="model-fairness" title="Model Fairness check" />
    </div>
  );
}
