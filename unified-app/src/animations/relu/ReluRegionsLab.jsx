import React, { useMemo, useState } from 'react';
import { Grid2x2 } from 'lucide-react';
import {
  deadFraction,
  gaussianMoments,
  gridPatternCount,
  negativeDip,
  regionBound,
  signalPropagation,
} from './reluModel.js';

function format(value, digits = 3) {
  if (value !== 0 && Math.abs(value) < 0.001) return value.toExponential(1);
  return value.toFixed(digits);
}

export default function ReluRegionsLab() {
  const [units, setUnits] = useState(16);
  const [bias, setBias] = useState(-2);
  const [gain, setGain] = useState(Math.SQRT2);

  const regions = useMemo(() => gridPatternCount({ units }), [units]);
  const dead = useMemo(() => deadFraction({ bias }), [bias]);
  const signal = useMemo(() => signalPropagation({ gain }), [gain]);
  const moments = useMemo(
    () => ['relu', 'gelu', 'silu', 'leaky'].map((kind) => ({ ...gaussianMoments(kind), dip: negativeDip(kind) })),
    [],
  );

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 md:p-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Grid2x2 size={16} /> Regions, dying, and init — exact and seeded checks
        </div>
        <h2 className="mt-2 text-xl font-black text-slate-950">ReLU cuts space into flat pieces, and halves signal power</h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          One hidden layer of n ReLUs in 2-D can carve at most 1 + n + n(n−1)/2 linear regions
          (in 1-D, n + 1 segments). The seeded layer below realises fewer: lines miss the window,
          cross outside it, or enclose regions smaller than a grid cell. Depth is what makes the
          count explode — each layer re-cuts every region it inherits.
        </p>
        <label htmlFor="relu-units" className="mt-4 block text-sm font-black text-slate-800">
          Hidden units n = {units}
        </label>
        <input id="relu-units" type="range" min="2" max="32" step="1" value={units} onChange={(e) => setUnits(Number(e.target.value))} className="mt-2 w-full accent-slate-900" />
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs uppercase tracking-wide text-slate-500">Region bound (2-D)</div><div className="mt-1 font-mono text-lg font-black">{regionBound(units, 2)}</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs uppercase tracking-wide text-slate-500">Patterns found on grid</div><div className="mt-1 font-mono text-lg font-black">{regions.patterns}</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs uppercase tracking-wide text-slate-500">Bound in 1-D</div><div className="mt-1 font-mono text-lg font-black">{regionBound(units, 1)}</div></div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-black text-slate-950">Dead is a dataset statement, not a unit property</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          A unit is dead on a dataset only when its largest pre-activation over the whole dataset is
          ≤ 0 — then incoming and outgoing gradients are all exactly zero. Inactive on one example
          (about half of them at zero bias) is normal. Shift the shared bias down and watch whole
          units die; shift the data back and they revive without ever receiving a gradient.
        </p>
        <label htmlFor="relu-bias" className="mt-4 block text-sm font-black text-slate-800">
          Shared bias = {bias.toFixed(1)}
        </label>
        <input id="relu-bias" type="range" min="-4" max="0" step="0.5" value={bias} onChange={(e) => setBias(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
        <p className="mt-3 font-mono text-sm">
          dead on all 500 seeded examples: {dead.dead}/{dead.units} = {(100 * dead.fraction).toFixed(1)}%
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-black text-slate-950">He init is the fixed point of the halving</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          For symmetric pre-activations, E[ReLU(z)²] = Var(z)/2: ReLU discards half the signal power
          every layer. Weights with Var(w) = gain²/fan-in multiply E[x²] by gain²/2 per layer, so
          gain √2 (He) holds it steady and gain 1 halves it twenty times over. Seeded width-256
          simulation, zero biases:
        </p>
        <label htmlFor="relu-gain" className="mt-4 block text-sm font-black text-slate-800">
          Gain = {gain.toFixed(2)} (predicted ×{format(signal.predictedPerLayer)} per layer)
        </label>
        <input id="relu-gain" type="range" min="0.5" max="2" step="0.01" value={gain} onChange={(e) => setGain(Number(e.target.value))} className="mt-2 w-full accent-slate-900" />
        <p className="mt-3 font-mono text-sm">
          E[x²] at layers 0/1/5/10/20: {[0, 1, 5, 10, 20].map((i) => format(signal.secondMoments[i])).join(' · ')}
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-black text-slate-950">Mean shift: the next layer inherits a positive mean</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          For z ~ N(0, 1), ReLU output has mean 1/√(2π) ≈ 0.399 and variance 1/2 − 1/(2π) ≈ 0.341 —
          not zero-centred, which couples the next layer&apos;s gradients. GELU and SiLU trade the hard
          zero for a small negative dip; that lowers the mean but does not remove it. Quadrature:
        </p>
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Activation</th><th className="px-3 py-2">Mean</th><th className="px-3 py-2">Variance</th><th className="px-3 py-2">Negative dip</th></tr>
            </thead>
            <tbody>
              {moments.map((row) => (
                <tr key={row.kind} className="border-t border-slate-200">
                  <td className="px-3 py-2 font-black">{row.kind}</td>
                  <td className="px-3 py-2 font-mono">{format(row.mean)}</td>
                  <td className="px-3 py-2 font-mono">{format(row.variance)}</td>
                  <td className="px-3 py-2 font-mono">{row.kind === 'relu' ? 'none (hard zero)' : row.kind === 'leaky' ? 'none (unbounded)' : `${format(row.dip.min)} at z=${format(row.dip.argmin, 2)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Check: a unit inactive on 90% of examples but active on 10% — is it dead? No. Dead needs
          max z ≤ 0 over the dataset; at 10% active it still receives gradient from those examples.
        </p>
      </section>
    </div>
  );
}
