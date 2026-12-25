import React, { useMemo, useState } from 'react';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import { planTransformer } from './transformerModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const fmt = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(2)}B`
  : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M`
    : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : `${Math.round(x)}`);
const NORM_LABEL = { pre: 'Pre-norm (modern)', post: 'Post-norm (2017 original)', none: 'No residual' };

export default function TransformerAnimation() {
  const [depth, setDepth] = useState(24);
  const [norm, setNorm] = useState('pre');
  const [branchScale, setBranchScale] = useState(1);
  const [seqLen, setSeqLen] = useState(128);
  const plan = useMemo(
    () => planTransformer({ depth, norm, branchScale, seqLen }),
    [depth, norm, branchScale, seqLen],
  );
  const sel = plan.selected;
  const maxRms = Math.max(...sel.streamRms);
  const stride = Math.ceil(sel.streamRms.length / 13);

  return (
    <div className="space-y-6">
      <Plate
        label="Residual stream"
        title="Blocks write into a stream; they do not replace it"
        note="A transformer block is two sublayers — attention, which moves information between tokens, and an MLP, which transforms each token alone — each wrapped in a residual addition into a shared stream of fixed width. The plate above runs a real trained miniature and draws that stream after each block. Below, an untrained seeded stack (width 24, exact backpropagation, finite-difference tested) measures what the wiring does to signal and gradients as depth grows. It teaches propagation, not language: the weights are random. The old version of this page was seven static panels with shape ledgers; the numbers below are computed."
      >
        <Formula lines={[
          'pre-norm:   x ← x + Attn(LN x);   x ← x + MLP(LN x)',
          'post-norm:  x ← LN(x + Attn x);   x ← LN(x + MLP x)   (2017 original)',
          'encoder layer matrices: attention 4d², MLP 8d²  (d_ff = 4d)',
        ]} />
        <ControlBench label="Seeded untrained stack">
          <Slider label="Depth (layers)" value={depth} min={1} max={48} step={1} onChange={setDepth} />
          <Slider label="Branch scale" value={branchScale} min={0.1} max={1.5} step={0.05} onChange={setBranchScale} format={(v) => v.toFixed(2)} help="multiplies each sublayer output before the residual add" />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Normalisation</span></span>
            <select value={norm} onChange={(e) => setNorm(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {Object.entries(NORM_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <span className="nb-slider-help">same weights, same input, three wirings</span>
          </label>
        </ControlBench>
        {sel.streamRms.map((value, layer) => ({ value, layer }))
          .filter(({ layer }) => layer % stride === 0 || layer === depth)
          .map(({ value, layer }) => (
            <BarTrack
              key={layer}
              label={`Stream RMS after layer ${layer}`}
              value={value.toFixed(2)}
              width={(value / maxRms) * 100}
              tone={layer === depth ? 'warn' : 'accent'}
            />
          ))}
        <Readouts items={plan.variants.map((v) => ({
          label: NORM_LABEL[v.norm],
          value: `RMS ×${v.growth.toFixed(2)}, cos ${v.cosineToInput.toFixed(2)}`,
          detail: `first/last layer gradient ${v.gradRatio.toFixed(2)}×, input gradient RMS ${v.inputGradRms.toExponential(1)}`,
        }))} />
        <Note label="Reading the three wirings">
          Post-norm pins the stream RMS to 1 after every sublayer, so nothing
          grows — but each addition is renormalised, the input direction is
          washed out fastest, and the first layer's gradient is the smallest
          of the three. Pre-norm lets the stream accumulate: RMS grows with
          depth, later updates become relatively smaller, and a clean
          identity path carries gradient to the first layer. Removing the
          residual entirely leaves each layer's output as the next layer's
          whole input, and the input gradient collapses. That ordering is
          why modern stacks are pre-norm with a final norm before the head.
        </Note>
      </Plate>

      <Plate
        label="Depth"
        title="Depth is bought with smaller writes"
        note="With unit branch scale, pre-norm stream growth and input forgetting both rise with depth. Scaling each branch by 1/√(2·depth) — the GPT-2 residual initialisation idea — keeps total variance roughly constant: at the selected depth it holds growth near 1 and keeps the output much closer to the input direction. The sweep uses the selected wiring at unit scale."
      >
        {plan.depthSweep.map((row) => (
          <BarTrack
            key={row.depth}
            label={`${row.depth} layers — stream growth ×${row.growth.toFixed(2)}, cosine to input ${row.cosineToInput.toFixed(2)}`}
            value={`×${row.growth.toFixed(1)}`}
            width={Math.min(100, row.growth * 14)}
            tone={row.depth === depth ? 'warn' : 'accent'}
          />
        ))}
        <Readouts items={[
          {
            label: `Pre-norm, branch 1/√(2·${depth})`,
            value: `growth ×${plan.scaled.growth.toFixed(2)}, cos ${plan.scaled.cosineToInput.toFixed(2)}`,
            detail: `first/last gradient ${plan.scaled.gradRatio.toFixed(2)}×`,
          },
          {
            label: 'Mean update / stream',
            value: pct(sel.meanUpdateRatio),
            detail: `last sublayer ${pct(sel.lastUpdateRatio)} — writes shrink relative to the stream`,
          },
        ]} />
      </Plate>

      <Plate
        label="Original model accounting"
        title="The MLP holds most of the weights"
        note="Exact counts for the 2017 encoder–decoder model under a stated convention: shared source/target/output embedding at the paper's ~37k BPE vocabulary, all biases and LayerNorm gains counted, sinusoidal positions free. The paper reports rounded 65M/213M; the ledger lands within a few percent, and the gap is convention (exact vocabulary, bias choices), not arithmetic. Attention is the famous part, but at d_ff = 4d the MLP matrices are twice the attention matrices in an encoder layer."
      >
        {[plan.base, plan.big].map((model) => (
          <BarTrack
            key={model.dModel}
            label={`${model.dModel === 512 ? 'Base' : 'Big'} d=${model.dModel}, h=${model.heads}, d_ff=${model.dFF} — embedding ${fmt(model.embedding)}, encoder ${fmt(model.encoderTotal)}, decoder ${fmt(model.decoderTotal)}`}
            value={fmt(model.total)}
            width={(model.total / plan.big.total) * 100}
            tone={model.dModel === 512 ? 'warn' : 'accent'}
          />
        ))}
        <Readouts items={[
          { label: 'Base ledger vs reported', value: `${fmt(plan.base.total)} vs 65M`, detail: `${pct(plan.base.gapShare)} under the stated convention` },
          { label: 'Big ledger vs reported', value: `${fmt(plan.big.total)} vs 213M`, detail: `${pct(plan.big.gapShare)} under the stated convention` },
          { label: 'MLP share, encoder layer', value: pct(plan.base.mlpShareEncoder, 0), detail: 'of attention + MLP matrices (8d² of 12d²)' },
          { label: 'MLP share, decoder layer', value: pct(plan.base.mlpShareDecoder, 0), detail: 'cross-attention adds a second 4d² attention block' },
        ]} />
      </Plate>

      <Plate
        label="Compute"
        title="Attention core is cheap until the sequence is long"
        note="Per encoder layer at d=512, the projections and MLP cost 12·T·d² MACs while the attention core (scores and mixing) costs 2·T²·d. They cross at T = 6d. At the original training length the core is a small share; at 4096 tokens it dominates. This is the quadratic term flash-attention and sparse methods attack — and why they matter only at long context."
      >
        <ControlBench label="Sequence length">
          <Slider label="Tokens" value={seqLen} min={32} max={8192} step={32} onChange={setSeqLen} />
        </ControlBench>
        <Readouts items={[
          { label: 'Encoder linear MACs / layer', value: fmt(plan.macs.encoderLinear), detail: 'QKV + output + MLP projections' },
          { label: 'Encoder core MACs / layer', value: fmt(plan.macs.encoderCore), detail: `${pct(plan.macs.encoderCoreShare)} of the layer` },
          { label: 'Crossover length', value: `${plan.macs.crossoverLen.toLocaleString()} tokens`, detail: 'core = linear at T = 6d for d=512' },
          { label: 'Core share at 4096', value: pct(plan.macsLong.encoderCoreShare), detail: 'same layer, longer sequence' },
        ]} />
      </Plate>

      <Plate
        label="Cross-attention"
        title="Decoder asks, encoder answers"
        note="In the encoder–decoder original, each decoder layer has a second attention block: queries from the target stream, keys and values from the finished encoder output. The toy below checks the wiring exactly. Without position signal in the source states, cross-attention is invariant to source order — position must already be baked into the encoder states. Causal self-attention separately guarantees a future target token cannot change earlier outputs."
      >
        <Readouts items={[
          { label: 'Cross pairs (toy)', value: `${plan.cross.pairs}`, detail: 'target queries × source keys, a rectangle not a square' },
          { label: 'Source permuted', value: plan.cross.permutationDiff.toExponential(1), detail: 'max output change — order lives in the states, not the wiring' },
          { label: 'One source state changed', value: plan.cross.sourceChangeDiff.toFixed(2), detail: 'max output change — content is read' },
          { label: 'Future target changed', value: plan.cross.futureTargetEarlyDiff.toExponential(1), detail: 'earlier causal outputs unchanged, exactly' },
        ]} />
        <NoteRow>
          <Note label="Who keeps cross-attention">
            Encoder–decoder models (T5, BART, Whisper-style) keep it.
            Decoder-only models fold source and target into one causal
            sequence and pay the triangle instead. Encoder-only models have
            no decoder to ask.
          </Note>
          <Note label="Training vs generation">
            Training scores every target position in parallel under the
            causal mask. Generation is still serial: one token, append,
            repeat — the parallelism is inside each step, not across steps.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;Attention is most of the model.&rdquo; By parameters it is
          one third of an encoder layer; the MLP is two thirds. By compute at
          the original sequence length the attention core is{' '}
          {pct(plan.macs.encoderCoreShare)} of an encoder layer at{' '}
          {seqLen} tokens. Attention is the routing mechanism that made the
          architecture work — the weights and most short-context arithmetic
          live in the per-token MLP.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/self-attention">Self-attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/positional-encoding">Positional encoding</a> ·{' '}
          <a className="font-bold underline" href="/animation/transformer-architecture-families">Architecture families</a> ·{' '}
          <a className="font-bold underline" href="/animation/gpt2-comprehensive">GPT-2</a> ·{' '}
          <a className="font-bold underline" href="/animation/flash-attention">Flash attention</a>
        </p>
      </Plate>
    </div>
  );
}
