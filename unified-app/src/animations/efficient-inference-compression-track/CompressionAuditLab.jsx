import React, { useMemo, useState } from 'react';
import {
  amdahlSpeedup,
  decodeStepBytes,
  distillationBreakEven,
  effectiveBits,
  kvCrossoverTokenSlots,
  quantizationRmsRelative,
  ridgeBatch,
  softLabelEntropyBits,
  sparseBreakEvenSparsity,
  sparseStorageRatio,
  speculativeExpectedTokens,
  structuredChannelRatio,
} from './compressionAuditModel.js';

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-indigo-700">{title}</strong>
      {children}
    </div>
  );
}

export default function CompressionAuditLab() {
  const [outlierFactor, setOutlierFactor] = useState(10);
  const data = useMemo(() => ({
    int8Error: quantizationRmsRelative(8),
    int4Error: quantizationRmsRelative(4),
    int4OutlierError: quantizationRmsRelative(4, outlierFactor),
    int2Error: quantizationRmsRelative(2),
    crossover: kvCrossoverTokenSlots({ weightBits: 4, kvBits: 16 }),
    step: decodeStepBytes({ batch: 8, context: 8192, weightBits: 4, kvBits: 16 }),
    ridgeFp16: ridgeBatch({ peakTflops: 82, bandwidthGBs: 900, weightBits: 16 }),
    ridgeInt4: ridgeBatch({ peakTflops: 82, bandwidthGBs: 900, weightBits: 4 }),
    distill: distillationBreakEven({ teacherParams: 70e9, studentParams: 7e9, trainTokens: 1e9 }),
    softEntropy: softLabelEntropyBits([0.7, 0.2, 0.1]),
  }), [outlierFactor]);

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-indigo-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Bits are not speed, and weights are not the whole read</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The workbench above previously priced decode bandwidth from weights alone, hid
        invented efficiency factors (a 0.78 bandwidth factor, per-format kernel
        multipliers, a utilization curve, 6 ms of queueing per request) inside its
        readouts, and silently fell back to the first hardware profile or format on
        unknown input. Those are removed or now throw; both bounds are roofline
        ceilings. It also never priced pruning, distillation or quantization error
        despite the title. Every number below is a closed form under its stated
        convention.
      </p>

      <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Largest weight in the group is {outlierFactor}× the typical range → typical
        int4 weights carry {(data.int4OutlierError * 100).toFixed(0)}% RMS error
        <input
          min="1" max="30" step="1" type="range" value={outlierFactor}
          onChange={(event) => setOutlierFactor(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Quantization error is set by the outlier">
          For uniform weights the RMS rounding error is exactly 1/(2^bits − 1) of the
          weight RMS: int8 {(data.int8Error * 100).toFixed(2)}%, int4{' '}
          {(data.int4Error * 100).toFixed(1)}%, int2 {(data.int2Error * 100).toFixed(0)}%.
          But the group scale is set by its largest weight, so one 10× outlier makes
          typical int4 weights carry {(quantizationRmsRelative(4, 10) * 100).toFixed(0)}%
          RMS error — worse than clean int2. That is why per-group scales, clipping and
          outlier-aware methods exist. Scales are not free either: int4 with an fp16
          scale per 128 weights is {effectiveBits(4, 128)} effective bits, per 32 it
          is {effectiveBits(4, 32)}.
        </Card>
        <Card title="KV cache overtakes the weights">
          This 7B model at int4 holds about 3.6 GB of weights; its fp16 KV cache is
          128 KiB per token. Resident KV equals resident weights at about{' '}
          {Math.round(data.crossover).toLocaleString()} token-slots (batch × context) —
          batch 4 at 6.7k context. At batch 8 and 8k context one decode step reads{' '}
          {(data.step.total / 1e9).toFixed(1)} GB, of which KV is{' '}
          {(data.step.kvShare * 100).toFixed(0)}%: quantizing weights further then
          barely moves decode speed, because attention re-reads the cache every step.
        </Card>
        <Card title="Batch buys intensity, up to the ridge">
          Decode arithmetic intensity grows with batch. On the balanced profile
          (82 TFLOP/s, 900 GB/s) the roofline ridge sits at batch ≈{' '}
          {data.ridgeFp16.toFixed(0)} for fp16 but ≈ {data.ridgeInt4.toFixed(0)} for
          int4: fewer bytes per weight means compute becomes the wall sooner. Below
          the ridge, batching raises aggregate throughput while per-request latency
          stays pinned near weights ÷ bandwidth; above it, latency degrades.
        </Card>
        <Card title="Pruning: zeros still pay rent">
          Unstructured sparsity stored with a 2-byte index per survivor is{' '}
          {sparseStorageRatio(0.5).toFixed(1)}× the size of dense int8 at 50% sparsity —
          larger, not smaller. Break-even needs{' '}
          {(sparseBreakEvenSparsity() * 100).toFixed(0)}% zeros, and dense kernels
          multiply by the zeros anyway. Structured removal is the reliable lever:
          cutting 30% of channels scales internal matrices to{' '}
          {structuredChannelRatio(0.3).toFixed(2)}× parameters and FLOPs. Even 2:4
          sparsity's ideal 2× matmul speedup is only{' '}
          {amdahlSpeedup(0.8, 2).toFixed(2)}× end to end when matmuls are 80% of time.
        </Card>
        <Card title="Distillation is a loan, repaid per token">
          A soft label like [0.7, 0.2, 0.1] carries {data.softEntropy.toFixed(2)} bits —
          the teacher's ranking of wrong answers, which a hard label deletes. But the
          student is not free: distilling 70B into 7B over 1B tokens costs teacher
          forwards plus student training, and only breaks even after about{' '}
          {(data.distill.breakEvenTokens / 1e9).toFixed(2)}B served tokens. Serve less
          than that and quantizing the teacher was cheaper. A student the same size
          as the teacher never breaks even.
        </Card>
        <Card title="Acceptance is not a speedup">
          Speculative decoding's gain depends on draft length and draft cost, not
          acceptance alone. At draft length 4, 35% acceptance yields{' '}
          {speculativeExpectedTokens(0.35).toFixed(2)} expected tokens per verification
          pass and 80% yields {speculativeExpectedTokens(0.8).toFixed(2)} — ceilings
          before paying for the draft model. The workbench now states its draft
          length and labels the factor a ceiling.
        </Card>
      </div>

      <p className="mt-4 max-w-4xl text-sm leading-6 text-slate-700">
        <strong>Check question:</strong> int4 halves your weight memory again, yet
        decode speed at batch 8 and 8k context barely moves. Is the kernel broken?
        No evidence of it: at that operating point most bytes read per step are KV
        cache, not weights, so weight compression is Amdahl-capped. Shrink the KV
        (precision, GQA, shorter context) or raise batch toward the ridge. Links:{' '}
        <a href="../kv-cache/">KV cache</a> for cache accounting,{' '}
        <a href="../efficient-llm-serving/">efficient LLM serving</a> for scheduling,{' '}
        <a href="../turboquant/">TurboQuant</a> for KV quantization error.
      </p>
    </section>
  );
}
