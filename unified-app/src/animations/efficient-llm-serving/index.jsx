import React, { useMemo, useState } from 'react';
import { Boxes, Clock, Database, Gauge, MemoryStick, Server, Zap } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { MODEL_PRESETS, QUANT_PRESETS, SERVING_DEFAULTS, SERVING_REQUESTS } from './servingConfig';
import {
  batchSweep,
  buildServingLab,
  crossoverBatchApprox,
  decodeIntensityLimit,
  decodeStep,
  kvBytesPerToken,
  kvCapacity,
  prefillPass,
  ridgeIntensity,
  seededRequests,
  simulateServingQueue,
} from './servingModel';

function Metric({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format = (v) => v }) {
  return (
    <label className="grid gap-2 text-sm font-bold text-slate-700">
      {label}: {format(value)}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function formatBytes(bytes) {
  // Sign-aware: a negative KV budget (weights alone exceed HBM) must read
  // as negative GB, not as tens of millions of negative KiB.
  const sign = bytes < 0 ? '-' : '';
  const abs = Math.abs(bytes);
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)} GB`;
  if (abs >= 1024 ** 2) return `${sign}${(abs / 1024 ** 2).toFixed(1)} MiB`;
  return `${sign}${(abs / 1024).toFixed(0)} KiB`;
}

function formatNullable(value, digits = 1) {
  return value === null || value === undefined ? '—' : value.toFixed(digits);
}

const POLICY_LABELS = { static: 'Static batching', continuous: 'Continuous', chunked: 'Continuous + chunked prefill' };

export default function EfficientLlmServingAnimation() {
  const [modelId, setModelId] = useState(SERVING_DEFAULTS.modelId);
  const [quantId, setQuantId] = useState(SERVING_DEFAULTS.quantId);
  const [kvBytes, setKvBytes] = useState(SERVING_DEFAULTS.kvBytesPerElement);
  const [peakTflops, setPeakTflops] = useState(SERVING_DEFAULTS.peakTflops);
  const [bandwidthGBs, setBandwidthGBs] = useState(SERVING_DEFAULTS.bandwidthGBs);
  const [hbmGB, setHbmGB] = useState(SERVING_DEFAULTS.hbmGB);
  const [batch, setBatch] = useState(SERVING_DEFAULTS.batch);
  const [contextTokens, setContextTokens] = useState(SERVING_DEFAULTS.contextTokens);
  const [promptTokens, setPromptTokens] = useState(SERVING_DEFAULTS.promptTokens);
  const [blockSize, setBlockSize] = useState(SERVING_DEFAULTS.blockSize);
  const [maxSequenceTokens, setMaxSequenceTokens] = useState(SERVING_DEFAULTS.maxSequenceTokens);
  const [maxBatchSize, setMaxBatchSize] = useState(SERVING_DEFAULTS.maxBatchSize);
  const [draftLength, setDraftLength] = useState(SERVING_DEFAULTS.speculativeDraftLength);
  const [acceptance, setAcceptance] = useState(SERVING_DEFAULTS.speculativeAcceptance);
  const [draftCost, setDraftCost] = useState(SERVING_DEFAULTS.draftCostRatio);
  const [arrivalRate, setArrivalRate] = useState(SERVING_DEFAULTS.arrivalRate);
  const [promptMedian, setPromptMedian] = useState(1500);
  const [queueBatch, setQueueBatch] = useState(SERVING_DEFAULTS.queueBatch);
  const [chunkTokens, setChunkTokens] = useState(SERVING_DEFAULTS.chunkTokens);
  const [ttftSlo, setTtftSlo] = useState(SERVING_DEFAULTS.ttftSloSeconds);
  const [tpotSlo, setTpotSlo] = useState(SERVING_DEFAULTS.tpotSloMs);
  const [revealed, setRevealed] = useState(false);

  const preset = MODEL_PRESETS.find((item) => item.id === modelId);
  const quant = QUANT_PRESETS.find((item) => item.id === quantId);
  const model = useMemo(() => ({ ...preset, bytesPerElement: kvBytes }), [preset, kvBytes]);
  const service = useMemo(() => ({
    params: preset.paramsB * 1e9,
    weightBytes: quant.weightBytes,
    kvBytesPerToken: kvBytesPerToken(model),
    layers: preset.layers,
    kvHeads: preset.kvHeads,
    headDim: preset.headDim,
    peakFlops: peakTflops * 1e12,
    bandwidthBytesPerSecond: bandwidthGBs * 1e9,
  }), [preset, quant, model, peakTflops, bandwidthGBs]);

  const lab = useMemo(
    () => buildServingLab({ model, blockSize, maxSequenceTokens, maxBatchSize, speculativeDraftLength: draftLength, speculativeAcceptance: acceptance, requests: SERVING_REQUESTS }),
    [model, blockSize, maxSequenceTokens, maxBatchSize, draftLength, acceptance],
  );
  const decode = useMemo(
    () => decodeStep({ ...service, batch, totalContextTokens: batch * contextTokens }),
    [service, batch, contextTokens],
  );
  const prefill = useMemo(() => prefillPass({ ...service, promptTokens }), [service, promptTokens]);
  const sweep = useMemo(() => batchSweep({ ...service, contextTokens }), [service, contextTokens]);
  const capacity = useMemo(() => kvCapacity({
    hbmBytes: hbmGB * 1e9,
    params: service.params,
    weightBytes: quant.weightBytes,
    contextTokens,
    kvBytesPerToken: service.kvBytesPerToken,
    blockSize,
  }), [hbmGB, service, quant, contextTokens, blockSize]);
  // Approximate KV capacity at the queue's typical sequence length, so the
  // queue section can flag scheduler batches the memory could never hold.
  const queueCapacity = useMemo(() => kvCapacity({
    hbmBytes: hbmGB * 1e9,
    params: service.params,
    weightBytes: quant.weightBytes,
    contextTokens: promptMedian + 200,
    kvBytesPerToken: service.kvBytesPerToken,
    blockSize,
  }), [hbmGB, service, quant, promptMedian, blockSize]);
  const decodeAt32 = useMemo(
    () => decodeStep({ ...service, batch: 32, totalContextTokens: 32 * contextTokens }),
    [service, contextTokens],
  );
  const intensityLimit = decodeIntensityLimit({ ...service, contextTokens });
  const queue = useMemo(() => {
    const requests = seededRequests({ arrivalRate, promptMedian });
    return ['static', 'continuous', 'chunked'].map((policy) => simulateServingQueue(requests, {
      policy, maxBatch: queueBatch, chunkTokens, service, ttftSloSeconds: ttftSlo, tpotSloMs: tpotSlo,
    }));
  }, [arrivalRate, promptMedian, queueBatch, chunkTokens, service, ttftSlo, tpotSlo]);

  const ridge = ridgeIntensity(service.peakFlops, service.bandwidthBytesPerSecond);
  const crossover = crossoverBatchApprox(service);
  const speculativeSpeedup = lab.speculativeTokensPerPass / (1 + draftCost);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Serving systems</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Efficient LLM serving: FLOPS do not set decode speed</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Prefill reuses every weight across thousands of prompt tokens and is usually compute-bound. Decode reuses
          each weight for one token per sequence and rereads the whole KV cache every step, so it is usually
          memory-bound. This lab computes roofline lower bounds under stated, editable hardware assumptions —
          dense work ≈ 2 FLOPs per parameter per token, attention approximated at KV width, a decode step reads
          all weights plus all live KV — then runs the same service model through a seeded request queue.
          Real kernels, launch overhead and sampling only add time.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/kv-cache">KV cache</a> ·{' '}
          <a className="font-bold underline" href="/animation/grouped-query-attention">Grouped-query attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/flash-attention">FlashAttention</a> ·{' '}
          <a className="font-bold underline" href="/animation/eagle-3-1-speculative-decoding">Speculative decoding</a> ·{' '}
          <a className="font-bold underline" href="/animation/transformer-architecture-families">Architecture families</a>
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-3">
          {MODEL_PRESETS.map((item) => (
            <button key={item.id} type="button" onClick={() => setModelId(item.id)} className={`rounded-lg border p-3 text-left ${modelId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="text-xs text-slate-600">{item.layers} layers · {item.kvHeads} KV heads · {item.headDim} dim</span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {QUANT_PRESETS.map((item) => (
            <button key={item.id} type="button" onClick={() => setQuantId(item.id)} className={`rounded-lg border p-3 text-left ${quantId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="text-xs text-slate-600">{item.weightBytes} bytes/param · weights {formatBytes(preset.paramsB * 1e9 * item.weightBytes)}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-4">
          <Slider label="Peak TFLOP/s (effective)" value={peakTflops} min={50} max={2000} step={10} onChange={setPeakTflops} />
          <Slider label="Memory bandwidth GB/s" value={bandwidthGBs} min={200} max={8000} step={100} onChange={setBandwidthGBs} />
          <Slider label="HBM GB" value={hbmGB} min={16} max={320} step={8} onChange={setHbmGB} />
          <Slider label="KV bytes/element" value={kvBytes} min={0.5} max={2} step={0.5} onChange={setKvBytes} />
          <Slider label="Decode batch" value={batch} min={1} max={512} step={1} onChange={setBatch} />
          <Slider label="Context tokens/seq" value={contextTokens} min={128} max={32768} step={128} onChange={setContextTokens} />
          <Slider label="Prefill prompt tokens" value={promptTokens} min={128} max={32768} step={128} onChange={setPromptTokens} />
          <Slider label="KV block tokens" value={blockSize} min={4} max={64} step={4} onChange={setBlockSize} />
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-5">
        <Metric label="Roofline ridge" value={`${ridge.toFixed(0)} FLOP/B`} detail="intensity where compute and memory time meet" />
        <Metric label="Decode bound" value={decode.bound} detail={`intensity ${decode.arithmeticIntensity.toFixed(1)} FLOP/B at batch ${batch}`} />
        <Metric label="TPOT lower bound" value={`${decode.tpotMs.toFixed(1)} ms`} detail={`${Math.round(decode.tokensPerSecond).toLocaleString()} tok/s aggregate${capacity.fits && batch > capacity.maxSequences ? ' · batch exceeds KV capacity' : ''}${!capacity.fits ? ' · no sequence fits in KV at this context' : ''}`} />
        <Metric label="Prefill bound" value={prefill.bound} detail={`${(prefill.seconds * 1000).toFixed(0)} ms for ${promptTokens.toLocaleString()} tokens, intensity ${prefill.arithmeticIntensity.toFixed(0)}`} />
        <Metric label="Max sequences in KV" value={capacity.fits ? capacity.maxSequences.toLocaleString() : '0 fit'} detail={`${formatBytes(capacity.kvBudgetBytes)} KV budget after weights + 10% reserve`} />
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Gauge size={16} /> Batch sweep at {contextTokens.toLocaleString()} context tokens</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Ignoring KV reads, decode would flip to compute-bound near batch {Math.round(crossover)} at this precision.
          With KV reread every step, intensity saturates near {intensityLimit.toFixed(0)} FLOP/B at this context —
          {intensityLimit < ridge
            ? ' below the ridge, so no batch size flips decode compute-bound here; throughput flattens against bandwidth while TPOT keeps rising.'
            : ' above the ridge at this short context, so a large enough batch does flip decode compute-bound (watch the table); throughput still flattens, then against peak FLOPS.'}
          Bigger batch buys throughput with per-user latency, and only until KV capacity
          ({capacity.fits ? ` ${capacity.maxSequences} sequences here` : ' — no sequence fits at this context'}) stops it.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr><th className="py-2">Batch</th><th>Intensity FLOP/B</th><th>Bound</th><th>TPOT ms</th><th>Throughput tok/s</th><th>Weights read</th><th>KV read/step</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sweep.map((row) => (
                <tr key={row.batch} className={row.batch === batch ? 'bg-orange-50 font-bold' : ''}>
                  <td className="py-2">{row.batch}{capacity.fits && row.batch > capacity.maxSequences ? ' (over KV capacity)' : ''}</td>
                  <td>{row.arithmeticIntensity.toFixed(1)}</td><td>{row.bound}</td>
                  <td>{row.tpotMs.toFixed(1)}</td><td>{Math.round(row.tokensPerSecond).toLocaleString()}</td>
                  <td>{formatBytes(row.weightBytesTotal)}</td><td>{formatBytes(row.kvReadBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><MemoryStick size={16} /> KV capacity, paging, prefix reuse</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            KV per token is <span className="font-mono">2 × layers × KV heads × head_dim × bytes</span> = {lab.bytesPerToken.toLocaleString()} bytes
            ({lab.kibPerToken.toFixed(0)} KiB). GQA/MQA cut exactly this term; weight quantization does not.
            At {contextTokens.toLocaleString()} tokens a sequence holds {formatBytes(capacity.bytesPerSequence)} of KV.
            Paged allocation wastes at most {blockSize - 1} tokens per live request ({lab.pagedWasteTokens} tokens summed over the
            six-request fixture at final lengths) against {lab.contiguousWasteTokens.toLocaleString()} for reserving {maxSequenceTokens.toLocaleString()} up front.
            The fixture shares an {lab.prefix.sharedPrefixTokens}-token prefix, of which {lab.prefix.reusablePrefixTokens.toLocaleString()} tokens
            fill whole {blockSize}-token blocks; only full blocks can hit in a prefix cache, so caching them once saves {lab.prefix.savedTokens.toLocaleString()} prefill token positions.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Slider label="Reserved max tokens" value={maxSequenceTokens} min={2048} max={16384} step={1024} onChange={setMaxSequenceTokens} />
            <Slider label="Fixture batch slots" value={maxBatchSize} min={1} max={6} step={1} onChange={setMaxBatchSize} />
          </div>
          <p className="mt-3 text-sm text-slate-700">
            Six-request fixture: static makespan {lab.staticBatch.makespan} decode passes with {lab.staticBatch.wastedSlots} padded
            sequence-slots; continuous {lab.continuousBatch.makespan} passes, {lab.continuousBatch.wastedSlots} padded slots.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Zap size={16} /> Speculative decoding break-even</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            With independent per-token acceptance p, a {draftLength}-token draft yields {lab.expectedAcceptedDraftTokens.toFixed(2)} accepted
            tokens plus the bonus token: <strong>{lab.speculativeTokensPerPass.toFixed(2)} tokens per target pass</strong>.
            If drafting all {draftLength} tokens costs {(draftCost * 100).toFixed(0)}% of a target pass in total, and verifying them
            costs about one target pass (true while decode is memory-bound and weights are read once either way),
            the idealised speedup is {speculativeSpeedup.toFixed(2)}× —
            it breaks even only while total draft cost stays under {((lab.speculativeTokensPerPass - 1) * 100).toFixed(0)}% of a pass,
            and acceptance usually falls exactly where the target is uncertain.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Slider label="Draft length" value={draftLength} min={1} max={16} step={1} onChange={setDraftLength} />
            <Slider label="Accept p" value={acceptance} min={0} max={1} step={0.05} onChange={setAcceptance} format={(v) => v.toFixed(2)} />
            <Slider label="Draft cost / pass" value={draftCost} min={0} max={1} step={0.05} onChange={setDraftCost} format={(v) => `${Math.round(v * 100)}%`} />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Server size={16} /> Seeded queue: static vs continuous vs chunked prefill</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          200 requests, Poisson arrivals, lognormal prompt/output lengths (output median 200), identical requests and
          roofline service times for every policy. TTFT is arrival to first token; TPOT is the mean gap between later
          tokens, so it can look calm while the worst gap (shown beside it) stutters. Static batches pad finished
          sequences until the longest output ends. Unchunked prefill stalls running decodes; chunked prefill fuses
          {' '}{chunkTokens}-token pieces into the decode pass itself (one weight read for both, one request prefilling
          at a time), smoothing token gaps. Chunk size is the knob: too large and gaps grow back, too small and prefill starves behind decode, so first tokens queue up. The queue enforces the scheduler batch
          cap only, not KV capacity. Goodput counts requests meeting both SLOs. Push arrival rate until the queue
          saturates: throughput caps, TTFT explodes, TPOT barely moves — queueing, not the model, becomes the latency.
          {queueBatch > queueCapacity.maxSequences && (
            <strong> At the current settings the queue batch ({queueBatch}) exceeds the roughly {queueCapacity.maxSequences} sequences
            of prompt-median length whose KV would fit in HBM, so those rows describe a scheduler cap memory could not hold.</strong>
          )}
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Slider label="Arrival rate req/s" value={arrivalRate} min={0.5} max={20} step={0.5} onChange={setArrivalRate} />
          <Slider label="Prompt median tokens" value={promptMedian} min={500} max={16000} step={500} onChange={setPromptMedian} />
          <Slider label="Queue max batch" value={queueBatch} min={4} max={128} step={4} onChange={setQueueBatch} />
          <Slider label="Prefill chunk tokens" value={chunkTokens} min={128} max={4096} step={128} onChange={setChunkTokens} />
          <Slider label="TTFT SLO s" value={ttftSlo} min={0.2} max={5} step={0.2} onChange={setTtftSlo} format={(v) => v.toFixed(1)} />
          <Slider label="TPOT SLO ms" value={tpotSlo} min={10} max={200} step={5} onChange={setTpotSlo} />
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr><th className="py-2">Policy</th><th>Throughput tok/s</th><th>Mean TTFT s</th><th>p95 TTFT s</th><th>Mean TPOT ms</th><th>p95 worst gap ms</th><th>p95 latency s</th><th>SLO met</th><th>Goodput req/s</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queue.map((row) => (
                <tr key={row.policy}>
                  <td className="py-2 font-bold">{POLICY_LABELS[row.policy]}</td>
                  <td>{Math.round(row.outputTokensPerSecond).toLocaleString()}</td>
                  <td>{row.meanTtft.toFixed(2)}</td><td>{row.p95Ttft.toFixed(2)}</td>
                  <td>{formatNullable(row.meanTpotMs)}</td><td>{formatNullable(row.p95MaxGapMs, 0)}</td>
                  <td>{row.p95Latency.toFixed(1)}</td><td>{(row.sloFraction * 100).toFixed(0)}%</td>
                  <td>{row.goodputPerSecond.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950"><strong className="flex items-center gap-2 text-xs uppercase tracking-wide text-orange-700"><Boxes size={15} /> Quantization</strong> Halving weight bytes halves the weight read (the dominant term at small batch; KV reads take over as batch and context grow) and halves the crossover batch, since intensity reaches the ridge sooner; it does nothing for KV reads unless KV precision drops too. Peak FLOPS at the new precision is a separate, editable assumption above.</div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700"><strong className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-500"><Database size={15} /> Paging &amp; prefix cache</strong> Block allocation caps internal KV waste at blockSize−1 tokens per request and lets sequences share prefix blocks; neither makes attention compute free, and eviction under memory pressure can force recompute.</div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700"><strong className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-500"><Clock size={15} /> Fairness</strong> Chunked prefill is a fairness knob, not a throughput trick: it bounds how long running requests wait between tokens. Sized well it need not delay first tokens; sized too small it starves prefill and TTFT explodes. Which side matters is an SLO decision.</div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check the misconception</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          A GPU with twice the peak FLOPS and the same memory bandwidth is offered for a decode-heavy chat service
          at batch 32. Roughly how much faster is decode?
        </p>
        <button type="button" onClick={() => setRevealed(!revealed)} className="mt-3 rounded-lg border border-orange-500 bg-orange-50 px-3 py-2 text-sm font-bold text-orange-950">
          {revealed ? 'Hide answer' : 'Reveal answer'}
        </button>
        {revealed && (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            {decodeAt32.bound === 'memory'
              ? `Barely at all. At batch 32 with the model, precision, context and hardware set above, decode is memory-bound at intensity ${decodeAt32.arithmeticIntensity.toFixed(1)} FLOP/B against a ridge of ${ridge.toFixed(0)}: time is set by reading ${formatBytes(decodeAt32.bytesMoved)} of weights and KV, not by arithmetic. The FLOPS upgrade helps prefill and very large batches; bandwidth, quantization, GQA and batching move decode.`
              : `At these settings, quite a lot: batch-32 decode here is compute-bound at intensity ${decodeAt32.arithmeticIntensity.toFixed(1)} FLOP/B against a ridge of ${ridge.toFixed(0)} (short context, small weights or slow arithmetic can do that), so peak FLOPS does set the step time. In the more common memory-bound regime it would barely move.`}
            {' '}And raising batch to chase throughput raises TPOT for every user already in it.
          </p>
        )}
      </section>

      <AssessmentPanel lessonId="efficient-llm-serving" title="Efficient LLM serving check" />
    </div>
  );
}
