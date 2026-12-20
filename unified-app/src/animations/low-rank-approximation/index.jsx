import React, { useEffect, useMemo, useRef, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  PRESETS,
  cumulativeEnergy,
  energyCaptured,
  frobeniusError,
  frobeniusNorm,
  loraExample,
  randomProjectionError,
  rankOneLayer,
  spectralError,
  storageNumbers,
  subtract,
  svd,
  truncate,
} from './lowRankModel';

const fmt = (value, digits = 2) => Number(value).toFixed(digits);
const pct = (value, digits = 1) => `${fmt(value * 100, digits)}%`;

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

// Diverging heatmap: orange = positive, blue = negative, white = 0.
// Error mode: white -> rose by magnitude. Scale is stated under each panel.
function Heatmap({ matrix, maxAbs, mode = 'diverging', label }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rows = matrix.length;
    const cols = matrix[0].length;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;
    const mix = (from, to, t) => from.map((f, i) => Math.round(f + (to[i] - f) * t));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const t = maxAbs > 0 ? Math.min(1, Math.abs(matrix[r][c]) / maxAbs) : 0;
        let rgb;
        if (mode === 'error') rgb = mix([255, 255, 255], [190, 18, 60], t);
        else if (matrix[r][c] >= 0) rgb = mix([255, 255, 255], [234, 88, 12], t);
        else rgb = mix([255, 255, 255], [29, 78, 216], t);
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(c * cellW, r * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
  }, [matrix, maxAbs, mode]);
  return (
    <canvas
      ref={ref}
      width={240}
      height={240}
      role="img"
      aria-label={label}
      className="aspect-square w-full rounded-lg border border-slate-200"
    />
  );
}

const CHECK = {
  question: 'A is 1000×1000. You store its rank-10 approximation as 10 singular triples (u, σ, v). Roughly how many numbers is that, vs 1,000,000 for A?',
  options: [
    'About 10,000 — 10 × 1000',
    'About 20,010 — 10 × (1000 + 1000 + 1), roughly 2% of the original',
    'About 100,000 — rank 10 keeps 10% of the entries',
  ],
  answer: 1,
  why: 'Each component stores a length-m vector, a length-n vector and one singular value: k(m + n + 1). The saving is huge when k ≪ min(m, n), and disappears once k approaches mn/(m + n + 1).',
};

const LORA_RANKS = [1, 2, 4, 8, 16, 32, 64];

export default function LowRankApproximationAnimation() {
  const [presetId, setPresetId] = useState('image');
  const [k, setK] = useState(3);
  const [loraRankIndex, setLoraRankIndex] = useState(3);
  const [choice, setChoice] = useState(null);

  const preset = PRESETS.find((p) => p.id === presetId);
  const { A, decomp, signal } = useMemo(() => {
    const matrix = preset.build();
    return {
      A: matrix,
      decomp: svd(matrix),
      signal: preset.buildSignal ? preset.buildSignal() : null,
    };
  }, [preset]);
  const { sigma, rows: m, cols: n } = decomp;
  const maxRank = sigma.length;

  const approx = useMemo(() => truncate(decomp, k), [decomp, k]);
  const error = useMemo(() => subtract(A, approx), [A, approx]);
  const maxAbsA = useMemo(() => Math.max(...A.flat().map(Math.abs)), [A]);
  const maxAbsError = Math.max(...error.flat().map(Math.abs));
  const totalNorm = frobeniusNorm(A);
  const frobErr = frobeniusError(sigma, k);
  const stored = storageNumbers(m, n, k);
  const randomErr = k > 0 && k < maxRank ? randomProjectionError(A, k) : null;
  const signalErr = signal ? frobeniusNorm(subtract(signal, approx)) : null;
  const cumulative = cumulativeEnergy(sigma);
  const loraRank = LORA_RANKS[loraRankIndex];
  const lora = loraExample(4096, 4096, loraRank);

  // Spectrum chart geometry.
  const chartW = 560;
  const chartH = 190;
  const barW = chartW / maxRank;
  const sigmaMax = sigma[0] || 1;
  const cumulativePoints = cumulative
    .map((value, i) => `${(i + 0.5) * barW},${chartH - 24 - value * (chartH - 44)}`)
    .join(' ');

  // Error-vs-storage tradeoff geometry (y capped at 1.1).
  const tradePoints = (fn) =>
    Array.from({ length: maxRank + 1 }, (_, kk) => {
      const x = 34 + (kk / maxRank) * (chartW - 48);
      const y = chartH - 24 - Math.min(1.1, fn(kk)) * ((chartH - 44) / 1.1);
      return `${x},${y}`;
    }).join(' ');

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Numerical linear algebra · compression</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Low-Rank Approximation: keep the top singular components</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          A<sub>k</sub> = Σ<sub>i≤k</sub> σ<sub>i</sub>u<sub>i</sub>v<sub>i</sub>ᵀ. By Eckart–Young, no other rank-k matrix is
          closer to A: the Frobenius error is √(Σ<sub>i&gt;k</sub> σ<sub>i</sub>²) and the spectral error is σ<sub>k+1</sub>,
          exactly. Everything below is computed from a real SVD of a 24×24 matrix — drag k and watch the formulas hold.
          Background: <a className="font-bold text-orange-700 underline" href="../svd/">SVD</a> and{' '}
          <a className="font-bold text-orange-700 underline" href="../pca/">PCA</a> (the same truncation, on centred data).
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={`rounded-lg border px-3 py-2 text-sm font-bold ${
                p.id === presetId
                  ? 'border-orange-500 bg-orange-50 text-orange-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-orange-400 hover:text-orange-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600">{preset.note}</p>
        <label className="mt-4 grid max-w-xl gap-2 text-sm font-bold text-slate-700">
          rank k = {k} of {maxRank}
          <input
            type="range"
            min="0"
            max={maxRank}
            step="1"
            value={k}
            onChange={(event) => setK(Number(event.target.value))}
            className="accent-orange-600"
          />
        </label>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <figure>
            <Heatmap matrix={A} maxAbs={maxAbsA} label="Original matrix A as a heatmap" />
            <figcaption className="mt-2 text-sm font-bold text-slate-800">
              Original A <span className="font-normal text-slate-500">(scale ±{fmt(maxAbsA)})</span>
            </figcaption>
          </figure>
          <figure>
            <Heatmap matrix={approx} maxAbs={maxAbsA} label={`Rank-${k} approximation as a heatmap`} />
            <figcaption className="mt-2 text-sm font-bold text-slate-800">
              Rank-{k} A<sub>k</sub> <span className="font-normal text-slate-500">(same scale)</span>
            </figcaption>
          </figure>
          <figure>
            <Heatmap matrix={error} maxAbs={maxAbsError} mode="error" label="Residual A minus A_k as a heatmap" />
            <figcaption className="mt-2 text-sm font-bold text-slate-800">
              Residual A − A<sub>k</sub>{' '}
              <span className="font-normal text-slate-500">(own scale, max {fmt(maxAbsError, 3)})</span>
            </figcaption>
          </figure>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Energy captured" value={pct(energyCaptured(sigma, k))} note="Σ_{i≤k} σᵢ² / Σ σᵢ²" />
          <Stat
            label="Frobenius error"
            value={fmt(frobErr, 3)}
            note={`${pct(totalNorm ? frobErr / totalNorm : 0)} of ‖A‖_F = ${fmt(totalNorm, 2)}; √(Σ_{i>k} σᵢ²)`}
          />
          <Stat
            label="Spectral error"
            value={fmt(spectralError(sigma, k), 3)}
            note={k < maxRank ? `= σ${k + 1}, the largest dropped component` : 'nothing dropped'}
          />
          <Stat
            label="Storage"
            value={`${stored.toLocaleString()} / ${(m * n).toLocaleString()}`}
            note={`k(m+n+1) vs mn — ${pct(stored / (m * n), 0)} of the entries${stored > m * n ? '; past break-even, the factors cost more than A' : ''}`}
          />
        </div>
        {randomErr !== null ? (
          <p className="mt-4 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
            Eckart–Young in action: projecting A onto a <em>random</em> {k}-dimensional column space (also rank {k}) gives
            Frobenius error {fmt(randomErr, 2)}, vs {fmt(frobErr, 2)} for truncated SVD. No rank-{k} matrix can beat{' '}
            {fmt(frobErr, 2)}.
          </p>
        ) : null}
        {signalErr !== null ? (
          <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            Error against the <em>true signal</em> (not the noisy matrix): <strong>{fmt(signalErr, 2)}</strong>. It is
            minimised at k = {preset.trueRank}; beyond that, error against the noisy A keeps falling while error against
            the signal rises — the extra components are fitting noise.
          </p>
        ) : null}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Singular value spectrum</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Bars: σ<sub>i</sub> (orange kept, grey dropped). Line: cumulative energy. Where the bars fall off a cliff,
            truncation is nearly free; where they decay slowly, every component matters.
          </p>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="mt-3 w-full" role="img" aria-label="Singular values and cumulative energy">
            {sigma.map((s, i) => {
              const h = (s / sigmaMax) * (chartH - 44);
              return (
                <rect
                  key={i}
                  x={i * barW + 2}
                  y={chartH - 24 - h}
                  width={barW - 4}
                  height={h}
                  rx={2}
                  fill={i < k ? '#ea580c' : '#cbd5e1'}
                >
                  <title>{`σ${i + 1} = ${fmt(s, 3)}${i < k ? ' (kept)' : ' (dropped)'}`}</title>
                </rect>
              );
            })}
            <polyline points={cumulativePoints} fill="none" stroke="#0f172a" strokeWidth="2" strokeDasharray="5 3" />
            <line x1="0" y1={chartH - 24} x2={chartW} y2={chartH - 24} stroke="#94a3b8" />
            <text x="2" y={chartH - 6} fontSize="11" fill="#64748b">σ₁</text>
            <text x={chartW - 30} y={chartH - 6} fontSize="11" fill="#64748b">σ{maxRank}</text>
            <text x="2" y="14" fontSize="11" fill="#0f172a">- - cumulative energy → 100%</text>
          </svg>
          <div className="mt-2 flex flex-wrap gap-2">
            {sigma.slice(0, 8).map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setK(i + 1)}
                className={`rounded-lg border px-2 py-1 font-mono text-xs font-bold ${
                  k === i + 1
                    ? 'border-orange-500 bg-orange-50 text-orange-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-orange-400'
                }`}
              >
                k={i + 1}: {pct(cumulative[i], 0)}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Error vs storage tradeoff</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Rose: relative Frobenius error. Slate: storage as a fraction of mn. The useful k sits where error has
            flattened but storage is still small — past k = {Math.floor((m * n) / (m + n + 1))} the factors store more
            numbers than A itself.
          </p>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="mt-3 w-full" role="img" aria-label="Relative error and storage fraction against rank k">
            <line x1="34" y1={chartH - 24 - (chartH - 44) / 1.1} x2={chartW - 14} y2={chartH - 24 - (chartH - 44) / 1.1} stroke="#e2e8f0" strokeDasharray="4 4" />
            <text x="0" y={chartH - 20 - (chartH - 44) / 1.1} fontSize="11" fill="#64748b">100%</text>
            <polyline points={tradePoints((kk) => (totalNorm ? frobeniusError(sigma, kk) / totalNorm : 0))} fill="none" stroke="#be123c" strokeWidth="2.5" />
            <polyline points={tradePoints((kk) => storageNumbers(m, n, kk) / (m * n))} fill="none" stroke="#475569" strokeWidth="2.5" />
            <line
              x1={34 + (k / maxRank) * (chartW - 48)}
              y1="12"
              x2={34 + (k / maxRank) * (chartW - 48)}
              y2={chartH - 24}
              stroke="#ea580c"
              strokeWidth="2"
            />
            <line x1="34" y1={chartH - 24} x2={chartW - 14} y2={chartH - 24} stroke="#94a3b8" />
            <text x="34" y={chartH - 6} fontSize="11" fill="#64748b">k=0</text>
            <text x={chartW - 52} y={chartH - 6} fontSize="11" fill="#64748b">k={maxRank}</text>
            <text x="40" y="16" fontSize="11" fill="#be123c">relative error</text>
            <text x="150" y="16" fontSize="11" fill="#475569">storage fraction</text>
          </svg>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            At k = {k}: {pct(totalNorm ? frobErr / totalNorm : 0)} relative error for {pct(stored / (m * n), 0)} of the
            storage.
          </p>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Rank-1 layers, one at a time</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            A is a sum of rank-1 outer products σ<sub>i</sub>u<sub>i</sub>v<sub>i</sub>ᵀ, ordered by size. A<sub>k</sub>{' '}
            keeps the first k. Add layers and watch each one contribute less.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={k === 0}
              onClick={() => setK(Math.max(0, k - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-40"
            >
              − remove layer
            </button>
            <button
              type="button"
              disabled={k === maxRank}
              onClick={() => setK(Math.min(maxRank, k + 1))}
              className="rounded-lg border border-orange-500 bg-orange-50 px-3 py-2 text-sm font-bold text-orange-800 disabled:opacity-40"
            >
              + add layer {k + 1}
            </button>
          </div>
          {k > 0 ? (
            <div className="mt-4 grid grid-cols-[140px_1fr] items-start gap-4">
              <Heatmap
                matrix={rankOneLayer(decomp, k - 1)}
                maxAbs={Math.max(...rankOneLayer(decomp, k - 1).flat().map(Math.abs))}
                label={`Rank-1 layer ${k} as a heatmap`}
              />
              <div className="text-sm leading-6 text-slate-700">
                <p>
                  <strong>Layer {k}:</strong> σ<sub>{k}</sub> = {fmt(sigma[k - 1], 3)}, carrying{' '}
                  {pct((sigma[k - 1] ** 2) / sigma.reduce((sum, s) => sum + s * s, 0))} of the total energy.
                </p>
                <p className="mt-2">
                  Cumulative energy after {k} layer{k === 1 ? '' : 's'}: {pct(energyCaptured(sigma, k))}. The next
                  layer would add{' '}
                  {k < maxRank
                    ? `${pct((sigma[k] ** 2) / sigma.reduce((sum, s) => sum + s * s, 0))} (σ${k + 1} = ${fmt(sigma[k], 3)})`
                    : 'nothing — A is fully reconstructed'}
                  .
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm leading-6 text-slate-600">k = 0: the zero matrix. Add the first layer.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">LoRA: low-rank weight updates</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Fine-tuning writes W + ΔW. LoRA constrains ΔW = BA with B (4096×r) and A (r×4096), so ΔW has rank at most
            r and only the factors train; W stays frozen. At inference BA merges into W, so there is no extra latency.
            Same counting as above: r(4096 + 4096) numbers instead of 4096².
          </p>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">
            adapter rank r = {loraRank}
            <input
              type="range"
              min="0"
              max={LORA_RANKS.length - 1}
              step="1"
              value={loraRankIndex}
              onChange={(event) => setLoraRankIndex(Number(event.target.value))}
              className="accent-orange-600"
            />
          </label>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="Full fine-tune" value={lora.full.toLocaleString()} note="trainable numbers in this one matrix" />
            <Stat
              label="LoRA trainable"
              value={lora.adapter.toLocaleString()}
              note={`${pct(lora.fraction, 2)} of full — ${(1 / lora.fraction).toFixed(0)}× fewer`}
            />
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            The bet is the spectrum bet: the <em>update</em> a task needs is approximately low-rank, even though W itself
            is not. Recommender factorisation makes the same bet about user×item rating matrices, and PCA makes it about
            centred data covariance.
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Check</h3>
        <p className="mt-1 text-sm font-bold text-slate-800">{CHECK.question}</p>
        <div className="mt-3 grid gap-2">
          {CHECK.options.map((option, i) => (
            <button
              key={option}
              type="button"
              onClick={() => setChoice(i)}
              className={`rounded-lg border px-3 py-2 text-left text-sm font-bold transition ${
                choice === i
                  ? i === CHECK.answer
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-rose-500 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        {choice !== null ? (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            {choice === CHECK.answer ? 'Correct. ' : 'Not quite. '}
            {CHECK.why}
          </p>
        ) : null}
      </section>

      <AssessmentPanel lessonId="low-rank-approximation" title="Low-Rank Approximation check" />
    </div>
  );
}
