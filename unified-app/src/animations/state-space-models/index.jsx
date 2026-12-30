import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { SEQUENCE_LENGTH, TARGET_POS, buildSsmLab } from './ssmModel.js';

const W = 720;
const H = 360;

export default function StateSpaceModels() {
  const [delta, setDelta] = useState(0.2);
  const [stateSize, setStateSize] = useState(16);
  const [mode, setMode] = useState('selective');
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(() => buildSsmLab({ delta, stateSize, mode }), [delta, stateSize, mode]);
  const kernelMax = Math.max(...a.kernel);
  const stateMax = Math.max(0.01, ...a.main.states.flatMap((row) => row.map(Math.abs)));
  const cellW = (W - 90) / SEQUENCE_LENGTH;
  const cellH = Math.min(13, 190 / stateSize);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="State-space models and Mamba" title="A fixed state that chooses what to remember"
        note="Exact diagonal SSM (S4/Mamba family, one channel): log-spaced mode rates, exact zero-order-hold discretization, a planted marked target at position 8 in 64 tokens of distractors. The marker is an input channel, so a selective step size may react to it. Recall error is the best possible linear readout of the target from the final state, computed exactly — generous to the fixed (LTI) system. HiPPO motivates the timescale spectrum; the real HiPPO matrix is not diagonal, and this real diagonal system is a disclosed stand-in. Neighbours: lstm, kv-cache, native-sparse-attention.">
        <Steps items={[
          { title: 'Discretize the ODE', body: 'h′ = Ah + Bx with step Delta becomes h ← abar·h + bbar·x. Delta is a timescale dial: small retains and ignores, large writes and forgets.', pass: true },
          { title: 'Fixed Delta is a convolution', body: 'With Delta, B, C fixed the recurrence is linear time-invariant: one kernel, computed by scan at decode or convolution/FFT in training.', pass: true },
          { title: 'Selectivity breaks that', body: 'Mamba makes Delta (and B, C) a function of the input. Content can now gate memory — and no fixed kernel can reproduce it.', pass: true },
          { title: 'State is fixed, KV grows', body: 'Decode keeps one state per channel per layer, independent of context. Attention keeps K and V for every token seen.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="State heatmap over time and the fixed convolution kernel">
          <text x={16} y={20} fontSize="12" fill="#334155">
            state by mode (rows, slow at top) and time — gold column is the marked target at position {TARGET_POS}
          </text>
          {a.main.states.map((row, t) => row.map((v, n) => (
            <rect key={`${t}-${n}`} x={70 + t * cellW} y={30 + n * cellH} width={Math.max(1, cellW - 0.5)} height={Math.max(1, cellH - 0.5)}
              fill={v >= 0 ? '#234b8f' : '#b03060'} fillOpacity={Math.min(1, Math.abs(v) / stateMax)} />
          )))}
          <rect x={70 + TARGET_POS * cellW} y={28} width={cellW} height={stateSize * cellH + 4} fill="none" stroke="#b8860b" strokeWidth="2" />
          <text x={16} y={52 + stateSize * cellH} fontSize="12" fill="#334155">
            fixed-Delta kernel K_j (weight of a token j steps ago) — selective mode has no such kernel
          </text>
          {a.kernel.map((k, j) => (
            <rect key={j} x={70 + j * cellW} y={240 - (k / kernelMax) * 70} width={Math.max(1, cellW - 0.5)} height={(k / kernelMax) * 70} fill="#64748b" />
          ))}
          <text x={16} y={268} fontSize="12" fill="#64748b">
            recall RMSE, best linear readout: selective {a.selective.recallRmse.toFixed(3)} vs fixed {a.lti.recallRmse.toFixed(3)} (prior sd 1)
          </text>
          <text x={16} y={292} fontSize="12" fill="#64748b">
            recurrence vs convolution max difference (fixed Delta): {a.convMaxDiff.toExponential(1)} · same values, marker moved, selective output moves by {a.markerMovedDiff.toFixed(3)}
          </text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Step size Delta" value={delta} min={0.02} max={1} step={0.01} format={(v) => v.toFixed(2)} help="Small Delta: retain and ignore. Large Delta: write and forget. Watch the kernel and horizon." onChange={setDelta} />
          <Slider label="State size N" value={stateSize} min={2} max={16} step={1} format={(v) => v.toFixed(0)} help="Modes per channel. Mamba uses 16; capacity for exact copy is capped by N." onChange={(v) => setStateSize(Math.round(v))} />
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Step size rule
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="selective">Selective (Delta from input, Mamba/S6)</option>
              <option value="lti">Fixed Delta (LTI, S4-style)</option>
            </select>
          </label>
        </div>
        <Readouts columns={4} items={[
          { label: 'Selective recall', value: `RMSE ${a.selective.recallRmse.toFixed(3)}`, detail: 'Delta is full on the marked token, then 100× smaller: abar ≈ 1 retains the state and bbar ≈ Delta ignores distractors. The target survives 55 steps of noise almost exactly.' },
          { label: 'Fixed-Delta recall', value: `RMSE ${a.lti.recallRmse.toFixed(3)}`, detail: 'Same state size, same Delta at the target, but every distractor also writes. Even the optimal linear readout of the final state barely beats the prior (sd 1): a fixed kernel cannot isolate content it cannot see.' },
          { label: 'Memory horizon', value: `${a.slowestHalfLife.toFixed(0)} steps`, detail: `Slowest mode half-life at this Delta; fastest mode ${a.fastestHalfLife.toFixed(2)} steps. Halving Delta doubles every horizon and halves each write — Delta trades retention against responsiveness, per token when selective.` },
          { label: 'Copy capacity', value: a.copy.map((c) => `${c.stored}:${c.rmse.toFixed(2)}`).join('  '), detail: `Exact copy RMSE for storing 4/8/16/32 values in an N=${stateSize} state through a generic projection. Exact while stored ≤ N, impossible beyond by rank — the fixed state is a hard capacity budget, unlike a KV cache that grows.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Decode state', value: `${(a.cost.ssmStateBytes / 1048576).toFixed(1)} MiB fixed`, detail: `32 layers, width 4096, N=${stateSize}, bf16. Attention KV at the same shape is ${(a.cost.kvBytesPerToken / 1024).toFixed(0)} KiB per token: crossover at ${a.cost.crossoverTokens} tokens, and ${(a.cost.kvBytesAtContext / 1073741824).toFixed(1)} GiB at 8192 context — ${(a.cost.kvBytesAtContext / a.cost.ssmStateBytes).toFixed(0)}× the SSM state.` },
          { label: 'Training form', value: 'scan or convolution', detail: 'Fixed Delta: the kernel is known before seeing data, so training is one causal convolution (FFT, near O(L log L)) and decode is the recurrence. Selective Delta depends on the input, so Mamba trains with a hardware-aware parallel scan instead — same recurrence, no kernel.' },
          { label: 'What selectivity costs', value: 'exact recall', detail: 'Attention can retrieve any past token exactly because it kept them all. A fixed state compresses history into N numbers per channel; selective gating decides what survives, but arbitrary exact recall beyond capacity is gone. Hybrids keep some attention layers for this reason.' },
        ]} />
        <Formula lines={[
          'Continuous:  h′(t) = A h(t) + B x(t),   y(t) = C h(t),   A diagonal with rates a_n < 0',
          'Zero-order hold:  abar = exp(Delta·a),   bbar = (abar − 1)/a · B   (Mamba kernel simplifies bbar ≈ Delta·B)',
          'Fixed Delta kernel:  K_j = C · abar^j · bbar,   y = K * x  (causal convolution)  =  recurrence, exactly',
          'Selective (S6):  Delta_t, B_t, C_t = functions of x_t   →   no fixed kernel exists',
          'Half-life of a mode:  ln 2 / (|a| · Delta) steps;   decode state = layers · width · N values, independent of L',
        ]} />
        <Note tone="accent" label="Check" title="A selective SSM and an LTI SSM have the same state size. Why can only one be trained as a convolution?">
          <p>{showAnswer
            ? `The LTI system's kernel K_j depends only on lag, so the whole sequence is one convolution — verified here to ${a.convMaxDiff.toExponential(1)}. Selective Delta_t depends on the input at each position: moving the marker while keeping every input value identical changes the selective output by ${a.markerMovedDiff.toFixed(3)}, which no fixed kernel can reproduce. Mamba therefore trains with a parallel scan of the recurrence itself.`
            : 'Ask what the kernel is allowed to depend on, then move the marker in your head while keeping the values fixed.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../lstm">LSTM gates and horizons</a>,{' '}
          <a href="../kv-cache">KV cache accounting</a> and{' '}
          <a href="../native-sparse-attention">native sparse attention</a>.
        </p>
      </Plate>
    </div>
  );
}
