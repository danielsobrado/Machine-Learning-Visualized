import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  GPT2_CONFIGS, REPRODUCTION_RECIPE, TOKEN_EXAMPLES, attentionWeights, configById,
  countWeights, decodeCost, effectiveBatchTokens, geluNew, kvCacheInfo, lrAt,
  samplingDistribution, tyingSaving,
} from './gpt2Model';

const fmtInt = (value) => Math.round(value).toLocaleString('en-US');
const fmtMillions = (value) => `${(value / 1e6).toFixed(1)}M`;

// Schematic scores only: mask and softmax are exact, scores are chosen so
// the arithmetic is visible, not read from a checkpoint.
const SCHEMATIC_SCORES = [[1.2, 0, 0, 0], [0.4, 1.0, 0, 0], [0.1, 1.6, 0.3, 0], [0.2, 0.5, 1.4, 0.6]];
const SCHEMATIC_TOKENS = ['Hello', ' world', ',', ' again'];
// Illustrative next-token logits, labelled as such wherever they appear.
const ILLUSTRATIVE_LOGITS = [
  [' the', 3.1], [' a', 2.4], [' to', 1.8], [' of', 1.2],
  [' and', 0.7], [' banana', 0.1], ['<|endoftext|>', -0.4],
];

function ChoiceRow({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <span className="text-sm text-slate-600">{label}</span>
      {options.map((option) => (
        <button key={option.id} type="button" className="ds-btn"
          aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function Gpt2ComprehensiveAnimation() {
  const [sizeId, setSizeId] = useState('small');
  const [scoreScale, setScoreScale] = useState(1);
  const [geluX, setGeluX] = useState(1);
  const [temperature, setTemperature] = useState(0.8);
  const [topK, setTopK] = useState(0);
  const [topP, setTopP] = useState(0.9);
  const [context, setContext] = useState(1024);
  const [trainStep, setTrainStep] = useState(2000);
  const [microBatch, setMicroBatch] = useState(8);
  const [accumSteps, setAccumSteps] = useState(8);

  const config = configById(sizeId);
  const counts = countWeights(config);
  const tying = tyingSaving(config);
  const kv = kvCacheInfo(config, context, 2);
  const cost = decodeCost(config, Math.min(context, config.context));
  const rows = useMemo(
    () => attentionWeights(SCHEMATIC_SCORES.map((row) => row.map((score) => score * scoreScale))),
    [scoreScale],
  );
  const sampling = samplingDistribution(ILLUSTRATIVE_LOGITS.map(([, logit]) => logit), { temperature, topK, topP });

  return (
    <div className="space-y-6">
      <Plate
        label="The counting convention"
        title="124,439,808 parameters — if you count like the checkpoint"
        note="GPT-2 is a decoder-only transformer trained to predict the next token: byte-level BPE ids plus learned position vectors enter a stack of pre-LN causal blocks, a final layer norm follows the last block, and the tied token table scores the vocabulary. Every number on this page is computed from the released configurations under one stated convention: biases and norm gains/biases counted, the token table counted once because the output head reuses it, final norm included. The paper's table says 117M / 345M / 762M / 1,542M for the same four architectures under different accounting — neither set is wrong, but mixing them is. The plate above is a trained miniature stand-in, not GPT-2; this page's arithmetic is the real model's."
      >
        <Formula lines={[
          'block = dense(d→3d) + dense(d→d) + dense(d→4d) + dense(4d→d) + 4d   (dense a→b costs a·b + b)',
          'total = (50,257 + 1,024)·d + layers·block + 2d        head width is 64 at every size',
          'KV cache = 2 · layers · context · d · bytes           (keys and values, no head sharing)',
        ]} />
        <ControlBench label="Released size">
          <ChoiceRow label="Size" value={sizeId} onChange={setSizeId}
            options={GPT2_CONFIGS.map((entry) => ({ id: entry.id, label: entry.label }))} />
        </ControlBench>
        <Readouts items={[
          {
            label: `GPT-2 ${config.label} parameters`,
            value: fmtInt(counts.total),
            detail: `${config.layers} layers · ${config.heads} heads · width ${config.width} · paper table says ${config.paperMillions}M under its convention`,
          },
          {
            label: 'Per block / token table',
            value: `${fmtMillions(counts.perBlock)} / ${fmtMillions(counts.tokenEmbedding)}`,
            detail: `tying saves a second table: ${(tying.shareOfTotal * 100).toFixed(1)}% of this model's total`,
          },
          {
            label: 'FFN width / head width',
            value: `${fmtInt(config.width * 4)} / ${config.width / config.heads}`,
            detail: 'MLP expands to 4d; heads split d, they do not shrink the KV cache',
          },
          {
            label: 'KV cache at 1,024, fp16',
            value: `${kvCacheInfo(config, 1024, 2).mebibytes} MiB`,
            detail: `${fmtInt(kvCacheInfo(config, 1, 2).perTokenBytes)} bytes per token for one sequence`,
          },
        ]} />
        <Note label="What the checkpoint actually contains">
          A fused <code>c_attn</code> projection producing Q, K and V together, biases on
          every dense layer, pre-LN with epsilon 1e-5, a final norm after the last
          block, the tanh GELU approximation (<code>gelu_new</code>), dropout 0.1 in
          training (off at inference), and no separate output matrix — the head is
          the token table transposed. Reimplementations that drop the biases, move
          the norms or untie the head are different models with different counts,
          however close the text looks.
        </Note>
      </Plate>

      <Plate
        label="Tokens in"
        title="The leading space is part of the token"
        note="GPT-2's byte-level BPE vocabulary has 50,257 entries: 256 byte values, 50,000 merges, and one special end-of-text token. Ids below are verified against the released tokenizer — this page does not split your text with a regex and call it BPE; the merges themselves are the tokenizer-bpe lesson. Case is not folded and a leading space belongs to the token that follows it, so the same word at a sentence start and mid-sentence is a different id, a different embedding row, and a different distribution."
      >
        {TOKEN_EXAMPLES.map((example) => (
          <BarTrack key={example.text}
            label={`"${example.text}" → ${example.ids.length} token${example.ids.length === 1 ? '' : 's'}`}
            value={example.ids.join(', ')} width={example.ids.length * 33}
            tone={example.ids.length > 1 ? 'warning' : 'accent'} />
        ))}
        <NoteRow>
          <Note label="Embedding lookup, schematic">
            An id selects one row of the 50,257 × d token table; the learned
            position vector for that slot (1,024 rows, no sinusoids, no RoPE) is
            added, and the sum enters block 1. The row's values are learned
            weights — any numbers printed here would be invented, so none are.
            Position 1,025 has no vector: vanilla GPT-2 cannot simply be fed a
            longer prompt.
          </Note>
          <Note label="End of text">
            Generation stops when the model samples id 50,256,{' '}
            <code>&lt;|endoftext|&gt;</code> — or when the caller stops it. It is a
            vocabulary entry like any other, competing in the same softmax; a
            sampler that never lets it win never ends.
          </Note>
        </NoteRow>
        <p className="mt-3 text-sm text-slate-600">
          Merges and fertility:{' '}
          <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a>
          {' '}· positions compared:{' '}
          <a className="font-bold underline" href="/animation/positional-encoding">Positional encoding</a>
        </p>
      </Plate>

      <Plate
        label="Inside a block"
        title="Masked softmax rows sum to one — future columns are exactly zero"
        note="Each block is pre-LN, then causal multi-head attention with a residual add, then pre-LN and the position-wise MLP (d → 4d → d, gelu_new between) with a residual add. Attention scores are masked before the softmax, so a row is a probability distribution over the prefix only. The scores below are schematic — chosen so you can check the arithmetic — but the mask and softmax are exact. Scale the scores and watch rows sharpen while every row still sums to one and the future stays at zero; a heatmap whose rows do not sum to one is decoration, not attention."
      >
        <Formula lines={[
          'x ← x + Attn(LN(x))        x ← x + MLP(LN(x))        logits = LN_final(x) · W_tokenᵀ',
          'weights = softmax(scores / √64 + mask)   mask = −∞ above the diagonal',
        ]} />
        <ControlBench label="Schematic scores and GELU input">
          <Slider label="Score scale" value={scoreScale} min={0.25} max={4} step={0.25}
            format={(value) => `${value.toFixed(2)}×`} onChange={setScoreScale} />
          <Slider label="gelu_new(x), x =" value={geluX} min={-3} max={3} step={0.1}
            format={(value) => value.toFixed(1)} onChange={setGeluX} />
        </ControlBench>
        {rows.map((row, i) => (
          <BarTrack key={SCHEMATIC_TOKENS[i]}
            label={`"${SCHEMATIC_TOKENS[i]}" reads [${row.map((value) => value.toFixed(2)).join(', ')}]`}
            value={`Σ ${row.reduce((sum, value) => sum + value, 0).toFixed(2)}`}
            width={Math.max(...row) * 100} tone="accent" />
        ))}
        <Readouts items={[
          {
            label: `gelu_new(${geluX.toFixed(1)})`,
            value: geluNew(geluX).toFixed(4),
            detail: 'tanh approximation from the released config; gelu_new(1) = 0.8412, gelu_new(−1) = −0.1588',
          },
          {
            label: 'Strongest attention weight',
            value: Math.max(...rows.flat()).toFixed(3),
            detail: 'row 1 is [1, 0, 0, 0] at any scale: one allowed position takes all mass',
          },
        ]} />
        <p className="mt-3 text-sm text-slate-600">
          Deeper:{' '}
          <a className="font-bold underline" href="/animation/self-attention">Self-attention</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/layer-normalization">Layer normalization</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/bert">BERT, the encoder counterpart</a>
        </p>
      </Plate>

      <Plate
        label="Sampling and inference cost"
        title="Top-p keeps the crossing token, then renormalises"
        note="Decoding divides logits by temperature, softmaxes, optionally cuts to top-k, then keeps the smallest prefix whose cumulative probability reaches top-p — the token that crosses the threshold stays, so kept mass can exceed p — and renormalises the survivors to sum to one before drawing. Skipping the renormalisation, or cutting before the crossing token, quietly changes the distribution you think you sampled from. Temperature 0 is greedy. The logits below are illustrative; the filtering arithmetic is exact. With a KV cache each new token costs projections for one position plus reading the cached prefix — not a quadratic recomputation — and the cache is the memory bill for that saving."
      >
        <ControlBench label="Sampler and context">
          <Slider label="Temperature" value={temperature} min={0} max={2} step={0.05}
            format={(value) => (value === 0 ? '0 (greedy)' : value.toFixed(2))} onChange={setTemperature} />
          <Slider label="Top-k (0 = off)" value={topK} min={0} max={7} step={1}
            format={(value) => `${value}`} onChange={setTopK} />
          <Slider label="Top-p" value={topP} min={0.1} max={1} step={0.05}
            format={(value) => value.toFixed(2)} onChange={setTopP} />
          <Slider label="Context tokens" value={context} min={64} max={2048} step={64}
            format={(value) => `${value}`}
            help="Above 1,024 there is no learned position vector; the overflow is flagged, not priced as if it worked."
            onChange={setContext} />
        </ControlBench>
        {sampling.kept.map((entry) => (
          <BarTrack key={ILLUSTRATIVE_LOGITS[entry.index][0]}
            label={`"${ILLUSTRATIVE_LOGITS[entry.index][0]}"`}
            value={`${(entry.probability * 100).toFixed(1)}%`}
            width={entry.probability * 100} tone="accent" />
        ))}
        <Readouts items={[
          {
            label: 'Kept mass before renormalising',
            value: `${(sampling.keptMass * 100).toFixed(1)}%`,
            detail: `${sampling.kept.length} candidate${sampling.kept.length === 1 ? '' : 's'}; bars above sum to 100% after dividing by this`,
          },
          {
            label: `KV cache, ${config.label}, ${fmtInt(context)} tokens`,
            value: kv.overflow ? 'overflow' : `${kv.mebibytes.toFixed(1)} MiB`,
            detail: kv.overflow
              ? 'beyond the 1,024 learned positions — truncate, slide, or use another model'
              : 'fp16, one sequence; batch multiplies it',
          },
          {
            label: 'Decode cost per token, with cache',
            value: `${(cost.withCache / 1e9).toFixed(2)} GMAC`,
            detail: `projections ${(cost.projections / 1e9).toFixed(2)} + prefix read ${(cost.attentionRead / 1e9).toFixed(2)} GMAC, approx., biases/norms ignored`,
          },
          {
            label: 'Same step, no cache',
            value: `${(cost.withoutCache / 1e9).toFixed(1)} GMAC`,
            detail: 'recomputing the whole prefix multiplies the projection term by context length',
          },
        ]} />
        <p className="mt-3 text-sm text-slate-600">
          Deeper:{' '}
          <a className="font-bold underline" href="/animation/sampling-strategies">Sampling strategies</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/kv-cache">KV cache</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/transformer-token-generation">Token generation</a>
        </p>
      </Plate>

      <Plate
        label="Training, documented vs recipe"
        title="What OpenAI published, and what reproductions assume"
        note="Documented: WebText (about 40 GB of outbound-Reddit-linked text), next-token loss, Adam, batch of 512 sequences, cosine-annealed learning rate with warmup, dropout 0.1, residual-scaled initialisation. Not fully documented: every constant a reproduction needs. The schedule below is therefore labelled a reproduction recipe (nanoGPT/llm.c style for the small model: peak 6e-4, floor 6e-5, 2,000 warmup steps, 600,000 total) — quoting it as OpenAI's own setting would be inventing provenance. The curve is a true cosine, and gradient accumulation divides each microbatch loss by the number of steps: forget that division and the effective gradient grows by exactly that factor."
      >
        <Formula lines={[
          'lr(step) = peak·step/warmup, then floor + ½(peak−floor)(1 + cos(π·progress))',
          'accumulated gradient = mean of microbatch gradients   (divide by steps before backward)',
        ]} />
        <ControlBench label="Reproduction recipe controls">
          <Slider label="Training step" value={trainStep} min={0} max={REPRODUCTION_RECIPE.total} step={1000}
            format={(value) => fmtInt(value)} onChange={setTrainStep} />
          <Slider label="Microbatch sequences" value={microBatch} min={1} max={64} step={1}
            format={(value) => `${value}`} onChange={setMicroBatch} />
          <Slider label="Accumulation steps" value={accumSteps} min={1} max={64} step={1}
            format={(value) => `${value}`} onChange={setAccumSteps} />
        </ControlBench>
        <Readouts items={[
          {
            label: `Recipe learning rate at step ${fmtInt(trainStep)}`,
            value: lrAt(trainStep).toExponential(2),
            detail: trainStep < REPRODUCTION_RECIPE.warmup
              ? 'still warming up linearly' : 'cosine decay toward the 6e-5 floor',
          },
          {
            label: 'Effective batch',
            value: `${fmtInt(effectiveBatchTokens({ microBatch, sequence: 1024, steps: accumSteps }))} tokens`,
            detail: `${microBatch} sequences × 1,024 × ${accumSteps} steps, one device; the documented batch is 512 sequences`,
          },
          {
            label: 'If the /steps division is forgotten',
            value: `${accumSteps}× gradient`,
            detail: 'the classic accumulation bug: loss scale, not data, changed',
          },
        ]} />
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “GPT-2 small is 117M parameters and its FFN is 3,072 wide, so a table
          that mixes 117M with the checkpoint's biases must describe a different
          model.” No: 117M is the paper's accounting and{' '}
          {fmtInt(countWeights(configById('small')).total)} is the released
          checkpoint counted with biases, norms and the final norm, token table
          once. State the convention, check that attention rows sum to one,
          renormalise after top-p, and label any training constant the paper did
          not publish as a recipe. Those four habits catch most of what goes
          wrong in GPT-2 reimplementations.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/self-attention">Self-attention</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/sampling-strategies">Sampling strategies</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/kv-cache">KV cache</a>
          {' '}·{' '}
          <a className="font-bold underline" href="/animation/bert">BERT</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="gpt2-comprehensive" title="GPT-2 check" />
    </div>
  );
}
