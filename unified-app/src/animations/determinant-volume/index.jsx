import React, { useMemo, useState } from 'react';
import { Box, RotateCcw, SlidersHorizontal } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  B_PRESETS,
  PRESETS,
  applyMatrix,
  compose,
  conditionNumber,
  covarianceEllipseArea,
  determinant,
  flowLogDensityShift,
  inverse,
  logAbsDet,
  orientation,
  parallelogramPoints,
} from './determinantVolumeModel';

const fmt = (value, digits = 2) => {
  if (value === Infinity) return '∞';
  if (value === -Infinity) return '−∞';
  return Number(value).toFixed(digits);
};

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

const SCALE = 62;
const ORIGIN = [210, 190];
const toSvg = ([x, y]) => [ORIGIN[0] + x * SCALE, ORIGIN[1] - y * SCALE];

function GridSvg({ matrix }) {
  const range = [-3, -2, -1, 0, 1, 2, 3];
  const para = parallelogramPoints(matrix).map(toSvg);
  const unit = [[0, 0], [1, 0], [1, 1], [0, 1]].map(toSvg);
  const u = toSvg(applyMatrix(matrix, [1, 0]));
  const v = toSvg(applyMatrix(matrix, [0, 1]));
  const det = determinant(matrix);
  return (
    <svg viewBox="0 0 420 380" className="w-full rounded-lg border border-slate-200 bg-white" role="img" aria-label={`Unit square mapped to a parallelogram with signed area ${fmt(det)}`}>
      {range.map((k) => {
        const vLine = [toSvg(applyMatrix(matrix, [k, -3])), toSvg(applyMatrix(matrix, [k, 3]))];
        const hLine = [toSvg(applyMatrix(matrix, [-3, k])), toSvg(applyMatrix(matrix, [3, k]))];
        return (
          <g key={k} stroke="#e2e8f0" strokeWidth="1">
            <line x1={vLine[0][0]} y1={vLine[0][1]} x2={vLine[1][0]} y2={vLine[1][1]} />
            <line x1={hLine[0][0]} y1={hLine[0][1]} x2={hLine[1][0]} y2={hLine[1][1]} />
          </g>
        );
      })}
      <line x1="0" y1={ORIGIN[1]} x2="420" y2={ORIGIN[1]} stroke="#cbd5e1" strokeWidth="1.5" />
      <line x1={ORIGIN[0]} y1="0" x2={ORIGIN[0]} y2="380" stroke="#cbd5e1" strokeWidth="1.5" />
      <polygon points={unit.map((p) => p.join(',')).join(' ')} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="5 4" />
      <polygon
        points={para.map((p) => p.join(',')).join(' ')}
        fill={det < 0 ? 'rgba(225,29,72,0.16)' : 'rgba(234,88,12,0.20)'}
        stroke={det < 0 ? '#e11d48' : '#ea580c'}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <line x1={ORIGIN[0]} y1={ORIGIN[1]} x2={u[0]} y2={u[1]} stroke="#0284c7" strokeWidth="4" strokeLinecap="round" />
      <line x1={ORIGIN[0]} y1={ORIGIN[1]} x2={v[0]} y2={v[1]} stroke="#db2777" strokeWidth="4" strokeLinecap="round" />
      <text x={u[0] + 6} y={u[1] - 6} fontSize="14" fontWeight="800" fill="#0284c7">u = A e₁</text>
      <text x={v[0] + 6} y={v[1] - 6} fontSize="14" fontWeight="800" fill="#db2777">v = A e₂</text>
      <text x="12" y="24" fontSize="13" fontWeight="700" fill="#475569">dashed: unit square (area 1)</text>
      <text x="12" y="44" fontSize="13" fontWeight="700" fill={det < 0 ? '#be123c' : '#c2410c'}>
        signed area = det A = {fmt(det)}
      </text>
    </svg>
  );
}

const CHECK = {
  question: 'A shear maps the unit square to a slanted parallelogram with the same base and height. What is det A?',
  options: ['Greater than 1, the shape got longer', 'Exactly 1', '0, the square is distorted'],
  answer: 1,
  explain: 'Area is base × height. Shear changes neither, so |det A| = 1 and orientation is kept. Shape change is not area change.',
};

export default function DeterminantVolumeAnimation() {
  const [presetId, setPresetId] = useState('shear');
  const [matrix, setMatrix] = useState(PRESETS.shear.matrix);
  const [bId, setBId] = useState('scale');
  const [picked, setPicked] = useState(null);

  const det = determinant(matrix);
  const inv = inverse(matrix);
  const bMatrix = B_PRESETS[bId].matrix;
  const composed = useMemo(() => compose(bMatrix, matrix), [bMatrix, matrix]);
  const cond = conditionNumber(matrix);

  const applyPreset = (id) => {
    setPresetId(id);
    setMatrix({ ...PRESETS[id].matrix });
  };
  const setEntry = (key, value) => {
    setPresetId('custom');
    setMatrix((current) => ({ ...current, [key]: value }));
  };
  const reset = () => applyPreset('shear');

  const entries = [
    ['a', 'a (u.x)'], ['b', 'b (v.x)'], ['c', 'c (u.y)'], ['d', 'd (v.y)'],
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-orange-700">Linear algebra · volume scaling</p>
            <h2 className="mt-1 flex items-center gap-2 text-2xl font-black text-slate-950"><Box size={24} /> Determinant as Volume</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              The columns of A are where the basis vectors land. The unit square becomes the parallelogram they span,
              and its signed area is det A = ad − bc. Magnitude is the area scale; sign is orientation; zero is collapse.
            </p>
          </div>
          <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
            <RotateCcw size={16} /> Reset
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><SlidersHorizontal size={16} /> Matrix controls</div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(PRESETS).map(([id, preset]) => (
            <button
              key={id}
              type="button"
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
              className={`rounded-lg border px-3 py-2 text-sm font-black transition ${presetId === id ? 'border-orange-500 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {entries.map(([key, label]) => (
            <label key={key} className="grid gap-1 text-sm font-bold text-slate-700" htmlFor={`det-entry-${key}`}>
              {label}: {fmt(matrix[key])}
              <input
                id={`det-entry-${key}`}
                type="range"
                min="-2"
                max="2"
                step="0.05"
                value={matrix[key]}
                onChange={(event) => setEntry(key, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
        <p className="mt-4 rounded-lg bg-slate-50 p-3 font-mono text-sm text-slate-800">
          A = [[{fmt(matrix.a)}, {fmt(matrix.b)}], [{fmt(matrix.c)}, {fmt(matrix.d)}]]
          {presetId !== 'custom' ? <span className="mt-1 block font-sans text-slate-600">{PRESETS[presetId].note}</span> : null}
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <GridSvg matrix={matrix} />
          <p className="mt-3 text-sm leading-6 text-slate-700">
            The whole grid deforms with A. Every unit cell becomes a copy of the same parallelogram,
            so every area in the plane is multiplied by |det A|.
          </p>
        </section>
        <div className="grid content-start gap-3 sm:grid-cols-2">
          <Stat label="det A" value={fmt(det)} note={`orientation ${orientation(matrix)}`} />
          <Stat label="area scale |det A|" value={fmt(Math.abs(det))} note="unit square area after A" />
          <Stat label="log |det A|" value={fmt(logAbsDet(matrix))} note="the form ML likelihoods use" />
          <Stat label="condition κ(A)" value={cond === Infinity ? '∞' : fmt(cond, 1)} note="stretch ratio, not area: diag(100, 0.01) has det 1, κ 10000" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-black text-slate-950">Composition multiplies, inverse reciprocates</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(B_PRESETS).map(([id, preset]) => (
              <button
                key={id}
                type="button"
                aria-pressed={bId === id}
                onClick={() => setBId(id)}
                className={`rounded-lg border px-3 py-2 text-sm font-black transition ${bId === id ? 'border-orange-500 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p className="mt-4 rounded-lg bg-slate-50 p-3 font-mono text-sm leading-7 text-slate-800">
            det(BA) = {fmt(determinant(composed))} = det B × det A = {fmt(determinant(bMatrix))} × {fmt(det)}
            <br />
            {inv
              ? <>A⁻¹ = [[{fmt(inv.a)}, {fmt(inv.b)}], [{fmt(inv.c)}, {fmt(inv.d)}]], det(A⁻¹) = {fmt(determinant(inv))} = 1 / det A</>
              : 'A⁻¹ does not exist: det A = 0, the collapsed dimension cannot be recovered.'}
          </p>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Drag A toward singular and watch the inverse entries grow: undoing a near-collapse means
            dividing by a near-zero area. That is why near-singular systems amplify noise.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-black text-slate-950">Where ML uses it: densities and covariance</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            A normalizing-flow layer x = A z stretches volume by |det A|, so density divides by it:
            log p(x) = log p(z) − log|det A|. Here the shift is <strong className="font-mono">{fmt(flowLogDensityShift(matrix))}</strong> nats.
            Stretch space (det &gt; 1) and the same probability mass covers more volume, so density falls.
          </p>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            A Gaussian with covariance Σ = A Aᵀ has det Σ = (det A)². Its 1-sigma ellipse area is
            π√(det Σ) = π|det A| = <strong className="font-mono">{fmt(covarianceEllipseArea(matrix))}</strong> here.
            In high dimensions this is why log-determinants appear in Gaussian likelihoods: they measure
            the volume the distribution occupies, and they overflow if computed without the log.
          </p>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Eigenvalues say the same thing multiplicatively: det A is their product, so one zero
            eigenvalue is exactly the collapse you see in the singular preset.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-black text-slate-950">Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">{CHECK.question}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {CHECK.options.map((option, index) => (
            <button
              key={option}
              type="button"
              aria-pressed={picked === index}
              onClick={() => setPicked(index)}
              className={`rounded-lg border px-3 py-2 text-sm font-black transition ${
                picked === null
                  ? 'border-slate-200 bg-slate-50 text-slate-700'
                  : index === CHECK.answer
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : picked === index
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        {picked !== null ? (
          <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">
            {picked === CHECK.answer ? 'Correct. ' : 'Not quite. '}{CHECK.explain}
          </p>
        ) : null}
      </section>

      <AssessmentPanel lessonId="determinant-volume" title="Determinant as Volume check" />
    </div>
  );
}
