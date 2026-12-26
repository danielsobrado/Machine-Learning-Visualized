import React, { useMemo, useState } from 'react';
import {
  calibrationExperiment,
  logitGradients,
  probabilityAfterOddsFactor,
  sigmoidDerivative,
} from './logisticRegressionModel.js';

export default function CalibrationOddsLab() {
  const [temperature, setTemperature] = useState(2);
  const result = useMemo(() => calibrationExperiment(temperature), [temperature]);
  const calibrated = useMemo(() => calibrationExperiment(1), []);
  const saturated = logitGradients(5, 0);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Calibration and odds lab</p>
      <h3 className="mt-1 text-xl font-black text-slate-950">Same decisions, worse probabilities</h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Seeded ground truth: 4,000 labels drawn from sigmoid(z), so temperature 1 is calibrated by
        construction. Reporting sigmoid(z / T) never changes a ranking or a 0.5-threshold decision —
        watch accuracy stay fixed while calibration error (ECE), log loss and Brier all degrade.
        A sigmoid output between 0 and 1 is not automatically a calibrated probability.
      </p>

      <label className="mt-4 block text-sm font-bold text-slate-700">
        Temperature T: {temperature.toFixed(2)}
        <input
          type="range" min="0.4" max="3" step="0.05" value={temperature}
          onChange={(event) => setTemperature(Number(event.target.value))}
          className="mt-1 w-full"
        />
      </label>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Accuracy at 0.5</p>
          <strong className="mt-1 block text-2xl">{(result.accuracy * 100).toFixed(1)}%</strong>
          <span className="text-sm text-slate-600">identical for every T</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Calibration error</p>
          <strong className="mt-1 block text-2xl">{result.ece.toFixed(3)}</strong>
          <span className="text-sm text-slate-600">ECE; {calibrated.ece.toFixed(3)} at T = 1</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Log loss</p>
          <strong className="mt-1 block text-2xl">{result.logLoss.toFixed(3)}</strong>
          <span className="text-sm text-slate-600">{calibrated.logLoss.toFixed(3)} at T = 1</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Brier score</p>
          <strong className="mt-1 block text-2xl">{result.brier.toFixed(3)}</strong>
          <span className="text-sm text-slate-600">{calibrated.brier.toFixed(3)} at T = 1</span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong>Odds, not probability points.</strong> A coefficient of ln 2 ≈ 0.69 doubles the odds.
          That moves p = 0.10 to {probabilityAfterOddsFactor(0.1, 2).toFixed(3)}, p = 0.50 to{' '}
          {probabilityAfterOddsFactor(0.5, 2).toFixed(3)} and p = 0.90 to{' '}
          {probabilityAfterOddsFactor(0.9, 2).toFixed(3)}. The same coefficient is a different
          probability change at every starting point.
        </p>
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-950">
          <strong>Saturation does not stall log loss.</strong> At z = 5 the sigmoid derivative is only{' '}
          {sigmoidDerivative(5).toFixed(4)} (maximum 0.25 at z = 0), yet for a wrong label the log-loss
          gradient wrt z is p − y = {saturated.logLoss.toFixed(3)} — full strength. Squared error on p
          would shrink it to {saturated.squaredError.toFixed(4)}. That cancellation is why logistic
          regression trains with cross-entropy.
        </p>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-700">
        Check: prevalence drops from 50% in training to 5% in deployment, features unchanged. The
        intercept correction is ln(0.05/0.95) − ln(1) ≈ −2.94 added to every logit; thresholds tuned
        on the old prevalence are then wrong even though the ranking is untouched.
      </p>
    </section>
  );
}
