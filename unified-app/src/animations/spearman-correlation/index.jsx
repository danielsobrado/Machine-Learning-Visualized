import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Calculator, Lightbulb, Shield } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { SPEARMAN_DEFAULTS, SPEARMAN_PRESETS } from './spearmanConfig';
import {
  TRANSFORMS,
  applyTransform,
  averageRanks,
  buildSpearmanLab,
  discordantPointSweep,
  gaussianCopulaRelations,
  generateData,
  kendallTauB,
  naiveShortcutValue,
  pearsonCorrelation,
  permutationTest,
  spearmanCorrelation,
} from './spearmanModel';

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

const fmt = (value, digits = 3) => (value === null || value === undefined ? 'undefined' : value.toFixed(digits));

function Scatter({ xs, ys, title, xLabel, yLabel, outlier, onDragOutlier }) {
  const ref = useRef(null);
  const W = 320;
  const H = 240;
  const pad = 28;
  const allX = outlier ? [...xs, outlier.x] : xs;
  const allY = outlier ? [...ys, outlier.y] : ys;
  const minX = Math.min(...allX);
  const maxX = Math.max(...allX);
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);
  const sx = (v) => pad + ((v - minX) / (maxX - minX || 1)) * (W - 2 * pad);
  const sy = (v) => H - pad - ((v - minY) / (maxY - minY || 1)) * (H - 2 * pad);
  const handlePointer = (event) => {
    if (!onDragOutlier || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const py = ((event.clientY - rect.top) / rect.height) * H;
    onDragOutlier({
      x: minX + ((px - pad) / (W - 2 * pad)) * (maxX - minX),
      y: minY + ((H - pad - py) / (H - 2 * pad)) * (maxY - minY),
    });
  };
  return (
    <div>
      <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">{title}</p>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full rounded-lg border border-slate-200 bg-slate-50"
        onPointerMove={(event) => { if (event.buttons === 1) handlePointer(event); }}
        onPointerDown={handlePointer}
        role="img"
        aria-label={title}
      >
        <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke="#cbd5e1" />
        <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke="#cbd5e1" />
        {xs.map((x, i) => (
          <circle key={i} cx={sx(x)} cy={sy(ys[i])} r="4" fill="#f97316" fillOpacity="0.75" stroke="#9a3412" strokeWidth="0.5" />
        ))}
        {outlier && <circle cx={sx(outlier.x)} cy={sy(outlier.y)} r="7" fill="#0f172a" stroke="#f97316" strokeWidth="2" style={{ cursor: 'grab' }} />}
        <text x={W - pad} y={H - 8} textAnchor="end" fontSize="10" fill="#64748b">{xLabel}</text>
        <text x={6} y={pad - 8} fontSize="10" fill="#64748b">{yLabel}</text>
      </svg>
    </div>
  );
}

export default function SpearmanCorrelationAnimation() {
  const [presetId, setPresetId] = useState(SPEARMAN_DEFAULTS.presetId);
  const [outlierMultiplier, setOutlierMultiplier] = useState(SPEARMAN_DEFAULTS.outlierMultiplier);
  const [shape, setShape] = useState('curved');
  const [n, setN] = useState(24);
  const [noise, setNoise] = useState(0.6);
  const [showOutlier, setShowOutlier] = useState(false);
  const [outlier, setOutlier] = useState(null);
  const [copulaR, setCopulaR] = useState(0.5);
  const [revealed, setRevealed] = useState(false);

  const preset = SPEARMAN_PRESETS.find((item) => item.id === presetId);
  const base = useMemo(() => {
    if (presetId === 'generated') return generateData({ n, noise, shape });
    const multiplier = presetId === 'outlier' ? outlierMultiplier : 1;
    const lab = buildSpearmanLab({ x: preset.x, y: preset.y, outlierMultiplier: multiplier });
    return { x: lab.x, y: lab.y };
  }, [presetId, preset, outlierMultiplier, n, noise, shape]);

  const data = useMemo(() => {
    if (!showOutlier) return base;
    const point = outlier || {
      x: Math.max(...base.x) + 0.15 * (Math.max(...base.x) - Math.min(...base.x) || 1),
      y: Math.min(...base.y) - 0.15 * (Math.max(...base.y) - Math.min(...base.y) || 1),
    };
    return { x: [...base.x, point.x], y: [...base.y, point.y], point };
  }, [base, showOutlier, outlier]);

  const lab = useMemo(() => buildSpearmanLab({ x: data.x, y: data.y }), [data]);
  const tau = useMemo(() => kendallTauB(data.x, data.y), [data]);
  const perm = useMemo(() => permutationTest(data.x, data.y), [data]);
  const naive = useMemo(() => naiveShortcutValue(data.x, data.y), [data]);
  const sweep = useMemo(() => discordantPointSweep(), []);
  const copula = gaussianCopulaRelations(copulaR);
  const rankX = averageRanks(data.x);
  const rankY = averageRanks(data.y);
  const outlierRank = data.point
    ? { rankX: rankX[rankX.length - 1], rankY: rankY[rankY.length - 1], n: data.x.length }
    : null;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Rank correlation</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Spearman Correlation</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          The general definition is simple: <strong>rank X, rank Y, then compute Pearson correlation of those ranks</strong>.
          This works with ties when tied values receive average ranks. The familiar Σd² formula is only a no-ties shortcut.
          Spearman is robust to outlier <em>magnitude</em> — but not to outlier <em>rank position</em>, and not at small n.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-5">
          {SPEARMAN_PRESETS.map((item) => (
            <button key={item.id} type="button" onClick={() => { setPresetId(item.id); setOutlier(null); }} className={`rounded-lg border p-3 text-left ${presetId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
          <button type="button" onClick={() => { setPresetId('generated'); setOutlier(null); }} className={`rounded-lg border p-3 text-left ${presetId === 'generated' ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
            <strong className="block text-sm text-slate-950">Generated (seeded)</strong>
            <span className="mt-1 block text-xs leading-5 text-slate-600">Known shape plus Gaussian noise; sweep n and noise.</span>
          </button>
        </div>
        {presetId === 'outlier' && (
          <label className="mt-5 grid gap-2 text-sm font-bold text-slate-700">Outlier multiplier: {outlierMultiplier.toFixed(1)}×<input type="range" min="1" max="30" step="1" value={outlierMultiplier} onChange={(event) => setOutlierMultiplier(Number(event.target.value))} /></label>
        )}
        {presetId === 'generated' && (
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <label className="grid gap-2 text-sm font-bold text-slate-700">Shape
              <select value={shape} onChange={(event) => setShape(event.target.value)} className="rounded border border-slate-300 p-2">
                <option value="linear">linear y=x</option>
                <option value="curved">curved y=exp(x)</option>
                <option value="u">U-shape y=x²</option>
              </select>
            </label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">n: {n}<input type="range" min="6" max="80" step="1" value={n} onChange={(event) => setN(Number(event.target.value))} /></label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">Noise σ: {noise.toFixed(2)}<input type="range" min="0" max="2" step="0.05" value={noise} onChange={(event) => setNoise(Number(event.target.value))} /></label>
          </div>
        )}
        <label className="mt-5 flex items-center gap-2 text-sm font-bold text-slate-700">
          <input type="checkbox" checked={showOutlier} onChange={(event) => { setShowOutlier(event.target.checked); setOutlier(null); }} />
          Add one draggable outlier point (drag it in the raw scatter; watch its ranks, not its distance)
        </label>
        {outlierRank && (
          <p className="mt-2 text-sm text-slate-700">Outlier ranks: rank X = {outlierRank.rankX} of {outlierRank.n}, rank Y = {outlierRank.rankY} of {outlierRank.n}. Moving it further out without crossing another point changes Pearson only.</p>
        )}
      </section>

      <div className="grid gap-3 md:grid-cols-5">
        <Stat label="Spearman ρ" value={fmt(lab.spearman)} detail="Pearson correlation of ranks" />
        <Stat label="Pearson r" value={fmt(lab.pearson)} detail="raw-value linear association" />
        <Stat label="Kendall τ-b" value={fmt(tau.tau)} detail={`${tau.concordant} concordant, ${tau.discordant} discordant of ${tau.pairs} pairs`} />
        <Stat label="Permutation p" value={perm.pValue === null ? 'undefined' : perm.pValue.toFixed(3)} detail={`2,000 seeded shuffles; null sd ${fmt(perm.nullSd)} vs exact 1/√(n−1) = ${fmt(perm.exactNullSd)}`} />
        <Stat label="Ties" value={lab.hasTies ? 'yes' : 'no'} detail={lab.hasTies ? `naive Σd² shortcut would say ${fmt(naive)} — wrong` : 'Σd² shortcut valid here'} />
      </div>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 md:grid-cols-2">
        <Scatter xs={base.x} ys={base.y} title="Raw values" xLabel="X" yLabel="Y" outlier={data.point || null} onDragOutlier={showOutlier ? setOutlier : null} />
        <Scatter xs={rankX} ys={rankY} title="Ranks — Spearman is Pearson here" xLabel="rank X" yLabel="rank Y" outlier={null} onDragOutlier={null} />
        <p className="text-sm leading-6 text-slate-700 md:col-span-2">
          Ranking spaces every point evenly: the curved preset becomes a perfect diagonal, the U-shape becomes an exact
          symmetric V with ρ = 0.000 — a deterministic relationship Spearman scores as nothing. Zero ρ means no monotonic
          association, never independence.
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-4"><h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Calculator size={16} /> Rank table</h3></div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">#</th><th className="p-3">X</th><th className="p-3">Y</th><th className="p-3">rank X</th><th className="p-3">rank Y</th><th className="p-3">d</th><th className="p-3">d²</th></tr></thead>
              <tbody>{lab.rows.map((row) => <tr key={row.index} className="border-t border-slate-100"><td className="p-3 font-bold">{row.index + 1}</td><td className="p-3">{row.x.toFixed(2)}</td><td className="p-3">{row.y.toFixed(2)}</td><td className="p-3 font-mono text-orange-700">{row.rankX.toFixed(1)}</td><td className="p-3 font-mono text-slate-700">{row.rankY.toFixed(1)}</td><td className="p-3 font-mono">{row.d.toFixed(1)}</td><td className="p-3 font-mono">{row.d2.toFixed(2)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Lightbulb size={16} /> General definition</h3>
            <div className="mt-4 rounded-lg bg-slate-950 p-4 font-mono text-sm leading-7 text-slate-100">ρₛ = corr(rank(X), rank(Y))</div>
            <p className="mt-3 text-sm leading-6 text-slate-700">This is the definition to remember. It naturally supports average ranks for tied observations.</p>
          </div>
          <div className={`rounded-lg border p-5 ${lab.shortcut === null ? 'border-orange-300 bg-orange-50' : 'border-slate-200 bg-white'}`}>
            <h3 className="text-sm font-black uppercase tracking-wide">No-ties shortcut</h3>
            <p className="mt-3 font-mono text-sm">1 - 6Σd² / [n(n² - 1)]</p>
            <p className="mt-3 text-sm leading-6">{lab.shortcut === null ? `Not valid with ties: it gives ${fmt(naive)} instead of the correct ${fmt(lab.spearman)}. The error is small here and grows with heavier tying.` : `Valid here: ${fmt(lab.shortcut)}, matching corr(ranks).`}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Transform X — what survives?</h3>
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-2">transform</th><th className="p-2">Pearson</th><th className="p-2">Spearman</th></tr></thead>
              <tbody>
                {Object.entries(TRANSFORMS).map(([kind, t]) => {
                  const tx = applyTransform(data.x, kind);
                  return (
                    <tr key={kind} className="border-t border-slate-100">
                      <td className="p-2 font-mono">{t.label}</td>
                      <td className="p-2">{fmt(pearsonCorrelation(tx, data.y))}</td>
                      <td className="p-2 font-bold">{fmt(spearmanCorrelation(tx, data.y))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-sm leading-6 text-slate-700">Any strictly increasing transform (cube, exp, log) leaves ranks — hence ρ — exactly unchanged, while Pearson moves. A decreasing one flips ρ&apos;s sign.</p>
          </div>
        </section>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Robustness limit: one discordant point</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">A perfect line (ρ = 1) plus a single point at the extreme rank — largest X, smallest Y. Its magnitude is irrelevant to ρ; its rank position is not.</p>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-2">base n</th><th className="p-2">ρ after 1 point</th><th className="p-2">Pearson, point at y=−1000</th></tr></thead>
            <tbody>{sweep.map((row) => (
              <tr key={row.n} className="border-t border-slate-100"><td className="p-2">{row.n}</td><td className="p-2 font-bold">{fmt(row.rhoWithPoint)}</td><td className="p-2">{fmt(row.pearsonHugeMagnitude)}</td></tr>
            ))}</tbody>
          </table>
          <p className="mt-2 text-sm leading-6 text-slate-700">At n = 8 one point takes ρ from 1 to 0.400. Rank methods bound each point&apos;s leverage; they do not remove it, and small samples feel it most.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Significance and the Gaussian benchmark</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Under independence, shuffling Y gives ρ with sd 1/√(n−1) — at n = 6 that is 0.447, so the ties preset&apos;s
            ρ = 0.862 has permutation p ≈ 0.095. A big ρ at tiny n is weak evidence. Kendall τ counts concordant pairs
            directly and runs smaller than ρ on the same data; neither is a rescaled version of the other in general.
          </p>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">Bivariate-normal Pearson r: {copulaR.toFixed(2)}<input type="range" min="-0.95" max="0.95" step="0.05" value={copulaR} onChange={(event) => setCopulaR(Number(event.target.value))} /></label>
          <p className="mt-2 font-mono text-sm">ρₛ = 6/π·asin(r/2) = {fmt(copula.spearman)} · τ = 2/π·asin(r) = {fmt(copula.kendall)}</p>
          <p className="mt-2 text-sm leading-6 text-slate-700">For a Gaussian copula these population values are exact functions of r: at r = 0.5, ρₛ = 0.483 and τ = 0.333. Outside that family, no such conversion exists.</p>
        </div>
      </section>

      {lab.hasTies && (
        <div className="rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm leading-6 text-orange-950"><AlertTriangle className="mr-2 inline" size={16} /> Ties present: average ranks + Pearson correlation is the correct route; the Σd² shortcut silently returns {fmt(naive)} instead of {fmt(lab.spearman)}.</div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">A dataset has ρ = 0.000 exactly, and one point is then moved 100× further from the rest without crossing any other point. What can you conclude?</p>
        <button type="button" onClick={() => setRevealed(!revealed)} className="mt-3 rounded-lg border border-orange-500 bg-orange-50 px-3 py-2 text-sm font-bold text-orange-900">{revealed ? 'Hide answer' : 'Reveal answer'}</button>
        {revealed && (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Almost nothing from ρ alone: the U-shape preset is a deterministic relationship with ρ exactly 0 — zero means no
            monotonic association, not independence. And the moved point leaves ρ unchanged only because its rank did not
            change; had it crossed to the opposite extreme rank at n = 8, ρ could have fallen from 1 to 0.400. Spearman is
            robust to magnitude, not to rank position.
          </p>
        )}
        <p className="mt-4 text-sm leading-6 text-slate-700"><Shield className="mr-2 inline" size={16} /> Spearman measures monotonic association, not causation, linearity, or arbitrary dependence. Always inspect the data shape as well as the coefficient.</p>
        <p className="mt-3 text-sm text-slate-700">Cluster: <a className="font-bold underline" href="/animation/probability-distributions">Probability distributions</a> · <a className="font-bold underline" href="/animation/hypothesis-testing-intuition">Hypothesis testing</a> · <a className="font-bold underline" href="/animation/linear-regression">Linear regression</a> · <a className="font-bold underline" href="/animation/conditional-probability">Conditional probability</a></p>
      </section>

      <AssessmentPanel lessonId="spearman-correlation" title="Spearman Correlation check" />
    </div>
  );
}
