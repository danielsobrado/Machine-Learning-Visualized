import React, { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import {
  formatGMACs,
  logDomain,
  logPosition,
  scalingRows,
  scalingSteps,
} from './ditScalingModel';

const rows = scalingRows();
const steps = scalingSteps(rows);
const maxParams = Math.max(...rows.map((row) => row.paperParamsM));
const maxGMACs = Math.max(...rows.map((row) => row.gMacs));
const computeDomain = logDomain(rows.map((row) => row.gMacs));
const fidDomain = logDomain(rows.map((row) => row.fid), 1.35);

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 text-center">
      <p className="text-3xl font-black text-slate-950">{value}</p>
      <p className="mt-1 text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      {detail ? <p className="mt-1 text-xs text-slate-600">{detail}</p> : null}
    </div>
  );
}

export default function ScalingPanel() {
  const [selectedId, setSelectedId] = useState('XL/2');
  const selected = rows.find((row) => row.id === selectedId);

  return (
    <div className="space-y-6 text-slate-900">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">DiT scaling</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Bigger DiTs, lower FID — at a real compute cost</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          The DiT paper trained one family at four sizes on class-conditional ImageNet and found FID
          improving predictably as depth and width grew. The compute figures below are computed from the
          architecture, not copied: 32×32 latent, patch size 2, so 256 tokens; per block,
          tokenwise 12·N·d² MACs plus pairwise attention 2·N²·d MACs.
        </p>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Convention: 1 MAC is one multiply-accumulate and strict FLOPs = 2 × MACs. The paper reports
          numbers close to these MAC counts and calls them “Gflops”, so check the convention before
          comparing across papers. Per sampling step, multiply by the number of steps — and by two
          again under classifier-free guidance.
        </p>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="flex items-center gap-2 font-black text-orange-900">
          <TrendingUp size={18} /> The key finding, stated carefully
        </h3>
        <p className="mt-2 text-sm leading-6 text-orange-950">
          FID fell at every size step in this family, with no saturation in the range probed. That is
          evidence about this setup — data, VAE, sampler and guidance move FID too — not a universal
          law, and not “doubling compute halves FID”: the steps below cost ×{steps[0].computeRatio.toFixed(1)},
          ×{steps[1].computeRatio.toFixed(1)} and ×{steps[2].computeRatio.toFixed(1)} the compute while FID
          fell by ×{steps[0].fidRatio.toFixed(1)}, ×{steps[1].fidRatio.toFixed(1)} and
          ×{steps[2].fidRatio.toFixed(1)}. Later text-to-image systems adopted the same uniform
          transformer backbone at multi-billion-parameter scale.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">DiT model variants (patch size 2)</h3>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setSelectedId(row.id)}
              className={`rounded-lg border px-4 py-2 text-sm font-bold transition ${
                selectedId === row.id
                  ? 'border-orange-600 bg-orange-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-orange-400'
              }`}
            >
              DiT-{row.id}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <Stat label="Parameters (paper)" value={`${selected.paperParamsM}M`} detail={`computed ≈ ${selected.paramsM.toFixed(0)}M`} />
          <Stat
            label="Forward compute / step"
            value={`${formatGMACs(selected.gMacs)} G MACs`}
            detail={`= ${formatGMACs(selected.gFlops)} strict GFLOPs; pairwise attention ${(selected.pairwiseShare * 100).toFixed(1)}%`}
          />
          <Stat label="FID (↓ better, paper)" value={selected.fid} detail="class-conditional ImageNet 256×256" />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-3 text-center text-sm">
          {[['Depth', `${selected.depth} layers`], ['Width', selected.width], ['Heads', selected.heads]].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-1 text-lg font-black text-slate-950">{value}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Model comparison</h3>
        <div className="mt-4 space-y-5">
          {rows.map((row) => (
            <div key={row.id} className={selectedId === row.id ? '' : 'opacity-70'}>
              <p className="mb-1 font-bold text-slate-900">DiT-{row.id}</p>
              {[
                ['Params', row.paperParamsM / maxParams, `${row.paperParamsM}M`, 'bg-orange-500'],
                ['Compute', row.gMacs / maxGMACs, `${formatGMACs(row.gMacs)} G MACs`, 'bg-slate-700'],
              ].map(([label, fraction, text, colour]) => (
                <div key={label} className="mb-1 flex items-center gap-2">
                  <span className="w-16 text-xs font-bold text-slate-600">{label}</span>
                  <div className="h-4 flex-1 rounded bg-slate-100">
                    <div
                      className={`flex h-4 items-center justify-end rounded pr-2 ${colour}`}
                      style={{ width: `${Math.max(9, fraction * 100)}%` }}
                    >
                      <span className="whitespace-nowrap text-[11px] font-bold text-white">{text}</span>
                    </div>
                  </div>
                </div>
              ))}
              <p className="text-xs text-slate-600">FID {row.fid}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">FID vs forward compute (both log scale)</h3>
        <div className="relative mt-4 h-72 rounded-lg border border-slate-200 bg-slate-50">
          {fidDomain.ticks.map((tick) => (
            <div
              key={`fid-${tick}`}
              className="absolute left-0 right-0 border-t border-slate-200"
              style={{ bottom: `${logPosition(tick, fidDomain.min, fidDomain.max) * 100}%` }}
            >
              <span className="absolute -top-2 left-1 bg-slate-50 pr-1 text-[11px] font-bold text-slate-500">{tick}</span>
            </div>
          ))}
          {computeDomain.ticks.map((tick) => (
            <div
              key={`mac-${tick}`}
              className="absolute bottom-0 top-0 border-l border-slate-200"
              style={{ left: `${logPosition(tick, computeDomain.min, computeDomain.max) * 100}%` }}
            >
              <span className="absolute bottom-1 left-1 text-[11px] font-bold text-slate-500">{tick}</span>
            </div>
          ))}
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline
              points={rows.map((row) => `${logPosition(row.gMacs, computeDomain.min, computeDomain.max) * 100},${100 - logPosition(row.fid, fidDomain.min, fidDomain.max) * 100}`).join(' ')}
              fill="none"
              stroke="#ea580c"
              strokeWidth="0.7"
              strokeDasharray="2 1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setSelectedId(row.id)}
              aria-label={`DiT-${row.id}: ${formatGMACs(row.gMacs)} G MACs, FID ${row.fid}`}
              className={`absolute h-4 w-4 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow ${
                selectedId === row.id ? 'scale-150 bg-orange-600' : 'bg-orange-400'
              }`}
              style={{
                left: `${logPosition(row.gMacs, computeDomain.min, computeDomain.max) * 100}%`,
                bottom: `${logPosition(row.fid, fidDomain.min, fidDomain.max) * 100}%`,
              }}
            >
              <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-bold text-slate-700">
                {row.id}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-slate-600">
          x: forward G MACs per sampling step · y: FID · dashed line joins the four measured models, it is not a fitted law
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-4">Step</th>
                <th className="py-2 pr-4">Compute</th>
                <th className="py-2">FID</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step) => (
                <tr key={step.to} className="border-b border-slate-100">
                  <td className="py-2 pr-4 font-bold">{step.from} → {step.to}</td>
                  <td className="py-2 pr-4">×{step.computeRatio.toFixed(2)}</td>
                  <td className="py-2">÷{step.fidRatio.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Where the design went next</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          SD3-style MM-DiT keeps separate weights for image and text tokens but lets them attend jointly;
          FLUX-style models mix double-stream and single-stream blocks. Both are multi-billion-parameter
          DiT descendants. Exact layer counts and memory footprints vary by release and precision, so
          treat any single “needs X GB” figure as configuration-specific, not a property of the architecture.
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="font-black text-slate-950">Why scaling helps here</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">
            <li>More parameters and depth model the score function more accurately.</li>
            <li>Uniform blocks parallelise well and reuse transformer training recipes.</li>
            <li>Smaller patches add tokens, which the paper found improved FID at higher compute.</li>
          </ul>
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="font-black text-slate-950">Practical limits</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">
            <li>Cost is per sampling step: steps × guidance passes × the MACs above.</li>
            <li>Training compute and data quality bound what size alone can buy.</li>
            <li>FID is one metric on one benchmark, not a complete quality measure.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
