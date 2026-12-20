import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  DEFAULT_POINTS,
  degreeSweep,
  designMatrix,
  evaluatePolynomial,
  fitPolynomial,
  norm,
  ridgePath,
  ridgeSolve,
  solverComparison,
  weightedSolve,
} from './leastSquaresModel';

const fmt = (value, digits = 3) => Number(value).toFixed(digits);
const sci = (value) => (value === 0 ? '0' : value.toExponential(1));

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

function Section({ title, children, note }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-black text-slate-950">{title}</h2>
      {note ? <p className="mt-1 text-sm leading-6 text-slate-600">{note}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

// ---- Fit lab geometry -------------------------------------------------------
const X_MIN = -3.2;
const X_MAX = 4.4;
const Y_MIN = -1;
const Y_MAX = 7.6;
const W = 560;
const H = 360;
const sx = (x) => ((x - X_MIN) / (X_MAX - X_MIN)) * W;
const sy = (y) => H - ((y - Y_MIN) / (Y_MAX - Y_MIN)) * H;

function curvePath(coefficients) {
  const pts = [];
  for (let i = 0; i <= 80; i += 1) {
    const x = X_MIN + ((X_MAX - X_MIN) * i) / 80;
    const y = Math.max(Y_MIN - 1, Math.min(Y_MAX + 1, evaluatePolynomial(coefficients, x)));
    pts.push(`${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
  }
  return pts.join(' ');
}

const CHECK = {
  prompt:
    'A Vandermonde design has κ(A) = 10⁷. You solve least squares by normal equations in float64. Roughly how many decimal digits can the coefficients lose, and what is the standard fix?',
  choices: [
    'About 7 digits; rescale the columns',
    'About 14 digits, because κ(AᵀA) = κ(A)² = 10¹⁴; solve by QR or SVD instead',
    'None — normal equations are exact for polynomial fits',
  ],
  answer: 1,
  explanation:
    'Forming AᵀA squares the condition number: 10⁷ becomes 10¹⁴, leaving about 2 trustworthy digits of float64’s ~16. QR and SVD never form AᵀA, so they only pay κ(A) once. Try degree 10 in the solver lab above.',
};

export default function LeastSquaresProjection() {
  const [points, setPoints] = useState(DEFAULT_POINTS);
  const [degree, setDegree] = useState(1);
  const [outlierWeight, setOutlierWeight] = useState(1);
  const [solverDegree, setSolverDegree] = useState(10);
  const [sweepDegree, setSweepDegree] = useState(3);
  const [logLambda, setLogLambda] = useState(0);
  const [checkChoice, setCheckChoice] = useState(null);
  const dragIndex = useRef(null);
  const svgRef = useRef(null);

  const fit = useMemo(() => fitPolynomial(points, degree), [points, degree]);
  const weightedCoefficients = useMemo(() => {
    const weights = points.map((_, i) => (i === points.length - 1 ? outlierWeight : 1));
    return weightedSolve(designMatrix(points.map((p) => p.x), degree), points.map((p) => p.y), weights);
  }, [points, degree, outlierWeight]);
  const maxLeverageIndex = fit.leverage.indexOf(Math.max(...fit.leverage));
  const leverageThreshold = (2 * (degree + 1)) / points.length;

  const comparison = useMemo(() => solverComparison(solverDegree), [solverDegree]);
  const sweep = useMemo(() => degreeSweep(), []);
  const lambda = 10 ** logLambda;
  const ridgeCoefficients = useMemo(
    () =>
      ridgeSolve(
        designMatrix(points.map((p) => p.x), 3),
        points.map((p) => p.y),
        lambda,
      ),
    [points, lambda],
  );
  const ridgeCurve = useMemo(
    () => ridgePath(points, 3, Array.from({ length: 25 }, (_, i) => 10 ** (-3 + i / 4))),
    [points],
  );

  const bNorm = norm(points.map((p) => p.y));
  const fittedNorm = norm(fit.fitted);
  const residualNorm = Math.sqrt(fit.rss);

  const movePoint = (event) => {
    if (dragIndex.current === null || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const py = ((event.clientY - rect.top) / rect.height) * H;
    const x = Math.max(X_MIN + 0.1, Math.min(X_MAX - 0.1, X_MIN + (px / W) * (X_MAX - X_MIN)));
    const y = Math.max(Y_MIN + 0.1, Math.min(Y_MAX - 0.1, Y_MIN + ((H - py) / H) * (Y_MAX - Y_MIN)));
    setPoints((current) => current.map((p, i) => (i === dragIndex.current ? { x, y } : p)));
  };

  // Geometry triangle drawn with the true vector lengths (Pythagoras holds
  // because the residual is orthogonal to the fitted vector).
  const triScale = 250 / Math.max(bNorm, 1e-9);
  const triBase = fittedNorm * triScale;
  const triHeight = residualNorm * triScale;

  const sweepMax = Math.max(...sweep.rows.map((r) => Math.max(r.trainMse, r.testMse)));
  const sweepPath = (key) =>
    sweep.rows
      .map((r, i) => `${i === 0 ? 'M' : 'L'}${40 + r.degree * 48},${190 - (r[key] / sweepMax) * 160}`)
      .join(' ');

  const ridgeMaxNorm = Math.max(...ridgeCurve.map((r) => r.coefficientNorm));
  const ridgeMaxRss = Math.max(...ridgeCurve.map((r) => r.rss));
  const ridgePathLine = (key, max) =>
    ridgeCurve
      .map((r, i) => `${i === 0 ? 'M' : 'L'}${40 + i * 20},${190 - (r[key] / max) * 160}`)
      .join(' ');

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">
          Geometry in Rⁿ, solvers, statistics
        </p>
        <h1 className="mt-1 text-2xl font-black text-slate-950">Least Squares as Projection</h1>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Minimize ‖Ax − b‖². The fitted vector Ax̂ is the point in col(A) closest to b, so the
          residual r = b − Ax̂ is orthogonal to every column: Aᵀr = 0, i.e. the normal equations
          AᵀAx̂ = Aᵀb. That one picture explains the fit, R², leverage — and why{' '}
          <em>how</em> you solve it matters numerically. (Projection matrices themselves live on the{' '}
          <a className="font-bold text-orange-700 underline" href="../projection-matrices/">
            Projection Matrices
          </a>{' '}
          page; the rank-deficient solution on{' '}
          <a className="font-bold text-orange-700 underline" href="../pseudoinverse/">
            Pseudoinverse
          </a>
          .)
        </p>
      </section>

      <Section
        title="Fit lab: drag the points"
        note="Each point is one coordinate of b in Rⁿ. Residual segments are vertical in data space; in Rⁿ the whole residual vector is perpendicular to col(A). Ring size is leverage h_ii — how much a point pulls its own fitted value. The far-right point starts above the 2p/n rule of thumb."
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {[1, 2, 3].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDegree(d)}
              className={`rounded-md px-3 py-2 text-sm font-bold ${
                degree === d ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {['', 'Line', 'Quadratic', 'Cubic'][d]} (p={d + 1})
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPoints(DEFAULT_POINTS)}
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700"
          >
            <RotateCcw size={14} /> Reset points
          </button>
          <label className="ml-auto flex items-center gap-2 text-sm font-bold text-slate-700">
            Weight of last point: {fmt(outlierWeight, 2)}
            <input
              type="range"
              min="0.02"
              max="1"
              step="0.01"
              value={outlierWeight}
              onChange={(e) => setOutlierWeight(Number(e.target.value))}
              className="w-36 accent-orange-600"
            />
          </label>
        </div>
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full touch-none rounded-xl border border-slate-200 bg-slate-50"
            onPointerMove={movePoint}
            onPointerUp={() => {
              dragIndex.current = null;
            }}
            onPointerLeave={() => {
              dragIndex.current = null;
            }}
          >
            {[-2, -1, 0, 1, 2, 3, 4].map((gx) => (
              <g key={gx}>
                <line x1={sx(gx)} y1="0" x2={sx(gx)} y2={H} stroke="#e2e8f0" />
                <text x={sx(gx) + 3} y={H - 6} fontSize="11" fill="#94a3b8">{gx}</text>
              </g>
            ))}
            {[0, 2, 4, 6].map((gy) => (
              <g key={gy}>
                <line x1="0" y1={sy(gy)} x2={W} y2={sy(gy)} stroke="#e2e8f0" />
                <text x="6" y={sy(gy) - 4} fontSize="11" fill="#94a3b8">{gy}</text>
              </g>
            ))}
            {points.map((p, i) => (
              <line
                key={`res-${i}`}
                x1={sx(p.x)}
                y1={sy(p.y)}
                x2={sx(p.x)}
                y2={sy(fit.fitted[i])}
                stroke="#f43f5e"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
            ))}
            {outlierWeight < 1 ? (
              <path d={curvePath(weightedCoefficients)} fill="none" stroke="#0f766e" strokeWidth="2.5" strokeDasharray="7 5" />
            ) : null}
            <path d={curvePath(fit.coefficients)} fill="none" stroke="#ea580c" strokeWidth="3.5" />
            {points.map((p, i) => (
              <g key={`pt-${i}`}>
                <circle
                  cx={sx(p.x)}
                  cy={sy(p.y)}
                  r={7 + fit.leverage[i] * 16}
                  fill="none"
                  stroke={fit.leverage[i] > leverageThreshold ? '#f43f5e' : '#cbd5e1'}
                  strokeWidth="2"
                />
                <circle
                  cx={sx(p.x)}
                  cy={sy(p.y)}
                  r="7"
                  fill={i === maxLeverageIndex ? '#f43f5e' : '#0f172a'}
                  className="cursor-grab"
                  onPointerDown={(e) => {
                    dragIndex.current = i;
                    e.target.setPointerCapture?.(e.pointerId);
                  }}
                />
              </g>
            ))}
            <text x={W - 150} y="24" fontSize="12" fill="#ea580c" fontWeight="bold">— least squares</text>
            {outlierWeight < 1 ? (
              <text x={W - 150} y="42" fontSize="12" fill="#0f766e" fontWeight="bold">- - weighted</text>
            ) : null}
          </svg>
          <div className="grid content-start gap-3 sm:grid-cols-2">
            <Stat label="RSS = ‖r‖²" value={fmt(fit.rss)} note="sum of squared residual segments" />
            <Stat
              label="R²"
              value={fmt(fit.r2)}
              note={`adjusted ${fit.adjustedR2 === null ? '—' : fmt(fit.adjustedR2)} (penalises p)`}
            />
            <Stat
              label="Max leverage"
              value={fmt(fit.leverage[maxLeverageIndex])}
              note={`point ${maxLeverageIndex + 1}; 2p/n = ${fmt(leverageThreshold)}, Σh_ii = p = ${degree + 1}`}
            />
            <Stat label="‖Aᵀr‖" value={sci(fit.residualOrthogonality)} note="orthogonality check, ≈ 0" />
            <p className="text-sm leading-6 text-slate-600 sm:col-span-2">
              Drag the red point up and down: high leverage means the curve chases it. Then cut its
              weight — weighted least squares minimises Σwᵢrᵢ² (the teal curve), the right move when
              that observation is noisier than the rest. Leverage depends only on the x positions,
              never on y.
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="The Rⁿ picture and the R² decomposition"
        note={`With n = ${points.length} points, b lives in R${points.length} and col(A) is a ${degree + 1}-dimensional subspace of it. The triangle below is drawn with the true lengths from the fit above: ‖b‖² = ‖Ax̂‖² + ‖r‖² exactly, because r ⊥ col(A).`}
      >
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <svg viewBox="0 0 420 300" className="w-full rounded-xl border border-slate-200 bg-slate-50">
            <polygon points="60,250 380,250 330,190 110,190" fill="#ffedd5" stroke="#fdba74" />
            <text x="300" y="238" fontSize="13" fill="#9a3412" fontWeight="bold">
              col(A), dim {degree + 1}
            </text>
            <line x1="60" y1="250" x2={60 + triBase} y2="250" stroke="#ea580c" strokeWidth="4" />
            <line
              x1={60 + triBase}
              y1="250"
              x2={60 + triBase}
              y2={250 - triHeight}
              stroke="#f43f5e"
              strokeWidth="3"
              strokeDasharray="6 4"
            />
            <line x1="60" y1="250" x2={60 + triBase} y2={250 - triHeight} stroke="#0f172a" strokeWidth="3" />
            <path
              d={`M ${60 + triBase - 16} 250 L ${60 + triBase - 16} 234 L ${60 + triBase} 234`}
              fill="none"
              stroke="#64748b"
              strokeWidth="2"
            />
            <circle cx={60 + triBase} cy={250 - triHeight} r="6" fill="#f43f5e" />
            <circle cx={60 + triBase} cy="250" r="6" fill="#ea580c" />
            <text x={66 + triBase} y={244 - triHeight} fontSize="14" fontWeight="bold" fill="#0f172a">
              b (‖b‖={fmt(bNorm, 2)})
            </text>
            <text x={66 + triBase} y="272" fontSize="14" fontWeight="bold" fill="#9a3412">
              Ax̂ (‖·‖={fmt(fittedNorm, 2)})
            </text>
            <text x={48 + triBase} y={250 - triHeight / 2} fontSize="14" fontWeight="bold" fill="#be123c">
              r
            </text>
          </svg>
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-xs font-bold text-slate-600">
                <span>TSS = {fmt(fit.tss, 2)}</span>
                <span>ESS {fmt(fit.ess, 2)} + RSS {fmt(fit.rss, 2)}</span>
              </div>
              <div className="flex h-6 overflow-hidden rounded-md">
                <div className="bg-orange-500" style={{ width: `${(fit.ess / fit.tss) * 100}%` }} />
                <div className="bg-rose-400" style={{ width: `${(fit.rss / fit.tss) * 100}%` }} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Orange share = R² = {fmt(fit.r2)}. The split TSS = ESS + RSS needs the intercept
                column (it makes residuals sum to zero); without an intercept R² can go negative
                and stops meaning “fraction of variance explained”.
              </p>
            </div>
            <p className="text-sm leading-6 text-slate-600">
              The hat matrix H = A(AᵀA)⁻¹Aᵀ maps b to Ax̂; its diagonal is the leverage above, and
              trace(H) = p. Adding a column can only grow col(A), so training RSS never rises —
              which is exactly why training error cannot choose the model size.
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="Solver lab: normal equations square the condition number"
        note="Monomial Vandermonde design on x ∈ [0, 1], b = Ax_true exactly — every error is floating-point damage. Watch the coefficient error as degree rises; residuals stay deceptively tiny for all three solvers, so a small residual does not certify accurate coefficients."
      >
        <label className="flex flex-wrap items-center gap-3 text-sm font-bold text-slate-700">
          Polynomial degree: {solverDegree}
          <input
            type="range"
            min="4"
            max="12"
            step="1"
            value={solverDegree}
            onChange={(e) => setSolverDegree(Number(e.target.value))}
            className="w-56 accent-orange-600"
          />
          <span className="font-mono text-slate-950">
            κ(A) = {sci(comparison.kappa)} · κ(AᵀA) = κ² = {sci(comparison.kappaSquared)}
          </span>
        </label>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Solver</th>
                <th className="py-2 pr-3">‖x̂ − x_true‖</th>
                <th className="py-2 pr-3">Digits lost ≈</th>
                <th className="py-2">Residual ‖Ax̂ − b‖</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {comparison.solvers.map((solver, i) => (
                <tr key={solver.name} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-sans font-bold text-slate-800">{solver.name}</td>
                  <td className={`py-2 pr-3 font-black ${i === 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {sci(solver.coefficientError)}
                  </td>
                  <td className="py-2 pr-3">
                    {fmt(Math.log10(i === 0 ? comparison.kappaSquared : comparison.kappa), 1)}
                  </td>
                  <td className="py-2">{sci(solver.residualNorm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Householder QR (x̂ = R⁻¹Qᵀb) and SVD never form AᵀA, so they pay κ once. Normal equations
          are faster and fine when κ(A) is modest — the{' '}
          <a className="font-bold text-orange-700 underline" href="../condition-number/">
            Condition Number
          </a>{' '}
          page quantifies the digit loss. Centring/scaling x or using orthogonal polynomials fixes
          the design itself.
        </p>
      </Section>

      <Section
        title="Degree sweep: training error falls, test error turns"
        note="Seeded data from sin(2.2x) + 0.4x with Gaussian noise (18 train, 200 test). Degree p−1 = n interpolates the training points exactly — and generalises worst."
      >
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <svg viewBox="0 0 560 220" className="w-full rounded-xl border border-slate-200 bg-slate-50">
            <line x1="40" y1="190" x2="530" y2="190" stroke="#cbd5e1" />
            <path d={sweepPath('trainMse')} fill="none" stroke="#94a3b8" strokeWidth="3" />
            <path d={sweepPath('testMse')} fill="none" stroke="#ea580c" strokeWidth="3.5" />
            {sweep.rows.map((r) => (
              <g key={r.degree}>
                <circle
                  cx={40 + r.degree * 48}
                  cy={190 - (r.testMse / sweepMax) * 160}
                  r={r.degree === sweepDegree ? 7 : 4}
                  fill={r.degree === sweepDegree ? '#9a3412' : '#ea580c'}
                />
                <text x={34 + r.degree * 48} y="210" fontSize="11" fill="#64748b">{r.degree}</text>
              </g>
            ))}
            <text x="400" y="30" fontSize="12" fontWeight="bold" fill="#ea580c">— test MSE</text>
            <text x="400" y="48" fontSize="12" fontWeight="bold" fill="#64748b">— train MSE</text>
            <text x="250" y="210" fontSize="11" fill="#64748b">degree →</text>
          </svg>
          <div className="space-y-3">
            <label className="flex items-center gap-3 text-sm font-bold text-slate-700">
              Degree: {sweepDegree}
              <input
                type="range"
                min="0"
                max="10"
                step="1"
                value={sweepDegree}
                onChange={(e) => setSweepDegree(Number(e.target.value))}
                className="w-40 accent-orange-600"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Train MSE" value={fmt(sweep.rows[sweepDegree].trainMse, 4)} />
              <Stat label="Test MSE" value={fmt(sweep.rows[sweepDegree].testMse, 4)} />
            </div>
            <p className="text-sm leading-6 text-slate-600">
              Best test degree here is 3. Past it, extra columns mostly fit noise: variance up, bias
              barely down. Adjusted R², cross-validation and ridge all exist to price this tradeoff
              without a test set.
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="Ridge path: shrink instead of selecting"
        note="Cubic fit to the points above, minimising ‖Ax − b‖² + λ‖xₛₗₒₚₑₛ‖² (intercept unpenalised). Solved as an augmented least-squares system, so still no AᵀA."
      >
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <svg viewBox="0 0 560 220" className="w-full rounded-xl border border-slate-200 bg-slate-50">
            <line x1="40" y1="190" x2="530" y2="190" stroke="#cbd5e1" />
            <path d={ridgePathLine('coefficientNorm', ridgeMaxNorm)} fill="none" stroke="#ea580c" strokeWidth="3.5" />
            <path d={ridgePathLine('rss', ridgeMaxRss)} fill="none" stroke="#f43f5e" strokeWidth="3" strokeDasharray="6 4" />
            <line x1={40 + ((logLambda + 3) / 6) * 480} y1="20" x2={40 + ((logLambda + 3) / 6) * 480} y2="190" stroke="#0f172a" strokeDasharray="3 4" />
            <text x="330" y="30" fontSize="12" fontWeight="bold" fill="#ea580c">— ‖slopes‖</text>
            <text x="330" y="48" fontSize="12" fontWeight="bold" fill="#f43f5e">- - RSS</text>
            <text x="40" y="210" fontSize="11" fill="#64748b">λ=10⁻³</text>
            <text x="480" y="210" fontSize="11" fill="#64748b">λ=10³</text>
          </svg>
          <div className="space-y-3">
            <label className="flex items-center gap-3 text-sm font-bold text-slate-700">
              λ = {lambda < 0.01 ? sci(lambda) : fmt(lambda, 2)}
              <input
                type="range"
                min="-3"
                max="3"
                step="0.1"
                value={logLambda}
                onChange={(e) => setLogLambda(Number(e.target.value))}
                className="w-44 accent-orange-600"
              />
            </label>
            <p className="font-mono text-sm text-slate-800">
              coefficients: [{ridgeCoefficients.map((c) => fmt(c)).join(', ')}]
            </p>
            <p className="text-sm leading-6 text-slate-600">
              As λ → ∞ the slopes die and only the intercept (the mean of y) survives. Ridge also
              repairs conditioning: κ(AᵀA + λI) is capped, which is why it rescues collinear designs
              where plain least squares explodes.
            </p>
          </div>
        </div>
      </Section>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-black text-slate-950">Gauss–Markov</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            If errors have mean zero, constant variance and no correlation, OLS is BLUE: the
            minimum-variance linear unbiased estimator. No normality needed. Break constant
            variance and weighted LS is the fix.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-black text-slate-950">Gaussian noise = MLE</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            With iid Gaussian errors, maximising the likelihood is exactly minimising RSS. Heavy
            tails break that equivalence — then L1/Huber losses beat least squares.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-black text-slate-950">What LS does not do</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            It minimises squared vertical error, not perpendicular distance (that is total least
            squares / PCA), and a high R² says nothing about causality or extrapolation.
          </p>
        </div>
      </div>

      <Section title="Check yourself">
        <p className="text-sm font-bold text-slate-800">{CHECK.prompt}</p>
        <div className="mt-3 space-y-2">
          {CHECK.choices.map((choice, i) => (
            <button
              key={choice}
              type="button"
              onClick={() => setCheckChoice(i)}
              className={`block w-full rounded-md border px-3 py-2 text-left text-sm ${
                checkChoice === i
                  ? i === CHECK.answer
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                    : 'border-rose-400 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-orange-300'
              }`}
            >
              {choice}
            </button>
          ))}
        </div>
        {checkChoice !== null ? (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            {checkChoice === CHECK.answer ? 'Correct. ' : 'Not quite. '}
            {CHECK.explanation}
          </p>
        ) : null}
      </Section>

      <AssessmentPanel lessonId="least-squares-projection" title="Least squares check" />
    </div>
  );
}
