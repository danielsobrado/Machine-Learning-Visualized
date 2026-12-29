import React, { useMemo, useState } from 'react';
import {
  coverageResolution,
  decompositionShift,
  horizonSdFactor,
  mapeTrap,
  maseTrap,
  overlappingOrigins,
  randomWalkWidthCoverage,
  trendBaselineErrors,
} from './forecastingAuditModel.js';

const num = (value, digits = 2) => (value === null ? 'undefined' : value.toFixed(digits));

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function ForecastingAuditLab() {
  const [phi, setPhi] = useState(0.5);
  const data = useMemo(() => ({
    trend: trendBaselineErrors(),
    sd12: horizonSdFactor(phi, 12),
    coverage12: randomWalkWidthCoverage(phi, 12),
    mape: mapeTrap(),
    mase: maseTrap(),
    coverage: coverageResolution(),
    overlap: overlappingOrigins(),
    decomposition: decompositionShift(),
  }), [phi]);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Baselines, metrics and intervals, priced exactly</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The workbench above is real, but three of its conventions were silent: MASE was
        scaled by one-step differences on a seasonal series, MAPE dropped zero actuals
        instead of reporting undefined, and its interval half-width grows as √h — the
        random-walk rule — whatever the series actually is. Those are fixed or disclosed
        above; every number below is a closed form under its stated convention.
      </p>

      <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        AR(1) persistence φ: {phi.toFixed(2)} → 12-step error sd {num(data.sd12)}σ,
        √h-width 80% interval actually covers {(data.coverage12 * 100).toFixed(1)}%
        <input
          min="0" max="1" step="0.05" type="range" value={phi}
          onChange={(event) => setPhi(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Seasonal naive loses to naive under trend">
          With slope 0.25/step and period 12, naive MAE over horizons 1–12 is{' '}
          {num(data.trend.naiveMae)}, seasonal naive is {num(data.trend.seasonalNaiveMae)} at
          every horizon, biased low by exactly slope × period = 3. They cross only at
          h = 12. Seasonal naive is the right baseline for seasonality, not a universal
          one: under trend it needs a drift term, which is exact here (MAE 0).
        </Card>
        <Card title="√h interval width assumes a random walk">
          h-step error sd is √h·σ only at φ = 1. At φ = {phi.toFixed(2)} it is{' '}
          {num(data.sd12)}σ at h = 12 and bounded however far you forecast, so the
          workbench&rsquo;s √h half-width covers {(data.coverage12 * 100).toFixed(1)}%
          instead of 80%. That is why the default backtest above covers about 97–98%:
          the interval is not well calibrated, it is too wide for a stationary seasonal
          series. Width must follow the process, not the horizon alone.
        </Card>
        <Card title="MAPE pays you to forecast low">
          Outcomes 50 or 150, equally likely: forecasting the mean (100) scores MAPE{' '}
          {num(data.mape.atMean, 1)}%, forecasting the low outcome scores{' '}
          {num(data.mape.atLowOutcome, 1)}%. Underforecasting is capped at{' '}
          {num(data.mape.underforecastCap, 0)}% (forecast 0), overforecasting is
          unbounded ({num(data.mape.overforecast, 0)}% at forecast 300 vs actual 100),
          and a zero actual makes MAPE undefined — now reported as such, not dropped.
        </Card>
        <Card title="MASE below 1 is not beating seasonal naive">
          MASE divides out-of-sample MAE by the in-sample seasonal-naive scale. Scale{' '}
          {data.mase.scale}, model MAE {data.mase.modelMae} gives MASE {num(data.mase.mase)},
          yet seasonal naive itself scored {data.mase.seasonalNaiveOosMae} out of sample —
          the model loses while reading below 1. A constant training series makes the
          scale zero and MASE undefined, not enormous.
        </Card>
        <Card title="Five folds cannot verify 80% coverage">
          Per horizon there are {data.coverage.perHorizonPoints} points, so coverage moves
          in {data.coverage.perHorizonStep * 100}-point steps and all five covering has
          probability {(data.coverage.probabilityAllCoveredAtOneHorizon * 100).toFixed(0)}%
          even when the interval is exactly right. Pooled, {data.coverage.pooledPoints}{' '}
          correlated points give a binomial standard error of{' '}
          {(data.coverage.pooledBinomialSe * 100).toFixed(1)} points at best. Origins one
          step apart at horizon 12 share {(data.overlap.sharedFractionBetweenNeighbours * 100).toFixed(0)}%
          of their test points: {data.overlap.nominalPoints} nominal points are{' '}
          {data.overlap.uniquePoints} unique ones.
        </Card>
        <Card title="Decomposition needs a constraint to mean anything">
          Adding 7 to the level and subtracting 7 from every seasonal offset changes no
          forecast at all (max difference {data.decomposition.maxForecastDifference}),
          while the seasonal mean moves from {data.decomposition.seasonalMeanBefore} to{' '}
          {data.decomposition.seasonalMeanAfter}. &ldquo;Trend&rdquo; and
          &ldquo;seasonality&rdquo; are only separated by a convention such as offsets
          summing to zero — report the constraint with the components.
        </Card>
      </div>

      <p className="mt-4 max-w-4xl text-sm leading-6 text-slate-700">
        <strong>Check question:</strong> your 80% interval covered 100% of the rolling
        backtest and MASE read 0.75. Is the forecast good? No evidence of it: coverage
        far above nominal means the interval is too wide for the process (or the folds
        too few to tell), and MASE below 1 compares against an in-sample scale, not
        against seasonal naive out of sample at your horizon. Links:{' '}
        <a href="../train-validation-test-split/">train/validation/test split</a> for
        embargo and refit, <a href="../data-leakage-deep-dive/">data leakage</a> for
        point-in-time features.
      </p>
    </section>
  );
}
