import React, { useMemo, useState } from 'react';
import {
  depthVsWidth,
  extrapolationError,
  interpolationCurve,
  trainXor,
} from './neuralNetworkAuditModel.js';

// Seeded exact training and closed-form counts only; no Math.random.
export default function SymmetryWidthLab() {
  const [layers, setLayers] = useState(6);
  const identical = useMemo(() => trainXor({ identical: true }), []);
  const random = useMemo(() => trainXor({ identical: false }), []);
  const depth = depthVsWidth(layers);
  const curve = useMemo(() => interpolationCurve(), []);
  const peak = curve.find((row) => row.parameters === 40);
  const recovered = curve.find((row) => row.parameters === 100);
  const far = extrapolationError(10);

  return (
    <section className="mx-auto mt-6 max-w-7xl rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm">
      <h2 className="text-2xl font-bold">Symmetry, width and the interpolation peak</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Universal approximation says one wide hidden layer can represent any continuous function on a
        compact set. It says nothing about finding the weights, how wide is wide enough, or what
        happens outside the data. Those three gaps are measurable.
      </p>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <article className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-bold text-slate-950">Identical neurons never split</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Train a 2–4–1 tanh network on XOR for 8,000 full-batch steps. With every hidden unit
            initialised identically, each receives identical gradients forever: the largest
            difference between units stays exactly {identical.maxUnitDifference}, the four units act
            as one, and the loss stalls at {identical.loss.toFixed(3)}. The same training from a
            seeded random start breaks the symmetry and reaches loss below 10⁻⁶. Random
            initialisation is not decoration; it is what makes hidden units different functions.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-center">
            <div className="rounded-lg bg-white p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">identical init loss</div>
              <div className="mt-1 font-mono text-xl font-bold">{identical.loss.toFixed(3)}</div>
            </div>
            <div className="rounded-lg bg-white p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">random init loss</div>
              <div className="mt-1 font-mono text-xl font-bold">&lt;10⁻⁶</div>
            </div>
          </div>
        </article>

        <article className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-bold text-slate-950">Depth buys pieces exponentially</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Composing the tent map with itself {layers} times folds [0, 1] into {depth.pieces.toLocaleString()} linear
            pieces. One hidden ReLU layer with w units has at most w + 1 pieces in one dimension, so
            matching that shallowly needs {depth.shallowUnits.toLocaleString()} units and {depth.shallowParameters.toLocaleString()} parameters,
            against about {depth.deepParameters} for the deep construction. Width can represent it;
            depth represents it cheaply. That gap, not the approximation theorem, is the case for depth.
          </p>
          <label className="mt-3 block text-sm font-bold text-slate-700">
            Tent-map compositions L = {layers}
            <input
              className="mt-2 w-full"
              type="range"
              min="1"
              max="10"
              step="1"
              value={layers}
              onChange={(event) => setLayers(Number(event.target.value))}
            />
          </label>
        </article>

        <article className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-bold text-slate-950">The interpolation peak</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Minimum-norm fits with p Gaussian features on n = 40 noisy examples (exact expected test
            error, averaged over four seeds, features nested as p grows). Test MSE rises classically
            to the interpolation threshold p = n, where train error hits 0 and test MSE peaks at{' '}
            {peak.testMse.toFixed(1)}, then falls again to {recovered.testMse.toFixed(2)} at p = 100 —
            still above the small-model value, because here the extra features are pure noise
            directions. More parameters than examples is not automatically fatal, and not
            automatically good either; the peak at p ≈ n is the dangerous address.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="pb-2">parameters p</th><th className="pb-2">train MSE</th><th className="pb-2">test MSE</th></tr>
              </thead>
              <tbody>
                {curve.map((row) => (
                  <tr key={row.parameters} className="border-t border-slate-200">
                    <td className="py-1 font-mono">{row.parameters}</td>
                    <td className="py-1 font-mono">{row.trainMse.toFixed(4)}</td>
                    <td className="py-1 font-mono">{row.testMse.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-bold text-slate-950">Outside the data, a ReLU net is a straight line</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            A ReLU network is piecewise linear, so past its last breakpoint it is one affine function
            with slope {far.slope.toFixed(2)} here. Interpolating sin(x) on knots in [−3, 3] and
            reading at x = 10 gives {far.predicted.toFixed(2)} against the true {far.actual.toFixed(2)}.
            Nothing in training on [−3, 3] constrains that slope. Approximation theorems are
            statements about a compact set; extrapolation is where they stop.
          </p>
          <p className="mt-3 rounded-lg bg-white p-3 text-sm text-slate-700">
            <strong>Check:</strong> a colleague initialises every hidden unit to the same small
            weights “for stability” and trains longer when XOR stalls. Will more epochs help?
            No — identical units receive identical gradients at every step, so they remain one
            effective unit however long training runs.
          </p>
        </article>
      </div>
    </section>
  );
}
