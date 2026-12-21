import React, { useMemo, useState } from 'react';
import { GitBranch, RotateCcw, SlidersHorizontal } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { TRANSFORMER_ARCHITECTURE_FAMILIES } from './architectureFamilyConstants.js';
import {
  allocationSweep,
  compareFamilies,
  FAMILY_DEFAULTS,
  TASK_SCENARIOS,
} from './architectureFamilyModel.js';

const fmt = (x, digits = 1) => x.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
const millions = (x) => `${fmt(x / 1e6)}M`;
const gmacs = (x) => `${fmt(x / 1e9)}G`;
const megabytes = (x) => (x === 0 ? '—' : `${fmt(x / 1e6)} MB`);

function Slider({ label, value, min, max, step = 1, display, onChange }) {
  return (
    <label className="block text-sm font-bold text-slate-700">
      {label}: <span className="font-mono text-orange-700">{display ?? value}</span>
      <input
        type="range"
        className="mt-1 w-full accent-orange-600"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function MaskGrid({ rows, cols, enabled, caption }) {
  return (
    <div>
      <div className="grid w-fit gap-1" style={{ gridTemplateColumns: `repeat(${cols}, 1.25rem)` }}>
        {Array.from({ length: rows * cols }, (_, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          return (
            <div
              key={i}
              className="h-5 w-5 rounded-sm border border-white"
              style={{ background: enabled(r, c) ? '#ea580c' : '#e2e8f0' }}
              title={`query ${r + 1}, key ${c + 1}`}
            />
          );
        })}
      </div>
      <p className="mt-2 max-w-[16rem] text-xs leading-5 text-slate-600">{caption}</p>
    </div>
  );
}

export default function TransformerArchitectureFamiliesAnimation() {
  const [family, setFamily] = useState('decoder');
  const [totalLayers, setTotalLayers] = useState(FAMILY_DEFAULTS.totalLayers);
  const [encoderShare, setEncoderShare] = useState(FAMILY_DEFAULTS.encoderShare);
  const [dModel, setDModel] = useState(FAMILY_DEFAULTS.dModel);
  const [sourceLength, setSourceLength] = useState(FAMILY_DEFAULTS.sourceLength);
  const [targetLength, setTargetLength] = useState(FAMILY_DEFAULTS.targetLength);
  const [maskRate, setMaskRate] = useState(FAMILY_DEFAULTS.maskRate);
  const [taskId, setTaskId] = useState('seq2seq');
  const [showAnswer, setShowAnswer] = useState(false);

  const config = TRANSFORMER_ARCHITECTURE_FAMILIES[family];
  const input = { totalLayers, encoderShare, dModel, sourceLength, targetLength, maskRate };
  const result = useMemo(() => compareFamilies(input), [totalLayers, encoderShare, dModel, sourceLength, targetLength, maskRate]);
  const sweep = useMemo(() => allocationSweep(input), [totalLayers, dModel, sourceLength, targetLength]);
  const task = TASK_SCENARIOS.find((t) => t.id === taskId);
  const { pairs } = result;

  const rows = [
    { key: 'encoder', name: 'Encoder-only (BERT)', data: result.encoder, note: 'one parallel pass, no generation' },
    { key: 'decoder', name: 'Decoder-only (GPT)', data: result.decoder, note: `prefill ${gmacs(result.decoder.prefillMacs)} + ${targetLength} serial decode steps` },
    {
      key: 'encoderDecoder',
      name: `Encoder-decoder (T5) ${result.encoderLayers}+${result.decoderLayers}`,
      data: result.encoderDecoder,
      note: `encode ${gmacs(result.encoderDecoder.encodeMacs)} once + ${targetLength} decode steps`,
    },
  ];

  const reset = () => {
    setFamily('decoder');
    setTotalLayers(FAMILY_DEFAULTS.totalLayers);
    setEncoderShare(FAMILY_DEFAULTS.encoderShare);
    setDModel(FAMILY_DEFAULTS.dModel);
    setSourceLength(FAMILY_DEFAULTS.sourceLength);
    setTargetLength(FAMILY_DEFAULTS.targetLength);
    setMaskRate(FAMILY_DEFAULTS.maskRate);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-orange-700">Transformer families</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">Encoder-Only vs Decoder-Only vs Encoder-Decoder</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              The families differ in attention visibility, output contract and training signal — and those choices
              have exact accounting consequences. Below, all three are costed at the same total layer budget with
              stated formulas, so the trade-offs are numbers, not slogans.
            </p>
          </div>
          <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
            <RotateCcw size={16} /> Reset
          </button>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {Object.entries(TRANSFORMER_ARCHITECTURE_FAMILIES).map(([id, option]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFamily(id)}
              className={`rounded-lg border px-3 py-3 text-sm font-black transition ${family === id ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
            >
              {option.label} · {option.example}
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 text-sm leading-6 text-slate-700 md:grid-cols-2">
          <p><strong>Attention rule:</strong> {config.attention}. {config.visible}</p>
          <p><strong>Common objective:</strong> {config.objective}. <strong>Output:</strong> {config.output}</p>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <SlidersHorizontal size={16} /> Accounting calculator: same layer budget, three families
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Slider label="Total layers L" value={totalLayers} min={4} max={48} step={2} onChange={setTotalLayers} />
          <Slider label="Encoder share (enc-dec split)" value={encoderShare} min={0.1} max={0.9} step={0.05} display={`${result.encoderLayers} enc / ${result.decoderLayers} dec`} onChange={setEncoderShare} />
          <Slider label="Model width d" value={dModel} min={256} max={4096} step={256} onChange={setDModel} />
          <Slider label="Source / prompt tokens n" value={sourceLength} min={32} max={4096} step={32} onChange={setSourceLength} />
          <Slider label="Target / generated tokens m" value={targetLength} min={8} max={1024} step={8} onChange={setTargetLength} />
          <Slider label="MLM mask rate" value={maskRate} min={0.05} max={0.5} step={0.05} display={`${Math.round(maskRate * 100)}%`} onChange={setMaskRate} />
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Conventions: MLP width 4d; a plain layer is 12d² parameters (4d² attention + 8d² MLP), an
          encoder-decoder decoder layer 16d² (cross-attention adds 4d²); one shared {millions(result.embedding)}-parameter
          embedding (vocab 32k, tied head); biases/norms ignored; attention mixing costs 2d MACs per attended pair
          per layer; KV cache is MHA at 2 bytes/element. MACs count multiply-accumulates, so FLOPs ≈ 2× MACs.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="p-2">Family</th><th className="p-2">Params</th><th className="p-2">Train MACs / seq</th>
                <th className="p-2">Targets / seq</th><th className="p-2">Inference MACs</th><th className="p-2">MACs / decode step</th>
                <th className="p-2">KV cache</th><th className="p-2">Serial steps</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className={`border-b border-slate-100 ${family === row.key ? 'bg-orange-50' : ''}`}>
                  <td className="p-2 font-bold text-slate-900">{row.name}<span className="block text-xs font-normal text-slate-500">{row.note}</span></td>
                  <td className="p-2 font-mono">{millions(row.data.params)}</td>
                  <td className="p-2 font-mono">{gmacs(row.data.trainingMacs)}</td>
                  <td className="p-2 font-mono">{row.data.trainingTargets.toLocaleString()}</td>
                  <td className="p-2 font-mono">{gmacs(row.data.inferenceMacs)}</td>
                  <td className="p-2 font-mono">{row.data.decodeStepMacs ? millions(row.data.decodeStepMacs) : '—'}</td>
                  <td className="p-2 font-mono">{megabytes(row.data.kvBytes)}</td>
                  <td className="p-2 font-mono">{row.data.sequentialSteps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">
          <li>
            Encoder-decoder has <strong>more</strong> parameters ({millions(result.encoderDecoder.params)} vs {millions(result.decoder.params)})
            because its decoder layers carry cross-attention — yet each decode step is cheaper
            ({millions(result.encoderDecoder.decodeStepMacs)} vs {millions(result.decoder.decodeStepMacs)} MACs) because only
            {' '}{result.decoderLayers} of {totalLayers} layers run per generated token, and its KV cache is
            {' '}{megabytes(result.encoderDecoder.kvBytes)} vs {megabytes(result.decoder.kvBytes)}.
          </li>
          <li>
            Training signal density differs by design: MLM scores {result.encoder.trainingTargets} masked positions,
            causal LM scores {result.decoder.trainingTargets.toLocaleString()} next-token positions, seq2seq scores all
            {' '}{result.encoderDecoder.trainingTargets} target tokens. That is a large part of why decoder pretraining is so sample-efficient per sequence.
          </li>
          <li>
            Try a long source and short target (n=4096, m=32): encoding once and cross-attending beats re-running
            every layer over the prompt-plus-generation. Then reverse it — decode dominates both families.
          </li>
        </ul>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <GitBranch size={16} /> Attention shapes: square, triangle, rectangle
        </h3>
        <div className="mt-4 flex flex-wrap gap-8">
          <MaskGrid rows={6} cols={6} enabled={() => true} caption={`Encoder self-attention: n×n square, ${pairs.encoderFull.toLocaleString()} pairs. Every token sees every token.`} />
          <MaskGrid rows={6} cols={6} enabled={(r, c) => c <= r} caption={`Decoder causal self-attention: triangle, ${pairs.decoderCausal.toLocaleString()} pairs over prompt+target.`} />
          <MaskGrid rows={4} cols={8} enabled={() => true} caption={`Cross-attention: m×n rectangle, ${pairs.encDecCross.toLocaleString()} pairs. Target queries read all source keys; no causality needed on the source side.`} />
          <MaskGrid rows={6} cols={6} enabled={(r, c) => r < 3 || c <= r} caption={`Prefix-LM hybrid: bidirectional prompt block, causal generation. Costs ${(pairs.prefixLm - pairs.decoderCausal).toLocaleString()} extra pairs (n(n−1)/2) over fully causal at these lengths.`} />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The mask is the family. Prefix-LM (bidirectional prompt, causal continuation) and fill-in-the-middle
          training show the boundary is a mask-and-objective choice: a "decoder" can read its prompt bidirectionally
          if you let it, and an "encoder" with a causal mask and an LM head is a decoder.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Layer allocation: where should the budget go?</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Splitting the same {totalLayers} layers differently trades total parameters and encode cost against
          per-token decode cost and cache size. There is no free direction: more encoder layers make reading
          better and decoding cheaper, but leave fewer layers to model the target.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="p-2">Split enc/dec</th><th className="p-2">Params</th><th className="p-2">Encode MACs</th>
                <th className="p-2">MACs / decode step</th><th className="p-2">KV cache</th>
              </tr>
            </thead>
            <tbody>
              {sweep.filter((_, i) => i % Math.max(1, Math.floor(sweep.length / 6)) === 0 || i === sweep.length - 1).map((row) => (
                <tr key={row.encoderLayers} className={`border-b border-slate-100 ${row.encoderLayers === result.encoderLayers ? 'bg-orange-50 font-bold' : ''}`}>
                  <td className="p-2 font-mono">{row.encoderLayers}/{row.decoderLayers}</td>
                  <td className="p-2 font-mono">{millions(row.params)}</td>
                  <td className="p-2 font-mono">{gmacs(row.encodeMacs)}</td>
                  <td className="p-2 font-mono">{millions(row.decodeStepMacs)}</td>
                  <td className="p-2 font-mono">{megabytes(row.kvBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Task fit is not inherent capability</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {TASK_SCENARIOS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTaskId(option.id)}
              className={`rounded-lg border px-3 py-2 text-sm font-bold ${taskId === option.id ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700"><strong>Natural fit:</strong> {task.fit}. {task.why}</p>
        <p className="mt-2 text-sm leading-6 text-slate-700"><strong>Caveat:</strong> {task.caveat}</p>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Problem solved</h3>
          <p className="mt-3 text-sm leading-6 text-slate-800">
            Matching the stack to how a task consumes and produces text: read a fixed input, continue a prefix,
            or generate conditioned on a separate source — each with different visibility, targets and serving cost.
          </p>
        </div>
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-orange-700">Mistake to avoid</h3>
          <p className="mt-3 text-sm leading-6 text-orange-950">
            "Encoder-decoder is always best for translation, and decoders can't really understand." Both halves are
            wrong: decoders read prompts with the same stack, and at scale a decoder trained on more data often
            beats a better-accounted encoder-decoder. Family choice is an efficiency and inductive-bias trade.
          </p>
          <button type="button" onClick={() => setShowAnswer(!showAnswer)} className="mt-3 rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm font-bold text-orange-800">
            {showAnswer ? 'Hide check answer' : 'Check: which family is cheapest per generated token here?'}
          </button>
          {showAnswer && (
            <p className="mt-2 text-sm leading-6 text-orange-950">
              Encoder-decoder: {millions(result.encoderDecoder.decodeStepMacs)} MACs/step vs decoder-only
              {' '}{millions(result.decoder.decodeStepMacs)}, because only its {result.decoderLayers} decoder layers run
              per token — despite having more total parameters. Move the split slider and watch it change.
            </p>
          )}
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Understanding check</h3>
          <p className="mt-3 text-sm leading-6 text-slate-800">
            For a new task, name the available context, the output contract, the attention visibility and the
            training targets first — then pick the family whose accounting matches.
          </p>
        </div>
      </section>

      <p className="text-sm text-slate-600">
        Cluster:{' '}
        <a className="font-bold underline" href="/animation/bert">BERT</a> ·{' '}
        <a className="font-bold underline" href="/animation/gpt2-comprehensive">GPT-2</a> ·{' '}
        <a className="font-bold underline" href="/animation/t5-encoder">T5</a> ·{' '}
        <a className="font-bold underline" href="/animation/attention-masks">Attention masks</a> ·{' '}
        <a className="font-bold underline" href="/animation/llm-training-objectives">Training objectives</a> ·{' '}
        <a className="font-bold underline" href="/animation/kv-cache">KV cache</a> ·{' '}
        <a className="font-bold underline" href="/animation/diffusion-language-models">Diffusion language models</a>
      </p>

      <AssessmentPanel lessonId="transformer-architecture-families" title="Transformer Architecture Families check" />
    </div>
  );
}
