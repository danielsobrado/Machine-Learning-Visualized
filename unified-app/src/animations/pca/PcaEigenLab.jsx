import React, { useMemo, useState } from 'react';
import { TASK_SIGNAL_POINTS } from './pcaConstants.js';
import {
  bestThresholdAccuracy,
  covariance,
  explainedVarianceRatio,
  sampleEigenSpread,
  uncenteredTrap,
  whiteningScales,
} from './pcaModel.js';

const WHITEN_LAMBDAS = [4, 1, 0.25, 0.01];

export default function PcaEigenLab() {
  const [meanMagnitude, setMeanMagnitude] = useState(6);
  const [n, setN] = useState(80);
  const trap = uncenteredTrap(meanMagnitude);
  const spread = useMemo(() => sampleEigenSpread(40, n), [n]);
  const scales = whiteningScales(WHITEN_LAMBDAS);
  const task = useMemo(() => {
    const pca = covariance(TASK_SIGNAL_POINTS.map((item) => item.point));
    return {
      explained: explainedVarianceRatio(pca),
      pc1Accuracy: bestThresholdAccuracy(TASK_SIGNAL_POINTS, pca.angle),
      pc2Accuracy: bestThresholdAccuracy(TASK_SIGNAL_POINTS, pca.angle + Math.PI / 2),
    };
  }, []);

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Estimator anatomy</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">What the eigenvalues don&apos;t tell you</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Eigenvalues are sample quantities with conventions attached. Skip centering and PC1 chases the mean;
          sample too few rows and the spectrum spreads itself; whiten and the smallest direction gets the
          loudest voice.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <strong className="text-sm text-slate-950">Centering is not bookkeeping</strong>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            True covariance diag(1, 4): real PC1 is vertical with 80% of variance. Put the cloud&apos;s mean at
            ({meanMagnitude.toFixed(1)}, 0) and run PCA on uncentered second moments instead.
          </p>
          <label className="mt-3 grid gap-2 text-sm font-bold text-slate-700">
            Mean magnitude: {meanMagnitude.toFixed(1)}
            <input type="range" min="0" max="10" step="0.5" value={meanMagnitude}
              aria-label={`Mean magnitude: ${meanMagnitude.toFixed(1)}`}
              onChange={(event) => setMeanMagnitude(Number(event.target.value))} />
          </label>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Uncentered PC1 points {trap.horizontal ? 'horizontally, at the mean' : 'vertically, along the spread'},
            claiming {(trap.claimedShare * 100).toFixed(1)}% while holding only{' '}
            {(trap.trueVarianceShare * 100).toFixed(0)}% of the variance. It flips once the mean passes
            √3 ≈ 1.73 — the mean, not the data, chooses the component.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <strong className="text-sm text-slate-950">Sample eigenvalues spread themselves</strong>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            40 features, true covariance = identity, so every population eigenvalue is exactly 1. Seeded sample
            of n rows:
          </p>
          <label className="mt-3 grid gap-2 text-sm font-bold text-slate-700">
            Rows n: {n}
            <input type="range" min="40" max="400" step="20" value={n}
              aria-label={`Rows n: ${n}`}
              onChange={(event) => setN(Number(event.target.value))} />
          </label>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Largest sample eigenvalue {spread.top.toFixed(2)}, smallest {spread.bottom.toFixed(2)} — against a
            Marchenko–Pastur support of [{spread.mpBottom.toFixed(2)}, {spread.mpTop.toFixed(2)}]. PC1
            &ldquo;explains&rdquo; {(spread.topShare * 100).toFixed(1)}% of variance in pure noise. At high p/n,
            a scree plot shows sampling spread, not structure.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <strong className="text-sm text-slate-950">Whitening amplifies the quietest direction</strong>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            Whitening divides each score by √λ. For λ = {WHITEN_LAMBDAS.join(', ')} the scales are{' '}
            {scales.map((s) => `×${s}`).join(', ')}: the λ = 0.01 direction — usually noise — is amplified
            20× relative to the λ = 4 signal. Distances after whitening are dominated by whatever varied least.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Sign is convention too: v and −v are the same component, scores flip, reconstruction is identical.
            And when eigenvalues tie (isotropic data, λ₁ = λ₂), every orthonormal basis is a valid PCA — the
            &ldquo;components&rdquo; are an arbitrary rotation, so loadings have no meaning to interpret.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <strong className="text-sm text-slate-950">Reconstruction ≠ downstream</strong>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            On the labelled groups above, PC1 keeps {(task.explained * 100).toFixed(1)}% of variance and the best
            threshold on it scores {(task.pc1Accuracy * 100).toFixed(0)}% — chance. PC2 keeps{' '}
            {((1 - task.explained) * 100).toFixed(1)}% and scores {(task.pc2Accuracy * 100).toFixed(0)}%.
            Choosing k by explained variance optimises reconstruction; the classifier never asked for that.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Check: pure noise, p/n = 0.5. Is a top sample eigenvalue of 2.7 evidence of structure? No — the
            Marchenko–Pastur edge is (1 + √0.5)² ≈ 2.91, so 2.7 is inside what noise alone produces.
          </p>
        </div>
      </div>
    </section>
  );
}
