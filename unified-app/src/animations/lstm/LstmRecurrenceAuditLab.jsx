import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  forgetBiasFor,
  forgetHalfLife,
  freeRunningExact,
  rnnGradientFactor,
  superpositionSnr,
  truncatedGradient,
  truncatedPairShare,
} from './lstmModel.js';

function fmt(value) {
  if (!Number.isFinite(value)) return '∞';
  if (value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 10000)) return value.toExponential(2);
  return value.toFixed(3);
}

function Row({ label, value, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="font-mono text-sm font-bold text-slate-950">{value}</span>
      {note ? <span className="w-full text-xs leading-5 text-slate-500">{note}</span> : null}
    </div>
  );
}

export default function LstmRecurrenceAuditLab() {
  const [weight, setWeight] = useState(0.9);
  const [window, setWindow] = useState(10);
  const [accuracy, setAccuracy] = useState(0.98);
  const [items, setItems] = useState(129);

  const rows = useMemo(() => ({
    vanish: rnnGradientFactor(weight, 50),
    saturated: rnnGradientFactor(1.1, 50, 0.9),
    halfLife99: forgetHalfLife(0.99),
    bias99: forgetBiasFor(0.99),
    truncGrad: truncatedGradient(0.99, 50, window),
    pairShare: truncatedPairShare(100, window),
    exact: freeRunningExact(accuracy, 50),
    snr: superpositionSnr(128, items),
  }), [accuracy, items, weight, window]);

  return (
    <section className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-rose-700">
        <AlertTriangle size={16} />Recurrence audit
      </div>
      <h2 className="mt-1 text-xl font-black text-slate-950">Gates soften the Jacobian problem; they do not repeal it</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        A vanilla RNN multiplies its gradient by a·(1−h²) every step. Below 1 that product vanishes,
        above 1 it explodes, and tanh saturation shrinks it either way. The LSTM cell path replaces
        that factor with the forget gate — better, but still a product, and training choices around
        it (truncation, teacher forcing, fixed state size) each cut memory in their own way.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-bold text-slate-700" htmlFor="lstm-rnn-weight">
            Vanilla RNN weight a = {weight.toFixed(2)}
            <input id="lstm-rnn-weight" type="range" min="0.7" max="1.2" step="0.01" value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
          </label>
          <Row label="Gradient factor after 50 steps (h≈0)" value={fmt(rows.vanish)} note="a=0.9 leaves 0.005; a=1.1 gives 117. There is no stable middle except exactly 1." />
          <Row label="Same, a=1.1 but saturated h=0.9" value={fmt(rows.saturated)} note="Saturation multiplies by (1−h²)=0.19 per step, so a driven tanh RNN vanishes even with a>1." />
          <Row label="Forget gate 0.99: memory half-life" value={`${rows.halfLife99.toFixed(1)} steps`} note={`Reaching f=0.99 from bias alone needs a forget bias of ${rows.bias99.toFixed(2)}; f=0.95 halves in 13.5 steps.`} />
        </div>

        <div className="rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-bold text-slate-700" htmlFor="lstm-trunc-window">
            Truncated BPTT window = {window} steps
            <input id="lstm-trunc-window" type="range" min="1" max="60" step="1" value={window} onChange={(e) => setWindow(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
          </label>
          <Row label="Gradient for a dependency 50 steps back (f=0.99)" value={fmt(rows.truncGrad)} note="Outside the window the gradient is exactly zero, not small. The model cannot learn what truncation cuts." />
          <Row label="Share of position pairs inside the window (length 100)" value={`${(rows.pairShare * 100).toFixed(1)}%`} note="A 10-step window covers under a fifth of all earlier–later pairs." />
        </div>

        <div className="rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-bold text-slate-700" htmlFor="lstm-step-accuracy">
            Per-step accuracy under teacher forcing = {(accuracy * 100).toFixed(0)}%
            <input id="lstm-step-accuracy" type="range" min="0.9" max="0.999" step="0.001" value={accuracy} onChange={(e) => setAccuracy(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
          </label>
          <Row label="Free-running: still exactly on track after 50 steps" value={`${(rows.exact * 100).toFixed(1)}%`} note="Training always feeds the true previous token; generation feeds its own output, so small errors compound into inputs never seen in training. That gap is exposure bias." />
        </div>

        <div className="rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-bold text-slate-700" htmlFor="lstm-state-items">
            Items superposed in a 128-wide state = {items}
            <input id="lstm-state-items" type="range" min="2" max="1025" step="1" value={items} onChange={(e) => setItems(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
          </label>
          <Row label="Retrieval signal-to-noise ratio" value={fmt(rows.snr)} note="All history must fit one fixed vector. Storing as many items as dimensions already gives SNR 1; eight times more gives 0.35. Attention avoids this by keeping every position addressable." />
        </div>
      </div>

      <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-950">
        <strong>Check:</strong> a dependency sits 50 steps back, the forget gate is 0.99, and training
        truncates BPTT at 10 steps. How much gradient reaches it? Exactly zero — truncation cuts the
        path entirely, whatever the gate would have retained (0.99⁵⁰ ≈ 0.61).
      </p>
    </section>
  );
}
