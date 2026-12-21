import React, { useMemo, useState } from 'react';
import { AudioLines, Clock, Film, Grid3X3, Layers, Network, Speech } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { OMNI_DEFAULTS, OMNI_PRESETS } from './omniConfig';
import {
  alignmentError, alignmentRetrieval, architectureComparison, buildOmniLab,
  centeredTimestamps, chunkCausalPairs, causalAttentionPairs, framedTokenCount,
  streamingLatency, tokenBudget,
} from './omniModel';

function Metric({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format }) {
  return (
    <label className="grid gap-2 text-sm font-bold text-slate-700">
      {label}: {format ? format(value) : value}
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} className="accent-orange-600" />
    </label>
  );
}

const fmt = (v) => Math.round(v).toLocaleString();
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const mb = (bytes) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${(bytes / 1e6).toFixed(0)} MB`;

export default function OmniMultimodalArchitecturesAnimation() {
  const [presetId, setPresetId] = useState(OMNI_DEFAULTS.presetId);
  const [params, setParams] = useState(() => {
    const p = OMNI_PRESETS.find((i) => i.id === OMNI_DEFAULTS.presetId);
    return { resolution: p.imageWidth || 336, videoSeconds: p.videoSeconds, videoFps: p.videoFps,
      audioSeconds: p.audioSeconds, audioFrameMs: p.audioFrameMs };
  });
  const [fusionQueries, setFusionQueries] = useState(OMNI_DEFAULTS.fusionQueries);
  const [speechFrameMs, setSpeechFrameMs] = useState(OMNI_DEFAULTS.speechFrameMs);
  const [speechCodebooks, setSpeechCodebooks] = useState(OMNI_DEFAULTS.speechCodebooks);
  const [compression, setCompression] = useState(OMNI_DEFAULTS.compressionFactor);
  const [contextLimit, setContextLimit] = useState(OMNI_DEFAULTS.contextLimit);
  const [chunkMs, setChunkMs] = useState(OMNI_DEFAULTS.chunkMs);
  const [noiseScale, setNoiseScale] = useState(OMNI_DEFAULTS.noiseScale);
  const [missing, setMissing] = useState(OMNI_DEFAULTS.missing);
  const [revealed, setRevealed] = useState(false);
  const preset = OMNI_PRESETS.find((item) => item.id === presetId);

  const choosePreset = (item) => {
    setPresetId(item.id);
    setParams({ resolution: item.imageWidth || 336, videoSeconds: item.videoSeconds,
      videoFps: item.videoFps, audioSeconds: item.audioSeconds, audioFrameMs: item.audioFrameMs });
  };
  const set = (key) => (value) => setParams((prev) => ({ ...prev, [key]: value }));

  const effective = { ...preset, imageWidth: params.resolution, imageHeight: params.resolution,
    videoSeconds: params.videoSeconds, videoFps: params.videoFps,
    audioSeconds: params.audioSeconds, audioFrameMs: params.audioFrameMs };
  const lab = useMemo(() => buildOmniLab({ preset: effective, fusionQueries, speechFrameMs, speechCodebooks }),
    [presetId, params, fusionQueries, speechFrameMs, speechCodebooks]); // eslint-disable-line
  const budget = useMemo(() => tokenBudget({
    textTokens: preset.textTokens, imageWidth: params.resolution, imageHeight: params.resolution,
    imagePatchSize: preset.imagePatchSize, videoSeconds: params.videoSeconds, videoFps: params.videoFps,
    audioSeconds: params.audioSeconds, audioFrameMs: params.audioFrameMs,
    audioCodebooks: preset.audioCodebooks, compressionFactor: compression, contextLimit,
  }), [preset, params, compression, contextLimit]);
  const nonText = budget.total - budget.compressed.text;
  const architectures = useMemo(() => architectureComparison({
    textTokens: budget.compressed.text, nonTextTokens: nonText, fusionQueries,
  }), [budget, nonText, fusionQueries]);
  const stream = streamingLatency({ chunkMs });
  const alignment = useMemo(() => alignmentError(
    centeredTimestamps(params.videoSeconds, params.videoFps),
    centeredTimestamps(params.audioSeconds, params.audioSeconds > 0 ? 1000 / params.audioFrameMs : 0),
  ), [params]);
  const retrieval = useMemo(() => alignmentRetrieval({
    noise: { text: 0.6 * noiseScale, image: 0.9 * noiseScale, audio: 1.3 * noiseScale, video: 1.1 * noiseScale },
    missing: missing === 'none' ? null : missing,
    tokenShares: { image: budget.shares.image, audio: budget.shares.audio, video: budget.shares.video },
  }), [noiseScale, missing, budget.shares.image, budget.shares.audio, budget.shares.video]);
  const speechRate = framedTokenCount(1, speechFrameMs, speechCodebooks);
  const chunkTokens = Math.max(1, Math.round((chunkMs / params.audioFrameMs)));
  const streams = [
    ['Text', 'text', Layers], ['Image patches', 'image', Grid3X3],
    ['Video patches', 'video', Film], ['Audio frames', 'audio', AudioLines],
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Multimodal architecture</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Omni models: one context window does not make modalities equal</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Text arrives at a few tokens per word; video arrives at patches × frames. Put them in one
          sequence and the token rates — not the task — decide what fills the context, the KV cache and
          the attention bill. Every number below is computed from the controls: token geometry, compression,
          fusion layouts, streaming chunk latency, and a seeded alignment-retrieval toy.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-3">
          {OMNI_PRESETS.map((item) => (
            <button key={item.id} type="button" onClick={() => choosePreset(item)}
              className={`rounded-lg border p-3 text-left ${presetId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-4">
          <Slider label="Image/frame resolution" value={params.resolution} min={112} max={896} step={28} onChange={set('resolution')} format={(v) => `${v}×${v}`} />
          <Slider label="Video duration s" value={params.videoSeconds} min={0} max={60} step={1} onChange={set('videoSeconds')} />
          <Slider label="Sampled video fps" value={params.videoFps} min={0} max={8} step={0.5} onChange={set('videoFps')} />
          <Slider label="Audio duration s" value={params.audioSeconds} min={0} max={60} step={1} onChange={set('audioSeconds')} />
          <Slider label="Audio frame ms" value={params.audioFrameMs} min={10} max={80} step={5} onChange={set('audioFrameMs')} />
          <Slider label="Resampler compression ×" value={compression} min={1} max={32} step={1} onChange={setCompression} />
          <Slider label="Context limit" value={contextLimit} min={4096} max={131072} step={4096} onChange={setContextLimit} format={fmt} />
          <Slider label="Fusion/resampler queries Q" value={fusionQueries} min={8} max={256} step={8} onChange={setFusionQueries} />
          <Slider label="Speech codec frame ms" value={speechFrameMs} min={10} max={40} step={5} onChange={setSpeechFrameMs} />
          <Slider label="Speech codebooks" value={speechCodebooks} min={1} max={16} step={1} onChange={setSpeechCodebooks} />
          <Slider label="Streaming chunk ms" value={chunkMs} min={40} max={1000} step={20} onChange={setChunkMs} />
          <Slider label="Alignment noise ×" value={noiseScale} min={0.25} max={2.5} step={0.25} onChange={setNoiseScale} format={(v) => v.toFixed(2)} />
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-5">
        <Metric label="Tokens after compression" value={fmt(budget.total)} detail={`raw ${fmt(budget.rawTotal)} before resampler`} />
        <Metric label="Context used" value={pct(budget.contextUse)} detail={budget.overflowTokens ? `${fmt(budget.overflowTokens)} tokens overflow` : `of ${fmt(contextLimit)}`} />
        <Metric label="Dominant modality" value={`${budget.dominantModality} ${pct(budget.dominantShare)}`} detail="share of the sequence" />
        <Metric label="KV cache (32L, 8 KV heads)" value={mb(budget.kvBytes)} detail={`raw would be ${mb(budget.rawKvBytes)}`} />
        <Metric label="Attention pairs" value={fmt(budget.attentionPairs)} detail={`raw ${fmt(budget.rawAttentionPairs)} — quadratic`} />
      </div>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Layers size={16} /> Modality token ledger</h3>
          <div className="mt-4 space-y-3">
            {streams.map(([label, key, Icon]) => (
              <div key={key} className="grid grid-cols-[140px_1fr_150px] items-center gap-3">
                <span className="flex items-center gap-2 text-sm font-bold text-slate-800"><Icon size={15} /> {label}</span>
                <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-orange-500" style={{ width: `${Math.max(budget.shares[key] ? 1 : 0, budget.shares[key] * 100)}%` }} />
                </div>
                <span className="text-right font-mono text-xs text-slate-600">{fmt(budget.raw[key])} → {fmt(budget.compressed[key])} ({pct(budget.shares[key])})</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-700">
            {fmt(budget.perFrameTokens)} patches per {params.resolution}×{params.resolution} frame (patch {preset.imagePatchSize}),
            × {fmt(budget.videoFrames)} sampled frames. Doubling resolution quadruples patches; doubling fps only doubles them.
            Compression ×{compression} keeps at most {pct(budget.retainedScalarFraction)} of the non-text scalar dimensions —
            a hard rank bound, whatever the resampler learns. More tokens are not automatically better: past the
            context limit they are truncated, and inside it they still tax every attention layer quadratically.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Clock size={16} /> Streaming and time alignment</h3>
          <div className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
            <p>First audio out: mean <strong>{fmt(stream.meanFirstAudioMs)} ms</strong>, worst <strong>{fmt(stream.worstFirstAudioMs)} ms</strong> —
              half a {chunkMs} ms chunk of pure waiting on average, plus {stream.processingMs} ms assumed encoder+thinker+talker processing.
              Smaller chunks cut wait but shrink the acoustic context each decision sees.</p>
            <p>Block-causal mask over {fmt(Math.max(1, budget.compressed.audio))} audio tokens in {chunkTokens}-token chunks:
              {' '}{fmt(chunkCausalPairs(Math.max(1, budget.compressed.audio), chunkTokens))} allowed pairs vs
              {' '}{fmt(causalAttentionPairs(Math.max(1, budget.compressed.audio)))} strictly causal and
              {' '}{fmt(Math.max(1, budget.compressed.audio) ** 2)} offline bidirectional. Bidirectional inside a chunk is
              lookahead you pay for in latency.</p>
            <p>{alignment.matches.length
              ? <>Nearest audio/video timestamp error: mean {(alignment.meanSeconds * 1000).toFixed(1)} ms, max {(alignment.maxSeconds * 1000).toFixed(1)} ms. Alignment is a sampling-grid property before it is a learning problem.</>
              : 'No simultaneous audio/video stream at these settings to align.'}</p>
            <p className="flex items-start gap-2"><Speech size={15} className="mt-1 shrink-0" />
              Speech head emits {fmt(speechRate)} codec tokens/s ({speechFrameMs} ms frames × {speechCodebooks} codebooks)
              {lab.speechTokens ? `, ${fmt(lab.speechTokens)} for this preset's reply` : ''}. Interleaving text and speech
              means scheduling two token clocks, not one — the talker can starve or flood the thinker.</p>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Network size={16} /> Fusion architectures, exact pair accounting</h3>
        <p className="mt-2 text-sm text-slate-600">One fusion stage; per-modality encoder self-attention excluded for every design. Inputs are the compressed streams above ({fmt(budget.compressed.text)} text + {fmt(nonText)} non-text).</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Design</th><th className="py-2 pr-3">LLM tokens (KV)</th><th className="py-2 pr-3">Attention pairs</th><th className="py-2">Trade-off</th>
            </tr></thead>
            <tbody>
              {architectures.map((row) => (
                <tr key={row.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-3 font-bold text-slate-800">{row.label}</td>
                  <td className="py-2 pr-3 font-mono">{fmt(row.llmTokens)}</td>
                  <td className="py-2 pr-3 font-mono">{fmt(row.pairs)}</td>
                  <td className="py-2 text-slate-600">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Alignment toy: noisy and missing modalities (seeded, 300 items)</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Each item has a latent vector; image/audio/video observe it with different noise, and a text query
          retrieves the matching item. This measures embedding geometry, not a trained model. Token-weighted
          fusion weights modalities by their sequence share above — so the loudest stream steers the answer.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {['none', 'image', 'audio', 'video'].map((m) => (
            <button key={m} type="button" onClick={() => setMissing(m)}
              className={`rounded-lg border px-3 py-1 text-sm font-bold ${missing === m ? 'border-orange-500 bg-orange-50 text-orange-900' : 'border-slate-200 text-slate-700'}`}>
              {m === 'none' ? 'All present' : `Drop ${m}`}
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-5">
          {[['Image only', retrieval.accuracy.image], ['Audio only', retrieval.accuracy.audio],
            ['Video only', retrieval.accuracy.video], ['Fused, equal weight', retrieval.accuracy.fusedEqual],
            ['Fused, token-share weight', retrieval.accuracy.fusedTokenWeighted]].map(([label, value]) => (
            <Metric key={label} label={label} value={value === null ? 'missing' : pct(value)} detail={`top-1, chance ${pct(retrieval.chance)}`} />
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          Training stages exist to fight exactly this: align encoders first (contrastive/projector), then joint
          instruction tuning, with modality dropout so a missing stream is a trained case, not a surprise.
          Imbalanced data does the opposite — the dominant modality becomes a shortcut and the others are
          neglected, which no amount of context window fixes.
        </p>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5 text-sm leading-6 text-orange-950">
        <strong>Check:</strong> a model has a 128k context and accepts text, image, audio and video.
        Does each modality get an equal share of its reasoning?
        <button type="button" onClick={() => setRevealed(!revealed)} className="ml-2 font-bold underline">
          {revealed ? 'Hide' : 'Reveal'}
        </button>
        {revealed && (
          <p className="mt-2">No. Shares follow token rates: at the defaults video alone is {pct(budget.shares.video)} of the
            sequence and text is {pct(budget.shares.text)}. Context size says how much fits, not how it is divided —
            compression, fusion design and training balance decide that.</p>
        )}
        <p className="mt-3">
          <a className="font-bold underline" href="/animation/multimodal-llm">Multimodal LLM</a> ·{' '}
          <a className="font-bold underline" href="/animation/clip-encoder">CLIP encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/kv-cache">KV cache</a> ·{' '}
          <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient LLM serving</a>
        </p>
      </section>

      <AssessmentPanel lessonId="omni-multimodal-architectures" title="Omni multimodal architecture check" />
    </div>
  );
}
