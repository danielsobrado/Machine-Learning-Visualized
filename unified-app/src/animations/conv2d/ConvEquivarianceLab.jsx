import React, { useMemo, useState } from 'react';
import { MoveDiagonal, ScanLine } from 'lucide-react';
import {
  borderResponse,
  depthwiseSeparableCost,
  dilationCoverage,
  effectiveReceptiveField,
  shiftEquivariance,
  strideAliasing,
} from './conv2dModel.js';

function Row({ label, value, detail }) {
  return (
    <div className="grid gap-1 border-b border-slate-200 py-3 last:border-b-0 sm:grid-cols-[220px_150px_1fr] sm:gap-4">
      <div className="text-sm font-bold text-slate-800">{label}</div>
      <div className="font-mono text-sm font-black text-slate-950">{value}</div>
      <p className="text-xs leading-5 text-slate-600">{detail}</p>
    </div>
  );
}

export default function ConvEquivarianceLab() {
  const [channels, setChannels] = useState(64);
  const [layers, setLayers] = useState(10);
  const [revealed, setRevealed] = useState(false);
  const shift = useMemo(() => shiftEquivariance(), []);
  const alias = useMemo(() => strideAliasing(), []);
  const border = useMemo(() => borderResponse(), []);
  const gridded = useMemo(() => dilationCoverage([2, 2]), []);
  const mixed = useMemo(() => dilationCoverage([1, 2]), []);
  const cost = useMemo(
    () => depthwiseSeparableCost({ inputChannels: channels, outputChannels: channels, kernelSize: 3 }),
    [channels],
  );
  const field = useMemo(() => effectiveReceptiveField(layers), [layers]);

  return (
    <section className="rounded-2xl border border-cyan-200 bg-cyan-50/40 p-5 shadow-sm">
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-cyan-700">
        <MoveDiagonal size={16} /> Equivariance audit
      </div>
      <h2 className="mt-1 text-xl font-black text-slate-950">Equivariant, until stride and borders</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Weight sharing makes convolution shift-equivariant: move the input, the output moves with it.
        It is not shift-invariant — nothing here forgets where a feature was — and two everyday choices
        break even equivariance. Every number below is computed on the stated toy inputs.
      </p>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white px-4">
        <Row
          label="Shift by 1, stride 1"
          value={`error ${shift.stride1Shift1Error}`}
          detail="Output shifts by exactly one cell, cell for cell, away from the border. This is equivariance."
        />
        <Row
          label="Shift by 2, stride 2"
          value={`error ${shift.stride2Shift2Error}`}
          detail="A shift that is a multiple of the stride still shifts the output exactly, by one cell."
        />
        <Row
          label="Shift by 1, stride 2"
          value={`error ${shift.stride2Shift1Error}`}
          detail="Half a stride has no output shift to match: the sampling grid lands on different pixels, so responses change instead of moving."
        />
        <Row
          label="Checkerboard, stride 2"
          value={`${alias.sampledPhase0[0]} → ${alias.sampledPhase1[0]}`}
          detail="Alternating +1/−1 columns sampled every other pixel read as all +1; shift the pattern one pixel and they read as all −1. Averaging pairs before sampling reads 0 in both phases — that is anti-aliasing, and plain strided convolution does not do it."
        />
        <Row
          label="Zero padding on a constant image"
          value={`corner ${border.zeroCorner.toFixed(2)} · edge ${border.zeroEdge.toFixed(2)} · inside ${border.zeroInterior.toFixed(2)}`}
          detail="A 3×3 mean filter on an all-ones image should answer 1 everywhere. Zero padding answers 4/9 at corners and 6/9 at edges, so the border is visible in the output — networks can and do learn position from it. Replicate padding answers 1.00 at the corner."
        />
        <Row
          label="Dilation 2 stacked on dilation 2"
          value={`${gridded.reachable}/${gridded.footprint} covered`}
          detail={`The footprint is ${gridded.width}×${gridded.width} but only even offsets are ever sampled: gridding. Dilation 1 then 2 covers ${mixed.reachable}/${mixed.footprint} of its ${mixed.width}×${mixed.width} footprint, which is why schedules start at 1.`}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-sm font-bold text-slate-700" htmlFor="conv-channels">
            Depthwise-separable cost · channels {channels} → {channels}, 3×3
          </label>
          <input id="conv-channels" type="range" min="8" max="128" step="8" value={channels} onChange={(event) => setChannels(Number(event.target.value))} className="mt-2 w-full accent-cyan-700" />
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Standard layer: <strong className="font-mono">{cost.standard.toLocaleString()}</strong> weights.
            Depthwise + pointwise: <strong className="font-mono">{cost.separable.toLocaleString()}</strong>,
            {' '}{(cost.ratio * 100).toFixed(1)}% of the cost, a {cost.saving.toFixed(1)}× saving in weights and
            multiply-adds per position. The price is a constraint: each input channel gets one spatial filter,
            shared by every output channel up to a scalar.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-sm font-bold text-slate-700" htmlFor="conv-layers">
            Effective receptive field · {layers} stacked 3×3 layers
          </label>
          <input id="conv-layers" type="range" min="1" max="20" step="1" value={layers} onChange={(event) => setLayers(Number(event.target.value))} className="mt-2 w-full accent-cyan-700" />
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Theoretical width <strong className="font-mono">{field.theoreticalWidth}</strong> pixels, but with
            equal weights the influence is a bell: standard deviation{' '}
            <strong className="font-mono">{field.standardDeviation.toFixed(2)}</strong> pixels and{' '}
            <strong className="font-mono">{(field.centralMass * 100).toFixed(0)}%</strong> of the mass in the
            central five columns. The theoretical field grows linearly; the effective one grows like √depth.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-amber-700">
          <ScanLine size={14} /> Check yourself
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-800">
          A detector fires at one cell. The image shifts one pixel right and the layer has stride 2.
          Where does the response go?
        </p>
        {revealed ? (
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Nowhere predictable from the old position: one pixel is half an output cell, so the kernel
            samples a different set of pixels and the response changes value instead of moving.
            Only shifts that are multiples of the stride move the output cleanly.
          </p>
        ) : (
          <button type="button" onClick={() => setRevealed(true)} className="mt-2 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-sm font-black text-amber-800">
            Reveal answer
          </button>
        )}
      </div>
    </section>
  );
}
