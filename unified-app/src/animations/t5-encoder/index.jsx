import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CONFIGS, TASK_PREFIXES, VOCAB, bucketRanges, corruptionAccounting,
  futureInfluence, generationCost, paddingMass, parameterCount, relativeBucket,
} from './t5Model';

const fmt = (x) => {
  if (x >= 1e9) return `${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `${(x / 1e6).toFixed(0)}M`;
  if (x >= 1e3) return `${(x / 1e3).toFixed(1)}k`;
  return `${Math.round(x)}`;
};
const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;

export default function T5EncoderAnimation() {
  const [n, setN] = useState(512);
  const [ratePct, setRatePct] = useState(15);
  const [meanSpan, setMeanSpan] = useState(3);
  const accounting = useMemo(
    () => corruptionAccounting(n, ratePct / 100, meanSpan),
    [n, ratePct, meanSpan],
  );

  const [offset, setOffset] = useState(40);
  const bucket = relativeBucket(offset);
  const ranges = useMemo(() => bucketRanges(), []);
  const bucketRange = ranges.find((r) => r.bucket === bucket);

  const future = useMemo(() => futureInfluence({ causal: false }), []);
  const causal = useMemo(() => futureInfluence({ causal: true }), []);
  const pad = useMemo(() => paddingMass({}), []);

  const [configId, setConfigId] = useState('v11-xxl');
  const config = CONFIGS.find((c) => c.id === configId);
  const params = useMemo(() => parameterCount(config), [config]);

  const [sourceTokens, setSourceTokens] = useState(512);
  const [targetTokens, setTargetTokens] = useState(64);
  const [beam, setBeam] = useState(4);
  const generation = useMemo(
    () => generationCost(config, { sourceTokens, targetTokens, beam }),
    [config, sourceTokens, targetTokens, beam],
  );

  return (
    <div className="space-y-6">
      <Plate
        label="Text to text"
        title="Every task is the same task: read text, write text"
        note="T5 (Raffel et al., 2019) removes the task-specific heads. Translation, summarisation, classification and even regression all become: a bidirectional encoder reads an input string that names the task, and an autoregressive decoder writes an output string, cross-attending to the encoder states. A classifier that would emit one logit instead generates the word 'unacceptable'; a regressor generates '3.8'. The price is that every answer, however small, is paid for in sequential decoder steps — and the benefit is one architecture, one loss and one training mixture for everything."
      >
        <Formula lines={[
          'input  = "translate English to German: That is good."',
          'output = "Das ist gut."',
          'encoder: bidirectional, no causal mask   decoder: causal + cross-attention',
        ]} />
        <Readouts
          items={TASK_PREFIXES.map(({ task, input, output }) => ({
            label: task,
            value: output,
            detail: `input: ${input}`,
          }))}
        />
        <Note label="The prefix is data, not a switch">
          Nothing in the architecture knows which task is running. The
          prefix is ordinary tokens the encoder reads, so an unseen or
          misspelled prefix is not an error — it is just a different,
          probably worse, prompt. Task identity lives in the text.
        </Note>
      </Plate>

      <Plate
        label="Span corruption"
        title="Pretraining hides spans; the decoder writes back only the holes"
        note="The plate above shows it live. Consecutive hidden tokens collapse into one unique sentinel (<extra_id_0>, <extra_id_1>, ...) in the encoder input, and the target is just the hidden spans, each preceded by its sentinel and closed by a final one. At the paper's setting — 15% hidden, mean span 3 — a 512-token text gives the encoder 461 tokens and the decoder only 104 to write, about 80% fewer sequential steps than reconstructing the whole text. Against BERT-style masking the target is slightly longer (sentinels cost tokens) but the input is shorter and the model must also decide how long each hole is, information the sentinel deliberately withholds."
      >
        <ControlBench label="Corruption">
          <Slider label="Text length (tokens)" value={n} min={64} max={1024} step={64} onChange={setN} />
          <Slider label="Share hidden (%)" value={ratePct} min={5} max={50} step={5} onChange={setRatePct} />
          <Slider label="Mean span length" value={meanSpan} min={1} max={10} step={1} onChange={setMeanSpan} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Hidden tokens / spans', value: `${accounting.hidden} in ${accounting.spans} spans`, detail: 'each span becomes one sentinel in the input' },
            { label: 'Encoder reads', value: `${accounting.inputLength} tokens`, detail: `BERT-style masking would keep all ${accounting.bertInputLength}` },
            { label: 'Decoder writes', value: `${accounting.targetLength} tokens`, detail: `${accounting.bertTargets} hidden + ${accounting.spans + 1} sentinels` },
            { label: 'Decoder steps saved vs full rewrite', value: pct(accounting.decoderStepSavingVsFull), detail: 'steps are sequential, so this is latency, not just FLOPs' },
            { label: 'Sentinel vocabulary', value: '<extra_id_0> … <extra_id_99>', detail: `reserved inside the ${VOCAB.toLocaleString()} vocab (32,000 SentencePiece pieces + 128 specials)` },
          ]}
        />
        <BarTrack label="encoder input" value={`${accounting.inputLength}`} width={(accounting.inputLength / n) * 100} />
        <BarTrack label="decoder target" value={`${accounting.targetLength}`} width={(accounting.targetLength / n) * 100} tone="accent" />
        <BarTrack label="full reconstruction target" value={`${n}`} width={100} tone="warning" />
      </Plate>

      <Plate
        label="Relative position"
        title="No absolute positions: a 32-bucket table indexed by distance"
        note="T5 has no position embeddings at all. Each attention logit gets a learned scalar bias chosen by the bucketed offset between key and query: exact buckets for offsets under 8, logarithmic buckets beyond, and one saturated bucket for everything at distance 128 or more. The table is per head, lives only in the first layer of each stack, and is shared across layers — for T5-base that is 32 × 12 = 384 numbers carrying all positional information, against 512 × 768 ≈ 393k for an absolute table. Two consequences are exact: shifting a whole sequence changes nothing (only offsets exist), and offsets 128 and 512 are literally indistinguishable to the bias. Bucket 16 is even unreachable in the encoder scheme, because offset 0 lands in bucket 0 — a wasted row in every checkpoint."
      >
        <Formula lines={[
          'logit(i, j) = q_i · k_j / √d_kv  +  bias[bucket(j − i)]',
          'bucket: exact |offset| < 8, log-spaced to 128, saturated beyond',
        ]} />
        <ControlBench label="Offset">
          <Slider label="Key offset from query" value={offset} min={-256} max={256} step={1} onChange={setOffset} />
        </ControlBench>
        <Readouts
          items={[
            { label: `Bucket for offset ${offset}`, value: `${bucket} of 32`, detail: bucketRange ? `shared by every offset in [${bucketRange.lo}, ${bucketRange.hi}]` : '' },
            { label: 'Offset 128 vs 512', value: `buckets ${relativeBucket(128)} and ${relativeBucket(512)}`, detail: 'identical bias: distance past 128 is invisible to position' },
            { label: 'Reachable encoder buckets', value: `${ranges.length} of 32`, detail: 'bucket 16 can never be selected' },
            { label: 'Bias table size (T5-base)', value: '384 scalars', detail: 'shared across all 12 layers; absolute positions would need ~393k' },
          ]}
        />
        {ranges.filter((r) => r.bucket >= 16).map((r) => (
          <BarTrack
            key={r.bucket}
            label={`bucket ${r.bucket}: offsets ${r.lo}…${r.hi}`}
            value={`${r.hi - r.lo + 1} offsets`}
            width={Math.min(100, ((r.hi - r.lo + 1) / 385) * 100)}
            tone={r.bucket === bucket ? 'warning' : 'accent'}
          />
        ))}
      </Plate>

      <Plate
        label="Bidirectional encoder, masked padding"
        title="The encoder may look both ways — but must not look at padding"
        note="Because the input is given, not generated, encoder self-attention has no causal mask: flip the last token of a 12-token toy sequence and the first token's output moves measurably, where a causal mask makes the shift exactly zero. That full-context reading is why image generators borrow this encoder: every prompt token's vector is informed by the whole prompt. The one mask that must exist is the padding mask. Leave it off and, in the toy below, about 12% of attention mass from real tokens lands on two padding tokens — silently, with rows still summing to one."
      >
        <Readouts
          items={[
            { label: 'First-token shift when last token flips (bidirectional)', value: future.firstTokenShift.toFixed(3), detail: `${pct(future.futureMass)} of its attention mass is on later tokens` },
            { label: 'Same, causal mask', value: causal.firstTokenShift.toFixed(3), detail: 'exactly zero: the future cannot leak' },
            { label: 'Attention mass on padding, masked', value: pct(pad.masked), detail: '6 real tokens, 2 padding, toy attention computed in the page' },
            { label: 'Attention mass on padding, mask forgotten', value: pct(pad.unmasked), detail: 'no error, no NaN — just diluted conditioning' },
          ]}
        />
      </Plate>

      <Plate
        label="Scale, verified"
        title="Two different 11B T5s, and only one of them is in your image model"
        note="Parameter counts below are rebuilt from published config dimensions, not copied from headlines, and they land within a few percent of the reported totals. The original T5-11B is narrow and deep in the feed-forward: d_model 1024, d_ff 65536, 128 heads of width 128, ReLU. The T5 v1.1-XXL that SD3 and Flux borrow is a different shape with the same headline: d_model 4096, gated-GELU feed-forward of 10240, 64 heads — and only its encoder, about 4.76B parameters, is used, frozen, to turn prompts into per-token vectors. The old version of this page mixed the two up, crediting the original with GEGLU and 64 heads. Note also T5-small: over a quarter of it is the embedding table, which is why the family could not shrink gracefully."
      >
        <ControlBench label="Configuration">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Model</span></span>
            <select value={configId} onChange={(e) => setConfigId(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {CONFIGS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <span className="nb-slider-help">
              {config.layers}+{config.layers} layers, d_model {config.dModel}, d_ff {config.dFf},
              {' '}{config.heads} heads × {config.dKv}, {config.gated ? 'gated GELU' : 'ReLU'}
            </span>
          </label>
        </ControlBench>
        <Readouts
          items={[
            { label: 'Computed total', value: fmt(params.total), detail: `reported ${fmt(config.reported)}` },
            { label: 'Encoder alone', value: fmt(params.encoder), detail: `${pct(params.encoderShare)} of the model — the half image models keep` },
            { label: 'Embedding table', value: fmt(params.embedding), detail: `${pct(params.embeddingShare)} of total, shared between encoder and decoder` },
            { label: 'Attention inner width', value: `${params.inner}`, detail: params.inner > config.dModel ? 'wider than d_model: heads are not a partition here' : 'equals d_model' },
          ]}
        />
        {CONFIGS.map((c) => {
          const p = parameterCount(c);
          return (
            <BarTrack
              key={c.id}
              label={`${c.label} encoder ${fmt(p.encoder)} of ${fmt(p.total)}`}
              value={pct(p.encoderShare, 0)}
              width={(Math.log10(p.total) - 7) * 22}
              tone={c.id === configId ? 'warning' : 'accent'}
            />
          );
        })}
      </Plate>

      <Plate
        label="Generation cost"
        title="Encode once in parallel; decode one token at a time"
        note="The encoder is a single parallel pass over the source. The decoder then runs once per output token — those steps cannot be parallelised — each time applying the full decoder stack plus the tied output head, and cross-attending over cached encoder keys and values for every source token. Beam search multiplies decoder work by the beam width and leaves the encoder untouched, which is why the paper's beam of 4 is cheap when the source is long and the target short, and expensive in the opposite regime. Short answers flip the balance entirely: at 512 source tokens and an 8-token answer, T5-base spends about 98% of its MACs in the encoder."
      >
        <ControlBench label="Lengths">
          <Slider label="Source tokens" value={sourceTokens} min={32} max={1024} step={32} onChange={setSourceTokens} />
          <Slider label="Target tokens" value={targetTokens} min={1} max={256} step={1} onChange={setTargetTokens} />
          <Slider label="Beam width" value={beam} min={1} max={8} step={1} onChange={setBeam} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Encoder MACs (once)', value: fmt(generation.encoderMacs), detail: `${pct(generation.encoderShareOfMacs)} of greedy total` },
            { label: 'Decoder MACs per step', value: fmt(generation.decoderStepMacs), detail: 'full decoder stack + output head + cross-attention reads' },
            { label: `Decoder MACs, ${targetTokens} steps × beam ${beam}`, value: fmt(generation.beamDecoderMacs), detail: `${generation.sequentialSteps} sequential steps regardless of beam` },
            { label: 'Cross-attention cache', value: `${(generation.crossCacheBytes / 1e6).toFixed(1)} MB`, detail: 'fp16 keys and values for every source token, every layer' },
          ]}
        />
      </Plate>

      <Plate label="Failure modes" title="Where the text-to-text bargain breaks">
        <NoteRow>
          <Note label="Classification by generation">
            A label head answers in one parallel step; T5 must generate
            &lsquo;unacceptable&rsquo; token by token and can generate
            something that is not a label at all. Constrained decoding or
            scoring the label strings is the usual patch.
          </Note>
          <Note label="Distance blindness past 128">
            Relative buckets saturate, so position alone cannot tell a
            token 200 places away from one 2000 places away. Content must
            carry what position cannot; long-document behaviour leans on
            that harder than absolute-position models do.
          </Note>
          <Note label="Encoder-only reuse drops the objective">
            Image models keep the encoder and discard the decoder that
            span corruption trained. The borrowed half was never trained
            to produce the conditioning vectors it now produces — it works
            because bidirectional reading transfers, not because it was
            the goal.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;T5-XXL in SD3 is the 11B T5 encoder.&rdquo; There are two
          11B T5s. The original is d_model 1024 with a 65536-wide ReLU
          feed-forward; the borrowed v1.1-XXL encoder is d_model 4096,
          gated, and about 4.76B parameters on its own. Same headline,
          different network — the config calculator above rebuilds both
          from dimensions so the difference is checkable, not asserted.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/transformer-architecture-families">Transformer families</a> ·{' '}
          <a className="font-bold underline" href="/animation/bert">BERT</a> ·{' '}
          <a className="font-bold underline" href="/animation/clip-encoder">CLIP encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a> ·{' '}
          <a className="font-bold underline" href="/animation/positional-encoding">Positional encoding</a> ·{' '}
          <a className="font-bold underline" href="/animation/attention-masks">Attention masks</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="t5-encoder" title="T5 check" />
    </div>
  );
}
