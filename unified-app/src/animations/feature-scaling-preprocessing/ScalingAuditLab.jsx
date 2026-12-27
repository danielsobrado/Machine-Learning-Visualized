import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  leakageOutlierAudit,
  oneHotScaling,
  outlierRetention,
  ridgePenaltyScale,
  treeInvariance,
} from './featureScalingPreprocessingModel.js';

function Row({ label, value, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="font-mono text-sm font-bold text-slate-950">{value}</span>
      {note ? <span className="w-full text-xs leading-5 text-slate-500">{note}</span> : null}
    </div>
  );
}

function Buttons({ label, options, value, onChange, format }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${option === value ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
}

const OUTLIER_INCOMES = [235000, 1000000, 10000000];
const SCALE_FACTORS = [12, 100, 1000];
const PREVALENCES = [0.5, 0.1, 0.01];

export default function ScalingAuditLab() {
  const [outlierIncome, setOutlierIncome] = useState(1000000);
  const [factor, setFactor] = useState(12);
  const [prevalence, setPrevalence] = useState(0.01);
  const [showAnswer, setShowAnswer] = useState(false);

  const tree = useMemo(() => treeInvariance(), []);
  const ridge = useMemo(() => ridgePenaltyScale(factor), [factor]);
  const leakage = useMemo(() => leakageOutlierAudit(outlierIncome), [outlierIncome]);
  const retention = useMemo(() => outlierRetention(outlierIncome), [outlierIncome]);
  const oneHot = useMemo(() => oneHotScaling(prevalence), [prevalence]);

  return (
    <section className="rounded-lg border border-rose-200 bg-white p-5">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-rose-700">
        <AlertTriangle size={15} /> Scaling audit
      </p>
      <h3 className="mt-1 text-xl font-black text-slate-950">Units are a prior: they decide what gets punished.</h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The panels above move distances. This plate prices the claims usually only asserted: trees,
        ridge penalties, fit-on-test leakage, outlier magnitude and one-hot columns. Every number
        below is computed from the lesson model, not typed in.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <p className="text-sm font-bold text-slate-800">Best stump on 10 ages, exact Gini search</p>
          <Row label="Raw age threshold" value={tree.raw.threshold.toFixed(0)} note={`Splits ${tree.raw.leftCount} / ${tree.raw.rightCount}, weighted Gini ${tree.raw.score.toFixed(3)}.`} />
          <Row label="Age × 1000 threshold" value={tree.scaled.threshold.toLocaleString()} note="Same partition, same predictions: a tree only compares order, so any strictly increasing rescaling of one feature changes nothing." />
          <Row label="log(age) threshold" value={tree.logged.threshold.toFixed(2)} note="Also the same partition. Monotonic transforms are free for exact trees; histogram binning and float ties are where the invariance gets approximate." />
          <Row label="(age − 40)² threshold" value={tree.folded.threshold.toFixed(0)} note={`Different partition (${tree.folded.leftCount} / ${tree.folded.rightCount}, Gini ${tree.folded.score.toFixed(3)}): folding is not monotonic, so the tree sees a different feature.`} />
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons
            label="Feature scale factor"
            options={SCALE_FACTORS}
            value={factor}
            onChange={setFactor}
            format={(value) => `×${value}`}
          />
          <Row label="Coefficient for the same effect" value={`×${ridge.coefficientRatio.toFixed(4)}`} note="Multiply a feature by 12 (age in months, not years) and the weight that expresses the identical effect divides by 12." />
          <Row label="Ridge penalty for that effect" value={`×${ridge.penaltyRatio.toExponential(2)}`} note="The penalty is λw², so it divides by the square: age in months is punished 144× less than age in years, with no new data. Unpenalised linear models do not care; penalised ones read units as a prior." />
          <Row label="Effective λ on this feature" value={`λ × ${ridge.effectiveLambdaRatio.toExponential(2)}`} note="Standardising is how you state the prior deliberately: one training standard deviation of each feature costs the same." />
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons
            label="Outlier income"
            options={OUTLIER_INCOMES}
            value={outlierIncome}
            onChange={setOutlierIncome}
            format={(value) => `$${(value / 1000).toLocaleString()}k`}
          />
          <Row label="Outlier z, scaler fit on train only" value={leakage.safeZ.toFixed(2)} note="G sits in validation. A safe fit lets it look as extreme as it is." />
          <Row label="Outlier z, scaler fit on all rows" value={leakage.leakyZ.toFixed(2)} note={`Fit-on-test lets G pull the mean and std toward itself. Included in its own fit, no point can exceed √(${leakage.rowsInLeakyFit} − 1) = ${leakage.leakyZBound.toFixed(2)} standardised units, however extreme it is — leakage hides the outlier it leaks.`} />
          <Row label="Outlier min-max, safe / leaky" value={`${leakage.safeMinMax.toFixed(1)} / ${leakage.leakyMinMax.toFixed(1)}`} note="Leaky min-max maps the test extreme to exactly 1 by construction. The evaluation then grades a representation the test set designed." />
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <p className="text-sm font-bold text-slate-800">Ordinary A–D span retained, G in training</p>
          <Row label="Standard" value={`${(retention.standard * 100).toFixed(1)}%`} note="As G grows, the standard deviation grows with it and ordinary separation is squeezed toward zero." />
          <Row label="Min-max" value={`${(retention.minmax * 100).toFixed(1)}%`} note="The range is G, so everyone else collapses into a corner." />
          <Row label="Robust" value={`${(retention.robust * 100).toFixed(1)}%`} note="Unchanged however large G gets: median and IQR stop moving once G is past the quartiles. Not 100% — adding a fifth training row shifts the quartiles themselves. Robust protects the scale, never clips G." />
        </div>

        <div className="rounded-lg border border-slate-200 p-4 md:col-span-2">
          <Buttons
            label="Category prevalence"
            options={PREVALENCES}
            value={prevalence}
            onChange={setPrevalence}
            format={(value) => `prevalence ${(value * 100).toFixed(0)}%`}
          />
          <Row label="Standardised one-hot, present / absent" value={`${oneHot.present.toFixed(2)} / ${oneHot.absent.toFixed(2)}`} note="A dummy column has variance p(1−p). Standardising a 1%-prevalence category turns membership into a +9.95 spike." />
          <Row label="Distance to a common category" value={oneHot.distanceToCommon.toFixed(2)} note={`Unscaled, any two distinct categories are √2 ≈ ${oneHot.unscaledDistance.toFixed(2)} apart. Standardised, rarity itself becomes distance — and ridge punishes the rare category's coefficient on that inflated scale. Usually leave one-hot columns unscaled, or scale them as a deliberate choice.`} />
          <Row label="Common-to-common distance" value={oneHot.commonToCommonDistance.toFixed(2)} note="Even at prevalence 50% standardising doubles each column's gap. There is no neutral default here, only a stated one." />
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm leading-6 text-slate-800">
          <strong>Check:</strong> you fit the scaler on all rows, then screen for outliers in
          standardised units. The largest |z| in 7 rows is 2.44. Is the data clean?
        </p>
        <button
          type="button"
          onClick={() => setShowAnswer((value) => !value)}
          className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-800"
        >
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
        {showAnswer ? (
          <p className="mt-2 text-sm leading-6 text-slate-700">
            You cannot tell. A point inside its own fit is capped at √(n − 1) = 2.45 here, so a
            $10M income and a mildly unusual one read almost the same. Fit on training rows only:
            the same point then scores z ≈ 461, and the screen means something.
          </p>
        ) : null}
      </div>
    </section>
  );
}
