import React, { useMemo, useState } from 'react';
import { adjustmentBias, cancellationAudit, frontDoorNumeric, instrumentAudit, markovEquivalence } from './causalGraphModel.js';

const f = (x, d = 3) => x.toFixed(d);

export default function CausalAuditLab() {
  const [gamma, setGamma] = useState(0.7);
  const [tau, setTau] = useState(1);
  const [pi, setPi] = useState(0.5);
  const audit = adjustmentBias({ gamma, descendantNoise: tau });
  const equiv = useMemo(() => markovEquivalence(), []);
  const iv = instrumentAudit({ firstStage: pi });
  const fd = useMemo(() => frontDoorNumeric(), []);
  const cancel = useMemo(() => cancellationAudit(), []);
  const byLabel = Object.fromEntries(audit.estimates.map((e) => [e.label, e]));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-black uppercase tracking-wide text-violet-700">Graph audit</div>
      <h2 className="mt-1 text-xl font-black text-slate-950">Adjustment has a price, and data cannot pick the graph</h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">
        Exact population regression in a linear version of the DAG above (true total effect {f(audit.trueEffect, 2)},
        direct effect {f(audit.directEffect, 2)}). Adjusting the confounder C recovers {f(byLabel['adjust C'].estimate, 2)} exactly.
        Adjusting nothing gives {f(byLabel['adjust nothing'].estimate)}; adjusting C and the mediator M gives {f(byLabel['adjust C + M'].estimate, 2)},
        the direct effect only — a different question, answered correctly. Adjusting C and the collider S gives {f(byLabel['adjust C + S'].estimate, 2)}:
        collider bias of −0.50 on top of a correct adjustment.
      </p>
      <label className="mt-4 block text-sm font-bold text-slate-700">
        Confounder strength γ (C→T and C→Y): {gamma.toFixed(1)}
        <input className="mt-1 w-full accent-violet-600" type="range" min="0" max="1.5" step="0.1" value={gamma} onChange={(e) => setGamma(Number(e.target.value))} />
      </label>
      <label className="mt-2 block text-sm font-bold text-slate-700">
        Noise in D, a descendant of collider S: {tau.toFixed(1)}
        <input className="mt-1 w-full accent-violet-600" type="range" min="0.1" max="3" step="0.1" value={tau} onChange={(e) => setTau(Number(e.target.value))} />
      </label>
      <p className="text-sm leading-6 text-slate-700">
        Conditioning on D instead of S partially opens the collider path: adjust C + D gives {f(byLabel['adjust C + D'].estimate)}.
        As D's noise shrinks toward 0 it approaches the full collider bias (0.28); as noise grows the bias fades toward the
        correct {f(audit.trueEffect, 2)} but never quite reaches it. Descendants of colliders are colliders with the volume turned down.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Markov equivalence.</strong> Enumerating all {equiv.dagCount} DAGs on three labelled nodes gives only {equiv.classCount} distinct
          sets of conditional independencies; the largest class holds {equiv.largestClass} DAGs. Chain, fork and reversed chain imply the
          same independence, so observational data alone cannot orient those arrows. A collider is the exception: it is the one
          pattern independence tests can see, which is why structure learning orients v-structures first.
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Front door, numerically.</strong> With an unmeasured T/Y confounder, regressing Y on the mediator M alone gives{' '}
          {f(fd.naiveMediator)} for a true effect of {f(fd.trueEffect, 2)}. The front-door product — T→M effect {f(fd.firstStage, 1)} times
          M→Y effect adjusting for T, {f(fd.secondStage, 1)} — recovers {f(fd.frontDoor, 2)} exactly. Identification came from the graph, not from measuring the confounder.
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Faithfulness can fail.</strong> A direct effect of +{f(cancel.direct, 0)} and a mediated effect of {f(cancel.mediated, 0)} cancel:
          total covariance is exactly {f(cancel.totalCovariance, 0)} although the graph d-connects X and Y. Independence in data does not
          prove no causal path; it proves the paths sum to zero, which can be an accident of parameters.
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Instruments amplify their own violations.</strong>
          <label className="mt-2 block font-bold">
            First stage π (Z→T): {pi.toFixed(2)}
            <input className="mt-1 w-full accent-violet-600" type="range" min="0.1" max="1" step="0.05" value={pi} onChange={(e) => setPi(Number(e.target.value))} />
          </label>
          True effect 1, naive regression {f(iv.naiveOls, 2)}, Wald estimate {f(iv.wald, 2)} with a small direct Z→Y effect of 0.1.
          That violation is divided by π, so a weak first stage turns a 0.1 leak into bias of {f(iv.violationBias, 2)}.
          Weak instruments do not just add variance; they magnify every broken assumption.
        </div>
      </div>
      <p className="mt-4 text-sm font-bold text-slate-800">Check: you adjusted for the confounder and also for a variable measured after treatment that shares a cause with the outcome. Safer? No — that is the collider pattern, and here it moves a correct 0.78 to 0.28.</p>
    </section>
  );
}
