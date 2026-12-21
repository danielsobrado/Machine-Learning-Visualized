import React, { useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import ConditioningLab from './ConditioningLab.jsx';
import {
  EIGENBASIS,
  OPERATORS,
  characteristicCoefficients,
  conditionNumber2,
  determinant,
  determinantMatrix,
  dualBasis,
  eigenvalues2,
  inverse2,
  isOrthogonalBasis,
  isOrthonormalBasis,
  matVec,
  matrixFromBasis,
  nearParallelSweep,
  reconstruct,
  similarityTransform,
  solveCoordinates,
  trace2,
} from './changeOfBasisModel.js';

const fmt = (v, d = 2) => (Number.isFinite(v) ? Number(v).toFixed(d) : '∞');
const vec = (v, d = 2) => `[${v.map((x) => fmt(x, d)).join(', ')}]`;
const eigenText = (values) =>
  values.map(({ re, im }) => (Math.abs(im) < 1e-9 ? fmt(re) : `${fmt(re)} ${im >= 0 ? '+' : '−'} ${fmt(Math.abs(im))}i`)).join(', ');

const BASIS_PRESETS = [
  { id: 'standard', name: 'Standard', basis: { b1: [1, 0], b2: [0, 1] } },
  { id: 'tilted', name: 'Tilted orthogonal', basis: { b1: [1, 1], b2: [-1, 1] } },
  { id: 'scaled', name: 'Scaled', basis: { b1: [2, 0], b2: [0.5, 1] } },
  { id: 'eigen', name: 'Eigenbasis of stretch', basis: EIGENBASIS },
  { id: 'rotated', name: 'Rotated 30° (orthonormal)', basis: { b1: [0.866, 0.5], b2: [-0.5, 0.866] } },
];

const CHECK = {
  question: 'P has the new basis vectors as columns and x is given in standard coordinates. Which product gives the coordinates of x in the new basis, [x]_B?',
  options: ['P x — apply the basis matrix', 'P⁻¹ x — undo the basis matrix', 'Pᵀ x — always, for any basis'],
  answer: 1,
  why: 'P builds x out of coordinates: x = P [x]_B. So coordinates come from undoing it, [x]_B = P⁻¹x. Pᵀ only coincides with P⁻¹ for an orthonormal basis.',
};

function Matrix({ title, m, accent }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{title}</div>
      <div className={`mt-1 font-mono text-base font-bold ${accent ? 'text-orange-700' : 'text-slate-950'}`}>
        [{fmt(m[0][0])}, {fmt(m[0][1])}; {fmt(m[1][0])}, {fmt(m[1][1])}]
      </div>
    </div>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

const SCALE = 42;
const ORIGIN = 210;
const toScreen = ([x, y]) => [ORIGIN + x * SCALE, ORIGIN - y * SCALE];

export default function ChangeOfBasisAnimation() {
  const [basis, setBasis] = useState(BASIS_PRESETS[1].basis);
  const [vector, setVector] = useState([3, 2]);
  const [operatorId, setOperatorId] = useState('stretch');
  const [logAngle, setLogAngle] = useState(1); // degrees = 10^logAngle, 90..0.1 via slider below
  const [picked, setPicked] = useState(null);
  const svgRef = useRef(null);
  const dragging = useRef(null);

  const operator = OPERATORS.find((op) => op.id === operatorId) || OPERATORS[0];
  const det = determinant(basis.b1, basis.b2);
  const singular = Math.abs(det) < 1e-9;
  const kappa = conditionNumber2(basis);

  const lab = useMemo(() => {
    if (singular) return null;
    const p = matrixFromBasis(basis);
    const pinv = inverse2(p);
    const coords = solveCoordinates({ ...basis, vector });
    const rebuilt = reconstruct({ ...basis, coordinates: coords });
    const wrongDirection = matVec(p, vector);
    const transformed = similarityTransform(operator.matrix, basis);
    const viaBasis = matVec(p, matVec(transformed, coords));
    const direct = matVec(operator.matrix, vector);
    return {
      p,
      pinv,
      coords,
      rebuilt,
      wrongDirection,
      transformed,
      dual: dualBasis(basis),
      mapError: Math.hypot(viaBasis[0] - direct[0], viaBasis[1] - direct[1]),
      rebuildError: Math.hypot(rebuilt[0] - vector[0], rebuilt[1] - vector[1]),
    };
  }, [basis, vector, operator, singular]);

  const sweepAngles = [90, 30, 10, 3, 1, 0.3, 0.1];
  const sweep = useMemo(() => nearParallelSweep({ vector: [0, 1], anglesDegrees: sweepAngles }), []);
  const sweepDegrees = Math.min(90, Math.max(0.1, 10 ** logAngle));
  const sweepRow = useMemo(
    () => nearParallelSweep({ vector: [0, 1], anglesDegrees: [sweepDegrees] })[0],
    [sweepDegrees],
  );

  function pointerToWorld(event) {
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * 420;
    const sy = ((event.clientY - rect.top) / rect.height) * 420;
    const clamp = (v) => Math.max(-4.5, Math.min(4.5, v));
    return [clamp((sx - ORIGIN) / SCALE), clamp((ORIGIN - sy) / SCALE)];
  }

  function onPointerMove(event) {
    if (!dragging.current) return;
    const point = pointerToWorld(event);
    if (dragging.current === 'x') setVector(point);
    else setBasis((prev) => ({ ...prev, [dragging.current]: point }));
  }

  const [vx, vy] = toScreen(vector);
  const [b1x, b1y] = toScreen(basis.b1);
  const [b2x, b2y] = toScreen(basis.b2);
  const gridLines = [];
  if (!singular && lab) {
    for (let i = -4; i <= 4; i += 1) {
      const a1 = toScreen([i * basis.b1[0] - 4 * basis.b2[0], i * basis.b1[1] - 4 * basis.b2[1]]);
      const a2 = toScreen([i * basis.b1[0] + 4 * basis.b2[0], i * basis.b1[1] + 4 * basis.b2[1]]);
      const c1 = toScreen([-4 * basis.b1[0] + i * basis.b2[0], -4 * basis.b1[1] + i * basis.b2[1]]);
      const c2 = toScreen([4 * basis.b1[0] + i * basis.b2[0], 4 * basis.b1[1] + i * basis.b2[1]]);
      gridLines.push(
        <g key={i} stroke="#fed7aa" strokeWidth="1">
          <line x1={a1[0]} y1={a1[1]} x2={a2[0]} y2={a2[1]} />
          <line x1={c1[0]} y1={c1[1]} x2={c2[0]} y2={c2[1]} />
        </g>,
      );
    }
  }
  const step1 = lab ? toScreen([lab.coords[0] * basis.b1[0], lab.coords[0] * basis.b1[1]]) : null;

  const invariants = lab
    ? [
        ['trace', fmt(trace2(operator.matrix)), fmt(trace2(lab.transformed))],
        ['det', fmt(determinantMatrix(operator.matrix)), fmt(determinantMatrix(lab.transformed))],
        ['eigenvalues', eigenText(eigenvalues2(operator.matrix)), eigenText(eigenvalues2(lab.transformed))],
        [
          'char. poly λ² + bλ + c',
          `b=${fmt(characteristicCoefficients(operator.matrix).linear)}, c=${fmt(characteristicCoefficients(operator.matrix).constant)}`,
          `b=${fmt(characteristicCoefficients(lab.transformed).linear)}, c=${fmt(characteristicCoefficients(lab.transformed).constant)}`,
        ],
      ]
    : [];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Same vector, new coordinates</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Change of Basis: coordinates are a description, not the vector</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Convention used everywhere here: <strong className="font-mono">P</strong> has the new basis vectors as its{' '}
          <strong>columns</strong>, so <span className="font-mono font-bold">x = P [x]_B</span> and therefore{' '}
          <span className="font-mono font-bold">[x]_B = P⁻¹x</span>. Drag b₁, b₂ or x. The arrow is the object; the
          coordinate pair is just its recipe in the chosen basis. (An earlier version of this page claimed x stayed
          fixed across presets while the scaled preset quietly moved it — the numbers below are all computed live.)
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {BASIS_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setBasis(preset.basis)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-orange-400"
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => { setBasis(BASIS_PRESETS[1].basis); setVector([3, 2]); }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
          >
            <RotateCcw size={14} /> Reset
          </button>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <svg
            ref={svgRef}
            viewBox="0 0 420 420"
            className="h-[420px] w-full touch-none rounded-md bg-slate-50"
            role="img"
            aria-label="Draggable basis vectors and vector with skewed coordinate grid"
            onPointerMove={onPointerMove}
            onPointerUp={() => { dragging.current = null; }}
            onPointerLeave={() => { dragging.current = null; }}
          >
            {gridLines}
            <line x1="0" y1={ORIGIN} x2="420" y2={ORIGIN} stroke="#cbd5e1" />
            <line x1={ORIGIN} y1="0" x2={ORIGIN} y2="420" stroke="#cbd5e1" />
            {lab && step1 ? (
              <g stroke="#64748b" strokeDasharray="5 4" strokeWidth="2">
                <line x1={ORIGIN} y1={ORIGIN} x2={step1[0]} y2={step1[1]} />
                <line x1={step1[0]} y1={step1[1]} x2={vx} y2={vy} />
              </g>
            ) : null}
            <line x1={ORIGIN} y1={ORIGIN} x2={b1x} y2={b1y} stroke="#ea580c" strokeWidth="4" />
            <line x1={ORIGIN} y1={ORIGIN} x2={b2x} y2={b2y} stroke="#0f766e" strokeWidth="4" />
            <line x1={ORIGIN} y1={ORIGIN} x2={vx} y2={vy} stroke="#0f172a" strokeWidth="5" />
            {[
              ['b1', b1x, b1y, '#ea580c', 'b₁'],
              ['b2', b2x, b2y, '#0f766e', 'b₂'],
              ['x', vx, vy, '#0f172a', 'x'],
            ].map(([id, cx, cy, fill, label]) => (
              <g key={id}>
                <circle
                  cx={cx} cy={cy} r="11" fill={fill} stroke="white" strokeWidth="2"
                  className="cursor-grab"
                  onPointerDown={(event) => { dragging.current = id; event.currentTarget.setPointerCapture?.(event.pointerId); }}
                />
                <text x={cx + 14} y={cy - 10} fill={fill} fontSize="17" fontWeight="700">{label}</text>
              </g>
            ))}
          </svg>
          <p className="mt-2 text-xs leading-5 text-slate-600">
            Orange grid = integer combinations of b₁, b₂. Dashed path = c₁b₁ then c₂b₂ reaching x.
            {singular ? ' Basis is singular: b₁ and b₂ are parallel, coordinates do not exist.' : ''}
          </p>
        </div>

        <div className="grid content-start gap-4">
          {lab ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Matrix title="P (columns b₁, b₂)" m={lab.p} />
                <Matrix title="P⁻¹ (rows = dual basis)" m={lab.pinv} accent />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="x (standard)" value={vec(vector)} note={`‖x‖ = ${fmt(Math.hypot(...vector))}, unchanged by basis choice`} />
                <Stat label="[x]_B = P⁻¹x" value={vec(lab.coords)} note={`rebuild error ${lab.rebuildError.toExponential(1)}`} />
                <Stat label="det(P)" value={fmt(det, 3)} note="signed area of the basis parallelogram" />
                <Stat label="κ₂(P)" value={fmt(kappa, 1)} note={isOrthonormalBasis(basis) ? 'orthonormal: P⁻¹ = Pᵀ, κ = 1' : isOrthogonalBasis(basis) ? 'orthogonal but not unit length' : 'coordinate sensitivity'} />
              </div>
              <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-slate-800">
                <strong>Direction trap:</strong> P x = {vec(lab.wrongDirection)} is a different vector — that applies P
                as a transformation. Coordinates need the inverse: P⁻¹x = {vec(lab.coords)}. Dual basis rows{' '}
                {vec(lab.dual[0])} and {vec(lab.dual[1])} extract each coordinate by a dot product, since dualᵢ · bⱼ = δᵢⱼ.
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900">
              Singular basis: det(P) ≈ 0, P⁻¹ does not exist, and x has either no coordinates or infinitely many.
              Drag b₂ away from b₁.
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Operator lab</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">Same map, new matrix: A′ = P⁻¹AP</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          A′ = P⁻¹AP takes B-coordinates in, converts to standard coordinates (P), applies A, and converts the
          result back to B-coordinates (P⁻¹). Pick the eigenbasis preset with the stretch
          operator and A′ becomes diagonal. The shear never diagonalises in any basis; the rotation has no real
          eigenbasis. Trace, determinant, characteristic polynomial and eigenvalues are properties of the map, so they
          survive every basis change.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {OPERATORS.map((op) => (
            <button
              key={op.id}
              type="button"
              onClick={() => setOperatorId(op.id)}
              aria-pressed={operatorId === op.id}
              className={`rounded-md px-3 py-2 text-sm font-semibold ${operatorId === op.id ? 'bg-orange-600 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
            >
              {op.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => { setOperatorId('stretch'); setBasis(EIGENBASIS); }}
            className="rounded-md border border-orange-300 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-800"
          >
            Diagonalise: stretch in its eigenbasis
          </button>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">{operator.note}</p>
        {lab ? (
          <>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <Matrix title="A (standard basis)" m={operator.matrix} />
              <Matrix title="A′ = P⁻¹AP (basis B)" m={lab.transformed} accent />
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Invariant</th><th className="py-2 pr-4">In A</th><th className="py-2">In A′</th>
                  </tr>
                </thead>
                <tbody>
                  {invariants.map(([name, a, b]) => (
                    <tr key={name} className="border-b border-slate-100 font-mono">
                      <td className="py-2 pr-4 font-sans font-semibold text-slate-700">{name}</td>
                      <td className="py-2 pr-4">{a}</td>
                      <td className="py-2">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-slate-700">
              Verified live: P A′ [x]_B vs A x differ by {lab.mapError.toExponential(1)} — same map, two descriptions.
              A defective operator's repeated eigenvalue is also √ε-sensitive: in floating point the shear's double
              eigenvalue splits by ~10⁻⁸ under similarity, which the tests pin down.
            </p>
          </>
        ) : null}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Near-parallel sweep</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">Closing the angle: coordinates explode, the vector does not</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          b₁ = (1, 0), b₂ at angle θ, fixed x = (0, 1). As θ → 0, κ(P) grows like 2/θ and the coordinates become
          huge opposite numbers that cancel — exact in algebra, catastrophic with rounded inputs.
        </p>
        <label className="mt-4 grid max-w-xl gap-2 text-sm font-bold text-slate-700">
          Angle θ: {fmt(sweepDegrees, sweepDegrees < 1 ? 2 : 1)}°
          <input
            type="range" min="-1" max="1.954" step="0.01" value={logAngle}
            onChange={(event) => setLogAngle(Number(event.target.value))}
          />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Stat label="[x]_B at this θ" value={vec(sweepRow.coordinates, 1)} note={`‖coords‖ = ${fmt(sweepRow.coordinateNorm, 1)}`} />
          <Stat label="κ₂(P)" value={fmt(sweepRow.kappa, 0)} note="digits lost ≈ log₁₀κ" />
          <Stat label="det(P) = sin θ" value={fmt(sweepRow.determinant, 4)} note="→ 0 as basis collapses" />
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4">θ</th><th className="py-2 pr-4">[x]_B</th><th className="py-2 pr-4">‖coords‖</th><th className="py-2">κ₂(P)</th>
              </tr>
            </thead>
            <tbody>
              {sweep.map((row) => (
                <tr key={row.degrees} className="border-b border-slate-100 font-mono">
                  <td className="py-2 pr-4">{row.degrees}°</td>
                  <td className="py-2 pr-4">{vec(row.coordinates, 1)}</td>
                  <td className="py-2 pr-4">{fmt(row.coordinateNorm, 1)}</td>
                  <td className="py-2">{fmt(row.kappa, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConditioningLab />

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ['PCA and whitening', 'PCA is a change to the eigenvector basis of the covariance: coordinates decorrelate, variances become the eigenvalues. Whitening then rescales each axis by 1/√λ — a second basis change that makes the covariance identity.'],
          ['Fourier basis', 'The DFT is a change of basis into complex exponentials. Convolution, a coupled operation in the time basis, becomes pointwise multiplication in the frequency basis — the same trick as diagonalising with eigenvectors.'],
          ['Why orthonormal is special', 'For an orthonormal basis P⁻¹ = Pᵀ and κ = 1: coordinates are plain dot products, lengths and angles are preserved, and no cancellation can occur. Every numerically safe basis change tries to stay near this case.'],
        ].map(([title, body]) => (
          <div key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-black text-slate-950">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">{body}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-black text-slate-950">Check: which direction?</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">{CHECK.question}</p>
        <div className="mt-3 grid gap-2">
          {CHECK.options.map((option, index) => (
            <button
              key={option}
              type="button"
              onClick={() => setPicked(index)}
              className={`rounded-md border px-3 py-2 text-left text-sm font-semibold ${
                picked === index
                  ? index === CHECK.answer
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                    : 'border-red-300 bg-red-50 text-red-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        {picked !== null ? <p className="mt-3 text-sm leading-6 text-slate-700">{CHECK.why}</p> : null}
        <p className="mt-4 text-sm leading-6 text-slate-700">
          Cluster:{' '}
          <a className="font-bold text-orange-700 underline" href="../eigenvalue/">Eigenvalues</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../determinant-volume/">Determinant &amp; Volume</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../condition-number/">Condition Number</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../pca/">PCA</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../svd/">SVD</a>.
        </p>
      </section>

      <AssessmentPanel lessonId="change-of-basis" title="Change of Basis check" />
    </div>
  );
}
