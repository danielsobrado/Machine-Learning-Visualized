import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PRESETS, eig2, jacobiEigen, matVec, norm, perturbation,
  powerIteration, rayleigh, rayleighRange, residual, seededSymmetric, transient,
} from './eigenvalueModel';

const sci = (x) => {
  if (x === null || x === undefined) return '—';
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  if (Math.abs(x) >= 0.01 && Math.abs(x) < 10000) return x.toPrecision(3).replace(/\.?0+$/, '');
  return x.toExponential(1);
};
const fmtLambda = (e) => (e.im === 0
  ? sci(e.re)
  : `${sci(e.re)} ${e.im > 0 ? '+' : '−'} ${sci(Math.abs(e.im))}i`);
const vec = (v) => (v ? `(${v.map(sci).join(', ')})` : 'none (complex)');

export default function EigenvalueAnimation() {
  const [presetId, setPresetId] = useState('symmetric');
  const [A, setA] = useState(() => PRESETS[0].A.map((r) => r.slice()));
  const preset = PRESETS.find((p) => p.id === presetId);
  const info = useMemo(() => eig2(A), [A]);

  const [angle, setAngle] = useState(35);
  const probe = useMemo(() => {
    const t = (angle * Math.PI) / 180;
    const x = [Math.cos(t), Math.sin(t)];
    const Ax = matVec(A, x);
    const lambda = rayleigh(A, x);
    return {
      lambda,
      alignment: Math.abs((Ax[0] * x[0] + Ax[1] * x[1]) / Math.max(1e-300, norm(Ax))),
      residual: residual(A, lambda, x),
      stretch: norm(Ax),
    };
  }, [A, angle]);

  const [steps, setSteps] = useState(30);
  const power = useMemo(
    () => powerIteration(A, [Math.cos(0.6), Math.sin(0.6)], steps),
    [A, steps],
  );

  const symmetric = useMemo(() => jacobiEigen(seededSymmetric(6, 7)), []);
  const range = useMemo(() => rayleighRange(A), [A]);
  const trans = useMemo(() => transient(A, 60), [A]);
  const normalTwin = useMemo(() => transient([[0.9, 0], [0, 0.8]], 60), []);
  const nonnormal = useMemo(
    () => transient(PRESETS.find((p) => p.id === 'nonnormal').A, 60),
    [],
  );

  const [epsLog, setEpsLog] = useState(-6);
  const pert = useMemo(() => perturbation(10 ** epsLog), [epsLog]);

  const choose = (id) => {
    setPresetId(id);
    setA(PRESETS.find((p) => p.id === id).A.map((r) => r.slice()));
  };
  const setEntry = (i, j, value) => {
    const next = A.map((r) => r.slice());
    next[i][j] = Number(value) || 0;
    setA(next);
  };

  return (
    <div className="space-y-6">
      <Plate
        label="Invariant directions"
        title="Eigenvectors are the directions A refuses to turn"
        note="For most directions A both stretches and turns. An eigenvector is the exception: Av lands on the same line, scaled by λ — flipped if λ < 0, erased if λ = 0. The eigenvalues are the roots of det(A − λI) = λ² − tr(A)λ + det(A), so their sum is the trace and their product the determinant, identities checked live below. Pick a preset or edit A; the showpiece plate above draws the unit circle, its image, and the eigenvector lines that exist. Two presets have fewer lines than eigenvalues, and that is the point."
      >
        <Formula lines={[
          'A v = λ v,  v ≠ 0        det(A − λI) = 0',
          'λ₁ + λ₂ = tr(A),   λ₁λ₂ = det(A)',
          'alignment |cos(Ax, x)| = 1  ⟺  x is an eigenvector (real λ)',
        ]} />
        <ControlBench label="Matrix">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Preset</span></span>
            <select value={presetId} onChange={(e) => choose(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <span className="nb-slider-help">{preset.note}</span>
          </label>
          <Slider label="Test vector angle (degrees)" value={angle} min={0} max={175} step={5} onChange={setAngle} />
        </ControlBench>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 72px)', gap: 4 }}>
          {A.map((row, i) => row.map((v, j) => (
            <input
              key={`${i}-${j}`}
              type="number"
              step="any"
              value={v}
              aria-label={`A row ${i + 1} column ${j + 1}`}
              onChange={(e) => setEntry(i, j, e.target.value)}
              className="rounded border border-slate-300 px-1 py-1 text-center font-mono text-sm"
            />
          )))}
        </div>
        <Readouts
          items={[
            { label: 'Kind', value: info.kind.replaceAll('-', ' '), detail: info.isSymmetric ? 'symmetric: real λ, orthogonal v' : `nonnormality ||AAᵀ−AᵀA|| = ${sci(info.nonnormality)}` },
            { label: 'Eigenvalues λ₁, λ₂', value: info.eigenvalues.map(fmtLambda).join(', '), detail: `sum ${sci(info.eigenvalues[0].re + info.eigenvalues[1].re)} = tr ${sci(info.trace)}; product = det ${sci(info.determinant)}` },
            { label: 'Eigenvectors v₁, v₂', value: `${vec(info.eigenvectors[0])}  ${vec(info.eigenvectors[1])}`, detail: info.defective ? 'only one direction for a double λ' : info.kind === 'complex' ? `rotation by ${sci((info.rotationAngle * 180) / Math.PI)}° per application, |λ| = ${sci(info.spectralRadius)}` : `residuals ||Av−λv|| ≤ ${sci(Math.max(...info.residuals.filter((r) => r !== null)))}` },
            { label: 'cond(V), eigenvector basis', value: sci(info.condV), detail: info.condV === 1 ? 'orthogonal basis' : 'large cond(V): nearly parallel eigenvectors, sensitive λ' },
            { label: 'Test x alignment |cos(Ax, x)|', value: probe.alignment.toFixed(4), detail: `stretch ||Ax|| = ${sci(probe.stretch)} — a stretch is not an eigenvalue unless alignment is 1` },
            { label: 'Rayleigh quotient at x', value: sci(probe.lambda), detail: `residual ||Ax − λx|| = ${sci(probe.residual)}; zero only on an eigenvector` },
          ]}
        />
        <Note label="Complex means rotation">
          A real matrix can have no real eigenvector at all. A complex pair
          a ± bi is a rotation-scaling in disguise: |λ| = √(a²+b²) is the
          growth per step and arg λ the turn. The rotation preset has
          |λ| = 1, so iterates circle forever at constant length — stable,
          but never settling on a direction.
        </Note>
      </Plate>

      <Plate
        label="Power iteration"
        title="Repeated application finds the dominant direction — at the gap's pace"
        note="x ← Ax/||Ax|| amplifies the dominant eigenvector component relative to the rest by |λ₂/λ₁| each step, so the eigenvalue gap, not the size of λ₁, sets the speed. Watch the failure modes in the presets: close-gap (ratio 0.99) needs about 1,375 steps to suppress the second component by 1e-6; negative-dominant flips sign every step yet converges in direction; rotation never converges and the residual stays at 0.6 instead of pretending; defective aligns only like 1/k because there is no second eigenvector to decay against."
      >
        <ControlBench label="Iteration">
          <Slider label="Steps" value={steps} min={1} max={200} step={1} onChange={setSteps} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Gap ratio |λ₂/λ₁|', value: sci(power.gapRatio), detail: power.gapRatio >= 1 ? 'no dominant direction: standard theory does not apply' : `steps to suppress by 1e-6: ${power.stepsFor1e6}` },
            { label: 'Rayleigh quotient after steps', value: sci(power.finalLambda) },
            { label: 'Residual ||Ax − λx||', value: sci(power.finalResidual), detail: power.converged ? 'converged' : 'not converged — reported, not hidden' },
            { label: 'Sign flips', value: String(power.signFlips), detail: 'a negative dominant λ flips x each step; direction still converges' },
          ]}
        />
        {[0, 1, 2, 5, 10, 20, 50, 100, 200].filter((k) => k <= steps).map((k) => {
          const h = power.history[Math.min(k, power.history.length - 1)];
          return (
            <BarTrack
              key={k}
              label={`residual after ${k} steps`}
              value={sci(h.residual)}
              width={Math.max(1, Math.min(100, (Math.log10(h.residual + 1e-16) + 16) * 6.25))}
              tone={h.residual < 1e-10 ? 'accent' : 'warning'}
            />
          );
        })}
      </Plate>

      <Plate
        label="Symmetric case"
        title="The spectral theorem: real λ, orthogonal v, no exceptions"
        note="A seeded symmetric 6×6, diagonalised by Jacobi rotations computed in the page. Every eigenvalue is real, eigenvectors are orthonormal, and A = QΛQᵀ reconstructs to machine precision — the structure PCA and covariance methods rely on. The Rayleigh quotient over all directions ranges exactly between the extreme eigenvalues, and is stationary at eigenvectors, which is why its error is quadratic in the direction error. For a nonsymmetric A the quotient range is set by the symmetric part (A+Aᵀ)/2 and can stick out beyond A's own eigenvalues, as the triangular preset shows: quotient up to 2.21 although λ ≤ 2."
      >
        <Readouts
          items={[
            { label: 'Eigenvalues (seeded symmetric 6×6)', value: symmetric.eigenvalues.map(sci).join(', '), detail: `sum ${sci(symmetric.sumEigenvalues)} = trace ${sci(symmetric.trace)}` },
            { label: 'Max residual ||Av − λv||', value: sci(Math.max(...symmetric.residuals)) },
            { label: 'Orthogonality ||QᵀQ − I||', value: sci(symmetric.orthError), detail: `reconstruction ||QΛQᵀ − A|| = ${sci(symmetric.reconError)}` },
            { label: 'Rayleigh range of current A', value: `[${sci(range.min)}, ${sci(range.max)}]`, detail: info.isSymmetric ? 'equals [λ₂, λ₁] for symmetric A' : 'set by (A+Aᵀ)/2, not by λ of A' },
          ]}
        />
      </Plate>

      <Plate
        label="Transient growth"
        title="Eigenvalues govern the limit, not the journey"
        note="The nonnormal preset has eigenvalues 0.9 and 0.8, safely inside the unit circle, so A^k → 0. But ||A^k|| first peaks at about 27 around k = 6: a perturbation can be amplified 27-fold before it decays. A normal matrix with the identical eigenvalues, diag(0.9, 0.8), never exceeds 1. The difference is eigenvector geometry — cond(V) = 200, the two eigenvectors are nearly parallel, and large cancelling components must unwind before decay shows. Stability conclusions from eigenvalues alone are asymptotic statements."
      >
        <Readouts
          items={[
            { label: 'Nonnormal peak ||A^k||', value: sci(nonnormal.peak.norm), detail: `at k = ${nonnormal.peak.k}, although ρ(A) = ${sci(nonnormal.spectralRadius)} < 1` },
            { label: 'Normal twin diag(0.9, 0.8) peak', value: sci(normalTwin.peak.norm), detail: 'same eigenvalues, no transient' },
            { label: 'Current A peak (k ≤ 60)', value: sci(trans.peak.norm), detail: `at k = ${trans.peak.k}; ρ(A) = ${sci(trans.spectralRadius)}` },
          ]}
        />
        {[0, 1, 2, 4, 6, 10, 20, 40].map((k) => (
          <BarTrack
            key={k}
            label={`nonnormal ||A^${k}||`}
            value={sci(nonnormal.norms[k].norm)}
            width={Math.min(100, (nonnormal.norms[k].norm / nonnormal.peak.norm) * 100)}
            tone={k === nonnormal.peak.k ? 'warning' : 'accent'}
          />
        ))}
      </Plate>

      <Plate
        label="Sensitivity"
        title="Near a defective matrix, eigenvalues move like √ε"
        note="Perturb the defective [[2,1],[0,2]] by ε in one entry and the double eigenvalue splits as 2 ± √ε: ε = 1e-6 moves λ by 1e-3, a thousand times the perturbation. Symmetric matrices are protected by Weyl's theorem — the shift is at most ||E|| — and the same ε moves the symmetric preset's λ₁ by under 3e-7. Between the two, cond(V) is the warning gauge: as eigenvectors align toward defectiveness it grows like 2/ε, and eigenvalue error bounds grow with it."
      >
        <ControlBench label="Perturbation">
          <Slider label="ε (log₁₀)" value={epsLog} min={-8} max={-2} step={1} onChange={setEpsLog} format={(v) => `1e${v}`} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Defective λ shift', value: sci(pert.defectiveShift), detail: `√ε = ${sci(pert.sqrtEps)}; amplification ${sci(pert.defectiveShift / pert.eps)}×` },
            { label: 'Symmetric λ₁ shift', value: sci(pert.symmetricShift), detail: 'bounded by ||E|| = ε (Weyl), here far below it' },
            { label: 'cond(V) at gap ε', value: sci(pert.nearDefectiveCondV), detail: `eigenvector angle ${sci(pert.nearDefectiveAngle)} rad` },
          ]}
        />
      </Plate>

      <Plate label="Failure modes" title="Where eigenvalue intuition breaks">
        <NoteRow>
          <Note label="Repeated ≠ defective, distinct ≠ safe">
            [[2,0],[0,2]] has a double eigenvalue and a full basis; the
            defective preset has a double eigenvalue and one direction.
            Conversely distinct eigenvalues with cond(V) = 200 (nonnormal)
            behave worse than many repeated ones. Count eigenvectors and
            check their angle, not just the λ list.
          </Note>
          <Note label="ρ(A) &lt; 1 is not 'shrinks'">
            It is 'eventually shrinks'. Nonnormal transients amplify first,
            which matters for finite-time dynamics, optimisation and any
            system that is perturbed repeatedly before it can decay.
          </Note>
          <Note label="Largest stretch is σ₁, not λ₁">
            The most A stretches any unit vector is the largest singular
            value. For the nonnormal preset σ₁ ≈ 10 while λ₁ = 0.9.
            Eigenvalues describe invariant directions; singular values
            describe extremes over all directions. Symmetric A is the
            special case where they coincide up to sign.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;All eigenvalues are below 1, so applying A repeatedly only
          shrinks things.&rdquo; The nonnormal preset refutes it on this
          page: λ = 0.9 and 0.8, yet ||A⁶|| ≈ 27. Eigenvalues are exact
          about invariant directions and about the limit; between here and
          the limit, eigenvector geometry — cond(V), nonnormality — decides
          what actually happens.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/matrix-decompositions">Matrix decompositions</a> ·{' '}
          <a className="font-bold underline" href="/animation/fundamental-subspaces">Fundamental subspaces</a> ·{' '}
          <a className="font-bold underline" href="/animation/condition-number">Condition number</a> ·{' '}
          <a className="font-bold underline" href="/animation/pagerank">PageRank</a> ·{' '}
          <a className="font-bold underline" href="/animation/markov-chains">Markov chains</a> ·{' '}
          <a className="font-bold underline" href="/animation/low-rank-approximation">Low-rank approximation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="eigenvalue" title="Eigenvalues check" />
    </div>
  );
}
