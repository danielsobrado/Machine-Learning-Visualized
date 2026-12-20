import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { fullyMaskedRowExperiment, maskOrderExperiment } from './attentionMaskModel.js';

function formatWeights(weights) {
  return `[${weights.map((value) => (Number.isNaN(value) ? 'NaN' : value.toFixed(3))).join(', ')}]`;
}

export default function MaskOrderLab() {
  const [blockedScore, setBlockedScore] = useState(5);
  const [renormalise, setRenormalise] = useState(false);
  const [guarded, setGuarded] = useState(true);
  const [guess, setGuess] = useState(null);

  const result = useMemo(
    () => maskOrderExperiment({ scores: [3, 2, blockedScore], allowed: [true, true, false], values: [1, 3, 100] }),
    [blockedScore],
  );
  const shownNaive = renormalise ? result.renormalizedWeights : result.naiveWeights;
  const shownNaiveSum = shownNaive.reduce((sum, value) => sum + value, 0);
  const fullyMasked = useMemo(() => fullyMaskedRowExperiment(), []);

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-700" />
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-amber-700">Mask ordering failure lab</p>
          <h3 className="mt-1 text-xl font-black text-slate-950">Why the mask goes on before softmax</h3>
          <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
            Scores are [3, 2, blocked]. Drag the blocked token's score up: correct masking removes it before
            normalisation, so nothing changes. Zeroing after softmax lets the blocked score steal denominator
            mass — that stolen share is the leaked mass below, and the output shrinks toward zero even though
            the blocked value (100) never enters it.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm font-bold text-slate-700" htmlFor="blocked-score">
          Blocked token score: {blockedScore.toFixed(1)}
          <input
            id="blocked-score"
            min="-2"
            max="10"
            step="0.5"
            type="range"
            value={blockedScore}
            onChange={(event) => setBlockedScore(Number(event.target.value))}
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700">
          Renormalise after zeroing
          <input type="checkbox" checked={renormalise} onChange={(event) => setRenormalise(event.target.checked)} />
        </label>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-200 bg-white p-4">
          <div className="text-xs font-black uppercase tracking-wide text-emerald-700">Correct: mask → softmax</div>
          <div className="mt-2 font-mono text-sm text-slate-900">{formatWeights(result.correctWeights)}</div>
          <div className="mt-3 text-sm text-slate-700">Weight sum: <strong>{result.correctWeightSum.toFixed(3)}</strong></div>
          <div className="text-sm text-slate-700">Output: <strong>{result.correctOutput.toFixed(3)}</strong></div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-white p-4">
          <div className="text-xs font-black uppercase tracking-wide text-rose-700">
            {renormalise ? 'Softmax → zero → renormalise' : 'Wrong: softmax → zero forbidden'}
          </div>
          <div className="mt-2 font-mono text-sm text-slate-900">{formatWeights(shownNaive)}</div>
          <div className="mt-3 text-sm text-slate-700">Weight sum: <strong>{shownNaiveSum.toFixed(3)}</strong></div>
          <div className="text-sm text-slate-700">
            {renormalise
              ? 'Same visible distribution as the correct version — renormalising repairs it.'
              : <>Leaked mass: <strong>{(result.leakedMass * 100).toFixed(1)}%</strong> · Output: <strong>{result.naiveOutput.toFixed(3)}</strong></>}
          </div>
        </div>
      </div>

      <p className="mt-4 rounded-xl bg-white p-4 text-sm leading-6 text-slate-700">
        Standard attention masks logits before softmax: <span className="font-mono">softmax(QKᵀ/√dₖ + M)</span>,
        where M is 0 for allowed pairs and −∞ for blocked pairs (kernels use a large finite negative such as
        −1e9, whose exp underflows to exactly 0). A boolean mask is the same rule stored as true/false;
        frameworks convert it to the additive form.
      </p>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h4 className="text-sm font-black uppercase tracking-wide text-slate-600">Fully masked row: the NaN hazard</h4>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          If every key in a row is masked — an all-[PAD] sequence, or a padding query — every masked score is
          −∞ and naive softmax computes exp(−∞ − (−∞)) = NaN, which then poisons the whole output row.
          Implementations guard it: zero the row and discard it, clamp the max, or fall back to uniform.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700">
            Guard fully masked rows
            <input type="checkbox" checked={guarded} onChange={(event) => setGuarded(event.target.checked)} />
          </label>
          <div className="rounded-lg bg-slate-50 px-4 py-3 font-mono text-sm text-slate-900">
            weights = {formatWeights(guarded ? fullyMasked.guardedWeights : fullyMasked.naiveWeights)}
            <span className="mt-1 block font-sans text-xs text-slate-600">
              {guarded ? 'Guarded: zeros, row discarded downstream.' : 'Unguarded: NaN spreads to every output that touches this row.'}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-sm font-bold text-slate-800">
            Check: a causal row at position 0 with a sliding window of 1 — how many keys get non-zero weight?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[0, 1, 2].map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={guess === option}
                onClick={() => setGuess(option)}
                className={`rounded-lg border px-4 py-2 text-sm font-black ${guess === option ? 'border-orange-500 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
              >
                {option}
              </button>
            ))}
          </div>
          {guess !== null && (
            <p className="mt-2 text-sm leading-6 text-slate-700">
              {guess === 1
                ? 'Correct. Only itself: future keys are causal-masked and there is nothing before position 0, so its weight is exactly 1.'
                : 'Not quite. Position 0 can read itself, future keys are causal-masked, and a window of 1 adds nothing earlier — exactly 1 key, weight 1.'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
