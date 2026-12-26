import React, { useMemo, useState } from 'react';
import { Ruler } from 'lucide-react';
import { betaMemory, epsilonStepFraction, sparseAdamDisplacement } from './optimizerModel.js';

const GAPS = [1, 10, 100, 1000];
const EPS_RATIOS = [0.01, 0.1, 1, 10, 100];

export default function AdamScalesLab() {
  const [beta2, setBeta2] = useState(0.999);
  const sparse = useMemo(
    () => GAPS.map((gap) => sparseAdamDisplacement({ gap, beta2 })),
    [beta2],
  );
  const memory1 = betaMemory(0.9);
  const memory2 = betaMemory(beta2);

  return (
    <section className="rounded-2xl border border-cyan-200 bg-cyan-50/40 p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-cyan-100 p-2 text-cyan-800"><Ruler size={20} /></div>
        <div className="max-w-4xl">
          <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Hidden scales</p>
          <h2 className="mt-1 text-xl font-black text-slate-950">Beta is a memory, epsilon is a gradient scale, sparse hits drift</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            β₁=0.9 averages about {memory1.horizon.toFixed(0)} steps (half-life {memory1.halfLife.toFixed(1)}).
            β₂={beta2.toFixed(3)} averages about {memory2.horizon.toFixed(0)} steps (half-life {memory2.halfLife.toFixed(0)}),
            so the denominator remembers far longer than the numerator. Epsilon is not just divide-by-zero
            protection: when |g| is near ε the sign-like step shrinks toward a linear one.
          </p>
        </div>
      </div>

      <label className="mt-4 block max-w-md text-sm font-semibold text-slate-700">
        <span className="flex justify-between"><span>β₂</span><strong className="font-mono">{beta2.toFixed(3)}</strong></span>
        <input
          className="mt-2 w-full accent-cyan-600"
          type="range" min="0.9" max="0.999" step="0.001" value={beta2}
          onChange={(event) => setBeta2(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Gradient every</th><th className="px-3 py-2">Step on hit</th><th className="px-3 py-2">Total per hit</th></tr>
            </thead>
            <tbody>
              {sparse.map((row) => (
                <tr key={row.gap} className="border-t border-slate-200">
                  <td className="px-3 py-2 font-mono">{row.gap} step{row.gap > 1 ? 's' : ''}</td>
                  <td className="px-3 py-2 font-mono">{row.hitStepInAlpha.toFixed(2)}α</td>
                  <td className="px-3 py-2 font-mono font-black text-cyan-700">{row.perHitInAlpha.toFixed(1)}α</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs leading-5 text-slate-600">
            Dense Adam applied every step to one coordinate whose gradient is 1 on a hit and 0 between hits
            (β₁=0.9, exact simulation). Between hits m decays at β₁ while √v barely decays at β₂, so the
            coordinate keeps drifting: one rare gradient is worth far more than one dense gradient.
            Lazy/sparse implementations that only update touched rows behave differently.
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">|g| / ε</th><th className="px-3 py-2">Step size</th></tr>
            </thead>
            <tbody>
              {EPS_RATIOS.map((ratio) => (
                <tr key={ratio} className="border-t border-slate-200">
                  <td className="px-3 py-2 font-mono">{ratio}</td>
                  <td className="px-3 py-2 font-mono">{epsilonStepFraction(ratio, 1).toFixed(3)}α</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs leading-5 text-slate-600">
            First-step size α·|g|/(|g|+ε). Raising ε to 1e-4 makes every gradient below 1e-4 behave
            linearly instead of sign-like — a real modelling choice for sparse or tiny-gradient parameters,
            not numerical hygiene.
          </p>
        </div>
      </div>

      <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
        <strong>Check:</strong> a rare embedding row gets a gradient once every 1,000 steps under dense Adam.
        Is its total movement per occurrence about α, less than α, or much more than α?{' '}
        <strong>Much more — about {sparse.at(-1).perHitInAlpha.toFixed(0)}α</strong>, mostly drift after the hit.
      </p>
    </section>
  );
}
