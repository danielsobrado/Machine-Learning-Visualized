import React, { useMemo } from 'react';
import {
  earlyStoppingFilter,
  effectiveDegreesOfFreedom,
  interpolationRisk,
  labelNoiseVoteError,
  optimismGap,
  seededDoubleDescent,
  selectionBias,
} from './overfittingAuditModel.js';

const fmt = (value, digits = 3) => Number(value.toFixed(digits)).toString();

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function OverfittingAuditLab() {
  const data = useMemo(() => {
    const descent = seededDoubleDescent();
    const byWidth = new Map(descent.map((row) => [row.parameters, row]));
    return {
      classical: interpolationRisk({ examples: 40, parameters: 20 }),
      wide: interpolationRisk({ examples: 40, parameters: 80 }),
      wider: interpolationRisk({ examples: 40, parameters: 400 }),
      peak: byWidth.get(40),
      classicalBest: byWidth.get(5),
      farSide: byWidth.get(400),
      ridgedPeak: seededDoubleDescent({ lambda: 1 }).find((row) => row.parameters === 40),
      gap100: optimismGap({ degreesOfFreedom: 10, examples: 100 }),
      gap200: optimismGap({ degreesOfFreedom: 10, examples: 200 }),
      df: effectiveDegreesOfFreedom([10, 3, 1, 0.3, 0.1], 1),
      vote11: labelNoiseVoteError(11, 0.2),
      vote21: labelNoiseVoteError(21, 0.2),
      stop10: earlyStoppingFilter([5, 1, 0.2, 0.04], 0.1, 10),
      stop100: earlyStoppingFilter([5, 1, 0.2, 0.04], 0.1, 100),
      select10: selectionBias({ models: 10, validationSize: 200, trueAccuracy: 0.8 }),
      select100: selectionBias({ models: 100, validationSize: 200, trueAccuracy: 0.8 }),
    };
  }, []);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">The gap is not the whole story: interpolation, selection and effective capacity, priced</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The polynomial lab above stops at degree 12 on 26 rows, so it never reaches interpolation.
        Every number below is computed from its stated formula or a seeded simulation labelled as such.
        Conventions: unit-variance Gaussian features, noise variance 1, minimum-norm solution past the
        threshold.
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Double descent: worst at p = n, not at largest p">
          Pure noise, n=40: expected test MSE is {fmt(data.classical.total, 2)} at p=20, has
          {' '}<strong>no finite expectation at p=39–41</strong>, then {fmt(data.wide.total, 2)} at p=80 and
          {' '}{fmt(data.wider.total, 2)} at p=400 — with training MSE exactly 0 the whole far side.
          Interpolating is not the failure; interpolating <em>barely</em>, with no spare directions to
          spread the noise over, is.
        </Card>
        <Card title="Seeded simulation: the second descent need not win">
          Signal in 5 of the features, one seed: test risk {fmt(data.classicalBest.testRisk, 2)} at p=5,
          {' '}<strong>{fmt(data.peak.testRisk, 1)} at p=40</strong>, back down to {fmt(data.farSide.testRisk, 2)} at
          p=400 — still worse than the small model, because the minimum-norm fit spreads weight off the
          signal directions. Ridge λ=1 cuts the peak to {fmt(data.ridgedPeak.testRisk, 2)} by refusing to
          interpolate exactly (train MSE {fmt(data.ridgedPeak.trainMse, 3)}, not 0).
        </Card>
        <Card title="The gap is an identity, not a diagnosis">
          For a linear smoother, expected test minus train MSE is exactly 2σ²·df/n: df=10, σ²=1 gives
          {' '}{fmt(data.gap100, 2)} at n=100 and {fmt(data.gap200, 2)} at n=200. A model with train 1 / validation 10
          (gap 9) still beats train 40 / validation 45 (gap 5) on new data — compare validation levels,
          use the gap to price capacity against n.
        </Card>
        <Card title="Capacity is effective df, not parameter count">
          Singular values 10, 3, 1, 0.3, 0.1 with ridge λ=1: 5 parameters but effective df
          {' '}<strong>{fmt(data.df, 2)}</strong>, because weak directions are mostly switched off. Past the
          interpolation threshold df is capped by n however many parameters you add — which is why the
          far side of double descent can calm down.
        </Card>
        <Card title="Label noise: memorisation has an exact price">
          Labels flipped 20% of the time: 1-NN has training error 0 by construction and test error
          {' '}<strong>20%</strong>. An 11-neighbour majority vote errs only when 6+ labels flipped:
          {' '}{fmt(data.vote11 * 100, 2)}%; 21 neighbours, {fmt(data.vote21 * 100, 2)}%. Smoothing is not
          vagueness here, it is averaging independent corruption away.
        </Card>
        <Card title="Early stopping is a spectral filter">
          Curvatures 5, 1, 0.2, 0.04, step 0.1: after 10 steps the stiff direction is {fmt(data.stop10.filters[0] * 100, 1)}%
          fitted, the flattest {fmt(data.stop10.filters[3] * 100, 1)}% — effective df {fmt(data.stop10.degreesOfFreedom, 2)} of 4.
          After 100 steps df is {fmt(data.stop100.degreesOfFreedom, 2)}. Stopping early and ridge both shrink weak
          directions first; they differ in the filter shape, not the idea.
        </Card>
        <Card title="Selection overfitting: the validation set wears out">
          100 candidates, all truly 80% accurate, scored on 200 validation rows (score sd
          {' '}{fmt(data.select100.sd * 100, 1)} points): the best reported score averages
          {' '}<strong>{fmt(data.select100.expectedReported * 100, 1)}%</strong>, a {fmt(data.select100.bias * 100, 1)}-point
          illusion. Best of 10 already inflates by {fmt(data.select10.bias * 100, 1)} points. Nothing was trained
          on validation — choosing on it is enough. Report once, on test.
        </Card>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
        <strong className="text-slate-950">Check:</strong> a model interpolates its training set exactly
        (train MSE 0) yet validates well. Is it overfitting? <em>Not by that evidence. Past p = n the
        minimum-norm fit spreads noise over spare directions and test risk falls again; overfitting is
        validation getting worse as capacity grows, not training error reaching zero.</em>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Neighbours: <a className="font-bold underline" href="/animation/bias-variance-tradeoff">bias-variance</a> for
        the decomposition, <a className="font-bold underline" href="/animation/regularization">regularization</a> for
        shrinkage by direction, <a className="font-bold underline" href="/animation/cross-validation">cross-validation</a> for
        honest selection, and <a className="font-bold underline" href="/animation/training-loop-dynamics">training loop</a> for
        checkpoint selection over epochs.
      </p>
    </section>
  );
}
