import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CHECKED, MODELS, decodeFlopsPerToken, decodeReads, kvBytes, kvElements,
  mhaKvElements, modelById, paramBreakdown, trainingFlops, weightBytes,
} from './architectureModel';

const B = (x, d = 1) => (x === null || x === undefined ? 'undisclosed' : `${x.toFixed(d)}B`);
const GB = (bytes) => (bytes === null ? 'undisclosed' : `${(bytes / 1e9).toFixed(1)} GB`);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const disclosed = MODELS.filter((m) => m.config);

export default function FrontierLlmArchitectureOverview() {
  const [modelId, setModelId] = useState('deepseek-v3');
  const [contextK, setContextK] = useState(128);
  const [bytesPerParam, setBytesPerParam] = useState(1);
  const context = contextK * 1024;
  const model = modelById(modelId);
  const p = paramBreakdown(model);

  const rows = useMemo(() => MODELS.map((m) => ({
    model: m,
    p: paramBreakdown(m),
    kv: kvElements(m, context),
    kvGB: kvBytes(m, context) === null ? null : kvBytes(m, context) / 1e9,
  })), [context]);

  const reads = decodeReads(model, { context, bytesPerParam });
  const flops = decodeFlopsPerToken(model, context);
  const qwen32 = modelById('qwen3-32b');
  const mhaCounterfactualGB = (mhaKvElements(qwen32, context) * 2) / 1e9;
  const gqaGB = kvBytes(qwen32, context) / 1e9;

  return (
    <div className="space-y-6">
      <Plate
        label="Frontier architectures"
        title="Total, active and cached are three different numbers"
        note={`A frontier architecture is a set of answers to three budgets: how many parameters exist (memory), how many a token touches (compute), and how much state each token leaves behind (KV cache). This page computes all three from published configs — Qwen3, gpt-oss, DeepSeek-V3 and Llama 4 Maverick config.json files checked ${CHECKED} — and rebuilds each vendor's reported total from the dimensions. Closed frontier models publish no config, so their row is nulls: any parameter count you have read for them is a rumour, and the honest entry is "undisclosed".`}
      >
        <Formula lines={[
          'total = embedding + lm_head + attention + dense MLP + all experts',
          'active = total - inactive experts   (embedding/head convention varies by vendor)',
          'KV/token: GQA = layers x 2 x kv_heads x head_dim · MLA = layers x (latent + rope key)',
          'decode reads/token (batch 1) = active weight bytes + whole KV cache bytes',
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Model</th><th className="py-1 pr-4">Design</th>
                <th className="py-1 pr-4">Total (computed / reported)</th>
                <th className="py-1 pr-4">Active (computed / reported)</th>
                <th className="py-1 pr-4">Active share</th>
                <th className="py-1">Embedding + head share</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {rows.map(({ model: m, p: bp }) => (
                <tr key={m.id} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{m.name}{m.year ? ` (${m.year})` : ''}</td>
                  <td className="py-1 pr-4 font-sans">{m.kind}</td>
                  <td className="py-1 pr-4">{bp ? `${B(bp.total)} / ${B(m.reported.totalB, 0)}` : 'undisclosed'}</td>
                  <td className="py-1 pr-4">{bp ? `${B(bp.active)} / ${B(m.reported.activeB)}` : 'undisclosed'}</td>
                  <td className="py-1 pr-4">{bp ? pct(bp.activeShare) : '—'}</td>
                  <td className="py-1">{bp ? pct(bp.embeddingShare) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Reading the table">
          Computed totals land within 0.2% of reported — the configs are
          the architecture, norms and biases are rounding. Active counts
          differ by convention: gpt-oss reports 5.1B, which is the
          computed 5.7B minus its embedding matrix. Before comparing two
          vendors' "active" numbers, ask what they excluded. And a dense
          32B touches 100% of itself per token while DeepSeek-V3 touches
          5.6% of 671B — more compute per token than the dense model,
          from a tower twenty times taller.
        </Note>
      </Plate>

      <Plate
        label="Calculator"
        title="Pick a model, a context and a precision — find the bottleneck"
        note="Weight memory scales with total parameters and bytes per parameter. KV memory scales with context and the attention layout, not with model size. Decode at batch 1 is memory-bound: each token reads the active weights once and the whole cache once, so whichever byte count is larger is the wall. Move the context until the cache read passes the weight read — that crossover is where long-context serving stops being about the model and starts being about the state."
      >
        <ControlBench label="Model and serving regime">
          <div className="flex flex-wrap gap-2">
            {disclosed.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={modelId === m.id}
                onClick={() => setModelId(m.id)}
                className={`rounded border px-3 py-1 text-sm ${modelId === m.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {m.name}
              </button>
            ))}
          </div>
          <Slider label="Context (K tokens)" value={contextK} min={4} max={256} step={4} onChange={setContextK} help={`${context.toLocaleString()} tokens`} />
          <Slider label="Bytes per weight" value={bytesPerParam} min={0.5} max={2} step={0.5} onChange={setBytesPerParam} format={(v) => `${v} B`} help="0.5 ≈ fp4, 1 = fp8/int8, 2 = bf16" />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Weight memory (total)', value: GB(weightBytes(model, bytesPerParam)), detail: `${B(p.total)} params — MoE sparsity does not shrink this` },
            { label: 'KV cache at this context', value: GB(kvBytes(model, context)), detail: 'bf16 cache, one sequence' },
            { label: 'Active weight read / token', value: GB(reads.activeWeightBytes), detail: `${B(p.active)} active params` },
            { label: 'KV read share of decode traffic', value: pct(reads.kvShare, 0), detail: `crossover near ${Math.round(reads.crossoverContext / 1024)}K tokens at this precision` },
            { label: 'Decode FLOPs / token', value: `${(flops.total / 1e9).toFixed(0)} GFLOP`, detail: `weights ${(flops.weights / 1e9).toFixed(0)} + attention over prefix ${(flops.attention / 1e9).toFixed(1)}` },
          ]}
        />
        {disclosed.map((m) => {
          const r = decodeReads(m, { context, bytesPerParam });
          return (
            <BarTrack
              key={m.id}
              label={`${m.name}: KV is ${pct(r.kvShare, 0)} of batch-1 decode reads at ${contextK}K context`}
              value={pct(r.kvShare, 0)}
              width={r.kvShare * 100}
              tone="accent"
            />
          );
        })}
      </Plate>

      <Plate
        label="Attention layout"
        title="The cache is an architecture choice, not a size consequence"
        note="KV bytes per token are set by layers × kv heads × head dim (GQA), by the latent width (MLA), or capped by a sliding window — none of which track total parameters. The smallest model here has the largest cache per token; gpt-oss alternates sliding-window layers (window 128) with full layers, so half its layers stop growing almost immediately. The counterfactual row shows Qwen3-32B with classic MHA: GQA's 8-of-64 sharing is an 8x cache cut bought at training time."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Model</th><th className="py-1 pr-4">Layers × hidden</th>
                <th className="py-1 pr-4">Attention</th><th className="py-1 pr-4">KV KiB / token</th>
                <th className="py-1">KV at {contextK}K context</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {rows.filter((r) => r.p).map(({ model: m, kv, kvGB }) => (
                <tr key={m.id} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{m.name}</td>
                  <td className="py-1 pr-4">{m.config.layers} × {m.config.hidden}</td>
                  <td className="py-1 pr-4 font-sans">
                    {m.config.attention === 'mla'
                      ? `MLA latent ${m.config.kvLoraRank}+${m.config.qkRopeDim}`
                      : `GQA ${m.config.heads}q/${m.config.kvHeads}kv${m.config.slidingLayers ? `, ${m.config.slidingLayers} sliding` : ''}`}
                  </td>
                  <td className="py-1 pr-4">{((kv.marginalPerToken * 2) / 1024).toFixed(0)}</td>
                  <td className="py-1">{kvGB.toFixed(1)} GB</td>
                </tr>
              ))}
              <tr className="border-b border-slate-200 text-slate-500">
                <td className="py-1 pr-4 font-sans">Qwen3-32B if MHA (counterfactual)</td>
                <td className="py-1 pr-4">64 × 5120</td>
                <td className="py-1 pr-4 font-sans">MHA 64q/64kv</td>
                <td className="py-1 pr-4">{((64 * 2 * 64 * 128 * 2) / 1024).toFixed(0)}</td>
                <td className="py-1">{mhaCounterfactualGB.toFixed(0)} GB vs {gqaGB.toFixed(0)} GB actual</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Note label="Depth, width, vocab">
          Depth is sequential latency, width is parallel work: gpt-oss is
          36 wide layers, Qwen3-235B is 94 narrower ones, so the 235B
          model has 2.6x the serial steps per token. Vocab is the quiet
          tax: gpt-oss carries a 201k vocab on a 2880 hidden size, so
          embedding + head are 20% of its active parameters — every token
          pays a 201k-way classification. The same matrices are 0.3% of
          DeepSeek-V3. Small-and-wide models are vocab-bound; large MoEs
          are expert-storage-bound.
        </Note>
      </Plate>

      <Plate
        label="Scaling"
        title="Training pays for active, serving pays for total, context pays for cache"
        note="Training compute follows the 6·N·D rule with N = active parameters: DeepSeek-V3's reported 14.8T training tokens at 37B active is about 3.3e24 FLOPs, consistent with its reported 2.79M H800 GPU-hours at realistic utilisation — the MoE discount is real for training. Serving reverses it: the full 671B must sit in memory (671 GB at fp8) even though 37B compute per token, and expert parallelism turns routing into network traffic. Context is a third axis again: cache bytes grow linearly and are re-read every token, so at 128K the dense 32B already spends half its decode traffic re-reading its own past."
      >
        <Readouts
          items={[
            { label: 'V3 training estimate', value: `${trainingFlops(37, 14.8e12).toExponential(1)} FLOPs`, detail: '6 × 37B active × 14.8T reported tokens — an estimate, not a measurement' },
            { label: 'V3 weights at fp8', value: GB(weightBytes(modelById('deepseek-v3'), 1)), detail: 'before any KV cache; sparsity buys compute, not memory' },
            { label: 'Dense 32B KV at 128K', value: `${(kvBytes(qwen32, 131072) / 1e9).toFixed(0)} GB`, detail: 'one sequence, bf16 — batching multiplies this, weights do not multiply' },
          ]}
        />
        <Note label="Check question">
          A vendor announces a 1T-parameter model, 30B active, 1M context.
          Name the three questions that decide whether it serves well.
          First, memory: 1T weights at your precision, plus KV per token
          times 1M times concurrent sequences — which attention layout
          sets that second term? Second, convention: does "30B active"
          include embedding and head, and at what batch does expert
          traffic saturate the interconnect? Third, disclosure: is there
          a config, or is every number a press release? Siblings: moe for
          routing, grouped-query-attention and multi-head-latent-attention
          for cache layouts, efficient-llm-serving for the roofline,
          frontier-evaluation-safety for what benchmarks do not tell you.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="frontier-llm-architecture-overview" title="Frontier architecture check" />
    </div>
  );
}
