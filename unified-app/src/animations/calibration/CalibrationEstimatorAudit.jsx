import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  calibratedButUseless,
  eceBiasPerfect,
  priorShiftExact,
  recalibratorOverfit,
} from './calibrationModel.js';

function Row({ label, value, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="font-mono text-sm font-bold text-slate-950">{value}</span>
      {note ? <span className="w-full text-xs leading-5 text-slate-500">{note}</span> : null}
    </div>
  );
}

const ECE_SIZES = [100, 1000, 10000];
const CAL_SIZES = [50, 200, 1000];

export default function CalibrationEstimatorAudit() {
  const [eceN, setEceN] = useState(100);
  const [calN, setCalN] = useState(50);

  const eceBias = useMemo(
    () => eceBiasPerfect(eceN, 10, eceN >= 10000 ? 30 : 100),
    [eceN],
  );
  const useless = useMemo(() => calibratedButUseless(), []);
  const overfit = useMemo(() => recalibratorOverfit(calN, 60), [calN]);
  const shift = useMemo(() => priorShiftExact(0.5, 0.1), []);

  return (
    <section className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-rose-700">
        <AlertTriangle size={16} />Estimator audit
      </div>
      <h2 className="mt-1 text-xl font-black text-slate-950">ECE is an estimate with a floor, not a verdict</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The labs above use fixed bins with known rates. Real audits estimate those rates from finite
        samples, fit recalibrators on finite calibration sets, and deploy into populations whose
        prevalence moved. Each step has an exact or seeded price, measured below against known truth.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Audit sample size">
            {ECE_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setEceN(size)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${size === eceN ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
              >
                n = {size.toLocaleString()}
              </button>
            ))}
          </div>
          <Row
            label="ECE of a perfectly calibrated model (10 bins, seeded)"
            value={eceBias.toFixed(3)}
            note="True ECE is exactly 0, yet the estimate reads about 0.10 at n=100, 0.032 at n=1,000 and 0.010 at n=10,000. Each bin's observed rate wobbles and the absolute value keeps the wobble, so ECE has a floor that grows with bin count (0.024 / 0.032 / 0.044 at 5 / 10 / 20 bins, n=1,000). Comparing ECE across sample sizes or bin counts compares floors."
          />
          <Row
            label="Constant base-rate forecast (always 0.30)"
            value={`ECE ${useless.constant.ece.toFixed(3)} · AUC ${useless.constant.auc.toFixed(2)} · Brier ${useless.constant.brier.toFixed(3)}`}
            note={`Exactly calibrated and useless: resolution ${useless.constant.resolution.toFixed(3)}. A sharp calibrated forecast (half at 0.10, half at 0.50, same prevalence) also has ECE 0 but AUC ${useless.sharp.auc.toFixed(2)} and Brier ${useless.sharp.brier.toFixed(3)}. Calibration says nothing about separation; Brier's resolution term does.`}
          />
        </div>

        <div className="rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Calibration set size">
            {CAL_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setCalN(size)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${size === calN ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
              >
                calibration n = {size.toLocaleString()}
              </button>
            ))}
          </div>
          <Row
            label="Held-out log loss: raw → temperature / Platt / isotonic"
            value={`${overfit.raw.toFixed(3)} → ${overfit.temperature.toFixed(3)} / ${overfit.platt.toFixed(3)} / ${overfit.isotonic.toFixed(3)}`}
            note={`Known truth: the model is overconfident and the true map is a temperature of 2, so that family is correctly specified here; oracle log loss is ${overfit.oracle.toFixed(3)}. At n=50 isotonic scores 0.936 held out — far worse than doing nothing (0.674) — while its in-sample log loss reads ${overfit.isotonicInSample.toFixed(3)}, below the oracle. Flexibility is bought with calibration data: by n=1,000 isotonic reaches 0.636, still behind one parameter.`}
          />
          <Row
            label="Prior shift 50% → 10% prevalence: raw ECE"
            value={shift.rawEce.toFixed(3)}
            note={`Two calibrated groups (scores 0.20 and 0.80) become true rates ${shift.groups[0].trueRate.toFixed(3)} and ${shift.groups[1].trueRate.toFixed(3)} when prevalence falls, with group masses reweighting to ${(shift.groups[0].weight * 100).toFixed(0)}% / ${(shift.groups[1].weight * 100).toFixed(0)}%. Ranking is untouched and one intercept shift of ${shift.interceptShift.toFixed(2)} in logit space — the log prior-odds ratio — restores exact calibration. That is the whole correction; refitting everything else is optional.`}
          />
        </div>
      </div>

      <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-950">
        <strong>Check:</strong> a perfectly calibrated model audited on 100 cases in 10 bins reports
        ECE ≈ 0.10. Is it miscalibrated? No — that is the estimator's floor at that sample size.
        The same model reads ≈ 0.01 at n=10,000 without changing at all.
      </p>
    </section>
  );
}
