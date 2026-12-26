import React, { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { duplicateClassExperiment, sparseComparison, stabilityExperiment } from './softmaxAuditModel.js';

const pct = (value) => `${(value * 100).toFixed(1)}%`;

export default function SoftmaxDuplicatesLab() {
  const [copies, setCopies] = useState(2);
  const [gap, setGap] = useState(0.3);
  const duplicate = useMemo(() => duplicateClassExperiment(copies), [copies]);
  const sparse = useMemo(() => sparseComparison(gap), [gap]);
  const stability = useMemo(() => stabilityExperiment([2, 1, 0], 1000), []);

  return (
    <section className="mx-auto max-w-6xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
      <header>
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-500"><Copy size={15} /> Duplicates and exact zeros</p>
        <h2 className="mt-1 text-xl font-black text-slate-950">Splitting a class steals probability mass</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Car and bus at equal logits split 50/50. List the bus twice — red bus, blue bus — and softmax gives buses
          2/3 of the mass with no new evidence. This is the red-bus/blue-bus failure of independence of irrelevant
          alternatives. Subtracting ln k from each of k duplicates restores the original split.
        </p>
      </header>

      <label className="block max-w-xl text-sm font-bold text-slate-700">
        Identical bus classes: {copies}
        <input className="mt-2 w-full accent-blue-600" type="range" min="1" max="8" step="1" value={copies} onChange={(event) => setCopies(Number(event.target.value))} />
      </label>
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-slate-200 p-4"><div className="text-xs font-black uppercase text-slate-500">Car</div><div className="mt-1 text-2xl font-black">{pct(duplicate.car)}</div></div>
        <div className="rounded-xl border border-slate-200 p-4"><div className="text-xs font-black uppercase text-slate-500">Each bus</div><div className="mt-1 text-2xl font-black">{pct(duplicate.eachBus)}</div></div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4"><div className="text-xs font-black uppercase text-rose-700">All buses</div><div className="mt-1 text-2xl font-black">{pct(duplicate.busTotal)}</div><p className="text-xs text-slate-600">k/(k+1) at equal logits.</p></div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><div className="text-xs font-black uppercase text-emerald-700">After −ln k correction</div><div className="mt-1 text-2xl font-black">{pct(duplicate.correctedBusTotal)}</div><p className="text-xs text-slate-600">Correction {duplicate.correction.toFixed(3)} per duplicate.</p></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-700">
          <h3 className="font-black text-slate-950">Stability: subtract the max, keep log-sum-exp</h3>
          <p className="mt-2">
            Logits [1002, 1001, 1000]: naive exp overflows to ∞/∞ = NaN for every class. Stable softmax gives
            [{stability.stable.map(pct).join(', ')}], identical to [2, 1, 0]. Log-sum-exp is {stability.logSumExp.toFixed(3)};
            log p = z − logsumexp(z) is how cross-entropy avoids ever forming a tiny p. Shift by −1000 and naive
            underflows to 0/0 instead.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-700">
          <h3 className="font-black text-slate-950">Softmax never says exactly zero; sparsemax can</h3>
          <label className="mt-2 block font-bold">
            Logit gap: {gap.toFixed(1)}
            <input className="mt-1 w-full accent-blue-600" type="range" min="0.1" max="1" step="0.1" value={gap} onChange={(event) => setGap(Number(event.target.value))} />
          </label>
          <p className="mt-2 font-mono text-xs">logits [{sparse.logits.map((z) => z.toFixed(1)).join(', ')}]</p>
          <p className="font-mono text-xs">softmax [{sparse.softmax.map(pct).join(', ')}] · {sparse.softmaxZeros} exact zeros</p>
          <p className="font-mono text-xs">sparsemax [{sparse.sparsemax.map(pct).join(', ')}] · {sparse.sparsemaxZeros} exact zeros</p>
          <p className="mt-2">Sparsemax projects onto the simplex, so losers can get exactly 0 — at gap 1.0 it puts 100% on the leader. The price is a piecewise-linear map whose gradient is zero for excluded classes.</p>
        </div>
      </div>

      <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
        Check: a classifier lists one outcome under four identical labels, all at the same logit as the only rival.
        What share do the four labels take together? Answer: 4/5 = 80%, not 50% — duplication alone moved it.
      </p>
    </section>
  );
}
