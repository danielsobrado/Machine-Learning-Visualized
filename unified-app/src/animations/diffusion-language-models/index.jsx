import React, { useMemo, useState } from 'react';
import { Blocks, Eye, Repeat2, Shuffle, Timer } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { DIFFUSION_DEFAULTS, DIFFUSION_SAMPLE_TOKENS } from './diffusionConfig';
import {
  buildDiffusionLab,
  conditionalMarginals,
  maskRateAt,
  objectiveWeight,
  positionForwards,
  promptConditionalEntropy,
  simulateDecoding,
} from './diffusionModel';

function Metric({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

export default function DiffusionLanguageModelsAnimation() {
  const [sequenceLength, setSequenceLength] = useState(DIFFUSION_DEFAULTS.sequenceLength);
  const [diffusionSteps, setDiffusionSteps] = useState(DIFFUSION_DEFAULTS.diffusionSteps);
  const [blockSize, setBlockSize] = useState(DIFFUSION_DEFAULTS.blockSize);
  const [blockSteps, setBlockSteps] = useState(DIFFUSION_DEFAULTS.blockSteps);
  const [corruptionProbability, setCorruptionProbability] = useState(DIFFUSION_DEFAULTS.corruptionProbability);
  const [seed, setSeed] = useState(DIFFUSION_DEFAULTS.seed);
  const [toyLength, setToyLength] = useState(10);
  const [coupling, setCoupling] = useState(1);
  const [commitPerStep, setCommitPerStep] = useState(2);
  const [threshold, setThreshold] = useState(0.85);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(
    () => buildDiffusionLab({ sequenceLength, diffusionSteps, blockSize, blockSteps, corruptionProbability, seed, sampleTokens: DIFFUSION_SAMPLE_TOKENS }),
    [sequenceLength, diffusionSteps, blockSize, blockSteps, corruptionProbability, seed],
  );
  const sim = useMemo(() => {
    const base = { length: toyLength, coupling, trials: 3000, seed: 7 };
    return {
      entropyBound: -promptConditionalEntropy(toyLength, coupling),
      rows: [
        { name: 'Autoregressive (1/step, left to right)', result: simulateDecoding({ ...base, policy: 'ar' }) },
        { name: `Parallel, commit ${commitPerStep}/step`, result: simulateDecoding({ ...base, policy: 'fixed', commitPerStep }) },
        { name: 'Parallel, commit all at once', result: simulateDecoding({ ...base, policy: 'fixed', commitPerStep: toyLength }) },
        { name: `Confidence threshold τ=${threshold.toFixed(2)}`, result: simulateDecoding({ ...base, policy: 'confidence', threshold }) },
        { name: `Remasking τ=${threshold.toFixed(2)}`, result: simulateDecoding({ ...base, policy: 'remask', threshold }) },
      ],
    };
  }, [toyLength, coupling, commitPerStep, threshold]);
  const infill = useMemo(() => ({
    leftOnly: conditionalMarginals(5, coupling, [1, null, null, null, null])[2],
    bothEnds: conditionalMarginals(5, coupling, [1, null, null, null, 1])[2],
    conflicting: conditionalMarginals(5, coupling, [1, null, null, null, -1])[2],
  }), [coupling]);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Generative language models</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Masked diffusion: parallel tokens are not independent tokens</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Autoregressive decoding commits one token per model call, each conditioned on everything before it.
          Masked (absorbing-state) diffusion starts from [MASK]s and commits many positions per denoising pass —
          but those positions are sampled from per-position marginals, as if independent given the revealed context.
          The toy below has an exact joint distribution, so that factorisation error is measured, not asserted.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Simulation lab: exact correlated-token chain</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Tokens are ±1 with p(x) ∝ exp(J·Σ x<sub>i</sub>x<sub>i+1</sub>): neighbours prefer to agree, more strongly as J grows.
          Position 0 is a given prompt token. The “model” is perfect — it predicts the exact conditional marginal of every
          masked position (forward–backward). Policies differ only in how many positions they commit per step.
          3,000 seeded sequences each; mean log p(x) is scored under the true joint. An exact sampler scores
          {' '}{sim.entropyBound.toFixed(2)} (minus the conditional entropy).
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Sequence length: {toyLength}<input type="range" min="6" max="12" step="1" value={toyLength} onChange={(e) => setToyLength(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Correlation J: {coupling.toFixed(2)}<input type="range" min="0" max="2" step="0.25" value={coupling} onChange={(e) => setCoupling(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Commit / step: {commitPerStep}<input type="range" min="1" max="10" step="1" value={commitPerStep} onChange={(e) => setCommitPerStep(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Confidence τ: {threshold.toFixed(2)}<input type="range" min="0.55" max="0.98" step="0.01" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} /></label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-slate-500">
                <th className="p-2">Policy</th><th className="p-2">Steps</th><th className="p-2">Mean log p(x)</th>
                <th className="p-2">Domain walls</th><th className="p-2">Fully coherent</th>
              </tr>
            </thead>
            <tbody>
              {sim.rows.map((row) => (
                <tr key={row.name} className="border-t border-slate-100">
                  <td className="p-2 font-bold text-slate-800">{row.name}</td>
                  <td className="p-2 font-mono">{row.result.meanSteps.toFixed(1)}</td>
                  <td className="p-2 font-mono text-orange-700">{row.result.meanLogProbability.toFixed(2)}</td>
                  <td className="p-2 font-mono">{row.result.meanWalls.toFixed(2)}</td>
                  <td className="p-2 font-mono">{(row.result.coherentRate * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          At J=0 the tokens really are independent and committing everything at once costs nothing. As J grows, parallel
          commits create domain walls the marginals never voted for: each position is individually plausible, jointly incoherent.
          Confidence thresholding spends steps only where the model is unsure. Remasking can beat even the exact sampler on
          mean log p(x) — by collapsing onto the mode and destroying diversity, which the coherence column exposes.
        </p>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Eye size={16} /> Infilling: context from both sides</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Middle of five positions, P(+1), at the current J={coupling.toFixed(2)}:
          </p>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            <li>Left end +1 only (what AR sees): <strong className="font-mono text-orange-700">{infill.leftOnly.toFixed(3)}</strong></li>
            <li>Both ends +1: <strong className="font-mono text-orange-700">{infill.bothEnds.toFixed(3)}</strong></li>
            <li>Ends disagree (+1, −1): <strong className="font-mono text-orange-700">{infill.conflicting.toFixed(3)}</strong></li>
          </ul>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Bidirectional context is the structural advantage: infilling and editing condition on the future as well as the past,
            and any-order generation lets easy positions commit first and constrain the hard ones.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Repeat2 size={16} /> Forward process and training objective</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Training masks each token independently with probability t (absorbing state: once [MASK], always [MASK] going forward).
            Mask rate at t=0.25 / 0.5 / 0.75 — linear: {[0.25, 0.5, 0.75].map((t) => maskRateAt(t).toFixed(2)).join(' / ')};
            cosine: {[0.25, 0.5, 0.75].map((t) => maskRateAt(t, 'cosine').toFixed(2)).join(' / ')}.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            LLaDA/MDLM-style objectives weight the masked-token cross-entropy by 1/t
            (t=0.25 → ×{objectiveWeight(0.25).toFixed(0)}, t=0.5 → ×{objectiveWeight(0.5).toFixed(0)}),
            which turns the loss into a likelihood bound rather than a plain masked-LM loss: lightly masked examples
            carry few targets but each counts more.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Pass accounting at serving scale</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-5">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Sequence: {sequenceLength}<input type="range" min="32" max="512" step="32" value={sequenceLength} onChange={(e) => setSequenceLength(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Diffusion steps: {diffusionSteps}<input type="range" min="2" max="64" step="2" value={diffusionSteps} onChange={(e) => setDiffusionSteps(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Block size: {blockSize}<input type="range" min="16" max="128" step="16" value={blockSize} onChange={(e) => setBlockSize(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Steps / block: {blockSteps}<input type="range" min="2" max="32" step="2" value={blockSteps} onChange={(e) => setBlockSteps(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Training mask p: {corruptionProbability.toFixed(2)}<input type="range" min="0" max="1" step="0.05" value={corruptionProbability} onChange={(e) => setCorruptionProbability(Number(e.target.value))} /></label>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-5">
          <Metric label="AR passes" value={lab.arPasses} detail={`${positionForwards({ mode: 'autoregressive', sequenceLength, passes: lab.arPasses })} position-forwards with KV cache`} />
          <Metric label="Full diffusion" value={lab.fullPasses} detail={`${positionForwards({ mode: 'diffusion', sequenceLength, passes: lab.fullPasses })} position-forwards, whole sequence each pass`} />
          <Metric label="Block diffusion" value={lab.blockPasses} detail="blocks × denoise steps" />
          <Metric label="Positions / pass" value={lab.fullParallelism.toFixed(1)} detail="average finalized positions" />
          <Metric label="Pass reduction" value={`${lab.passReductionVsAr.toFixed(1)}×`} detail="not a wall-clock speedup claim" />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {lab.corruption.corrupted.map((token, index) => (
            <span key={index} className={`rounded border px-2 py-1 font-mono text-xs ${token === '[MASK]' ? 'border-orange-300 bg-orange-50 text-orange-800' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>{token}</span>
          ))}
          <button type="button" onClick={() => setSeed((value) => value + 1)} className="rounded border border-slate-300 px-3 py-1 text-xs font-bold">New seed</button>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          <Shuffle size={14} className="mr-1 inline" />
          Seeded corruption masked {lab.corruption.maskedIndices.length}/{DIFFUSION_SAMPLE_TOKENS.length} positions
          (expectation {lab.expectedMasked.toFixed(2)}). The denoising schedule reveals exactly {lab.totalRevealed} positions
          over {diffusionSteps} steps; confidence decides which.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
          <strong className="flex items-center gap-2 text-xs uppercase tracking-wide text-orange-700"><Timer size={15} /> Passes ≠ latency, steps ≠ compute</strong>
          A diffusion pass forwards every position; bidirectional attention means changing one token invalidates cached
          representations everywhere, so there is no exact KV-cache reuse as in causal AR. Fewer sequential passes can still
          mean more total compute — the position-forwards above make the trade explicit.
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
          <strong className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-600"><Blocks size={15} /> Block diffusion</strong>
          Semi-autoregressive blocks denoise in parallel inside a block and move left to right between blocks. Completed blocks
          become a cacheable prefix again, at the cost of the global any-order freedom: sequential calls are
          ceil(L / block) × steps-per-block.
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
          <strong className="text-xs uppercase tracking-wide text-slate-600">Check: fewer steps, same quality?</strong>
          <p className="mt-1">A vendor cuts denoising steps from 32 to 8 by committing 4× more tokens per step and reports unchanged per-token accuracy. Is quality unchanged?</p>
          <button type="button" onClick={() => setShowAnswer((v) => !v)} className="mt-2 rounded border border-slate-300 px-3 py-1 text-xs font-bold">{showAnswer ? 'Hide answer' : 'Reveal answer'}</button>
          {showAnswer && (
            <p className="mt-2">
              Not necessarily. Per-token marginals can stay perfect while joint coherence collapses — in the lab, committing
              all at once keeps every marginal exact yet mean log p(x) falls far below the entropy bound once tokens correlate.
              Judge joint samples, not per-token accuracy.
            </p>
          )}
        </div>
      </section>

      <p className="text-sm text-slate-700">
        Cluster: <a className="font-bold underline" href="/animation/diffusion-basics">Diffusion basics</a> ·{' '}
        <a className="font-bold underline" href="/animation/diffusion-sampling">Diffusion sampling</a> ·{' '}
        <a className="font-bold underline" href="/animation/bert">BERT</a> ·{' '}
        <a className="font-bold underline" href="/animation/llm-training-objectives">LLM training objectives</a>
      </p>

      <AssessmentPanel lessonId="diffusion-language-models" title="Diffusion language model check" />
    </div>
  );
}
