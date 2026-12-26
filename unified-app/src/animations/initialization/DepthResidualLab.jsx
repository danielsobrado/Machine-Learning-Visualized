import React, { useMemo, useState } from 'react';
import { Waves } from 'lucide-react';
import {
  activationGainTable,
  correlationAfterDepth,
  depthNormSpread,
  residualVariance,
} from './initializationModel.js';

const LABELS = {
  linear: 'Linear', relu: 'ReLU', leaky01: 'Leaky ReLU α=0.1', gelu: 'GELU',
  silu: 'SiLU', tanh: 'tanh', sigmoid: 'Sigmoid',
};

export default function DepthResidualLab() {
  const [blocks, setBlocks] = useState(24);
  const [width, setWidth] = useState(64);
  const gains = useMemo(() => activationGainTable(), []);
  const residual = useMemo(
    () => ['unscaled', 'depthScaled', 'zeroBranch'].map((mode) => residualVariance({ blocks, mode })),
    [blocks],
  );
  const correlation = useMemo(() => correlationAfterDepth(0, 50), []);
  const spread = useMemo(() => depthNormSpread({ width, depth: 50, trials: 24 }), [width]);

  return (
    <section className="rounded-2xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-teal-100 p-2 text-teal-800"><Waves size={20} /></div>
        <div className="max-w-4xl">
          <p className="text-xs font-black uppercase tracking-wide text-teal-700">Depth, residuals and correlation</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Variance preservation is a mean; depth still spreads, correlates and accumulates</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            He and Xavier preserve an expected second moment. Three things they do not preserve:
            the norm of any one finite-width signal, the distinctness of two inputs, and the
            variance of a residual stream, which adds branch variance instead of multiplying.
          </p>
        </div>
      </div>

      <div className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">
          <span className="flex justify-between"><span>Residual blocks</span><strong className="font-mono">{blocks}</strong></span>
          <input className="mt-2 w-full accent-teal-600" type="range" min="2" max="96" step="1" value={blocks}
            onChange={(event) => setBlocks(Number(event.target.value))} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          <span className="flex justify-between"><span>Width</span><strong className="font-mono">{width}</strong></span>
          <input className="mt-2 w-full accent-teal-600" type="range" min="16" max="256" step="16" value={width}
            onChange={(event) => setWidth(Number(event.target.value))} />
        </label>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Activation</th><th className="px-3 py-2">Mean</th><th className="px-3 py-2">E[f(z)²]</th><th className="px-3 py-2">Std multiplier</th><th className="px-3 py-2">E[f′(z)²]</th></tr>
            </thead>
            <tbody>
              {gains.map((row) => (
                <tr key={row.name} className="border-t border-slate-200">
                  <td className="px-3 py-2 font-semibold">{LABELS[row.name]}</td>
                  <td className="px-3 py-2 font-mono">{row.mean.toFixed(3)}</td>
                  <td className="px-3 py-2 font-mono">{row.secondMoment.toFixed(3)}</td>
                  <td className="px-3 py-2 font-mono font-black text-teal-700">{row.multiplier.toFixed(3)}</td>
                  <td className="px-3 py-2 font-mono">{row.derivativeSecondMoment.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs leading-5 text-slate-600">
            z ~ N(0, 1), exact for ReLU/leaky, Gaussian quadrature otherwise. The multiplier
            restores the second moment locally — weight std = multiplier / √fan-in. It cannot
            remove a nonzero mean: sigmoid keeps mean 0.5 whatever the gain, and its derivative
            second moment is 0.045, so no gain fixes both directions at once.
          </p>
        </div>

        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-3 py-2">Residual branch scale</th><th className="px-3 py-2">Scale</th><th className="px-3 py-2">Stream variance</th></tr>
              </thead>
              <tbody>
                {residual.map((row) => (
                  <tr key={row.mode} className="border-t border-slate-200">
                    <td className="px-3 py-2 font-semibold">
                      {row.mode === 'unscaled' ? 'Unscaled' : row.mode === 'depthScaled' ? '1/√(2·blocks)' : 'Zero branch (ReZero-like)'}
                    </td>
                    <td className="px-3 py-2 font-mono">{row.scale.toFixed(3)}</td>
                    <td className="px-3 py-2 font-mono font-black text-teal-700">{row.variance.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-xs leading-5 text-slate-600">
              Two adds per block, branch second moment 1, uncorrelated with the stream: variance
              adds. At {blocks} blocks unscaled the stream variance is {residual[0].variance.toFixed(0)} —
              depth-scaling the residual projections (GPT-2 style) caps it at 2 at any depth.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
            <p>
              <strong>Correlation:</strong> two uncorrelated inputs through ReLU layers reach
              correlation {correlation[1].toFixed(2)} after 1 layer, {correlation[10].toFixed(2)} after
              10 and {correlation[50].toFixed(2)} after 50 (arc-cosine map, fixed point 1).
              Preserved variance, vanishing distinctness — the ordered-regime failure.
            </p>
            <p className="mt-2">
              <strong>Finite width:</strong> seeded linear depth 50 at width {width}, Gaussian
              weights with Var = 1/width: final norms span {spread.gaussianMin.toFixed(2)}–
              {spread.gaussianMax.toFixed(2)} over {spread.trials} trials (log-norm sd ≈
              {' '}{spread.logNormSdApprox.toFixed(2)}), while orthogonal layers keep the norm at
              exactly 1. Orthogonal init removes the spread, not just the mean drift. Width
              scaling rules such as muP exist because this spread and feature movement both
              change with width under standard parametrization.
            </p>
          </div>
        </div>
      </div>

      <p className="mt-4 rounded-xl bg-white p-4 text-sm leading-6 text-slate-700">
        <strong>Check:</strong> a 24-block residual network has healthy per-layer He variance but
        its stream variance is 49. Is the initializer wrong? <strong>Answer:</strong> no — each
        branch is fine; the stream adds 48 branch variances. Scale residual projections by
        1/√(2·24) ≈ 0.144, or zero-init the branch end, and the stream variance stays near 1–2.
      </p>
    </section>
  );
}
