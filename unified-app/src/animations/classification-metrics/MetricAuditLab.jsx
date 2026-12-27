import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  auditPrevalence,
  labelSwap,
  thresholdTuningOptimism,
  wilsonInterval,
} from './classificationMetricsModel.js';

function Row({ label, value, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="font-mono text-sm font-bold text-slate-950">{value}</span>
      {note ? <span className="w-full text-xs leading-5 text-slate-500">{note}</span> : null}
    </div>
  );
}

const PREVALENCES = [0.5, 0.1, 0.01];
const TUNE_SIZES = [200, 500, 2000];
const POSITIVE_COUNTS = [25, 100, 400];

export default function MetricAuditLab() {
  const [prevalence, setPrevalence] = useState(0.01);
  const [tuneN, setTuneN] = useState(200);
  const [positiveCount, setPositiveCount] = useState(25);
  const [showAnswer, setShowAnswer] = useState(false);

  const audit = useMemo(() => auditPrevalence(prevalence), [prevalence]);
  const swap = useMemo(() => labelSwap({ tp: 80, fp: 10, fn: 20, tn: 890 }), []);
  const tuning = useMemo(() => thresholdTuningOptimism({ sampleSize: tuneN }), [tuneN]);
  const recallInterval = useMemo(
    () => wilsonInterval(Math.round(0.8 * positiveCount), positiveCount),
    [positiveCount],
  );

  return (
    <section className="rounded-lg border border-rose-200 bg-white p-5">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-rose-700">
        <AlertTriangle size={15} /> Metric audit
      </p>
      <h3 className="mt-1 text-xl font-black text-slate-950">Prevalence decides what the same ranking is worth.</h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        One fixed scorer: positives and negatives keep the same score distributions at every prevalence,
        so the ranking never changes. Watch which metrics notice prevalence and which do not. The
        ROC / Precision-Recall lesson owns the curves; this plate prices the headline numbers.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Prevalence">
            {PREVALENCES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setPrevalence(value)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${value === prevalence ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
              >
                prevalence {(value * 100).toFixed(0)}%
              </button>
            ))}
          </div>
          <Row label="ROC AUC (ranking only)" value={audit.auc.toFixed(3)} note="Identical at every prevalence: AUC never sees the class mix." />
          <Row label="Average precision" value={audit.averagePrecision.toFixed(3)} note={`Random ranking scores the prevalence itself: ${audit.apBaseline.toFixed(2)}. Compare AP with its baseline, never across prevalences.`} />
          <Row label="Best achievable F1" value={audit.bestF1.toFixed(3)} note={`At score level ${audit.bestLevel} of 0–3. The F1-optimal threshold moves with prevalence even though the ranking is fixed.`} />
          <Row label="F1 of predicting everyone positive" value={audit.allPositiveF1.toFixed(3)} note="F1 ignores true negatives, so the trivial all-positive rule sets a floor any reported F1 must beat." />
          <Row label="Accuracy of predicting everyone negative" value={`${(audit.allNegativeAccuracy * 100).toFixed(0)}%`} note="Finds nothing. At 1% prevalence that still reads as 99% accurate, with MCC undefined because a margin is empty." />
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <p className="text-sm font-bold text-slate-800">Same decisions, labels swapped (80 / 10 / 20 / 890)</p>
          <Row label="F1 for the rare class" value={swap.original.f1.toFixed(3)} />
          <Row label="F1 for the common class" value={swap.swapped.f1.toFixed(3)} note="F1 is asymmetric: it only rewards the class you call positive. Reporting the majority-class F1 inflates the headline." />
          <Row label="MCC, either way" value={swap.original.mcc.toFixed(3)} note="MCC uses all four cells and is unchanged by swapping labels. Balanced accuracy is symmetric too." />
          <Row label="Accuracy" value={`${(swap.original.accuracy * 100).toFixed(0)}%`} note="One number, both directions, and it hides which class carries the errors." />
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Threshold tuning sample size">
            {TUNE_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setTuneN(size)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${size === tuneN ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
              >
                n = {size.toLocaleString()}
              </button>
            ))}
          </div>
          <Row label="F1 reported on the tuning sample" value={tuning.reportedF1.toFixed(3)} note="Seeded simulation, 10% prevalence: threshold chosen to maximise F1 on the same sample that reports it." />
          <Row label="True F1 of that threshold" value={tuning.trueF1AtChosen.toFixed(3)} note={`Scored against the known distributions. The best threshold anyone could pick scores ${tuning.bestTrueF1.toFixed(3)}.`} />
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Tuning and reporting on one sample inflates F1, most when positives are few. Pick the
            threshold on validation data, report on data that played no part in choosing it.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Number of actual positives">
            {POSITIVE_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setPositiveCount(count)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${count === positiveCount ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
              >
                {count} positives
              </button>
            ))}
          </div>
          <Row
            label="Recall 80%, 95% Wilson interval"
            value={`${(recallInterval.lower * 100).toFixed(0)}% – ${(recallInterval.upper * 100).toFixed(0)}%`}
            note="Recall uncertainty is set by the number of actual positives, not the dataset size. A million rows with 25 positives still cannot pin recall down."
          />
          <p className="mt-2 text-xs leading-5 text-slate-500">
            The same applies to every rate: precision is priced by predicted positives, subgroup
            recall by subgroup positives. Report the denominator next to the metric.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm leading-6 text-slate-800">
          <strong>Check:</strong> the scorer above has AUC 0.860 at 50% prevalence and AUC 0.860 at
          1%, yet average precision falls from 0.818 to 0.061. Did the model get worse?
        </p>
        <button
          type="button"
          onClick={() => setShowAnswer((value) => !value)}
          className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-800"
        >
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
        {showAnswer ? (
          <p className="mt-2 text-sm leading-6 text-slate-700">
            No. The ranking is identical; prevalence moved. AUC is prevalence-blind, while precision
            divides true alarms by all alarms, and at 1% prevalence the same false-positive rate
            produces about a hundred false alarms per true one. AP must be read against its
            prevalence baseline: 0.061 against 0.01 is still six times random.
          </p>
        ) : null}
      </div>
    </section>
  );
}
