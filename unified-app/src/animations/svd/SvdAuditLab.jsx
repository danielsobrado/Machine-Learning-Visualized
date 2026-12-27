import React, { useMemo, useState } from 'react';
import {
  AUDIT_SPECTRUM,
  centeringAudit,
  degenerateRotation,
  eckartYoung,
  noiseFloorAudit,
  randomizedSvdAudit,
  signFlipErrors,
  storageCount,
} from './svdAuditModel.js';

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

export default function SvdAuditLab() {
  const [rank, setRank] = useState(2);
  const [angle, setAngle] = useState(35);
  const [mean, setMean] = useState(5);
  const [oversample, setOversample] = useState(0);
  const [power, setPower] = useState(0);
  const [signal, setSignal] = useState(4);

  const truncation = useMemo(() => eckartYoung(AUDIT_SPECTRUM, rank), [rank]);
  const storage = storageCount(1000, 500, 10);
  const degenerate = useMemo(() => degenerateRotation((angle * Math.PI) / 180), [angle]);
  const signs = useMemo(() => signFlipErrors(), []);
  const centering = useMemo(() => centeringAudit(mean), [mean]);
  const randomized = useMemo(
    () => randomizedSvdAudit(oversample, power),
    [oversample, power],
  );
  const noise = useMemo(() => noiseFloorAudit(signal), [signal]);

  return (
    <section className="mx-auto mt-4 max-w-5xl rounded-lg border border-slate-200 bg-white p-5">
      <p className="text-xs font-black uppercase tracking-wide text-cyan-700">SVD audit</p>
      <h3 className="mt-1 text-xl font-black text-slate-950">
        Optimal in every norm, unique in none of them.
      </h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The walkthrough above decomposes one small matrix. These fixtures price what it leaves
        unstated: truncation error depends on the norm, equal singular values make the vectors
        arbitrary, an uncentered mean hijacks the first component, a randomized sketch pays for
        slow decay, and pure noise has large singular values of its own.
      </p>

      <div className="mt-2">
        <Row label="Eckart–Young, three norms">
          <Slider
            label={`Rank kept: ${rank} of spectrum ${AUDIT_SPECTRUM.join(', ')}`}
            value={rank}
            min="0"
            max="4"
            step="1"
            onChange={setRank}
          />
          <p>
            The same truncation is the best rank-{rank} approximation in every unitarily
            invariant norm at once, but the error number is not one number: Frobenius{' '}
            <strong>{truncation.frobenius.toFixed(2)}</strong>, spectral{' '}
            <strong>{truncation.spectral.toFixed(2)}</strong> (the first dropped singular
            value), nuclear <strong>{truncation.nuclear.toFixed(2)}</strong> (their sum).
            Energy kept reads <strong>{(truncation.energyShare * 100).toFixed(1)}%</strong>,
            which flatters it: at rank 2 that is 90.2% of the energy while the worst direction
            is still off by 4, a third of σ₁. Storage is the other price: a 1000 × 500 matrix
            at rank 10 takes {storage.truncated.toLocaleString()} numbers against{' '}
            {storage.full.toLocaleString()}, and rank only pays while k(m + n + 1) stays well
            under mn.
          </p>
        </Row>

        <Row label="Sign and degeneracy">
          <Slider
            label={`Rotation angle for A = 2I: ${angle}°`}
            value={angle}
            min="0"
            max="90"
            step="1"
            onChange={setAngle}
          />
          <p>
            Here σ₁ = σ₂ = 2, so U = V = any rotation reconstructs A exactly: at {angle}° the
            error is <strong>{degenerate.error.toExponential(0)}</strong> and u₁ points wherever
            the solver happened to land. Near-equal singular values are nearly as arbitrary,
            which is why comparing singular vectors across runs needs a subspace angle, not a
            component match. Signs are the discrete version: flipping u₁ alone moves the
            reconstruction by <strong>{signs.flipUOnly.toFixed(1)}</strong> (twice σ₁), flipping
            u₁ and v₁ together by <strong>{signs.flipBoth.toExponential(0)}</strong>. The sign
            of a component means nothing on its own.
          </p>
        </Row>

        <Row label="Centering">
          <Slider
            label={`Mean added to every row: (${mean.toFixed(1)}, 0)`}
            value={mean}
            min="0"
            max="10"
            step="0.5"
            onChange={setMean}
          />
          <p>
            The centered data has singular values exactly 3 and 1. Uncentered, they read{' '}
            <strong>{centering.uncentered[0].toFixed(2)}</strong> and 1, the first component is
            the mean direction, and it holds{' '}
            <strong>{(centering.firstComponentEnergyShare * 100).toFixed(1)}%</strong> of the
            energy — of which the mean itself is{' '}
            {(centering.meanEnergyShare * 100).toFixed(1)}%. At a mean of 5 that is 99.1%
            “explained” by a component that describes where the data sits, not how it varies.
            SVD does not center for you; PCA is SVD after centering, and skipping it spends the
            first component on the offset.
          </p>
        </Row>

        <Row label="Randomized vs truncated">
          <Slider
            label={`Oversampling p: ${oversample} (sketch width ${randomized.width} for rank 3)`}
            value={oversample}
            min="0"
            max="10"
            step="1"
            onChange={setOversample}
          />
          <Slider
            label={`Power iterations q: ${power}`}
            value={power}
            min="0"
            max="2"
            step="1"
            onChange={setPower}
          />
          <p>
            Seeded 24 × 18 matrix, spectrum decaying by 0.72 per step, target rank 3. The
            Eckart–Young optimum is <strong>{randomized.optimal.toFixed(2)}</strong>; this
            sketch gives <strong>{randomized.error.toFixed(2)}</strong>, a factor{' '}
            <strong>{randomized.ratio.toFixed(3)}</strong>. With no oversampling and no power
            iteration the factor is 1.44 — slow decay is exactly where a plain sketch leaks.
            Oversampling by 2 with one power iteration, or 5 with none, brings it to about
            1.00–1.02. Randomized SVD trades a little accuracy for speed, and the exchange rate
            is set by the decay, not by the matrix size.
          </p>
        </Row>

        <Row label="Noise floor">
          <Slider
            label={`Planted rank-1 signal σ: ${signal.toFixed(1)} in 40 × 30 unit noise`}
            value={signal}
            min="0"
            max="15"
            step="0.5"
            onChange={setSignal}
          />
          <p>
            Pure noise is not small: its top singular value here is{' '}
            <strong>{noise.noiseTop.toFixed(2)}</strong> against a Marchenko–Pastur edge of{' '}
            {noise.marchenkoPasturEdge.toFixed(2)}, and its smallest is{' '}
            {noise.noiseBottom.toFixed(2)} against a floor of{' '}
            {noise.marchenkoPasturFloor.toFixed(2)} — a full-rank noise matrix with no zero
            singular values at all. With signal σ = {signal.toFixed(1)} the recovered top value
            is <strong>{noise.sigma1.toFixed(2)}</strong> and its direction aligns{' '}
            <strong>{noise.alignment.toFixed(2)}</strong> with the planted one. Below the
            threshold (mn)<sup>1/4</sup> ≈ {noise.bbpThreshold.toFixed(2)} the signal is
            invisible: at σ = 4 alignment is 0.12 and σ₁ does not move. At σ = 10 alignment is
            0.79 but σ₁ reads 13.36, inflated by the noise it sits in. A large singular value
            is not evidence of structure until it clears the bulk.
          </p>
        </Row>

        <Row label="Check">
          <p>
            Singular values 10, 6, 3, 1. A colleague reports “the best rank-1 error is 6.” Which
            norm are they quoting, and what is the Frobenius error? The spectral norm — 6 is
            σ₂, the worst single direction. Frobenius is √(6² + 3² + 1²) = √46 ≈ 6.78, and the
            nuclear error is 10. Same truncation, three honest answers; an error quoted without
            its norm is not a number yet.
          </p>
        </Row>
      </div>
    </section>
  );
}
