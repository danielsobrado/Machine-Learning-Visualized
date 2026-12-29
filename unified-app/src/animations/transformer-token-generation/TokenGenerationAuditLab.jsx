import React, { useMemo } from 'react';
import {
  decodeStepFloor, eosStats, errorCompounding, evictionStats, kvBytesPerToken,
  logitsHead, loopCost, paddingWaste, prefillFloor, staticBatchUtilisation,
} from './tokenGenerationAuditModel.js';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

function Card({ title, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-cyan-700">{title}</strong>
      {children}
    </div>
  );
}

export default function TokenGenerationAuditLab() {
  const data = useMemo(() => ({
    loop: loopCost({ promptTokens: 1000, generatedTokens: 100 }),
    kvPerToken: kvBytesPerToken({ layers: 32, kvDim: 1024, bytesPerElement: 2 }),
    decode: decodeStepFloor({ parameters: 7e9, bytesPerParameter: 2, bandwidthBytesPerSecond: 2e12 }),
    decodeBatched: decodeStepFloor({ parameters: 7e9, bytesPerParameter: 2, bandwidthBytesPerSecond: 2e12, batchSize: 32 }),
    prefill: prefillFloor({ parameters: 7e9, promptTokens: 4000, flopsPerSecond: 500e12 }),
    clean99: errorCompounding({ stayOnTrack: 0.99, steps: 50 }),
    clean95: errorCompounding({ stayOnTrack: 0.95, steps: 50 }),
    eos: eosStats({ eosProbability: 0.02, cap: 128 }),
    eviction: evictionStats({ window: 4096, totalTokens: 6000 }),
    padding: paddingWaste([128, 1024, 256, 512]),
    staticBatch: staticBatchUtilisation([10, 100]),
    head: logitsHead({ vocabulary: 128256, hiddenDim: 4096, bytesPerElement: 2 }),
  }), []);

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-lg font-black text-slate-950">Audit plate: one token, full price</h3>
        <p className="mt-1 max-w-4xl text-sm leading-6 text-slate-700">
          The loop above uses scripted stand-in logits so the mechanics stay visible; it is not a trained
          model. Every number below is computed exactly from the stated sizes. The sampling filters themselves
          are audited in the sampling-strategies lesson; cache bytes and eviction damage in kv-cache; serving
          throughput in efficient-llm-serving.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Prefill pays once, decode pays per token">
          A 1,000-token prompt scores {data.loop.prefillPairs.toLocaleString()} causal attention pairs in
          prefill. The next 99 tokens add {data.loop.decodePairs.toLocaleString()} decode pairs — the first
          generated token comes out of prefill, so 100 tokens need 99 decode steps, not 100. Recomputing the
          whole context each step would score {data.loop.pairRatio.toFixed(0)}× the pairs and process{' '}
          {data.loop.rowRatio.toFixed(0)}× the rows. That ratio is what the KV cache buys.
        </Card>
        <Card title="Decode is bandwidth, prefill is compute">
          A 7B model in bf16 is 14 GB of weights re-read every decode step: at 2 TB/s the step floor is{' '}
          {(data.decode.seconds * 1000).toFixed(0)} ms, capping one sequence near{' '}
          {data.decode.maxTokensPerSecondPerSequence.toFixed(0)} tokens/s however fast the arithmetic is
          (intensity {data.decode.arithmeticIntensity.toFixed(0)} FLOP/byte). Batching 32 sequences reads the
          same weights once, lifting intensity to {data.decodeBatched.arithmeticIntensity.toFixed(0)}.
          Prefill is the opposite regime: 4,000 prompt tokens are {(data.prefill.flops / 1e12).toFixed(0)} TFLOP
          of dense work, about {(data.prefill.seconds * 1000).toFixed(0)} ms at 500 TFLOP/s before attention —
          that is time to first token.
        </Card>
        <Card title="The cache is re-read, not just stored">
          At 32 layers and KV width 1,024 in bf16, each token writes {(data.kvPerToken / 1024).toFixed(0)} KiB
          of K/V; an 8,192-token context holds 1 GiB per sequence, and every decode step reads all of it again.
          Caching removes recomputation, not attention: decode cost per token still grows linearly with context.
        </Card>
        <Card title="Errors compound, nothing is taken back">
          If each token keeps the continuation on track with probability 0.99, a clean 50-token run is only{' '}
          {pct(data.clean99.cleanRun)} likely; at 0.95 per token it is {pct(data.clean95.cleanRun)}. The sampled
          token becomes context, so the model conditions on its own mistake — there is no backspace in the loop,
          which is why exposure bias and self-consistency exist.
        </Card>
        <Card title="Stopping is a probability, the cap is a truncation">
          With EOS probability 0.02 per step the expected length is {data.eos.expectedLength.toFixed(0)} tokens,
          but {pct(data.eos.hitCap)} of runs still hit a 128-token cap mid-thought. A stop reason of
          “length” is not a finished answer, and a stop string split across two tokens is never seen by a
          per-token check — stop handling belongs in the loop, not the model.
        </Card>
        <Card title="Context window eviction is silent amnesia">
          A 4,096-token window holding 6,000 tokens of prompt plus generation has evicted{' '}
          {data.eviction.evicted.toLocaleString()} tokens ({pct(data.eviction.evictedFraction)} of the
          conversation), usually the instructions at the start. Nothing in the logits announces the loss; the
          model answers from what remains. Keeping attention-sink tokens or summarising is a policy choice the
          loop must make explicitly.
        </Card>
        <Card title="Batching wastes slots twice">
          Padding prompts of 128/1,024/256/512 tokens to one rectangle wastes {pct(data.padding.wasteFraction)}{' '}
          of the positions. In decode, a static batch pairing a 10-token answer with a 100-token one runs at{' '}
          {pct(data.staticBatch.utilisation, 0)} slot utilisation — finished sequences idle until the longest
          ends. Continuous batching refills slots per step; that, not faster arithmetic, is most of serving
          throughput.
        </Card>
        <Card title="Logits are a wide, expensive output">
          The unembedding for a 128,256-token vocabulary at width 4,096 is{' '}
          {(data.head.parameters / 1e6).toFixed(0)}M parameters, and each step produces{' '}
          {(data.head.bytesPerToken / 1024).toFixed(0)} KiB of bf16 logits per sequence. Shipping full logits to
          the CPU to sample there can cost more than the sampling; production loops filter on the GPU and return
          one token id. The distribution you sample from is the end of this pipe — see sampling-strategies for
          what temperature and truncation do to it.
        </Card>
        <Card title="Check: where did the time go?">
          Users see a fast first token, then slow typing, and blame the sampler. Which phase is actually slow?
          Decode: each token re-reads all weights and the whole KV cache for one row of arithmetic, so typing
          speed is bandwidth-bound and barely moves with temperature or top-p. Prefill speed sets the first
          token; batching, not sampling settings, sets the rest.
        </Card>
      </div>
    </section>
  );
}
