import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  CASES,
  addVec,
  directionBreakdown,
  filterFactor,
  matVec,
  norm,
  nullspaceBasis,
  penroseErrors,
  pinv,
  pinvSolve,
  projections,
  scaleVec,
  subVec,
  svd,
  transpose,
} from './pseudoinverseModel';

const fmt = (value, digits = 3) => {
  if (!Number.isFinite(value)) return '∞';
  if (value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 10000)) return value.toExponential(1);
  return Number(value).toFixed(digits);
};
const vec = (v) => `(${v.map((x) => fmt(x, 2)).join(', ')})`;

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-lg font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

function Matrix({ label, A }) {
  return (
    <div>
      <div className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="inline-block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900">
        {A.map((row, i) => (
          <div key={i} className="whitespace-nowrap">[ {row.map((x) => fmt(x, 2).padStart(6)).join(' ')} ]</div>
        ))}
      </div>
    </div>
  );
}

const CHECK = {
  question: 'A direction has σ = 10⁻⁴ and the noise in uᵀb along it is 0.01. What does x⁺ = A⁺b do with that noise, and what is the usual fix?',
  options: [
    'Nothing — small σ means the direction barely matters',
    'Amplifies it to 0.01/10⁻⁴ = 100 in x; truncate the direction or use ridge filtering',
    'Shrinks it to 0.01 × 10⁻⁴ = 10⁻⁶; no fix needed',
  ],
  answer: 1,
  why: 'The pseudoinverse divides by σ, so tiny singular values turn small noise into huge solution components. Truncated SVD drops the direction entirely; ridge replaces 1/σ with σ/(σ²+λ), which is bounded. At σ = 0 exactly, Σ⁺ keeps 0 — the blow-up is discontinuous.',
};

const PENROSE = ['AA⁺A = A', 'A⁺AA⁺ = A⁺', '(AA⁺)ᵀ = AA⁺', '(A⁺A)ᵀ = A⁺A'];
const SPECTRUM_COEFFS = [2, 1, 0.5, 0.2];

export default function PseudoinverseAnimation() {
  const [caseId, setCaseId] = useState('deficient');
  const [tallShift, setTallShift] = useState(0);
  const [nullT, setNullT] = useState(1.2);
  const [logSigmaSmall, setLogSigmaSmall] = useState(-2);
  const [sigmaZero, setSigmaZero] = useState(false);
  const [logRcond, setLogRcond] = useState(-2);
  const [logLambda, setLogLambda] = useState(-2);
  const [choice, setChoice] = useState(null);

  const active = CASES.find((c) => c.id === caseId) ?? CASES[0];
  const b = caseId === 'tall' ? active.b.map((y, i) => (i === 3 ? y + tallShift : y)) : active.b;
  const { A } = active;

  const lab = useMemo(() => {
    const Aplus = pinv(A);
    const x = pinvSolve(A, b);
    const fitted = matVec(A, x);
    const residual = subVec(b, fitted);
    const { sigma } = svd(A);
    const [nullVec] = nullspaceBasis(A);
    return {
      Aplus,
      x,
      fitted,
      residual,
      sigma,
      errors: penroseErrors(A, Aplus),
      proj: projections(A),
      breakdown: directionBreakdown(A, b),
      nullVec,
      atr: matVec(transpose(A), residual),
    };
  }, [A, b]);

  const shifted = lab.nullVec ? addVec(lab.x, scaleVec(lab.nullVec, nullT)) : lab.x;

  // Spectrum / filter lab
  const sigmaSmall = sigmaZero ? 0 : 10 ** logSigmaSmall;
  const spectrum = [4, 1, 0.1, sigmaSmall];
  const rcond = 10 ** logRcond;
  const lambda = 10 ** logLambda;
  const filterRows = spectrum.map((sigma, i) => ({
    sigma,
    coeff: SPECTRUM_COEFFS[i],
    pinv: filterFactor(sigma, 'pinv') * SPECTRUM_COEFFS[i],
    truncated: filterFactor(sigma, 'truncated', { rcond, sigmaMax: 4 }) * SPECTRUM_COEFFS[i],
    ridge: filterFactor(sigma, 'ridge', { lambda }) * SPECTRUM_COEFFS[i],
  }));

  // Filter-factor curve, log-log: x = log10(sigma) in [-3, 0.7], y = log10(f) in [-1.2, 3.2]
  const fx = (logS) => 46 + ((logS + 3) / 3.7) * 300;
  const fy = (logF) => 196 - ((Math.max(-1.2, Math.min(3.2, logF)) + 1.2) / 4.4) * 172;
  const curve = (mode) => {
    const pts = [];
    for (let logS = -3; logS <= 0.701; logS += 0.05) {
      const f = filterFactor(10 ** logS, mode, { rcond, sigmaMax: 4, lambda });
      if (f > 0) pts.push(`${fx(logS).toFixed(1)},${fy(Math.log10(f)).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  // Geometry helpers per case
  const tallMap = (t, y) => [44 + t * 82, 196 - y * 34];
  const wideMap = (x, y) => [196 + x * 40, 196 - y * 40];
  const defMap = (x, y) => [52 + x * 52, 204 - y * 52];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Numerical linear algebra · solving without an inverse</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Pseudoinverse: the best inverse when none exists</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          For any matrix A = UΣVᵀ, the Moore–Penrose pseudoinverse is A⁺ = VΣ⁺Uᵀ: reciprocate the nonzero singular
          values, leave zeros at zero. Then x⁺ = A⁺b is always the <strong>minimum-norm least-squares</strong> solution —
          closest fit to b, and among all closest fits, the shortest x. AA⁺ projects onto col(A); A⁺A projects onto the
          row space. It is not magic: directions A cannot see stay unrecovered, and tiny σ amplifies noise by 1/σ.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {CASES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCaseId(c.id)}
              className={`rounded-lg border px-3 py-2 text-sm font-bold transition ${
                caseId === c.id
                  ? 'border-orange-500 bg-orange-50 text-orange-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-orange-400 hover:text-orange-700'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-black text-slate-950">{active.name} <span className="text-sm font-bold text-slate-500">· {active.shape}</span></h3>
          <span className="font-mono text-sm font-bold text-orange-700">{active.formula}</span>
        </div>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">{active.outcome}</p>

        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_380px]">
          <div>
            <div className="flex flex-wrap gap-5">
              <Matrix label="A" A={A} />
              <Matrix label="A⁺" A={lab.Aplus} />
              <div>
                <div className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Singular values σ</div>
                <div className="space-y-1 font-mono text-sm text-slate-900">
                  {lab.sigma.map((s, i) => (
                    <div key={i}>σ{i + 1} = {fmt(s)} → {s === 0 ? '0 (dropped)' : `1/σ = ${fmt(1 / s)}`}</div>
                  ))}
                </div>
                <div className="mt-2 text-xs leading-5 text-slate-600">
                  x⁺ = Σ (uᵢᵀb/σᵢ) vᵢ:{' '}
                  {lab.breakdown.map((row, i) => `(${fmt(row.coefficient, 2)}/${fmt(row.sigma, 2)})`).join(' + ')}
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="x⁺ = A⁺b" value={vec(lab.x)} note={`‖x⁺‖ = ${fmt(norm(lab.x))}`} />
              <Stat label="AA⁺b (projection of b)" value={vec(lab.fitted)} note="closest point in col(A)" />
              <Stat label="Residual b − AA⁺b" value={vec(lab.residual)} note={`‖r‖ = ${fmt(norm(lab.residual))}`} />
              <Stat label="Aᵀr" value={vec(lab.atr)} note="≈ 0: residual ⊥ col(A)" />
            </div>

            {caseId === 'tall' ? (
              <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
                Drag the last observation y₄ by {fmt(tallShift, 2)} — the fit slides, Aᵀr stays 0
                <input type="range" min="-1.5" max="1.5" step="0.05" value={tallShift} onChange={(e) => setTallShift(Number(e.target.value))} />
              </label>
            ) : (
              <div className="mt-4 max-w-md">
                <label className="grid gap-2 text-sm font-bold text-slate-700">
                  Add t·n, n in null(A), t = {fmt(nullT, 2)} — Ax unchanged, ‖x‖ grows
                  <input type="range" min="-3" max="3" step="0.1" value={nullT} onChange={(e) => setNullT(Number(e.target.value))} />
                </label>
                <p className="mt-2 font-mono text-sm text-slate-700">
                  x(t) = {vec(shifted)} · ‖x(t)‖ = {fmt(norm(shifted))} vs ‖x⁺‖ = {fmt(norm(lab.x))} ·
                  ‖x(t)‖² = ‖x⁺‖² + t²
                </p>
              </div>
            )}
          </div>

          <svg viewBox="0 0 380 230" className="w-full rounded-xl border border-slate-200 bg-slate-50" role="img" aria-label="Geometry of the selected case">
            {caseId === 'tall' && (
              <>
                <line x1={tallMap(-0.3, lab.x[0] - 0.3 * lab.x[1])[0]} y1={tallMap(-0.3, lab.x[0] - 0.3 * lab.x[1])[1]} x2={tallMap(3.4, lab.x[0] + 3.4 * lab.x[1])[0]} y2={tallMap(3.4, lab.x[0] + 3.4 * lab.x[1])[1]} stroke="#ea580c" strokeWidth="2.5" />
                {b.map((y, t) => (
                  <g key={t}>
                    <line x1={tallMap(t, y)[0]} y1={tallMap(t, y)[1]} x2={tallMap(t, lab.fitted[t])[0]} y2={tallMap(t, lab.fitted[t])[1]} stroke="#94a3b8" strokeDasharray="3 3" />
                    <circle cx={tallMap(t, y)[0]} cy={tallMap(t, y)[1]} r="5" fill="#0f172a" />
                    <circle cx={tallMap(t, lab.fitted[t])[0]} cy={tallMap(t, lab.fitted[t])[1]} r="3.5" fill="#ea580c" />
                  </g>
                ))}
                <text x="44" y="222" fontSize="11" fill="#475569">points (t, y), fitted line x₀ + x₁t, dashed residuals</text>
              </>
            )}
            {caseId === 'wide' && (
              <>
                <line x1={wideMap(-1, 7)[0]} y1={wideMap(-1, 7)[1]} x2={wideMap(4, -3)[0]} y2={wideMap(4, -3)[1]} stroke="#94a3b8" strokeWidth="2" />
                <line x1={wideMap(0, 0)[0]} y1={wideMap(0, 0)[1]} x2={wideMap(lab.x[0], lab.x[1])[0]} y2={wideMap(lab.x[0], lab.x[1])[1]} stroke="#ea580c" strokeWidth="2.5" />
                <circle cx={wideMap(0, 0)[0]} cy={wideMap(0, 0)[1]} r="4" fill="#0f172a" />
                <circle cx={wideMap(lab.x[0], lab.x[1])[0]} cy={wideMap(lab.x[0], lab.x[1])[1]} r="5" fill="#ea580c" />
                <circle cx={wideMap(shifted[0], shifted[1])[0]} cy={wideMap(shifted[0], shifted[1])[1]} r="5" fill="none" stroke="#0f172a" strokeWidth="2" />
                <text x={wideMap(lab.x[0], lab.x[1])[0] + 8} y={wideMap(lab.x[0], lab.x[1])[1]} fontSize="11" fill="#9a3412">x⁺=(2,1)</text>
                <text x="30" y="222" fontSize="11" fill="#475569">solution line 2x₁+x₂=5; x⁺ is its closest point to the origin</text>
              </>
            )}
            {caseId === 'deficient' && (
              <>
                <line x1={defMap(-0.4, -0.4)[0]} y1={defMap(-0.4, -0.4)[1]} x2={defMap(3.6, 3.6)[0]} y2={defMap(3.6, 3.6)[1]} stroke="#94a3b8" strokeWidth="2" />
                <line x1={defMap(b[0], b[1])[0]} y1={defMap(b[0], b[1])[1]} x2={defMap(lab.fitted[0], lab.fitted[1])[0]} y2={defMap(lab.fitted[0], lab.fitted[1])[1]} stroke="#e11d48" strokeDasharray="4 3" strokeWidth="2" />
                <circle cx={defMap(b[0], b[1])[0]} cy={defMap(b[0], b[1])[1]} r="5" fill="#0f172a" />
                <circle cx={defMap(lab.fitted[0], lab.fitted[1])[0]} cy={defMap(lab.fitted[0], lab.fitted[1])[1]} r="5" fill="#ea580c" />
                <text x={defMap(b[0], b[1])[0] + 8} y={defMap(b[0], b[1])[1]} fontSize="11" fill="#0f172a">b=(2,3)</text>
                <text x={defMap(lab.fitted[0], lab.fitted[1])[0] + 8} y={defMap(lab.fitted[0], lab.fitted[1])[1] + 14} fontSize="11" fill="#9a3412">AA⁺b=(2.5,2.5)</text>
                <text x="30" y="222" fontSize="11" fill="#475569">col(A) is the line y=x; residual (−0.5, 0.5) is perpendicular to it</text>
              </>
            )}
          </svg>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Penrose conditions, verified live</h3>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            A⁺ is the unique matrix satisfying all four. Errors below are max |entry| for the selected case:
          </p>
          <div className="mt-3 space-y-2">
            {PENROSE.map((label, i) => (
              <div key={label} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="font-mono text-sm font-bold text-slate-800">{label}</span>
                <span className="font-mono text-sm text-emerald-700">err {lab.errors[i].toExponential(1)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Two projections</h3>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            Conditions 3–4 say AA⁺ and A⁺A are <em>orthogonal</em> projections (symmetric, idempotent) — onto col(A) and
            the row space. Full column rank makes A⁺A = I; full row rank makes AA⁺ = I.
          </p>
          <div className="mt-3 flex flex-wrap gap-5">
            <Matrix label="AA⁺ → col(A)" A={lab.proj.ontoColumnSpace} />
            <Matrix label="A⁺A → row space" A={lab.proj.ontoRowSpace} />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Small σ: blow-up, truncation, ridge</h3>
        <p className="mt-1 max-w-4xl text-sm leading-6 text-slate-700">
          Each direction contributes (uᵢᵀb/σᵢ)vᵢ. Slide σ₄ toward zero: its contribution explodes — then at σ₄ = 0 exactly,
          Σ⁺ drops it to 0. That discontinuity is why practice truncates (keep σ &gt; rcond·σ<sub>max</sub>) or ridges
          (filter σ/(σ²+λ), bounded, → 1/σ as λ → 0). Coefficients uᵢᵀb are fixed; the last, 0.2, is mostly noise.
        </p>
        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_380px]">
          <div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="grid gap-2 text-sm font-bold text-slate-700">
                σ₄ = {sigmaZero ? '0 exactly' : fmt(sigmaSmall, 4)}
                <input type="range" min="-3" max="-0.3" step="0.05" value={logSigmaSmall} disabled={sigmaZero} onChange={(e) => setLogSigmaSmall(Number(e.target.value))} />
              </label>
              <label className="grid gap-2 text-sm font-bold text-slate-700">
                truncation rcond = {fmt(rcond, 4)}
                <input type="range" min="-3" max="-0.7" step="0.05" value={logRcond} onChange={(e) => setLogRcond(Number(e.target.value))} />
              </label>
              <label className="grid gap-2 text-sm font-bold text-slate-700">
                ridge λ = {fmt(lambda, 4)}
                <input type="range" min="-4" max="0" step="0.05" value={logLambda} onChange={(e) => setLogLambda(Number(e.target.value))} />
              </label>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm font-bold text-slate-700">
              <input type="checkbox" checked={sigmaZero} onChange={(e) => setSigmaZero(e.target.checked)} />
              Set σ₄ = 0 exactly (watch the contribution jump from huge to 0)
            </label>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left font-mono text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-1 pr-3">σᵢ</th><th className="pr-3">uᵢᵀb</th><th className="pr-3">pinv 1/σ</th><th className="pr-3">truncated</th><th>ridge</th>
                  </tr>
                </thead>
                <tbody>
                  {filterRows.map((row, i) => (
                    <tr key={i} className={`border-t border-slate-100 ${i === 3 ? 'font-black text-orange-800' : 'text-slate-800'}`}>
                      <td className="py-1 pr-3">{fmt(row.sigma, 4)}</td>
                      <td className="pr-3">{fmt(row.coeff, 2)}</td>
                      <td className="pr-3">{fmt(row.pinv, 2)}</td>
                      <td className="pr-3">{fmt(row.truncated, 2)}</td>
                      <td>{fmt(row.ridge, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Noise amplification in direction 4: 0.2/σ₄ = <strong>{sigmaZero ? 'dropped (0)' : fmt(0.2 / sigmaSmall, 1)}</strong>.
              Ridge caps the filter at 1/(2√λ) = {fmt(1 / (2 * Math.sqrt(lambda)), 1)}, reached at σ = √λ.
            </p>
          </div>
          <svg viewBox="0 0 380 230" className="w-full rounded-xl border border-slate-200 bg-slate-50" role="img" aria-label="Filter factor curves">
            <polyline points={curve('pinv')} fill="none" stroke="#e11d48" strokeWidth="2" />
            <polyline points={curve('truncated')} fill="none" stroke="#0f172a" strokeWidth="2" strokeDasharray="5 3" />
            <polyline points={curve('ridge')} fill="none" stroke="#ea580c" strokeWidth="2.5" />
            {spectrum.map((sigma, i) => (sigma > 0 ? (
              <circle key={i} cx={fx(Math.log10(sigma))} cy={fy(Math.log10(1 / sigma))} r="4" fill="#e11d48" />
            ) : null))}
            <text x="52" y="34" fontSize="11" fill="#e11d48">1/σ (pinv)</text>
            <text x="52" y="50" fontSize="11" fill="#0f172a">truncated</text>
            <text x="52" y="66" fontSize="11" fill="#9a3412">ridge σ/(σ²+λ)</text>
            <text x="46" y="222" fontSize="11" fill="#475569">log₁₀σ →</text>
            <text x="330" y="222" fontSize="11" fill="#475569">filter f(σ), log scale</text>
          </svg>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          Related:{' '}
          <a className="font-bold text-orange-700 underline" href="../projection-matrices/">Projection Matrices</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../condition-number/">Condition Number</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../low-rank-approximation/">Low-Rank Approximation</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../least-squares-projection/">Least Squares Projection</a>.
        </p>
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

      <AssessmentPanel lessonId="pseudoinverse" title="Pseudoinverse check" />
    </div>
  );
}
