import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  PRESETS,
  applyMatrix,
  determinant2,
  digitsLost,
  digitsRemaining,
  gdPath,
  gdRates,
  norm,
  perturbationExperiment,
  ridgeCondition,
  ridgeShrinkage,
  rotation,
  stepsToTolerance,
  svd2,
  withSingularValues,
} from './conditionNumberModel';

const fmt = (value, digits = 2) => Number(value).toFixed(digits);
const sci = (value) => {
  if (!Number.isFinite(value)) return '∞';
  if (value === 0) return '0';
  if (Math.abs(value) >= 0.01 && Math.abs(value) < 10000) return fmt(value, Math.abs(value) < 1 ? 4 : 2);
  return value.toExponential(1).replace('e+', '×10^').replace('e-', '×10^-');
};
const fmtKappa = (kappa) => {
  if (!Number.isFinite(kappa)) return '∞ (singular)';
  if (kappa < 10000) return fmt(kappa, kappa < 10 ? 2 : 0);
  return `10^${fmt(Math.log10(kappa), 1)}`;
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

const CHECK = {
  question: 'κ(A) = 10⁶. You solve least squares via the normal equations AᵀA. Roughly how many decimal digits can conditioning destroy?',
  options: [
    'About 6 — same as κ(A)',
    'About 12 — κ(AᵀA) = κ(A)² = 10¹², and digits lost ≈ log₁₀κ',
    'None — forming AᵀA is exact',
  ],
  answer: 1,
  why: 'Normal equations square the condition number, so digits lost doubles from ~6 to ~12 of float64’s ~16. QR or SVD on A itself avoids the squaring.',
};

export default function ConditionNumberAnimation() {
  const [matrix, setMatrix] = useState(PRESETS[1].matrix);
  const [version, setVersion] = useState(0);
  const [logEpsilon, setLogEpsilon] = useState(-6);
  const [blend, setBlend] = useState(1);
  const [logLambda, setLogLambda] = useState(-2);
  const [logGdKappa, setLogGdKappa] = useState(2);
  const [choice, setChoice] = useState(null);

  const { sigmaMax, sigmaMin, uMax, vMax, vMin } = svd2(matrix);
  const kappa = sigmaMin === 0 ? Infinity : sigmaMax / sigmaMin;
  const det = determinant2(matrix);
  const epsilon = 10 ** logEpsilon;
  const lambda = 10 ** logLambda;
  const gdKappa = Math.round(10 ** logGdKappa);
  const rates = gdRates(gdKappa);
  const perturb = sigmaMin > 0 ? perturbationExperiment(matrix, epsilon, blend) : null;

  const loadMatrix = (m) => {
    setMatrix(m);
    setVersion((v) => v + 1);
  };
  const setEntry = (i, j, raw) => {
    const value = Number.parseFloat(raw);
    if (!Number.isFinite(value)) return;
    setMatrix((m) => m.map((row, r) => row.map((entry, c) => (r === i && c === j ? value : entry))));
  };
  const setSpectrum = (logSigmaMax, logKappa) => {
    const sMax = 10 ** logSigmaMax;
    loadMatrix(withSingularValues(matrix, sMax, sMax / 10 ** logKappa));
  };

  const ellipseAngle = (-Math.atan2(uMax[1], uMax[0]) * 180) / Math.PI;
  const minorPx = Math.max(1.5, 95 / Math.min(kappa, 1e9));
  const gd = useMemo(() => gdPath(gdKappa, 80, 30, false), [gdKappa]);
  const gdOpt = useMemo(() => gdPath(gdKappa, 80, 30, true), [gdKappa]);
  const gdMap = ([x, y]) => [210 + x * 130, 170 - y * 130];
  const contours = [1.25, 0.95, 0.65, 0.38].map((r) => {
    const pts = [];
    for (let t = 0; t <= 360; t += 6) {
      const rad = (t * Math.PI) / 180;
      const z = [r * Math.cos(rad), (r * Math.sin(rad)) / Math.sqrt(gdKappa)];
      pts.push(gdMap(applyMatrix(rotation(30), z)).join(','));
    }
    return pts.join(' ');
  });

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Numerical linear algebra · sensitivity</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Condition Number: how much error can grow</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          In the 2-norm, κ(A) = σ<sub>max</sub>/σ<sub>min</sub> = ‖A‖·‖A⁻¹‖. Solving Ax = b, relative error can grow by up to κ:
          ‖δx‖/‖x‖ ≤ κ·‖δb‖/‖b‖. κ = 1 for orthogonal matrices, ∞ when singular — and determinant is a different quantity:
          diag(100, 0.01) has det = 1 but κ = 10⁴, while diag(1000, 1000) has det = 10⁶ but κ = 1.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => loadMatrix(preset.matrix)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:border-orange-400 hover:text-orange-700"
            >
              {preset.name}
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <svg viewBox="0 0 460 340" className="w-full rounded-lg border border-slate-200 bg-white" role="img" aria-label="Unit circle mapped to an ellipse with axes sigma max and sigma min">
            <line x1="20" y1="170" x2="200" y2="170" stroke="#cbd5e1" />
            <line x1="110" y1="60" x2="110" y2="280" stroke="#cbd5e1" />
            <circle cx="110" cy="170" r="70" fill="#fff7ed" stroke="#ea580c" strokeWidth="2.5" />
            <line x1={110 - 70 * vMax[0]} y1={170 + 70 * vMax[1]} x2={110 + 70 * vMax[0]} y2={170 - 70 * vMax[1]} stroke="#0f172a" strokeWidth="2.5" />
            <line x1={110 - 70 * vMin[0]} y1={170 + 70 * vMin[1]} x2={110 + 70 * vMin[0]} y2={170 - 70 * vMin[1]} stroke="#e11d48" strokeWidth="2.5" strokeDasharray="5 4" />
            <text x="110" y="40" textAnchor="middle" fontSize="13" fontWeight="700" fill="#475569">unit circle</text>
            <text x="110" y="305" textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">dark: v_max · dashed: v_min</text>
            <path d="M212 170 L238 170" stroke="#64748b" strokeWidth="3" />
            <path d="M230 161 L240 170 L230 179" fill="none" stroke="#64748b" strokeWidth="3" />
            <text x="226" y="150" textAnchor="middle" fontSize="14" fontWeight="800" fill="#334155">A</text>
            <line x1="255" y1="170" x2="445" y2="170" stroke="#cbd5e1" />
            <line x1="350" y1="60" x2="350" y2="280" stroke="#cbd5e1" />
            <ellipse cx="350" cy="170" rx="95" ry={minorPx} transform={`rotate(${ellipseAngle} 350 170)`} fill="#fff7ed" stroke="#ea580c" strokeWidth="2.5" />
            <text x="350" y="40" textAnchor="middle" fontSize="13" fontWeight="700" fill="#475569">ellipse, axes σ_max and σ_min</text>
            <text x="350" y="305" textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">drawn rescaled: major axis fixed, minor = major/κ</text>
          </svg>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-bold text-slate-700">
              log₁₀ σ_max: {fmt(Math.log10(Math.max(sigmaMax, 1e-12)), 1)} (σ_max = {sci(sigmaMax)})
              <input type="range" min="-2" max="3" step="0.05" value={Math.log10(Math.max(sigmaMax, 1e-12))} onChange={(e) => setSpectrum(Number(e.target.value), Math.log10(Math.min(kappa, 1e8)))} />
            </label>
            <label className="grid gap-1 text-sm font-bold text-slate-700">
              log₁₀ κ: {Number.isFinite(kappa) ? fmt(Math.log10(kappa), 1) : '∞'} (κ = {fmtKappa(kappa)})
              <input type="range" min="0" max="8" step="0.05" value={Number.isFinite(kappa) ? Math.min(8, Math.log10(kappa)) : 8} onChange={(e) => setSpectrum(Math.log10(Math.max(sigmaMax, 1e-12)), Number(e.target.value))} />
            </label>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-600">
            Sliders rebuild A = U·diag(σ_max, σ_min)·Vᵀ keeping the current singular directions. Scaling σ_max alone
            changes det but not κ.
          </p>
        </div>

        <div className="grid content-start gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            <Stat label="κ(A)" value={fmtKappa(kappa)} note="σ_max / σ_min" />
            <Stat label="σ_max" value={sci(sigmaMax)} note="strongest stretch" />
            <Stat label="σ_min" value={sci(sigmaMin)} note="weakest stretch" />
            <Stat label="det A" value={sci(det)} note="area scale — not conditioning" />
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs font-black uppercase tracking-wide text-slate-500">A (editable)</div>
            <div key={version} className="mt-2 grid grid-cols-2 gap-2">
              {[0, 1].map((i) =>
                [0, 1].map((j) => (
                  <input
                    key={`${i}-${j}`}
                    type="number"
                    step="any"
                    defaultValue={Number(matrix[i][j].toFixed(4))}
                    onChange={(e) => setEntry(i, j, e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm font-bold text-slate-950"
                    aria-label={`A entry row ${i + 1} column ${j + 1}`}
                  />
                )),
              )}
            </div>
            <button type="button" onClick={() => loadMatrix(PRESETS[1].matrix)} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-700">
              <RotateCcw size={15} /> Reset to Sensitive
            </button>
          </div>
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
            <strong>Digits lost ≈ log₁₀κ = {Number.isFinite(kappa) ? fmt(digitsLost(kappa), 1) : '∞'}.</strong>{' '}
            Float64 carries ~16 decimal digits, so about {fmt(digitsRemaining(kappa), 1)} survive a worst-case solve;
            float32 (~7 digits) keeps about {fmt(digitsRemaining(kappa, 7.22), 1)}. Ill-conditioned is not singular:
            the matrix above is invertible unless σ_min is exactly 0, yet the answer can still be mostly noise.
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Perturbation lab: bound vs actual</h3>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            Take x along v_max, so b = σ_max·u_max. Perturb b by a relative ε, sliding the direction from u_max (best)
            to u_min (worst). The bound ‖δx‖/‖x‖ ≤ κε is attained exactly in the worst direction; in the best
            direction nothing amplifies at all.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-bold text-slate-700">
              Relative perturbation ε = 10^{logEpsilon}
              <input type="range" min="-12" max="-2" step="1" value={logEpsilon} onChange={(e) => setLogEpsilon(Number(e.target.value))} />
            </label>
            <label className="grid gap-1 text-sm font-bold text-slate-700">
              Direction: {blend === 0 ? 'u_max (best)' : blend === 1 ? 'u_min (worst)' : `${fmt(blend * 100, 0)}% toward u_min`}
              <input type="range" min="0" max="1" step="0.05" value={blend} onChange={(e) => setBlend(Number(e.target.value))} />
            </label>
          </div>
          {perturb ? (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="‖δb‖/‖b‖" value={sci(perturb.relB)} />
              <Stat label="‖δx‖/‖x‖" value={sci(perturb.relX)} note="actual" />
              <Stat label="κ·ε bound" value={sci(perturb.bound)} note="worst case" />
              <Stat label="Amplification" value={fmtKappa(perturb.amplification)} note={`of max κ = ${fmtKappa(kappa)}`} />
            </div>
          ) : (
            <p className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm font-bold text-rose-900">
              A is singular (σ_min = 0): Ax = b has no unique solution to perturb.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Normal equations square κ; ridge buys it back</h3>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            κ(AᵀA) = κ(A)², which is why least-squares solvers use QR or SVD on A rather than the normal equations
            (see <a className="font-bold text-orange-700 underline" href="../projection-matrices/">Projection Matrices</a> and{' '}
            <a className="font-bold text-orange-700 underline" href="../least-squares-projection/">Least Squares Projection</a>).
            Ridge adds λI: κ becomes (σ_max² + λ)/(σ_min² + λ), but each solution component shrinks by σ²/(σ² + λ) —
            the fragile small-σ components shrink most. That bias is the price of stability.
          </p>
          <label className="mt-3 grid gap-1 text-sm font-bold text-slate-700">
            Ridge λ = 10^{logLambda}
            <input type="range" min="-8" max="4" step="0.5" value={logLambda} onChange={(e) => setLogLambda(Number(e.target.value))} />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="κ(A)" value={fmtKappa(kappa)} />
            <Stat label="κ(AᵀA)" value={fmtKappa(kappa ** 2)} note="squared" />
            <Stat label="κ(AᵀA + λI)" value={fmtKappa(ridgeCondition(sigmaMax, sigmaMin, lambda))} note="with ridge" />
            <Stat label="Shrinkage σ_min" value={fmt(ridgeShrinkage(sigmaMin, lambda), 3)} note={`σ_max keeps ${fmt(ridgeShrinkage(sigmaMax, lambda), 3)}`} />
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">Gradient descent: κ of the Hessian sets the speed</h3>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            On a quadratic with Hessian eigenvalues μ = 1 and L = κ, the safe step α = 1/L kills the stiff direction in
            one step but the flat direction only contracts by (1 − 1/κ) per step — the zigzag crawl along the valley.
            The optimal fixed step α* = 2/(L + μ) contracts every direction by (κ − 1)/(κ + 1). Feature scaling and
            preconditioning help precisely because they reduce this κ.
          </p>
          <svg viewBox="0 0 420 340" className="mt-3 w-full rounded-lg border border-slate-200 bg-white" role="img" aria-label="Gradient descent path zigzagging in a narrow valley">
            {contours.map((pts, i) => (
              <polyline key={i} points={pts} fill="none" stroke="#cbd5e1" strokeWidth="1.5" />
            ))}
            <polyline points={gdOpt.points.map((p) => gdMap(p).join(',')).join(' ')} fill="none" stroke="#0284c7" strokeWidth="2" strokeDasharray="5 4" />
            <polyline points={gd.points.map((p) => gdMap(p).join(',')).join(' ')} fill="none" stroke="#ea580c" strokeWidth="2.5" />
            {gd.points.slice(0, 25).map((p, i) => {
              const [cx, cy] = gdMap(p);
              return <circle key={i} cx={cx} cy={cy} r="3.5" fill="#ea580c" />;
            })}
            <circle cx={gdMap([0, 0])[0]} cy={gdMap([0, 0])[1]} r="5" fill="#0f172a" />
            <text x="12" y="24" fontSize="12" fontWeight="700" fill="#475569">orange: α = 1/L · dashed blue: α* = 2/(L+μ) · dot: optimum</text>
          </svg>
          <label className="mt-3 grid gap-1 text-sm font-bold text-slate-700">
            Hessian κ = {gdKappa}
            <input type="range" min="0" max="3" step="0.05" value={logGdKappa} onChange={(e) => setLogGdKappa(Number(e.target.value))} />
          </label>
        </div>
        <div className="grid content-start gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="α = 1/L" value={sci(rates.safeStep)} note={`flat contraction ${fmt(rates.safeContraction, 4)}/step`} />
            <Stat label="α* = 2/(L+μ)" value={sci(rates.optimalStep)} note={`contraction ${fmt(rates.optimalContraction, 4)}/step`} />
            <Stat label="Steps to 10⁻⁶ (α=1/L)" value={stepsToTolerance(rates.safeContraction).toLocaleString()} />
            <Stat label="Steps to 10⁻⁶ (α*)" value={stepsToTolerance(rates.optimalContraction).toLocaleString()} />
          </div>
          <p className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
            At κ = {gdKappa}, gradient descent needs about {stepsToTolerance(rates.safeContraction).toLocaleString()} safe
            steps for six digits — roughly κ·ln(10⁶). Newton’s method and preconditioners exist to make the effective
            κ near 1; plain feature standardisation is the cheap version of the same idea.
          </p>
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            Current matrix check: ‖A·v_max‖ = {sci(norm(applyMatrix(matrix, vMax)))} = σ_max, and ‖A·v_min‖ ={' '}
            {sci(norm(applyMatrix(matrix, vMin)))} = σ_min. The ellipse is the whole story: κ is its axis ratio.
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
          <p className="mt-3 text-sm leading-6 text-slate-700">{choice === CHECK.answer ? 'Correct. ' : 'Not quite. '}{CHECK.why}</p>
        ) : null}
      </section>

      <AssessmentPanel lessonId="condition-number" title="Condition Number check" />
    </div>
  );
}
