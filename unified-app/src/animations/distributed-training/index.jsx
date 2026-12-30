import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { evaluate, pipelineSchedule } from './distributedModel.js';

const fmt = (v, d = 2) => v.toFixed(d);
const pct = (v) => `${(v * 100).toFixed(0)}%`;
const STRATEGY_LABELS = {
  data: 'data parallel (replicated)',
  zero1: 'ZeRO-1 (shard optimizer)',
  zero2: 'ZeRO-2 (+ shard gradients)',
  zero3: 'ZeRO-3 / FSDP (shard all)',
  tensor: 'tensor parallel (idealised)',
  pipeline: 'pipeline parallel (idealised)',
};

export default function DistributedTraining() {
  const [paramsB, setParamsB] = useState(70);
  const [gpus, setGpus] = useState(64);
  const [bandwidthGBs, setBandwidthGBs] = useState(50);
  const [stages, setStages] = useState(8);
  const [microbatches, setMicrobatches] = useState(8);
  const [showAnswer, setShowAnswer] = useState(false);

  const e = useMemo(
    () => evaluate({ paramsB, gpus, bandwidthGBs, stages, microbatches }),
    [paramsB, gpus, bandwidthGBs, stages, microbatches],
  );
  const schedule = useMemo(
    () => pipelineSchedule(stages, microbatches),
    [stages, microbatches],
  );

  // Chart: GPipe schedule grid, stage x time slot. Filled cells work,
  // empty cells are the bubble. Bubble fraction is (p-1)/(m+p-1).
  const slots = microbatches + stages - 1;
  const W = 720; const H = 300; const padL = 72; const padR = 16; const padT = 36;
  const cellW = (W - padL - padR) / slots;
  const cellH = Math.min(24, (H - padT - 40) / stages);
  const stageColors = ['#2563eb', '#059669', '#c026d3', '#d97706', '#0891b2', '#7c3aed', '#db2777', '#65a30d'];

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Distributed training parallelism"
        title="Parallelism moves the bottleneck; it does not remove it"
        note="Exact accounting, no cluster simulated. Stated assumptions: mixed-precision Adam state is 16 bytes per parameter (bf16 weights 2, bf16 gradients 2, fp32 master 4, Adam moments 8), activations and transient buffers excluded so memory is a floor; ring all-reduce moves 2(N-1)/N times the gradient bytes per GPU with 5 microsecond latency steps; compute is 6 x params x tokens FLOPs at a stated 989 TFLOPS bf16 peak per GPU; communication is not overlapped with compute, so efficiencies are lower bounds and MFU an upper bound. At the defaults (70B, 64 GPUs, 1M tokens per step, 50 GB/s inter-node) replicated state is 1,120 GB per GPU, ZeRO-1 and ZeRO-2 can never fit 80 GB at any degree, ZeRO-3 needs degree 14 and holds 17.5 GB at 64, and the gradient all-reduce (276 GB per GPU, 5.5 s) nearly matches compute (6.6 s) for 55% efficiency. Tensor and pipeline sharding are idealised as perfectly even. Neighbours: training-loop-dynamics, scaling-laws, efficient-llm-serving, moe."
      >
        <Steps items={[
          { title: 'Memory is the first wall', body: 'Adam training state is about 16 bytes per parameter, so a 70B model carries 1,120 GB before activations. Data parallelism replicates all of it on every GPU. ZeRO shards progressively more: optimizer state, then gradients, then weights too. ZeRO-1 still leaves weights plus gradients (4 B/param, 280 GB at 70B) replicated, so no degree of ZeRO-1 or ZeRO-2 ever fits an 80 GB GPU at 70B; ZeRO-3/FSDP fits from degree 14.', pass: true },
          { title: 'Each axis pays a different tax', body: 'Data parallel all-reduces gradients once per step. Tensor parallel all-reduces activations four times per layer per microbatch, so it belongs inside the NVLink node. Pipeline parallel sends small activation tensors between stages but idles in a bubble of (p-1)/(m+p-1). Expert parallel (MoE) all-to-alls tokens to experts. Real frontier runs compose axes: tensor inside the node, pipeline across nodes, data/ZeRO over replicas.', pass: true },
          { title: 'All-reduce bytes saturate; compute does not', body: 'Ring all-reduce moves 2(N-1)/N times the message per GPU, approaching twice the gradient size and then stopping. At fixed global batch, compute per GPU falls as 1/N while communication stays put, so strong scaling collapses: 8x the GPUs here buys under 2x step time and efficiency falls from 55% to 13%. Weak scaling (batch grows with GPUs) holds efficiency because compute per GPU is constant.', pass: true },
          { title: 'Synchrony taxes scale twice', body: 'A synchronous step ends when the slowest GPU ends. With per-GPU step times lognormal at sigma 0.1, the expected max already costs about 13% at 8 GPUs and about 28% at 1,024, before any communication. One GPU running at half speed halves the whole job however many GPUs join. MFU folds all of this into achieved over peak FLOPs; the accounting here bounds it, real kernels and overlap decide where inside the bound you land.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Pipeline schedule grid: stages against time slots, filled cells are microbatches at work, empty cells are the pipeline bubble">
          <text x={padL} y={20} fontSize="12" fill="#0f172a">{`pipeline schedule: ${stages} stages, ${microbatches} microbatches, bubble ${pct(e.bubble)} of slots idle`}</text>
          {schedule.map((row) => (
            <g key={row.stage}>
              <text x={padL - 8} y={padT + row.stage * cellH + cellH / 2 + 4} textAnchor="end" fontSize="12" fill="#334155">{`stage ${row.stage}`}</text>
              {row.cells.map((micro, t) => (
                <rect key={t} x={padL + t * cellW + 0.5} y={padT + row.stage * cellH + 1}
                  width={Math.max(cellW - 1, 1)} height={cellH - 2}
                  fill={micro >= 0 ? stageColors[row.stage % stageColors.length] : '#e2e8f0'}
                  opacity={micro >= 0 ? 0.85 : 1} />
              ))}
            </g>
          ))}
          <text x={padL} y={padT + stages * cellH + 22} fontSize="11" fill="#475569">time slots (forward pass; backward mirrors it) — grey cells are paid-for GPUs idling in the bubble</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Parameters (billions)" value={paramsB} min={1} max={405} step={1} format={(v) => `${v.toFixed(0)}B`}
            help="Model size. Memory scales linearly; so do gradient bytes and compute." onChange={setParamsB} />
          <Slider label="GPUs in the group" value={gpus} min={1} max={512} step={1} format={(v) => v.toFixed(0)}
            help="Degree for sharding and data-parallel width. Watch ZeRO memory fall and all-reduce bytes saturate." onChange={setGpus} />
          <Slider label="Effective bandwidth (GB/s)" value={bandwidthGBs} min={10} max={450} step={10} format={(v) => v.toFixed(0)}
            help="50 is inter-node InfiniBand-class, 450 NVLink-class effective. The same job is compute-bound on one and communication-bound on the other." onChange={setBandwidthGBs} />
          <Slider label="Pipeline stages" value={stages} min={1} max={16} step={1} format={(v) => v.toFixed(0)}
            help="Layers split across stages. More stages shard memory further and grow the bubble." onChange={setStages} />
          <Slider label="Microbatches" value={microbatches} min={1} max={128} step={1} format={(v) => v.toFixed(0)}
            help="More microbatches shrink the bubble fraction and grow activation memory in flight, which this accounting excludes." onChange={setMicrobatches} />
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Model state per GPU by strategy (floor, no activations)',
            value: Object.entries(e.memory).map(([s, m]) => `${STRATEGY_LABELS[s].split(' (')[0]} ${fmt(m.gb, m.gb < 10 ? 1 : 0)} GB`).join(' · '),
            detail: `At ${paramsB}B on ${gpus} GPUs: replicated state is ${fmt(e.memory.data.gb, 0)} GB per GPU. ZeRO-1 asymptotes at weights plus gradients (4 B/param) and ZeRO-2 at weights (2 B/param), so at 70B neither fits 80 GB at any degree (floors 280 GB and 140 GB); ZeRO-3/FSDP divides everything and fits from degree ${e.memory.zero3.minDegree === Infinity ? 'beyond reach' : e.memory.zero3.minDegree}. The design rule here picks ${e.choice}. FSDP pays for sharding with all-gathers of weights before each layer computes, a transient buffer this floor excludes.`,
          },
          {
            label: 'One synchronous step: compute vs gradient all-reduce',
            value: `compute ${fmt(e.step.computeSeconds)} s · all-reduce ${fmt(e.step.allReduceGB, 0)} GB in ${fmt(e.step.commSeconds)} s · efficiency ${pct(e.step.efficiency)}`,
            detail: `1M tokens at ${paramsB}B is 6 x params x tokens FLOPs; spread over ${gpus} GPUs at the stated peak that is ${fmt(e.step.computeSeconds)} s of compute. The ring all-reduce moves 2(N-1)/N times the bf16 gradients per GPU: ${fmt(e.step.allReduceGB, 0)} GB, ${fmt(e.step.commSeconds)} s at ${bandwidthGBs} GB/s with no overlap assumed. Efficiency (and the MFU upper bound) is ${pct(e.step.efficiency)} here and ${pct(e.stepNvlink.efficiency)} at NVLink-class 450 GB/s. Overlap and gradient bucketing move real jobs up from this bound; kernel inefficiency moves them down.`,
          },
          {
            label: 'Strong vs weak scaling from here (8x GPUs)',
            value: `strong efficiency ${pct(e.strong8.efficiency)} · weak efficiency ${pct(e.weak8.efficiency)} · weak throughput ${fmt(e.weak8.tokensPerSecond / 1000, 0)}k tok/s`,
            detail: `Same global batch on 8x GPUs: compute divides by 8 but all-reduce bytes barely move (they saturate at twice the gradient size), so step time only falls from ${fmt(e.step.stepSeconds)} s to ${fmt(e.strong8.stepSeconds)} s and efficiency collapses to ${pct(e.strong8.efficiency)}. Grow the batch 8x instead and efficiency holds at ${pct(e.weak8.efficiency)} with throughput up about 8x — but the larger batch is a different optimisation problem, not a free lunch (see training-loop-dynamics). Latency adds 2(N-1) steps per all-reduce, which eventually taxes even weak scaling.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Pipeline bubble',
            value: `${stages} stages, ${microbatches} microbatches: ${pct(e.bubble)} idle · 8x microbatches: ${pct(e.bubbleMany)}`,
            detail: `GPipe-style bubble fraction is (p-1)/(m+p-1): at 8 stages and 8 microbatches, 7 of 15 slots idle per stage, 47% of paid GPU time. Eight times the microbatches cuts it to about 10%, paid in activation memory for microbatches in flight and in smaller, less efficient kernels. Interleaved (virtual-stage) schedules shrink the bubble at extra communication. The bubble is why pipeline degree is usually the smallest axis that makes memory fit.`,
          },
          {
            label: 'Tensor parallel: communication every layer',
            value: `${e.tp.allReduces} all-reduces per microbatch · ${fmt(e.tp.bytesPerGpuGB, 1)} GB per GPU · ${fmt(e.tp.seconds, 3)} s at 450 GB/s, ${fmt(e.tpSlow.seconds)} s at ${bandwidthGBs} GB/s`,
            detail: `An 80-layer, hidden-8192 shape at tensor degree 8 all-reduces activations 4 times per layer per microbatch (Megatron f/g operators, forward and backward): 320 collectives moving about 38 GB per GPU for a 4,096-token microbatch. That is about half the microbatch compute time on NVLink-class bandwidth and several times compute at inter-node bandwidth. Tensor parallelism is therefore confined to the node, and its degree is capped by node size; pipeline and data axes cross nodes because they communicate once per microbatch or once per step.`,
          },
          {
            label: 'Straggler tax (seeded, sigma 0.1 lognormal step times)',
            value: `8 GPUs efficiency ${pct(e.stragglerSmall.efficiency)} · 1,024 GPUs ${pct(e.stragglerLarge.efficiency)}`,
            detail: 'Synchronous training steps at the speed of the slowest GPU. Even with identical mean step times and modest 10% lognormal spread, the expected maximum costs about 13% at 8 GPUs and about 28% at 1,024 — pure synchrony tax, before communication. Thermal throttling, a noisy neighbour or one degraded link makes a persistent straggler, and a GPU at half speed halves the job at any scale. This is why MFU decays with scale even when the accounting says it should not.',
          },
        ]}
        />
        <Formula lines={[
          'Adam state ≈ 16 B/param: weights 2 + gradients 2 + master 4 + moments 8 (activations extra)',
          'ZeRO-1: 4 + 12/N · ZeRO-2: 2 + 14/N · ZeRO-3/FSDP: 16/N bytes per param per GPU',
          'Ring all-reduce per GPU: 2(N−1)/N × message bytes, in 2(N−1) latency steps',
          'Pipeline bubble: (p−1)/(m+p−1) for p stages and m microbatches',
          'Compute ≈ 6·params·tokens FLOPs; MFU = achieved FLOPs / (GPUs × peak)',
        ]}
        />
        <Note tone="accent" label="Check" title="ZeRO-1 on enough GPUs will eventually fit a 70B model on 80 GB cards. True?">
          <p>{showAnswer
            ? 'False. ZeRO-1 shards only optimizer state; weights plus gradients stay replicated at 4 bytes per parameter, a 280 GB floor at 70B however large N grows. ZeRO-2 floors at 140 GB. Only sharding the weights themselves (ZeRO-3/FSDP, from degree 14) or splitting the model (tensor/pipeline) fits 70B state on 80 GB — and activations still have to fit on top.'
            : 'Use the memory readout and raise the GPU slider before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../training-loop-dynamics">training loop dynamics</a>,{' '}
          <a href="../scaling-laws">scaling laws</a>,{' '}
          <a href="../efficient-llm-serving">efficient LLM serving</a> and{' '}
          <a href="../moe">mixture of experts</a>.
        </p>
      </Plate>
    </div>
  );
}
