import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildScalingLab } from './scalingModel.js';

const W = 720;
const H = 340;
const fmt = (x) => (x >= 1e12 ? `${(x / 1e12).toFixed(2)}T` : x >= 1e9 ? `${(x / 1e9).toFixed(1)}B` : `${(x / 1e6).toFixed(0)}M`);

export default function ScalingLaws() {
  const [logC, setLogC] = useState(23.77);
  const [logRatio, setLogRatio] = useState(Math.log10(20));
  const [coeffSet, setCoeffSet] = useState('besiroglu');
  const [servedLog, setServedLog] = useState(12);
  const [showAnswer, setShowAnswer] = useState(false);
  const ratio = 10 ** logRatio;
  const a = useMemo(
    () => buildScalingLab({ logC, ratio, coeffSet, servedLog }),
    [logC, ratio, coeffSet, servedLog],
  );

  const losses = a.curve.map((p) => p.loss);
  const lo = Math.min(...losses);
  const hi = Math.min(lo + 0.35, Math.max(...losses));
  const px = (r) => 56 + ((Math.log10(r) + 0.3) / 3) * (W - 96);
  const py = (l) => 28 + (1 - (Math.min(l, hi) - lo) / (hi - lo)) * (H - 84);
  const path = a.curve.map((p, i) => `${i ? 'L' : 'M'}${px(p.ratio).toFixed(1)},${py(p.loss).toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="Scaling laws" title="Split the budget: parameters or tokens?"
        note="Exact Chinchilla arithmetic. Loss L(N,D) = E + A/N^α + B/D^β with published coefficients — Hoffmann et al. (2022) approach 3 as printed, and the Besiroglu et al. (2024) replication refit. Training compute C ≈ 6ND. The curve is one isoFLOP slice: every point spends the same FLOPs, only the split changes. Neighbours: llm-training-objectives, frontier-llm-architecture-overview, efficient-llm-serving.">
        <Steps items={[
          { title: 'Fix the budget', body: 'C ≈ 6ND: a bigger model or more tokens, not both. The curve holds C constant.', pass: true },
          { title: 'Find the valley', body: `At this budget the optimum is ${fmt(a.optimal.N)} parameters on ${fmt(a.optimal.D)} tokens — ${a.optimal.ratio.toFixed(0)} tokens per parameter.`, pass: true },
          { title: 'Price the split', body: 'The valley is flat near the optimum and steep far away. Kaplan-style allocation falls off the cliff.', pass: true },
          { title: 'Question the fit', body: 'Coefficients are fitted, not laws of nature. The printed and refit sets disagree about the optimum itself.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="IsoFLOP curve: loss against tokens per parameter at fixed compute, with optimum and chosen allocation marked">
          <path d={path} fill="none" stroke="#234b8f" strokeWidth="2.5" />
          <line x1={px(a.optimal.ratio)} y1={28} x2={px(a.optimal.ratio)} y2={H - 56} stroke="#b8860b" strokeDasharray="4 4" />
          <circle cx={px(a.optimal.ratio)} cy={py(a.optimal.loss)} r="6" fill="#b8860b" />
          <circle cx={px(ratio)} cy={py(a.chosen.loss)} r="6" fill="#b03060" />
          <text x={px(a.optimal.ratio) + 10} y={py(a.optimal.loss) - 8} fontSize="12" fill="#334155">
            optimum {a.optimal.ratio.toFixed(0)} tok/param · L {a.optimal.loss.toFixed(3)}
          </text>
          <text x={px(ratio) + 10} y={py(a.chosen.loss) + 18} fontSize="12" fill="#b03060">
            chosen {ratio.toFixed(0)} tok/param · +{a.chosenPenalty.toFixed(3)}
          </text>
          {[1, 10, 100].map((r) => (
            <text key={r} x={px(r) - 8} y={H - 36} fontSize="12" fill="#64748b">{r}</text>
          ))}
          <text x={W / 2 - 90} y={H - 14} fontSize="12" fill="#64748b">tokens per parameter (log scale)</text>
          <text x={16} y={22} fontSize="12" fill="#334155">loss at C = 10^{logC.toFixed(2)} FLOPs · {a.coeff.label}</text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Compute budget log₁₀ C" value={logC} min={19} max={25} step={0.01} format={(v) => v.toFixed(2)} help="23.77 is the Chinchilla/Gopher budget, about 5.9e23 FLOPs." onChange={setLogC} />
          <Slider label="Allocation log₁₀ tokens/param" value={logRatio} min={-0.3} max={2.7} step={0.01} format={(v) => (10 ** v).toFixed(0)} help="Move along the isoFLOP curve. 20 is the famous rule of thumb." onChange={setLogRatio} />
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Coefficient set
            <select value={coeffSet} onChange={(e) => setCoeffSet(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="besiroglu">Besiroglu 2024 refit</option>
              <option value="hoffmann">Hoffmann 2022 printed</option>
            </select>
          </label>
          <Slider label="Served tokens log₁₀" value={servedLog} min={9} max={14} step={0.1} format={(v) => v.toFixed(1)} help="Inference volume priced into the same total budget." onChange={setServedLog} />
        </div>
        <Readouts columns={4} items={[
          { label: 'Compute-optimal split', value: `${fmt(a.optimal.N)} params · ${fmt(a.optimal.D)} tokens`, detail: `N grows as C^${a.optimal.exponentN.toFixed(2)} under this fit, so parameters and tokens scale at nearly equal rates — the Chinchilla correction to Kaplan. Optimal tokens-per-parameter drifts slowly with budget: ${a.frontier.map((f) => `${f.ratio.toFixed(0)}`).join(' → ')} from 1e19 to 1e25 FLOPs. Twenty is a local rule, not a constant of nature.` },
          { label: 'Your allocation', value: `${fmt(a.chosen.N)} · ${fmt(a.chosen.D)} · +${a.chosenPenalty.toFixed(4)} loss`, detail: 'Near the valley the penalty is tiny — the curve is flat, which is why rough rules work. Far from it, the same FLOPs buy measurably worse loss. Allocation errors are cheap near the optimum and expensive at the extremes.' },
          { label: 'Kaplan allocation', value: `${fmt(a.kaplan.N)} · ${a.kaplan.ratio.toFixed(2)} tok/param · +${a.kaplanPenalty.toFixed(3)}`, detail: 'Kaplan et al. (2020) had N scaling as C^0.73 and tokens as C^0.27, anchored here to agree at 1e19 FLOPs. Extrapolated to this budget it builds a giant model starved of data — the Gopher mistake. Exponent disagreements compound over decades of compute.' },
          { label: 'Chinchilla vs Gopher', value: `L ${a.chinchilla.loss.toFixed(3)} vs ${a.gopher.loss.toFixed(3)}`, detail: '70B parameters on 1.4T tokens against 280B on 300B, at nearly equal compute. The smaller, longer-trained model wins under both coefficient sets. That single comparison retired the Kaplan allocation in practice.' },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Printed vs refit coefficients', value: `optimum ${a.optimal.ratio.toFixed(0)} vs ${a.other.ratio.toFixed(0)} tok/param`, detail: 'Hoffmann printed α=0.339, β=0.285; taken literally they imply an optimum near 58 tokens per parameter at this budget, contradicting the paper own isoFLOP analysis near 20. Besiroglu et al. refit the reconstructed runs (β=0.366) and recovered ~18. Never copy coefficients without checking what allocation they imply.' },
          { label: 'Fitting is extrapolation', value: `narrow fit error ${a.fitNarrow.meanExtrapolationError.toFixed(3)} vs wide ${a.fitWide.meanExtrapolationError.toFixed(3)}`, detail: 'Synthetic runs generated from known coefficients, all five parameters refit. Twelve runs over one decade of compute extrapolate 100x with mean loss error shown; thirty-six runs over four decades cut it by more than tenfold. Scaling laws are only as trustworthy as the range they were fit on.' },
          { label: 'Inference-aware optimum', value: `${fmt(a.inferenceAware.N)} params · ${a.inferenceAware.ratio.toFixed(0)} tok/param`, detail: `Pricing ${fmt(a.served)} served tokens (2N FLOPs each) into the same total budget shifts the optimum to a smaller model trained longer — the Llama recipe. Chinchilla-optimal is optimal only if inference is free. Repeated data caps the trick: 16 epochs are worth about ${a.repetition[4].multiplier.toFixed(1)}x fresh tokens, not 16x.` },
        ]} />
        <Formula lines={[
          'L(N, D) = E + A/N^α + B/D^β,  C ≈ 6ND  (E = irreducible loss of the data distribution)',
          'Optimum: α·A/N^α = β·B/D^β,  N* = G·(C/6)^(β/(α+β)),  G = (αA/(βB))^(1/(α+β))',
          'Hoffmann printed: E=1.693, A=406.4, B=410.7, α=0.339, β=0.285 · Besiroglu refit: E=1.817, A=482.0, B=2085.4, α=0.348, β=0.366',
          'Total cost with serving: 6ND + 2N·T for T served tokens',
        ]} />
        <Note tone="accent" label="Check" title="A team copies Hoffmann printed coefficients into a planner and gets 58 tokens per parameter. Is Chinchilla wrong?">
          <p>{showAnswer
            ? 'No — the printed parametric fit is the outlier. Hoffmann isoFLOP and envelope analyses both gave roughly 20 tokens per parameter, and the Besiroglu refit of the same runs recovers about 18. The lesson is to sanity-check any copied coefficients against a known-good allocation before planning a run on them.'
            : 'Switch the coefficient set above and watch where the valley moves.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../llm-training-objectives">LLM training objectives</a>,{' '}
          <a href="../frontier-llm-architecture-overview">frontier architectures</a> and{' '}
          <a href="../efficient-llm-serving">efficient LLM serving</a>.
        </p>
      </Plate>
    </div>
  );
}
