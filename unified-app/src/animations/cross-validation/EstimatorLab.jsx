import React, { useMemo, useState } from 'react';
import {
  correctedFoldSe,
  kFoldEstimatorSweep,
  ridgeOneSeExample,
  selectionLeakageExperiment,
} from './crossValidationModel.js';

export default function EstimatorLab() {
  const [p, setP] = useState(8);
  const sweep = useMemo(() => kFoldEstimatorSweep({ reps: 200, p }), [p]);
  const leakage = useMemo(() => selectionLeakageExperiment(), []);
  const ridge = useMemo(() => ridgeOneSeExample(), []);
  const seExample = correctedFoldSe([0.8, 0.82, 0.79, 0.81, 0.78], 80, 20);

  return (
    <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-5">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Estimator anatomy</p>
        <h2 className="mt-1 text-xl font-black text-slate-950">K sets the bias, folds share training data</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          The truth here is y = x₁ + noise, fitted by least squares with {p - 1} extra noise
          features on n = {sweep.n} rows. Every K is scored on the same {sweep.reps} seeded
          datasets (paired), and the full-data model&apos;s exact expected risk is{' '}
          <span className="font-mono">{sweep.fullRisk.mean.toFixed(3)}</span>. Small K trains on
          much less data, so its estimate is pessimistic for the model you will actually ship.
        </p>
      </div>

      <label className="grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Total features p: {p}
        <input
          min="2" max="16" step="1" type="range" value={p}
          aria-label={`Total features ${p}`}
          onChange={(event) => setP(Number(event.target.value))}
        />
      </label>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Estimator</th><th className="py-2 pr-3">Train rows</th>
              <th className="py-2 pr-3">Mean CV MSE</th><th className="py-2 pr-3">Bias vs full risk</th>
              <th className="py-2">Sd across datasets</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {sweep.rows.map((row) => (
              <tr key={row.k} className="text-slate-700">
                <td className="py-1.5 pr-3">{row.k === 'loo' ? 'Leave-one-out' : `${row.k}-fold`}</td>
                <td className="py-1.5 pr-3">{row.trainSize}</td>
                <td className="py-1.5 pr-3">{row.mean.toFixed(3)}</td>
                <td className="py-1.5 pr-3">{row.bias >= 0 ? '+' : ''}{row.bias.toFixed(3)}</td>
                <td className="py-1.5">{row.sd.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm leading-6 text-slate-700">
        For least squares, leave-one-out needs no refitting: each held-out residual is exactly
        e<sub>i</sub>/(1 − h<sub>ii</sub>) from one fit (the PRESS identity), and here it is nearly
        unbiased. That shortcut is special to linear smoothers — a general model pays n refits —
        and near-zero bias is not precision: the estimate still moves with sd{' '}
        {sweep.rows[3].sd.toFixed(2)} from dataset to dataset. Raise p and watch the small-K
        pessimism grow, because the missing training rows matter more.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg bg-rose-50 p-4 text-sm leading-6 text-rose-950">
          <strong className="block">Selection before the split invents signal</strong>
          {leakage.p} pure-noise features, a pure-noise target, keep the {leakage.keep} most
          correlated: true R² is exactly 0. Selecting on all {leakage.n} rows and then
          cross-validating reports R² ={' '}
          <span className="font-mono">{leakage.leakedR2.toFixed(3)}</span>. Selecting inside each
          fold, on the same datasets and folds, reports{' '}
          <span className="font-mono">{leakage.honestR2.toFixed(3)}</span> — worse than predicting
          the mean, which is the honest answer for noise features. Anything that learns from data —
          scaling, imputation, feature selection, target encoding — belongs inside the fold.
        </div>
        <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong className="block text-slate-950">Fold scores are not independent</strong>
          Adjacent folds share most of their training rows, so s/√K understates the standard error
          of the CV mean. The Nadeau–Bengio correction multiplies the variance by
          (1/K + n<sub>val</sub>/n<sub>train</sub>) instead of 1/K: for 5 folds of 80/20 rows the
          SE grows by a factor <span className="font-mono">{seExample.ratio.toFixed(2)}</span>{' '}
          ({seExample.naiveSe.toFixed(4)} → {seExample.correctedSe.toFixed(4)} in the worked
          example below). Repeating CV shrinks partition luck, not this overlap.
        </div>
      </div>

      <div>
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
          One-SE rule on a ridge λ sweep (5-fold, corrected SE)
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">λ (simplest first)</th><th className="py-2 pr-3">CV MSE</th>
                <th className="py-2">Corrected SE</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {ridge.candidates.map((candidate) => (
                <tr
                  key={candidate.lambda}
                  className={candidate.lambda === ridge.chosen.lambda
                    ? 'bg-cyan-50 font-bold text-slate-950'
                    : 'text-slate-700'}
                >
                  <td className="py-1.5 pr-3">
                    {candidate.lambda}
                    {candidate.lambda === ridge.best.lambda ? ' ← best mean' : ''}
                    {candidate.lambda === ridge.chosen.lambda ? ' ← one-SE pick' : ''}
                  </td>
                  <td className="py-1.5 pr-3">{candidate.mean.toFixed(3)}</td>
                  <td className="py-1.5">{candidate.se.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The best mean is λ = {ridge.best.lambda}, but λ = {ridge.chosen.lambda} is within one
          corrected SE of it, so the one-SE rule ships the simpler, more regularised model. The
          argmin of a noisy CV curve is itself a noisy choice; the rule spends a little apparent
          score to buy stability.
        </p>
      </div>

      <details className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
        <summary className="cursor-pointer font-bold text-slate-950">
          Check: five fold accuracies are 0.80, 0.82, 0.79, 0.81, 0.78 (80 train / 20 validation
          rows). What is the standard error of the CV mean?
        </summary>
        <p className="mt-2">
          Not s/√5 = {seExample.naiveSe.toFixed(4)}. The folds share training rows, so the
          corrected SE is {seExample.correctedSe.toFixed(4)} — {seExample.ratio.toFixed(1)}×
          larger. Reporting the naive value makes differences between models look more certain
          than the resampling supports.
        </p>
      </details>
    </section>
  );
}
