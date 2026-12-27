import React, { useMemo, useState } from 'react';
import { Grid2x2 } from 'lucide-react';
import {
  checkerboardAliasing,
  globalPoolComparison,
  gradientSparsity,
  noiseBias,
  shiftPhaseExperiment,
} from './maxPoolingModel.js';

function Row({ label, value, detail }) {
  return (
    <div className="grid gap-1 border-b border-slate-200 py-3 last:border-b-0 sm:grid-cols-[220px_150px_1fr] sm:gap-4">
      <div className="text-sm font-bold text-slate-800">{label}</div>
      <div className="font-mono text-sm font-black text-slate-950">{value}</div>
      <p className="text-xs leading-5 text-slate-600">{detail}</p>
    </div>
  );
}

export default function MaxPoolingInvarianceLab() {
  const [window, setWindow] = useState(2);
  const [revealed, setRevealed] = useState(false);
  const phase = useMemo(() => shiftPhaseExperiment(), []);
  const noise = useMemo(() => noiseBias({ window }), [window]);
  const sparsity = useMemo(() => gradientSparsity(window), [window]);
  const checker = useMemo(() => checkerboardAliasing(), []);
  const global = useMemo(() => globalPoolComparison(), []);

  return (
    <section className="rounded-2xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-teal-700">
        <Grid2x2 size={16} /> Invariance audit
      </div>
      <h2 className="mt-1 text-xl font-black text-slate-950">Phase, not invariance</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Max pooling is sold as tolerance to small shifts. What it actually gives is tolerance
        inside a window and a jump at the window boundary — whether a one-pixel shift matters
        depends on the phase of the signal against the pooling grid. Every number below is
        computed on the stated toy inputs; the noise row is seeded simulation.
      </p>

      <div className="mt-4 max-w-md">
        <label htmlFor="pool-audit-window" className="text-sm font-bold text-slate-800">
          Window {window}×{window}
        </label>
        <input
          id="pool-audit-window"
          type="range"
          min="2"
          max="4"
          step="1"
          value={window}
          onChange={(event) => setWindow(Number(event.target.value))}
          className="mt-2 w-full accent-teal-600"
        />
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white px-4">
        <Row
          label="One-pixel shift of an impulse"
          value={`${phase.changedCount} of ${phase.total} change`}
          detail="Impulse of height 9 in a length-8 row, window 2, stride 2. Shifts inside a window leave the pooled output identical — position is forgotten. Shifts crossing a boundary move the 9 to a different output cell. Same shift size, opposite outcome, decided by phase."
        />
        <Row
          label={`Pure noise, ${window}×${window} window`}
          value={`E[max] ≈ ${noise.expectedMax.toFixed(2)}`}
          detail={`Seeded simulation, ${noise.trials.toLocaleString()} windows of standard-normal noise with mean exactly 0 in expectation. The maximum is biased upward and the bias grows with window size. Average pooling of the same windows has mean ${noise.averageMean.toFixed(3)} and sd ${noise.averageSd.toFixed(3)} (theory ${noise.theoreticalAverageSd.toFixed(3)}). Max pooling manufactures positive activations from noise.`}
        />
        <Row
          label="Gradient sparsity"
          value={`${(sparsity.maxReceivingFraction * 100).toFixed(1)}% receive`}
          detail={`Non-overlapping ${window}×${window} windows: one input in ${sparsity.cells} receives the gradient, the rest get exactly zero however close they were. Average pooling sends gradient to every input, each scaled by ${sparsity.averageGradientEach.toFixed(3)}.`}
        />
        <Row
          label="Checkerboard aliasing"
          value="max → all +1"
          detail={`A +1/−1 checkerboard max-pools (2×2, stride 2) to all +1 — identical to pooling a constant +1 map: ${checker.indistinguishableFromConstant ? 'indistinguishable' : 'distinguishable'}. The highest spatial frequency is rectified into a DC signal. Average pooling gives ${checker.averagePooled[0][0]} everywhere, which at least reports the true mean. Blurring before subsampling is the anti-aliasing fix max pooling skips.`}
        />
        <Row
          label="Global max vs global average"
          value={`${global.sparse.globalMax} vs ${global.sparse.globalAverage.toFixed(3)}`}
          detail={`One spike of 9 in a ${global.side}×${global.side} map: global max reports 9, global average reports 9/${global.cells}. A diffuse map of all 1s reports ${global.diffuse.globalMax} under both. Global max measures presence and lets a single noisy cell outvote diffuse evidence; global average measures prevalence and sends gradient to all ${global.cells} cells instead of ${global.maxGradientCells}.`}
        />
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
        <strong>Check:</strong> a 2×2 window holds pure noise with mean 0. Is the expected
        pooled output 0, positive, or negative?
        {revealed ? (
          <p className="mt-2">
            Positive, about +1.04 for standard-normal noise. The maximum of several zero-mean
            values is not zero-mean, and larger windows bias it further upward.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="ml-2 rounded-lg border border-teal-300 px-3 py-1 font-bold text-teal-800 hover:bg-teal-50"
          >
            Reveal
          </button>
        )}
      </div>
    </section>
  );
}
