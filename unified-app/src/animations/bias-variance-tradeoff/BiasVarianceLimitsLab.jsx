import React, { useMemo, useState } from 'react';
import {
  classificationVarianceRows,
  complexitySweep,
  ensembleVariance,
} from './biasVarianceTradeoffModel.js';

export default function BiasVarianceLimitsLab() {
  const [n, setN] = useState(24);
  const [sigma, setSigma] = useState(1);
  const sweep = useMemo(() => complexitySweep({ n, sigma }), [n, sigma]);
  const classification = useMemo(() => classificationVarianceRows(0.7), []);

  return (
    <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-5">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Where the identity stops</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">Exact for squared error, and the optimum moves</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          The decomposition above is an identity for squared error, averaged over whole resampled
          training sets — features redrawn too, not just noise. Here the truth is
          sin(2πx) + ½sin(6πx), complexity is the number of nested Fourier features, and every
          complexity is fitted on the same {sweep.reps} seeded datasets, so the comparison is paired.
          Seven features can represent the truth exactly; whether they should is another question.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Training points n: {n}
          <input min="24" max="240" step="12" type="range" value={n} aria-label={`Training points ${n}`} onChange={(event) => setN(Number(event.target.value))} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Noise σ: {sigma.toFixed(2)}
          <input min="0.1" max="1" step="0.1" type="range" value={sigma} aria-label={`Noise sigma ${sigma.toFixed(2)}`} onChange={(event) => setSigma(Number(event.target.value))} />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Features</th><th className="py-2 pr-3">Bias²</th>
              <th className="py-2 pr-3">Variance</th><th className="py-2 pr-3">Noise σ²</th><th className="py-2">Expected MSE</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {sweep.rows.map((row) => (
              <tr key={row.features} className={row.features === sweep.optimalFeatures ? 'bg-cyan-50 font-bold text-slate-950' : 'text-slate-700'}>
                <td className="py-1.5 pr-3">{row.features}{row.features === sweep.optimalFeatures ? ' ← best' : ''}</td>
                <td className="py-1.5 pr-3">{row.biasSquared.toFixed(3)}</td>
                <td className="py-1.5 pr-3">{row.variance.toFixed(3)}</td>
                <td className="py-1.5 pr-3">{row.noise.toFixed(3)}</td>
                <td className="py-1.5">{row.total.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm leading-6 text-slate-700">
        At n = 24 and σ = 1 the best row is 3 features, even though 7 could represent the truth:
        the extra features mostly fit noise. Halve σ, or raise n, and the optimum moves to 7.
        Optimal complexity is a property of the data budget, not of the truth alone. Past the
        interpolation point the curve can fall again — that second descent is measured on the
        neural-network page; this sweep stays on the classical side.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong className="block text-slate-950">Averaging only removes the uncorrelated part</strong>
          Averaging 25 models with unit variance leaves variance{' '}
          <span className="font-mono">{ensembleVariance(1, 0, 25).toFixed(3)}</span> if independent,{' '}
          <span className="font-mono">{ensembleVariance(1, 0.3, 25).toFixed(3)}</span> at correlation 0.3, and{' '}
          <span className="font-mono">{ensembleVariance(1, 0.8, 25).toFixed(3)}</span> at correlation 0.8.
          The correlated share ρσ² is a floor no ensemble size crosses, and bias is untouched —
          which is why forests decorrelate their trees on purpose.
        </div>
        <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong className="block text-slate-950">Classification does not add up</strong>
          Suppose P(y = 1) = 0.7, so the best possible error is 0.30. If retrained classifiers say
          “1” a quarter of the time, prediction variance is 0.1875 and error is{' '}
          <span className="font-mono">{classification[1].error.toFixed(2)}</span>; if they say “1”
          three quarters of the time, the variance is the same 0.1875 but error is{' '}
          <span className="font-mono">{classification[3].error.toFixed(2)}</span>. Same variance,
          different error: under 0–1 loss, variance helps when the main prediction is wrong and
          hurts when it is right. There is no bias² + variance + noise identity to quote.
        </div>
      </div>

      <p className="rounded-lg border border-cyan-200 bg-cyan-50 p-4 text-sm leading-6 text-cyan-950">
        <strong>Check:</strong> a colleague says “our classifier has high variance, so averaging
        more of them must cut its error.” When is that wrong? When the main prediction is already
        the wrong class — variance was the only thing occasionally landing on the right answer —
        or when the members are so correlated that the ρσ² floor is most of the variance.
      </p>
    </section>
  );
}
