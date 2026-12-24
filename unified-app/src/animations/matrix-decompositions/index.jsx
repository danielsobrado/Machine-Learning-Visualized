import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PRESETS, backwardError, cholesky, eigen2, factorCosts, isSymmetric, lauchli,
  leastSquaresCompare, lu, qr, reuseCost, solveLU, svd, vandermonde, wilkinson,
} from './decompositionModel';

const sci = (x) => {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  if (Math.abs(x) >= 0.01 && Math.abs(x) < 10000) return x.toPrecision(3).replace(/\.?0+$/, '');
  return x.toExponential(1);
};
const fmt = (x) => Math.round(x).toLocaleString();

function MatrixView({ label, A, editable, onChange }) {
  return (
    <div>
      <div className="nb-label" style={{ marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${A[0].length}, 64px)`, gap: 4 }}>
        {A.map((row, i) => row.map((v, j) => (editable ? (
          <input
            key={`${i}-${j}`}
            type="number"
            step="any"
            value={v}
            aria-label={`${label} row ${i + 1} column ${j + 1}`}
            onChange={(e) => {
              const next = A.map((r) => r.slice());
              next[i][j] = Number(e.target.value) || 0;
              onChange(next);
            }}
            className="rounded border border-slate-300 px-1 py-1 text-center font-mono text-sm"
          />
        ) : (
          <div
            key={`${i}-${j}`}
            className="rounded border border-slate-200 bg-white px-1 py-1 text-center font-mono text-sm"
            style={{ color: v === 0 ? '#94a3b8' : '#0f172a' }}
          >
            {sci(v)}
          </div>
        ))))}
      </div>
    </div>
  );
}

function verdictFor(A, results) {
  const square = A.length === A[0].length;
  if (!square) return 'Rectangular: QR for least squares, SVD for rank and axes. LU, Cholesky and eigen do not apply.';
  if (results.svd.rank < A.length) return 'Rank-deficient: only the SVD says so honestly (a zero singular value). Solves need a pseudoinverse, not a factorisation of A alone.';
  if (results.chol?.ok) return 'SPD: Cholesky — half the flops of LU, no pivoting needed, and failure would have told you the matrix was not SPD.';
  if (results.eigen?.defective) return 'Defective: no eigenbasis exists at any price. Use Schur/SVD-type methods, not V Λ V⁻¹.';
  return 'General square: pivoted LU to solve, QR when stability matters more than the extra flops, SVD when you need rank or axes.';
}

export default function MatrixDecompositionsAnimation() {
  const [presetId, setPresetId] = useState('tiny-pivot');
  const [A, setA] = useState(() => PRESETS.find((p) => p.id === 'tiny-pivot').A.map((r) => r.slice()));
  const preset = PRESETS.find((p) => p.id === presetId);
  const square = A.length === A[0].length;

  const results = useMemo(() => {
    const out = { svd: svd(A), qr: qr(A) };
    if (square) {
      out.lu = lu(A);
      out.luNoPivot = lu(A, { pivot: false });
      if (isSymmetric(A)) out.chol = cholesky(A);
      if (A.length === 2) out.eigen = eigen2(A);
    }
    return out;
  }, [A, square]);

  const [wilkN, setWilkN] = useState(6);
  const wilk = useMemo(() => lu(wilkinson(wilkN)), [wilkN]);
  const tiny = PRESETS.find((p) => p.id === 'tiny-pivot').A;
  const tinyB = [1, 2];
  const tinyNoPivot = solveLU(lu(tiny, { pivot: false }), tinyB);
  const tinyPivot = solveLU(lu(tiny), tinyB);

  const [logEps, setLogEps] = useState(-8);
  const lauchliRows = useMemo(() => ['classical', 'modified', 'householder'].map((method) => ({
    method, ...qr(lauchli(10 ** logEps), method),
  })), [logEps]);

  const [degree, setDegree] = useState(8);
  const ls = useMemo(
    () => leastSquaresCompare(vandermonde(20, degree), new Array(degree + 1).fill(1)),
    [degree],
  );

  const [logN, setLogN] = useState(3);
  const [logRhs, setLogRhs] = useState(2);
  const n = 10 ** logN;
  const rhs = 10 ** logRhs;
  const costs = factorCosts(n);
  const reuse = reuseCost(n, rhs);

  const choose = (id) => {
    setPresetId(id);
    setA(PRESETS.find((p) => p.id === id).A.map((r) => r.slice()));
  };

  return (
    <div className="space-y-6">
      <Plate
        label="Matrix decompositions"
        title="The matrix decides which factorisation exists"
        note="LU, QR, Cholesky, eigen and SVD are not five spellings of one idea: each assumes something about A, and the assumption is checkable. Pick a preset or edit entries — every factor below is computed from the matrix on screen, residuals included, and failures are reported where they happen instead of patched. The showpiece plate above runs the same model as factor tiles. Structure chooses the decomposition; habit chooses wrong."
      >
        <Formula lines={[
          'PA = LU   A = QR   A = LLᵀ (SPD only)   A = VΛV⁻¹ (diagonalizable only)   A = UΣVᵀ (always)',
          'residual = ||A − factors||_F        backward error = ||b − Ax|| / (||A||·||x|| + ||b||)',
        ]} />
        <ControlBench label="Matrix">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Preset</span></span>
            <select value={presetId} onChange={(e) => choose(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <span className="nb-slider-help">{preset.note}</span>
          </label>
        </ControlBench>
        <div className="flex flex-wrap gap-8">
          <MatrixView label={`A (${A.length}×${A[0].length})`} A={A} editable onChange={setA} />
          {results.lu?.ok && <MatrixView label="U (pivoted LU)" A={results.lu.U} />}
          {results.chol?.ok && <MatrixView label="L (Cholesky)" A={results.chol.L} />}
        </div>
        <Readouts
          items={[
            { label: 'κ(A)', value: sci(results.svd.kappa), detail: `rank ${results.svd.rank} of ${Math.min(A.length, A[0].length)}` },
            {
              label: 'LU growth',
              value: results.lu ? (results.lu.ok ? sci(results.lu.growth) : `fails at pivot ${results.lu.failedAt + 1}`) : 'n/a — not square',
              detail: results.luNoPivot?.ok ? `without pivoting: ${sci(results.luNoPivot.growth)}` : 'without pivoting: zero pivot',
            },
            { label: 'QR residual', value: sci(results.qr.residual), detail: `orthogonality loss ${sci(results.qr.orthLoss)}` },
            {
              label: 'Cholesky',
              value: results.chol ? (results.chol.ok ? `residual ${sci(results.chol.residual)}` : `fails at step ${results.chol.failedAt + 1}`) : 'n/a — not symmetric',
              detail: results.chol && !results.chol.ok ? `pivot would be ${sci(results.chol.pivot)} ≤ 0: not SPD` : 'half the flops of LU',
            },
            {
              label: 'Eigen',
              value: results.eigen
                ? (results.eigen.complex
                  ? `${sci(results.eigen.real)} ± ${sci(results.eigen.imag)}i`
                  : results.eigen.values.map(sci).join(', '))
                : 'n/a here',
              detail: results.eigen
                ? (results.eigen.defective ? 'defective: one direction only' : `cond(V) = ${sci(results.eigen.condV)}`)
                : 'shown for 2×2 presets',
            },
            { label: 'SVD residual', value: sci(results.svd.residual), detail: `σ = ${results.svd.sigma.map(sci).join(', ')}` },
          ]}
        />
        <Note label="Verdict">{verdictFor(A, results)}</Note>
      </Plate>

      <Plate
        label="Pivoting and growth"
        title="Pivoting is cheap insurance, not a guarantee"
        note="The tiny-pivot matrix is perfectly conditioned (κ ≈ 2.6), yet elimination without pivoting divides by 1e-12 and the backward error jumps to ~5e-6 — the computed solution solves a noticeably different system. Partial pivoting fixes that case completely. Wilkinson's matrix shows the limit: even with partial pivoting, entries grow by exactly 2^(n−1), so growth is measured and reported, never assumed away."
      >
        <Slider label="Wilkinson size n" value={wilkN} min={2} max={16} step={1} onChange={setWilkN} />
        <Readouts
          items={[
            { label: 'Wilkinson growth', value: fmt(wilk.growth), detail: `2^${wilkN - 1} = ${fmt(2 ** (wilkN - 1))}, with pivoting` },
            { label: 'Tiny pivot, no pivoting', value: sci(backwardError(tiny, tinyNoPivot, tinyB)), detail: 'backward error' },
            { label: 'Tiny pivot, pivoted', value: sci(backwardError(tiny, tinyPivot, tinyB)), detail: 'backward error' },
            { label: 'κ(tiny-pivot A)', value: sci(svd(tiny).kappa), detail: 'the matrix was never the problem' },
          ]}
        />
      </Plate>

      <Plate
        label="QR stability"
        title="Gram–Schmidt is an algorithm choice, not a definition"
        note="Läuchli's matrix has three nearly parallel columns. Classical Gram–Schmidt subtracts projections computed from the original column and loses orthogonality catastrophically as ε shrinks; modified Gram–Schmidt subtracts one at a time and loses far less; Householder reflections stay at machine precision. All three produce the same R to working precision — only Q tells them apart."
      >
        <Slider
          label="ε (log₁₀)"
          value={logEps} min={-10} max={-2} step={1} onChange={setLogEps}
          format={(v) => `1e${v}`}
        />
        {lauchliRows.map((row) => (
          <BarTrack
            key={row.method}
            label={`${row.method} orthogonality loss`}
            value={sci(row.orthLoss)}
            width={Math.min(100, Math.max(2, (Math.log10(row.orthLoss || 1e-17) + 17) * 6))}
            tone={row.method === 'householder' ? 'accent' : 'warning'}
          />
        ))}
        <Readouts
          items={lauchliRows.map((row) => ({
            label: row.method,
            value: sci(row.orthLoss),
            detail: `residual ${sci(row.residual)}`,
          }))}
        />
      </Plate>

      <Plate
        label="Normal equations"
        title="Forming AᵀA squares the condition number"
        note="Least squares via the normal equations is the cheapest route and the most fragile: κ(AᵀA) = κ(A)², so digits are lost twice as fast. On a Vandermonde system with known true coefficients, the measured error gap widens with degree until AᵀA is numerically singular while QR is still accurate. Same inputs, same right-hand side — only the factorisation differs."
      >
        <Slider label="Polynomial degree" value={degree} min={2} max={12} step={1} onChange={setDegree} />
        <Readouts
          items={[
            { label: 'κ(A)', value: sci(ls.kappa) },
            { label: 'κ(AᵀA)', value: sci(ls.kappaSquared), detail: 'κ², until it overflows to ∞' },
            { label: 'Normal-equations error', value: sci(ls.normalError), detail: 'relative, vs known truth' },
            { label: 'QR error', value: sci(ls.qrError), detail: 'relative, vs known truth' },
          ]}
        />
      </Plate>

      <Plate
        label="Cost and reuse"
        title="Factor once, solve many times"
        note="Leading flop counts for dense square matrices (multiply-add = 2; eigen/SVD constants are typical for iterative methods). The factorisation is the expensive part and the triangular solves are not, which is why forming an explicit inverse to solve systems is paying more for worse accuracy. Storage counts numbers kept, not bytes."
      >
        <ControlBench label="Size">
          <Slider label="n (log₁₀)" value={logN} min={1} max={5} step={1} onChange={setLogN} format={(v) => fmt(10 ** v)} />
          <Slider label="Right-hand sides (log₁₀)" value={logRhs} min={0} max={4} step={1} onChange={setLogRhs} format={(v) => fmt(10 ** v)} />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Method</th><th className="py-1 pr-4">Needs</th>
                <th className="py-1 pr-4">Factor flops</th><th className="py-1 pr-4">Per solve</th>
                <th className="py-1">Storage</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {costs.map((row) => (
                <tr key={row.id} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{row.name}</td>
                  <td className="py-1 pr-4 font-sans">{row.needs}</td>
                  <td className="py-1 pr-4">{sci(row.factor)}</td>
                  <td className="py-1 pr-4">{row.solve ? sci(row.solve) : '—'}</td>
                  <td className="py-1">{sci(row.storage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'LU factor once + solves', value: sci(reuse.factorOnce), detail: `${fmt(rhs)} right-hand sides` },
            { label: 'Refactor every time', value: sci(reuse.refactorEach), detail: `${sci(reuse.refactorEach / reuse.factorOnce)}× more` },
            { label: 'Explicit inverse + multiply', value: sci(reuse.explicitInverse), detail: 'more flops, worse accuracy' },
          ]}
        />
      </Plate>

      <Plate label="Failure modes" title="Where each one breaks">
        <NoteRow>
          <Note label="Eigen is not SVD">
            Eigenvalues can be complex, eigenvectors can fail to span, and
            cond(V) can be 200 while eigenvalues look tame. Singular values
            are always real, sorted and non-negative — that is why rank and
            compression questions go to the SVD.
          </Note>
          <Note label="Cholesky failure is information">
            A non-positive pivot proves the matrix is not SPD — a covariance
            estimate with a negative direction, say. Adding jitter until it
            passes changes the model; report the failure first.
          </Note>
          <Note label="Residual ≠ accuracy">
            A small residual with a large κ still allows a large forward
            error. Backward error says you solved a nearby problem exactly;
            κ says how far that problem's answer can be from yours.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;SVD works for everything, so always use SVD — or just invert
          the matrix.&rdquo; The cost plate refutes the first half: at
          n = 1000 the SVD costs roughly 13× an LU factorisation to answer
          a solve question LU already answers with a backward error at
          machine precision. The reuse plate refutes the second: an explicit
          inverse costs more flops than factor-and-solve and is less
          accurate. Universality is what you pay for when structure is
          absent or unknown — structure chooses the decomposition.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/matrix-multiplication">Matrix multiplication</a> ·{' '}
          <a className="font-bold underline" href="/animation/low-rank-approximation">Low-rank approximation</a> ·{' '}
          <a className="font-bold underline" href="/animation/pseudoinverse">Pseudoinverse</a> ·{' '}
          <a className="font-bold underline" href="/animation/condition-number">Condition number</a> ·{' '}
          <a className="font-bold underline" href="/animation/least-squares-projection">Least squares</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="matrix-decompositions" title="Matrix decompositions check" />
    </div>
  );
}
