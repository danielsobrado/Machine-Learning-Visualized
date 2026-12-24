import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PRESETS, add, amplification, analyze, decomposeX, identifiability, matVec,
  nearDeficient, norm, rankAtTolerance, scale, solve,
} from './subspacesModel';

const sci = (x) => {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  if (Math.abs(x) >= 0.01 && Math.abs(x) < 10000) return x.toPrecision(3).replace(/\.?0+$/, '');
  return x.toExponential(1);
};
const vec = (v) => (v ? `(${v.map(sci).join(', ')})` : '—');
const basisText = (basis) => (basis.length ? basis.map(vec).join('  ') : '{0}');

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
          >
            {sci(v)}
          </div>
        ))))}
      </div>
    </div>
  );
}

export default function FundamentalSubspacesAnimation() {
  const [presetId, setPresetId] = useState('rank-deficient');
  const [A, setA] = useState(() => PRESETS[0].A.map((r) => r.slice()));
  const preset = PRESETS.find((p) => p.id === presetId);
  const info = useMemo(() => analyze(A, 1e-10), [A]);

  const [leftAmount, setLeftAmount] = useState(0.6);
  const [nullAmount, setNullAmount] = useState(1.5);
  const solvability = useMemo(() => {
    const xTrue = Array.from({ length: info.n }, (_, i) => (i % 2 === 0 ? 1 : -1));
    const reachable = matVec(A, xTrue);
    const y = info.leftNullBasis[0];
    const b = y ? add(reachable, scale(y, leftAmount)) : reachable;
    const solved = solve(A, b, 1e-10);
    const z = info.nullBasis[0];
    const shifted = z ? add(solved.xParticular, scale(z, nullAmount)) : solved.xParticular;
    const shiftedResidual = norm(matVec(A, shifted).map((v, i) => v - b[i]));
    return { b, solved, shifted, shiftedResidual };
  }, [A, info, leftAmount, nullAmount]);

  const decomposition = useMemo(() => {
    const x = Array.from({ length: info.n }, (_, i) => [1, -1, 2, 0.5][i] ?? 0);
    return { x, ...decomposeX(A, x, 1e-10) };
  }, [A, info.n]);

  const [epsLog, setEpsLog] = useState(-3);
  const [tolLog, setTolLog] = useState(-4);
  const near = useMemo(() => {
    const M = nearDeficient(10 ** epsLog);
    return {
      amp: amplification(M),
      rankHere: rankAtTolerance(M, 10 ** tolLog),
      ranks: [-1, -2, -3, -4, -5, -6].map((t) => ({ tol: t, rank: rankAtTolerance(M, 10 ** t) })),
    };
  }, [epsLog, tolLog]);

  const [shift, setShift] = useState(5);
  const [lambdaLog, setLambdaLog] = useState(-1);
  const ident = useMemo(
    () => identifiability(shift, 10 ** lambdaLog),
    [shift, lambdaLog],
  );

  const choose = (id) => {
    setPresetId(id);
    setA(PRESETS.find((p) => p.id === id).A.map((r) => r.slice()));
  };

  return (
    <div className="space-y-6">
      <Plate
        label="Fundamental subspaces"
        title="What A erases, and what it can never reach"
        note="One SVD hands over orthonormal bases for all four spaces: the first r columns of V span Row(A), the rest Null(A); the first r columns of U span Col(A), the rest Null(Aᵀ). Pick a preset or edit entries — dimensions, bases and orthogonality residuals below are computed from the matrix on screen. The showpiece plate above draws the same bases as domain and codomain planes. Rank is stated at a relative tolerance of 1e-10, because with real data rank is a decision, not a fact."
      >
        <Formula lines={[
          'Rⁿ = Row(A) ⊕ Null(A)        Rᵐ = Col(A) ⊕ Null(Aᵀ)',
          'dim Row = dim Col = r,   dim Null = n − r,   dim Null(Aᵀ) = m − r',
          'Ax = b solvable ⟺ yᵀb = 0 for every y in Null(Aᵀ)   (Fredholm)',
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
        <MatrixView label={`A (${info.m}×${info.n})`} A={A} editable onChange={setA} />
        <Readouts
          items={[
            { label: 'Singular values σ', value: info.sigma.map(sci).join(', '), detail: `rank r = ${info.rank} at tol 1e-10` },
            { label: 'Row(A) ⊂ Rⁿ', value: `dim ${info.dims.row}`, detail: basisText(info.rowBasis) },
            { label: 'Null(A) ⊂ Rⁿ', value: `dim ${info.dims.null}`, detail: basisText(info.nullBasis) },
            { label: 'Col(A) ⊂ Rᵐ', value: `dim ${info.dims.col}`, detail: basisText(info.colBasis) },
            { label: 'Null(Aᵀ) ⊂ Rᵐ', value: `dim ${info.dims.leftNull}`, detail: basisText(info.leftNullBasis) },
            {
              label: 'Orthogonality, measured',
              value: sci(Math.max(info.checks.rowNullCross, info.checks.colLeftNullCross)),
              detail: `max |row·null| and |col·left-null|; ||A·z|| ≤ ${sci(info.checks.aTimesNull)}, ||Aᵀy|| ≤ ${sci(info.checks.atTimesLeftNull)}`,
            },
          ]}
        />
        <Note label="Ambient spaces first">
          Row(A) and Null(A) live in Rⁿ and are orthogonal complements there;
          Col(A) and Null(Aᵀ) live in Rᵐ. Row and column spaces share the
          dimension r but usually not the ambient space — comparing them as
          sets is the standard error.
        </Note>
      </Plate>

      <Plate
        label="Invisible component"
        title="A sees only the row-space part of x"
        note="Split x into its row and null components. A annihilates the null part exactly, so Ax depends only on the visible part — which is why infinitely many x can share one output, and why no measurement through A can ever recover the erased component."
      >
        <Readouts
          items={[
            { label: 'x', value: vec(decomposition.x) },
            { label: 'Visible part (Row)', value: vec(decomposition.xRow), detail: `||·|| = ${sci(norm(decomposition.xRow))}` },
            { label: 'Invisible part (Null)', value: vec(decomposition.xNull), detail: `${sci(decomposition.invisibleShare * 100)}% of ||x|| is erased` },
            { label: 'Ax', value: vec(decomposition.Ax), detail: `A·(visible part) = ${vec(decomposition.AxRow)} — identical` },
          ]}
        />
      </Plate>

      <Plate
        label="Solvability"
        title="Fredholm: the left null space grades every b"
        note="Here b is built as a reachable output plus t times a left-null vector, so the slider is exactly the Fredholm violation yᵀb. At t = 0 the system is consistent; any t ≠ 0 and no x exists, with residual exactly |t| — least squares can only project b back onto Col(A). When solutions exist they form an affine space x_p + Null(A): slide along the null direction and the residual does not move, only ||x|| does. The minimum-norm solution x_p is the one lying in Row(A)."
      >
        <ControlBench label="Right-hand side">
          <Slider label="Left-null lift t" value={leftAmount} min={-1} max={1} step={0.1} onChange={setLeftAmount} format={(v) => v.toFixed(1)} />
          <Slider label="Null shift c" value={nullAmount} min={-3} max={3} step={0.5} onChange={setNullAmount} format={(v) => v.toFixed(1)} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'b', value: vec(solvability.b) },
            {
              label: 'Fredholm tests yᵀb',
              value: solvability.solved.fredholm.length
                ? solvability.solved.fredholm.map(sci).join(', ')
                : 'none — Col(A) is everything',
              detail: solvability.solved.consistent ? 'all zero: consistent' : 'nonzero: no solution exists',
            },
            { label: 'Residual ||Ax_p − b||', value: sci(solvability.solved.residual), detail: `left-null part of b has norm ${sci(solvability.solved.leftNullNorm)}` },
            { label: 'x_p (minimum norm)', value: vec(solvability.solved.xParticular), detail: `||x_p|| = ${sci(norm(solvability.solved.xParticular))}, lies in Row(A)` },
            {
              label: 'x_p + c·z',
              value: vec(solvability.shifted),
              detail: `residual ${sci(solvability.shiftedResidual)} — unchanged; ||x|| = ${sci(norm(solvability.shifted))}`,
            },
            { label: 'Solution set', value: solvability.solved.consistent ? `affine, dim ${solvability.solved.affineDim}` : 'empty', detail: `n − r = ${info.n} − ${info.rank}` },
          ]}
        />
      </Plate>

      <Plate
        label="Rank is a decision"
        title="Near-deficient: tolerance chooses the subspaces"
        note="Two nearly parallel columns (the second is the first plus ε in one entry). In exact arithmetic the rank is 2; σ₂ ≈ ε/√2, so any tolerance above that declares rank 1 and invents a null direction that is not quite null. The price of keeping σ₂ is amplification: producing a unit output along the weak direction needs ||x|| ≈ √2/ε. There is no tolerance-free answer — report the tolerance with the rank, and look for a gap in σ before trusting either choice."
      >
        <ControlBench label="Near-deficient matrix">
          <Slider label="ε (log₁₀)" value={epsLog} min={-6} max={-1} step={1} onChange={setEpsLog} format={(v) => `1e${v}`} />
          <Slider label="Tolerance (log₁₀)" value={tolLog} min={-6} max={-1} step={1} onChange={setTolLog} format={(v) => `1e${v}`} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'σ₁, σ₂', value: near.amp.sigma.map(sci).join(', ') },
            { label: 'Rank at your tolerance', value: String(near.rankHere), detail: near.rankHere === 1 ? 'declared rank 1: a null direction appears' : 'declared rank 2: no null space' },
            { label: 'κ(A)', value: sci(near.amp.kappa) },
            { label: 'Weak-direction gain 1/σ₂', value: sci(near.amp.weakestGain), detail: '||x|| per unit output along u₂' },
          ]}
        />
        {near.ranks.map((row) => (
          <BarTrack
            key={row.tol}
            label={`rank at tol 1e${row.tol}`}
            value={String(row.rank)}
            width={row.rank * 50}
            tone={row.rank === 2 ? 'accent' : 'warning'}
          />
        ))}
      </Plate>

      <Plate
        label="Identifiability"
        title="A null space in the data means the weights are not knowable"
        note="Six samples, three features, but feature 3 is exactly feature 1 + feature 2, so Null(X) is one-dimensional. Shifting the weights along that direction changes nothing the data can see: predictions are identical to machine precision while ||w|| grows without bound. Only the row-space part of w is identifiable. Ridge resolves the ambiguity by shrinking — its solution has exactly zero null component at every λ — at the price of biasing the visible part, visible as prediction error on noiseless data."
      >
        <ControlBench label="Ambiguity and ridge">
          <Slider label="Null shift t" value={shift} min={-10} max={10} step={1} onChange={setShift} />
          <Slider label="Ridge λ (log₁₀)" value={lambdaLog} min={-4} max={1} step={1} onChange={setLambdaLog} format={(v) => `1e${v}`} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Null direction z', value: vec(ident.z), detail: 'feature3 = feature1 + feature2' },
            { label: 'w + t·z', value: vec(ident.wShifted), detail: `||w|| = ${sci(ident.shiftedNorm)}` },
            { label: 'Prediction change', value: sci(ident.predictionGap), detail: 'identical predictions, different weights' },
            { label: 'Ridge w', value: vec(ident.ridge), detail: `null component ${sci(ident.ridgeNullComponent)} — exactly zero` },
            { label: 'Ridge prediction error', value: sci(ident.ridgePredictionError), detail: 'the bias paid for uniqueness' },
            { label: 'True w null component', value: sci(ident.trueNullComponent), detail: 'present in truth, invisible in data, removed by ridge' },
          ]}
        />
      </Plate>

      <Plate label="Failure modes" title="Where the picture breaks">
        <NoteRow>
          <Note label="Rank without tolerance">
            &ldquo;The rank is 2&rdquo; for measured data is incomplete. Singular
            values decay; where you cut decides which directions count as
            null. A gap in σ makes the decision robust, a smooth decay makes
            it a modelling choice with consequences either way.
          </Note>
          <Note label="Consistent ≠ unique, unique ≠ consistent">
            Null(A) = {'{0}'} gives at most one solution; b in Col(A) gives at
            least one. Tall full-rank systems are unique-if-solvable and
            usually unsolvable; wide systems are solvable and never unique.
            The two questions live on opposite sides of A.
          </Note>
          <Note label="Regularisation picks, it does not reveal">
            Ridge, minimum-norm and early stopping each select one point of
            the affine solution set. The selected weights are a convention,
            not a discovery — interpreting a null-space component of fitted
            weights is interpreting the regulariser.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;The solver returned weights, so the weights are determined by
          the data.&rdquo; The identifiability plate refutes it: with a null
          direction in X, w + t·z fits identically for every t, and the
          returned point says more about the solver&rsquo;s convention
          (minimum norm, ridge λ) than about the world. Check dim Null(X)
          before interpreting any coefficient — what A erases, no algorithm
          downstream can recover.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/matrix-decompositions">Matrix decompositions</a> ·{' '}
          <a className="font-bold underline" href="/animation/projection-matrices">Projection matrices</a> ·{' '}
          <a className="font-bold underline" href="/animation/pseudoinverse">Pseudoinverse</a> ·{' '}
          <a className="font-bold underline" href="/animation/least-squares-projection">Least squares</a> ·{' '}
          <a className="font-bold underline" href="/animation/low-rank-approximation">Low-rank approximation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="fundamental-subspaces" title="Fundamental subspaces check" />
    </div>
  );
}
