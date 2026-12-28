import React, { useMemo, useState } from 'react';
import { noncomplianceAudit } from './treatmentAuditModel.js';

function Row({ label, children }) {
  return (
    <div className="grid gap-2 border-t border-slate-200 py-4 lg:grid-cols-[220px_1fr] lg:gap-6">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <div className="text-sm leading-6 text-slate-700">{children}</div>
    </div>
  );
}

function Slider({ label, value, min, max, step, format, onChange }) {
  return (
    <label className="mb-2 grid max-w-md gap-1 font-bold text-slate-700">
      <span>{label}: {format(value)}</span>
      <input
        min={min}
        max={max}
        step={step}
        type="range"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

const pts = (value) => (Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}` : 'undefined');
const pct = (value) => `${Math.round(value * 100)}%`;

export default function TreatmentAuditLab() {
  const [complierShare, setComplierShare] = useState(0.4);
  const [directEffect, setDirectEffect] = useState(0);
  const [defierShare, setDefierShare] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const audit = useMemo(
    () => noncomplianceAudit({ complierShare, directEffect, defierShare }),
    [complierShare, directEffect, defierShare],
  );
  const weak = useMemo(
    () => noncomplianceAudit({ complierShare: 0.1, directEffect: 1 }),
    [],
  );
  const homogeneous = useMemo(
    () => noncomplianceAudit({ complierEffect: 5, otherEffect: 5 }),
    [],
  );

  return (
    <section className="mx-auto mt-4 max-w-5xl rounded-lg border border-slate-200 bg-white p-5">
      <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Treatment-effects audit</p>
      <h3 className="mt-1 text-xl font-black text-slate-950">
        Assignment is randomized. Take-up is not.
      </h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The workbench above randomizes treatment itself. Real trials randomize an offer:
        compliers take it only when assigned, always-takers take it anyway, never-takers
        refuse either way. This exact population (complier effect +10, everyone else +2,
        always-takers start 8 points ahead, never-takers 8 behind) prices what each
        common contrast actually estimates. No sampling noise — every gap is bias or
        a different estimand.
      </p>

      <div className="mt-2">
        <Row label="ITT, first stage, Wald">
          <Slider label="Complier share" value={complierShare} min="0.05" max="0.7" step="0.05" format={pct} onChange={setComplierShare} />
          <p>
            Take-up is {pct(audit.takeUpAssigned)} when assigned vs {pct(audit.takeUpControl)} when
            not, so the first stage is <strong>{audit.firstStage.toFixed(2)}</strong>. The
            intention-to-treat effect is <strong>{pts(audit.itt)}</strong> — assignment only moves
            compliers, so ITT dilutes their effect by exactly the complier share. Dividing,
            the Wald ratio is <strong>{pts(audit.wald)}</strong>: the complier effect (LATE),
            not the ATE of <strong>{pts(audit.ate)}</strong>, because always- and never-takers
            contribute nothing to either difference. At the defaults ITT +4.00 over a 0.40
            first stage recovers +10 while the population ATE is +5.20. Both numbers are
            correct answers to different questions; reporting LATE as the rollout effect
            overstates it almost twofold here.
          </p>
        </Row>

        <Row label="Per-protocol and as-treated">
          <p>
            Dropping noncompliers (per-protocol) gives <strong>{pts(audit.perProtocol)}</strong> and
            comparing takers with non-takers ignoring assignment (as-treated)
            gives <strong>{pts(audit.asTreated)}</strong> — both far above every true effect in the
            population. Randomization protected the assigned groups; conditioning on take-up
            un-protects them, because takers are enriched for always-takers who started
            8 points ahead. Even with a homogeneous effect of +5 for literally everyone,
            as-treated reads <strong>{pts(homogeneous.asTreated)}</strong> and per-protocol{' '}
            <strong>{pts(homogeneous.perProtocol)}</strong>: the entire excess is baseline selection,
            and no sample size shrinks it.
          </p>
        </Row>

        <Row label="Exclusion and defiers">
          <Slider label="Direct effect of assignment (exclusion violation)" value={directEffect} min="0" max="2" step="0.25" format={pts} onChange={setDirectEffect} />
          <Slider label="Defier share" value={defierShare} min="0" max="0.2" step="0.05" format={pct} onChange={setDefierShare} />
          <p>
            Wald needs assignment to act only through take-up (exclusion) and nobody to do
            the opposite of their assignment (monotonicity). A direct effect of{' '}
            {pts(directEffect)} biases Wald by <strong>{pts(audit.exclusionBias)}</strong> — the
            violation divided by the first stage. Weak compliance amplifies it: with 10%
            compliers a +1 direct effect (a reminder email that helps by itself) moves Wald
            from +10 to <strong>{pts(weak.wald)}</strong>. Defiers break it differently: at 10%
            defiers the ratio reads +12.67, a weighted contrast of complier and defier
            effects that is nobody&apos;s average effect. A small first stage is not just a
            precision problem; it is a bias multiplier.
          </p>
        </Row>

        <Row label="Check">
          <p>
            An encouragement trial finds ITT = +2.0 points and take-up 55% assigned vs 30%
            control. What is the effect on compliers, and what extra assumption turns it
            into the ATE?
          </p>
          <button type="button" className="nb-reset mt-2" onClick={() => setShowAnswer((value) => !value)}>
            {showAnswer ? 'Hide answer' : 'Show answer'}
          </button>
          {showAnswer && (
            <p className="mt-2">
              First stage 0.25, so LATE = 2.0 / 0.25 = <strong>+8.0</strong> (not +2.0, the diluted
              ITT, and not +0.5, the product). It equals the ATE only if always- and
              never-takers share the compliers&apos; effect — effect homogeneity across
              compliance types, which the trial itself cannot test because their
              counterfactual take-up never changes.
            </p>
          )}
          <p className="mt-3">
            Neighbours in this cluster: causal-graphs-dags for adjustment sets,
            propensity-scores when there is no randomization at all,
            ab-testing-foundations for interference between units, and
            cuped-variance-reduction for shrinking ITT variance without touching
            the estimand.
          </p>
        </Row>
      </div>
    </section>
  );
}
