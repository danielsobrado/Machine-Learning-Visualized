import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  DATA_POINTS,
  LS_POINTS,
  dot,
  leastSquaresFit,
  norm,
  obliqueMatrix,
  pcaDirection,
  projectOblique,
  projectVector,
  projectionMatrix,
  rssAtAngle,
  unitFromAngle,
  verifyProjection,
} from './projectionMatricesModel';

const fmt = (value, digits = 2) => Number(value).toFixed(digits);
const sci = (value) => (value < 1e-12 ? '≈ 0' : value.toExponential(1));

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

function MatrixView({ label, m }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-base font-bold text-slate-950">
        <span>{fmt(m[0][0], 3)}</span>
        <span>{fmt(m[0][1], 3)}</span>
        <span>{fmt(m[1][0], 3)}</span>
        <span>{fmt(m[1][1], 3)}</span>
      </div>
    </div>
  );
}

const SCALE = 62;
const ORIGIN = [210, 190];
const toSvg = ([x, y]) => [ORIGIN[0] + x * SCALE, ORIGIN[1] - y * SCALE];
const clamp = (v) => Math.max(-3, Math.min(3, v));

function Arrow({ from, to, stroke, width = 4, dash }) {
  const [x1, y1] = toSvg(from);
  const [x2, y2] = toSvg(to);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 11;
  const p1 = [x2 - head * Math.cos(angle - 0.42), y2 - head * Math.sin(angle - 0.42)];
  const p2 = [x2 - head * Math.cos(angle + 0.42), y2 - head * Math.sin(angle + 0.42)];
  return (
    <g stroke={stroke} strokeWidth={width} strokeLinecap="round" fill="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray={dash} />
      <polyline points={`${p1[0]},${p1[1]} ${x2},${y2} ${p2[0]},${p2[1]}`} />
    </g>
  );
}

function Grid() {
  const range = [-3, -2, -1, 0, 1, 2, 3];
  return (
    <g>
      {range.map((k) => (
        <g key={k} stroke="#e2e8f0" strokeWidth="1">
          <line x1={toSvg([k, -3])[0]} y1={toSvg([k, -3])[1]} x2={toSvg([k, 3])[0]} y2={toSvg([k, 3])[1]} />
          <line x1={toSvg([-3, k])[0]} y1={toSvg([-3, k])[1]} x2={toSvg([3, k])[0]} y2={toSvg([3, k])[1]} />
        </g>
      ))}
      <line x1="0" y1={ORIGIN[1]} x2="420" y2={ORIGIN[1]} stroke="#cbd5e1" strokeWidth="1.5" />
      <line x1={ORIGIN[0]} y1="0" x2={ORIGIN[0]} y2="380" stroke="#cbd5e1" strokeWidth="1.5" />
    </g>
  );
}

const CHECK = {
  question: 'An oblique projection still satisfies P² = P. What does it lose?',
  options: [
    'Symmetry Pᵀ = P, so the residual is no longer perpendicular to the subspace',
    'Idempotence after the second application',
    'Its eigenvalues stop being 0 and 1',
  ],
  answer: 0,
  why: 'Idempotence and the 0/1 spectrum hold for every projection. Symmetry is the extra property that makes a projection orthogonal: residual ⟂ subspace, closest point, never lengthens.',
};

export default function ProjectionMatricesAnimation() {
  const [b, setB] = useState([2.2, 1.6]);
  const [angle, setAngle] = useState(30);
  const [tilt, setTilt] = useState(35);
  const pca = useMemo(() => pcaDirection(DATA_POINTS), []);
  const [pcaAngle, setPcaAngle] = useState(() => Math.round(pca.degrees));
  const [choice, setChoice] = useState(null);
  const svgRef = useRef(null);
  const dragging = useRef(false);

  const u = unitFromAngle(angle);
  const { p, e } = projectVector(b, u);
  const matrix = projectionMatrix(u);
  const check = verifyProjection(matrix);
  const d = unitFromAngle(angle + 90 + tilt);
  const oblique = projectOblique(b, u, d);
  const obliqueCheck = verifyProjection(obliqueMatrix(u, d));
  const fit = useMemo(() => leastSquaresFit(LS_POINTS), []);
  const rss = rssAtAngle(DATA_POINTS, pcaAngle);

  const onPointer = (event) => {
    if (!dragging.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 420;
    const y = ((event.clientY - rect.top) / rect.height) * 380;
    setB([clamp((x - ORIGIN[0]) / SCALE), clamp((ORIGIN[1] - y) / SCALE)]);
  };

  // Right-angle marker at p between u and e.
  const eLen = norm(e);
  const marker = eLen > 0.05
    ? [p, [p[0] + 0.3 * u[0], p[1] + 0.3 * u[1]], [p[0] + 0.3 * u[0] + (0.3 * e[0]) / eLen, p[1] + 0.3 * u[1] + (0.3 * e[1]) / eLen], [p[0] + (0.3 * e[0]) / eLen, p[1] + (0.3 * e[1]) / eLen]]
    : null;

  const rssCurve = useMemo(() => {
    const pts = [];
    let max = 0;
    for (let deg = 0; deg <= 180; deg += 3) {
      const value = rssAtAngle(DATA_POINTS, deg);
      max = Math.max(max, value);
      pts.push([deg, value]);
    }
    return { pts, max };
  }, []);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Linear algebra · subspaces</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Projection Matrices: the closest point in a subspace</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          For a subspace with basis columns in A, the orthogonal projection is P = A(AᵀA)⁻¹Aᵀ. Onto one direction u it is
          P = uuᵀ/|u|². Drag <strong>b</strong>, rotate u, and watch p = Pb stay the closest point of the line: the residual
          e = b − p is perpendicular to u, and |b|² = |p|² + |e|².
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <svg
            ref={svgRef}
            viewBox="0 0 420 380"
            className="w-full touch-none rounded-lg border border-slate-200 bg-white"
            role="img"
            aria-label={`Vector b projected onto a line at ${angle} degrees`}
            onPointerDown={(event) => { dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); onPointer(event); }}
            onPointerMove={onPointer}
            onPointerUp={() => { dragging.current = false; }}
          >
            <Grid />
            <line x1={toSvg([-3.4 * u[0], -3.4 * u[1]])[0]} y1={toSvg([-3.4 * u[0], -3.4 * u[1]])[1]} x2={toSvg([3.4 * u[0], 3.4 * u[1]])[0]} y2={toSvg([3.4 * u[0], 3.4 * u[1]])[1]} stroke="#ea580c" strokeWidth="3" />
            <Arrow from={[0, 0]} to={b} stroke="#0f172a" />
            <Arrow from={[0, 0]} to={p} stroke="#ea580c" width={5} />
            <line x1={toSvg(p)[0]} y1={toSvg(p)[1]} x2={toSvg(b)[0]} y2={toSvg(b)[1]} stroke="#e11d48" strokeWidth="3" strokeDasharray="6 5" />
            {marker ? <polyline points={marker.slice(1).map((pt) => toSvg(pt).join(',')).join(' ')} fill="none" stroke="#e11d48" strokeWidth="2" /> : null}
            <circle cx={toSvg(b)[0]} cy={toSvg(b)[1]} r="9" fill="#0f172a" stroke="#fff" strokeWidth="2" style={{ cursor: 'grab' }} />
            <circle cx={toSvg(p)[0]} cy={toSvg(p)[1]} r="6" fill="#ea580c" stroke="#fff" strokeWidth="2" />
            <text x={toSvg(b)[0] + 12} y={toSvg(b)[1] - 8} fontSize="15" fontWeight="800" fill="#0f172a">b (drag)</text>
            <text x={toSvg(p)[0] + 10} y={toSvg(p)[1] + 20} fontSize="15" fontWeight="800" fill="#c2410c">p = Pb</text>
            <text x={(toSvg(p)[0] + toSvg(b)[0]) / 2 + 8} y={(toSvg(p)[1] + toSvg(b)[1]) / 2} fontSize="14" fontWeight="800" fill="#be123c">e</text>
            <text x="12" y="24" fontSize="13" fontWeight="700" fill="#475569">orange line: span(u), the subspace</text>
          </svg>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-bold text-slate-700">
              Subspace angle: {angle}°
              <input type="range" min="0" max="179" step="1" value={angle} onChange={(event) => setAngle(Number(event.target.value))} />
            </label>
            <button type="button" onClick={() => { setB([2.2, 1.6]); setAngle(30); }} className="inline-flex items-center justify-center gap-2 self-end rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700">
              <RotateCcw size={16} /> Reset b and u
            </button>
          </div>
        </div>

        <div className="grid content-start gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="|b|²" value={fmt(dot(b, b))} />
            <Stat label="|p|² + |e|²" value={fmt(dot(p, p) + dot(e, e))} note="Pythagoras, live" />
            <Stat label="e · u" value={sci(Math.abs(dot(e, u)))} note="residual ⟂ subspace" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <MatrixView label="P = uuᵀ/|u|²" m={matrix} />
            <div className="grid gap-3">
              <Stat label="max |P² − P|" value={sci(check.idempotentError)} note="idempotent: projecting twice changes nothing" />
              <Stat label="max |Pᵀ − P|" value={sci(check.symmetryError)} note="symmetric: this is what makes it orthogonal" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Eigenvalues" value={`${fmt(check.eigenvalues[0])}, ${fmt(check.eigenvalues[1])}`} note="1 along u, 0 across it" />
            <Stat label="trace(P)" value={fmt(check.trace)} note="= rank = subspace dimension" />
            <Stat label="|p| / |b|" value={fmt(norm(b) === 0 ? 0 : norm(p) / norm(b))} note="never above 1" />
          </div>
          <p className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
            I − P is the complementary projection onto the perpendicular subspace: (I − P)b = e, and Pb + (I − P)b = b.
            A vector already on the line is unchanged (eigenvalue 1); a perpendicular vector maps to zero (eigenvalue 0).
          </p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-black text-slate-950">PCA: the line that minimises residual squares</h3>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            Project every (centred) data point onto a line and add up |e|². The minimum is the first principal component,
            here at {fmt(pca.degrees, 1)}°, explaining {fmt(pca.explained * 100, 0)}% of the variance. Centring first matters:
            PCA projects onto a line through the centroid, not through the origin.
          </p>
          <svg viewBox="0 0 420 300" className="mt-3 w-full rounded-lg border border-slate-200 bg-white" role="img" aria-label="Data points projected onto a line">
            {(() => {
              const c = pca.centroid;
              const dir = unitFromAngle(pcaAngle);
              const s = 52;
              const map = ([x, y]) => [210 + x * s, 150 - y * s];
              const ends = [[c[0] - 3.4 * dir[0], c[1] - 3.4 * dir[1]], [c[0] + 3.4 * dir[0], c[1] + 3.4 * dir[1]]].map(map);
              return (
                <g>
                  <line x1={ends[0][0]} y1={ends[0][1]} x2={ends[1][0]} y2={ends[1][1]} stroke="#ea580c" strokeWidth="3" />
                  {DATA_POINTS.map((point, i) => {
                    const { p: proj } = projectVector([point[0] - c[0], point[1] - c[1]], dir);
                    const foot = map([c[0] + proj[0], c[1] + proj[1]]);
                    const at = map(point);
                    return (
                      <g key={i}>
                        <line x1={at[0]} y1={at[1]} x2={foot[0]} y2={foot[1]} stroke="#e11d48" strokeWidth="1.5" strokeDasharray="4 3" />
                        <circle cx={foot[0]} cy={foot[1]} r="3.5" fill="#ea580c" />
                        <circle cx={at[0]} cy={at[1]} r="5" fill="#0f172a" />
                      </g>
                    );
                  })}
                  <circle cx={map(c)[0]} cy={map(c)[1]} r="5" fill="none" stroke="#0284c7" strokeWidth="2.5" />
                </g>
              );
            })()}
          </svg>
          <label className="mt-3 grid gap-1 text-sm font-bold text-slate-700">
            Line angle: {pcaAngle}° · RSS = {fmt(rss)} (minimum {fmt(pca.rss)} at {fmt(pca.degrees, 1)}°)
            <input type="range" min="0" max="179" step="1" value={pcaAngle} onChange={(event) => setPcaAngle(Number(event.target.value))} />
          </label>
          <svg viewBox="0 0 420 90" className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50" role="img" aria-label="Residual sum of squares against line angle">
            <polyline
              points={rssCurve.pts.map(([deg, value]) => `${(deg / 180) * 400 + 10},${82 - (value / rssCurve.max) * 70}`).join(' ')}
              fill="none" stroke="#64748b" strokeWidth="2"
            />
            <line x1={(pca.degrees / 180) * 400 + 10} y1="8" x2={(pca.degrees / 180) * 400 + 10} y2="82" stroke="#ea580c" strokeWidth="2" strokeDasharray="4 3" />
            <circle cx={(pcaAngle / 180) * 400 + 10} cy={82 - (rss / rssCurve.max) * 70} r="5" fill="#ea580c" />
            <text x="10" y="14" fontSize="11" fontWeight="700" fill="#475569">RSS vs angle · dashed: PCA optimum</text>
          </svg>
        </div>

        <div className="grid content-start gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-lg font-black text-slate-950">Oblique projection: idempotent, not orthogonal</h3>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              Project onto the same line, but travel along a direction tilted {tilt}° from perpendicular. P² = P still holds
              and the eigenvalues are still 1 and 0 — but Pᵀ ≠ P, the residual is not perpendicular, p is not the closest
              point, and |p| can exceed |b|.
            </p>
            <label className="mt-3 grid gap-1 text-sm font-bold text-slate-700">
              Tilt from perpendicular: {tilt}°
              <input type="range" min="-70" max="70" step="1" value={tilt} onChange={(event) => setTilt(Number(event.target.value))} />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="max |P²−P|" value={sci(obliqueCheck.idempotentError)} />
              <Stat label="max |Pᵀ−P|" value={fmt(obliqueCheck.symmetryError, 3)} />
              <Stat label="e · u" value={fmt(dot(oblique.e, u))} note="not zero" />
              <Stat label="|p| / |b|" value={fmt(norm(b) === 0 ? 0 : norm(oblique.p) / norm(b))} note="can exceed 1" />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-lg font-black text-slate-950">Least squares is a projection</h3>
            <p className="mt-1 text-sm leading-6 text-slate-700">
              Fitting ŷ = {fmt(fit.intercept)} + {fmt(fit.slope)}x to {LS_POINTS.length} points: the fitted values ŷ = Hy are the
              projection of y onto col(A), A = [1&nbsp;x], and H = A(AᵀA)⁻¹Aᵀ is the hat matrix. Residuals are orthogonal to
              both columns: Σe = {sci(Math.abs(fit.normalResidual[0]))}, Σxe = {sci(Math.abs(fit.normalResidual[1]))}.
              trace(H) = {fmt(fit.hatTrace)} = rank(A), however many points there are. RSS = {fmt(fit.rss, 3)}.
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              Numerical caution: forming AᵀA squares the condition number, κ(AᵀA) = κ(A)², so production solvers use QR or SVD
              instead of the normal equations. See{' '}
              <a className="font-bold text-orange-700 underline" href="../least-squares-projection/">Least Squares Projection</a>{' '}
              and <a className="font-bold text-orange-700 underline" href="../condition-number/">Condition Number</a>.
            </p>
          </div>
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

      <AssessmentPanel lessonId="projection-matrices" title="Projection Matrices check" />
    </div>
  );
}
