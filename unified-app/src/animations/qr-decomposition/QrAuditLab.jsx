import React, { useMemo, useState } from 'react';
import {
  householderSignAudit,
  kahanAudit,
  lauchliAudit,
  leastSquaresAudit,
  pivotingAudit,
} from './qrAuditModel.js';

function Row({ label, children }) {
  return (
    <div className="grid gap-2 border-t border-slate-200 py-4 lg:grid-cols-[220px_1fr] lg:gap-6">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <div className="text-sm leading-6 text-slate-700">{children}</div>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange }) {
  return (
    <label className="mb-2 grid max-w-md gap-1 font-bold text-slate-700">
      <span>{label}</span>
      <input
        min={min}
        max={max}
        step={step}
        type="range"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

const sci = (value) => value.toExponential(1);

export default function QrAuditLab() {
  const [logEps, setLogEps] = useState(8);
  const [kahanN, setKahanN] = useState(20);
  const [degree, setDegree] = useState(12);
  const [showAnswer, setShowAnswer] = useState(false);

  const lauchli = useMemo(() => lauchliAudit(logEps), [logEps]);
  const sign = useMemo(() => householderSignAudit(logEps), [logEps]);
  const pivoting = useMemo(() => pivotingAudit(9), []);
  const kahan = useMemo(() => kahanAudit(kahanN), [kahanN]);
  const leastSquares = useMemo(() => leastSquaresAudit(degree), [degree]);

  return (
    <section className="mx-auto mt-4 max-w-5xl rounded-lg border border-slate-200 bg-white p-5">
      <p className="text-xs font-black uppercase tracking-wide text-cyan-700">QR audit</p>
      <h3 className="mt-1 text-xl font-black text-slate-950">
        Same factorization, three very different Q&apos;s.
      </h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        In exact arithmetic classical Gram-Schmidt, modified Gram-Schmidt and Householder
        reflections produce the same Q. In floating point they do not: orthogonality is lost
        at a rate set by the algorithm, not by the matrix alone. These fixtures run all three
        for real, plus the rank and least-squares prices the walkthrough leaves unstated.
      </p>

      <div className="mt-2">
        <Row label="Läuchli: orthogonality loss">
          <Slider
            label={`Column agreement eps = 10^-${logEps}`}
            value={logEps}
            min="4"
            max="9"
            step="1"
            onChange={setLogEps}
          />
          <p>
            Three columns agree on a leading 1 and differ only by eps, so the condition
            number grows like 1/eps. Worst entry of QᵀQ − I: classical Gram-Schmidt{' '}
            <strong>{sci(lauchli.classical)}</strong>, modified{' '}
            <strong>{sci(lauchli.modified)}</strong>, Householder{' '}
            <strong>{sci(lauchli.householder)}</strong>. At eps = 10⁻⁸ the classical columns
            have dot product 0.5 — orthogonality is gone, not dented — because its loss grows
            like κ² times machine epsilon, modified like κ, Householder like machine epsilon
            alone. One reorthogonalization pass repairs the classical version to{' '}
            <strong>{sci(lauchli.reorthogonalized)}</strong>: twice is enough, which is why
            blocked Gram-Schmidt in libraries reorthogonalizes instead of switching algorithm.
          </p>
        </Row>

        <Row label="Householder sign">
          <p>
            A reflector is built from v = x − αe₁. For x = (1, {sci(sign.eps)}) the cancelling
            sign gives v₁ = <strong>{sci(sign.cancelling)}</strong> — at eps = 10⁻⁸ exactly
            zero, so the reflector direction is rounding noise. The sign libraries use adds
            the magnitudes instead: v₁ = <strong>{sign.adding.toFixed(2)}</strong>. The
            stability of Householder QR is not the reflection idea alone; it is this sign.
          </p>
        </Row>

        <Row label="Pivoting and rank">
          <p>
            For A = [[10⁻⁹, 1], [0, 1]] the R diagonal in the given order is{' '}
            <strong>{sci(pivoting.plain[0])}, {pivoting.plain[1].toFixed(1)}</strong> — a rank
            test stopping at the first small diagonal misreads it. Column pivoting takes the
            large column first and the diagonal becomes{' '}
            <strong>{pivoting.pivoted[0].toFixed(2)}, {sci(pivoting.pivoted[1])}</strong>,
            decreasing, with the near-dependence exposed in the last entry. But pivoting is a
            heuristic, not a guarantee — see the next row.
          </p>
        </Row>

        <Row label="Kahan: pivoting fooled">
          <Slider
            label={`Kahan matrix size: ${kahanN} × ${kahanN}`}
            value={kahanN}
            min="8"
            max="24"
            step="1"
            onChange={setKahanN}
          />
          <p>
            Every column of this matrix has norm exactly 1, so pivoting never swaps, and the
            last R diagonal reads <strong>{kahan.lastDiagonal.toFixed(3)}</strong> — comfortably
            full rank. The smallest singular value is actually{' '}
            <strong>{sci(kahan.sigmaMin)}</strong>, over{' '}
            {Math.round(kahan.lastDiagonal / kahan.sigmaMin)}× smaller. Pivoted QR usually
            reveals rank and is much cheaper than the SVD, but &ldquo;usually&rdquo; is doing
            real work: when the rank decision matters, the SVD is the referee.
          </p>
        </Row>

        <Row label="Least squares vs normal equations">
          <Slider
            label={`Polynomial degree fitted on [0, 1]: ${degree}`}
            value={degree}
            min="4"
            max="12"
            step="1"
            onChange={setDegree}
          />
          <p>
            The data is built from known coefficients (all ones), so error is measurable.
            Worst coefficient error: normal equations{' '}
            <strong>{sci(leastSquares.normalError)}</strong>, Householder QR{' '}
            <strong>{sci(leastSquares.qrError)}</strong>. Forming AᵀA squares the condition
            number before the solve even starts. Worse, both residuals look excellent —{' '}
            {sci(leastSquares.normalResidual)} against {sci(leastSquares.qrResidual)} — so a
            small residual cannot acquit wrong coefficients. The normal equations are about
            half the flops; this is what the saving costs.
          </p>
        </Row>

        <Row label="Check">
          <p>
            Your Gram-Schmidt Q has QᵀQ off the identity by 0.5, yet QR still reconstructs A
            accurately. Is the factorization fine?
          </p>
          <button
            type="button"
            className="mt-2 rounded-lg bg-slate-900 px-3 py-1 font-bold text-white"
            onClick={() => setShowAnswer((value) => !value)}
          >
            {showAnswer ? 'Hide answer' : 'Show answer'}
          </button>
          {showAnswer && (
            <p className="mt-2">
              No. Reconstruction only says R absorbed the damage; anything that trusts Q as
              orthonormal — projections, least squares via Qᵀb, subspace angles — is now
              wrong. That is the classical Gram-Schmidt failure above: fix it with modified
              Gram-Schmidt, reorthogonalization, or reflections.
            </p>
          )}
        </Row>
      </div>
    </section>
  );
}
