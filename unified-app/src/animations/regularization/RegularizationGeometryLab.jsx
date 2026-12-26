import React, { useMemo, useState } from 'react';
import {
  augmentationEquivalentLambda,
  earlyStoppingFilters,
  labelSmoothingOptimum,
  lambdaConvention,
  ridgeDirectionProfile,
} from './regularizationModel';

export default function RegularizationGeometryLab() {
  const [lambda, setLambda] = useState(0.25);
  const [steps, setSteps] = useState(7);
  const profile = useMemo(() => ridgeDirectionProfile(lambda), [lambda]);
  const filters = useMemo(() => earlyStoppingFilters({ steps, lambda }), [steps, lambda]);
  const smoothing = labelSmoothingOptimum(10, 0.1);
  const small = lambdaConvention(0.15, 48);
  const large = lambdaConvention(0.15, 480);

  return (
    <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-5">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Geometry · exact filters</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">Ridge shrinks weak directions, not all weights equally</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">
          In the eigenbasis of XᵀX/n, ridge keeps a/(a+λ) of each direction. Strong directions
          (large a, well measured) pass almost untouched; weak directions are nearly deleted.
          Effective degrees of freedom is the sum of what survives — here{' '}
          <strong>{profile.effectiveDof.toFixed(2)} of {profile.nominalDof}</strong> at λ = {lambda.toFixed(2)},
          plus the unpenalized intercept.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Lambda: {lambda.toFixed(2)}
          <input min="0" max="1" step="0.01" type="range" value={lambda}
            aria-label="Ridge lambda for direction profile"
            onChange={(event) => setLambda(Number(event.target.value))} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Early-stopping steps (step size 0.2): {steps}
          <input min="0" max="30" step="1" type="range" value={steps}
            aria-label="Gradient descent steps for early stopping comparison"
            onChange={(event) => setSteps(Number(event.target.value))} />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-4">Direction eigenvalue a</th>
              <th className="py-2 pr-4">Ridge keeps</th>
              <th className="py-2">Early stopping keeps</th>
            </tr>
          </thead>
          <tbody>
            {filters.map((row) => (
              <tr key={row.eigenvalue} className="border-b border-slate-100">
                <td className="py-2 pr-4 font-mono">{row.eigenvalue}</td>
                <td className="py-2 pr-4 font-mono">{(row.ridgeKept * 100).toFixed(1)}%</td>
                <td className="py-2 font-mono">{(row.earlyKept * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm leading-6 text-slate-600">
        Early stopping is a spectral filter too, but a different shape: tuned to match ridge near
        a = 1, it spares the strongest direction almost completely and cuts weak directions harder.
        “Equivalent to ridge” holds at one eigenvalue, never across the spectrum.
      </p>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-black text-slate-900">λ depends on the objective's n</p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            This page uses mean loss, so λ = 0.15 means the same fit at any n. In sum form the
            matching penalty is Λ = nλ: {small.lambdaSum.toFixed(1)} at n = 48,{' '}
            {large.lambdaSum.toFixed(0)} at n = 480. Copying Λ across dataset sizes silently
            rescales the penalty.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-black text-slate-900">Label smoothing caps the logit</p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            With ε = 0.1 over {smoothing.classes} classes the target is {smoothing.trueTarget.toFixed(2)} vs{' '}
            {smoothing.otherTarget.toFixed(2)}, so the optimal logit gap is ln(91) ≈{' '}
            {smoothing.logitGap.toFixed(2)} — finite, instead of confidence running to infinity.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-black text-slate-900">Jitter is ridge in disguise</p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Adding independent input noise with σ = 0.5 raises the expected half-MSE by exactly
            (σ²/2)||w||² — ridge with λ = {augmentationEquivalentLambda(0.5).toFixed(2)} in this
            page's convention. Not every augmentation is a penalty; this one provably is.
          </p>
        </div>
      </div>

      <p className="rounded-lg bg-cyan-50 p-4 text-sm leading-6 text-cyan-950">
        Check: a direction with a = 0.01 at λ = 0.25 keeps 0.01/0.26 ≈ 3.8% of its unregularized
        coefficient. Ridge did not “shrink everything by λ” — it nearly deleted the direction the
        data measures worst, which is where variance was hiding.
      </p>
    </section>
  );
}
