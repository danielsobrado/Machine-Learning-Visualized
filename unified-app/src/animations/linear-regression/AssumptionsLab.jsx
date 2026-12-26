import React, { useMemo, useState } from 'react';
import { Scale } from 'lucide-react';
import {
  noiseRegressorR2,
  predictionStandardError,
  simulateAssumptionViolation,
  simulateErrorsInVariables,
  varianceInflationFactor,
} from './linearRegressionModel.js';

function MetricCard({ label, value, detail, warning }) {
  return (
    <div className={`rounded-xl border p-4 ${warning ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}>
      <p className={`text-xs font-black uppercase tracking-wide ${warning ? 'text-rose-700' : 'text-slate-500'}`}>{label}</p>
      <strong className={`mt-1 block text-2xl font-black ${warning ? 'text-rose-950' : 'text-slate-950'}`}>{value}</strong>
      <span className={`text-sm ${warning ? 'text-rose-800' : 'text-slate-600'}`}>{detail}</span>
    </div>
  );
}

export default function AssumptionsLab() {
  const [fan, setFan] = useState(1);
  const [noiseSd, setNoiseSd] = useState(1);
  const [rho, setRho] = useState(0.9);
  const [x0, setX0] = useState(6);
  const sim = useMemo(() => simulateAssumptionViolation({ fan }), [fan]);
  const eiv = useMemo(() => simulateErrorsInVariables({ noiseSd }), [noiseSd]);
  const r2Rows = useMemo(() => noiseRegressorR2().filter((row) => [1, 5, 10, 20].includes(row.regressors)), []);
  const pred = predictionStandardError(x0);
  const centre = predictionStandardError(2);
  const vif = varianceInflationFactor(rho);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-cyan-700"><Scale size={15} /> Assumptions lab</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">OLS is BLUE, with conditions attached</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Gauss–Markov: with exogenous regressors and homoscedastic, uncorrelated errors, OLS is the
          best linear unbiased estimator. Seeded simulation, fixed design x = 0…4, true line y = 1 + 2x,
          2,000 repetitions. Exact check: OLS slope variance σ²/Sxx = {sim.olsVarianceExact.toFixed(4)}σ²
          versus {(sim.endpointsVarianceExact / sim.olsVarianceExact).toFixed(1)}× more for an unbiased
          endpoints-only slope.
        </p>
        <div className="mt-4 flex gap-2">
          {[0, 1].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFan(value)}
              className={`rounded-lg px-3 py-2 text-sm font-bold ${fan === value ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {value ? 'Heteroscedastic fan' : 'Homoscedastic'}
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <MetricCard label="OLS slope mean" value={sim.olsMean.toFixed(3)} detail="true slope 2: unbiased either way" />
          <MetricCard label="OLS slope sd" value={sim.olsSd.toFixed(3)} detail="actual sampling spread" warning={fan === 1} />
          <MetricCard label="Classical SE" value={sim.classicalSe.toFixed(3)} detail={fan ? 'understates the spread; robust SE ' + sim.robustSe.toFixed(3) : 'matches the spread'} warning={fan === 1} />
          <MetricCard label="WLS slope sd" value={sim.wlsSd.toFixed(3)} detail={fan ? 'true weights recover efficiency' : 'identical to OLS here'} />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Heteroscedasticity does not bias the slope. It breaks the classical standard error and wastes
          efficiency: weighting by inverse error variance is the fix, robust (sandwich) SEs only fix the
          reported uncertainty.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Three more ways the headline number misleads</h3>
        <div className="mt-4 grid gap-5 md:grid-cols-3">
          <div>
            <label className="text-sm font-bold text-slate-700">Measurement noise in x: sd {noiseSd.toFixed(1)}</label>
            <input type="range" min="0" max="2" step="0.1" value={noiseSd} onChange={(e) => setNoiseSd(Number(e.target.value))} className="w-full" />
            <p className="text-sm leading-6 text-slate-700">
              Errors in variables attenuate: fitted slope {eiv.meanSlope.toFixed(2)} against true 2,
              reliability ratio λ = {eiv.lambda.toFixed(2)}. Noise in y only widens SEs; noise in x
              shrinks the slope toward zero.
            </p>
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700">Regressor correlation ρ = {rho.toFixed(2)}</label>
            <input type="range" min="0" max="0.99" step="0.01" value={rho} onChange={(e) => setRho(Number(e.target.value))} className="w-full" />
            <p className="text-sm leading-6 text-slate-700">
              Collinearity: VIF = {vif.toFixed(1)}, so each coefficient SE inflates ×{Math.sqrt(vif).toFixed(1)}.
              Individual coefficients become unreadable while predictions along the observed data
              direction stay stable.
            </p>
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700">Predict at x = {x0} (data span 0…4)</label>
            <input type="range" min="2" max="10" step="0.5" value={x0} onChange={(e) => setX0(Number(e.target.value))} className="w-full" />
            <p className="text-sm leading-6 text-slate-700">
              Extrapolation: mean-response SE {pred.meanSe.toFixed(2)}σ here versus {centre.meanSe.toFixed(2)}σ
              at the centre, growing with squared distance — and that assumes the line stays true,
              which no in-sample fit can promise.
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          R² inflation: regressing seeded pure noise on seeded pure-noise regressors (n = 50, true R² = 0)
          gives in-sample R² {r2Rows.map((row) => `${row.r2.toFixed(2)} at ${row.regressors}`).join(', ')}.
          Adding regressors can never lower in-sample R²; adjusted R² ends at {r2Rows[r2Rows.length - 1].adjustedR2.toFixed(2)},
          and out-of-sample R² can go negative.
        </p>
        <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
          Check: heteroscedastic errors, OLS slope still centred on the truth — so what exactly is broken?
          Answer: the classical standard error and efficiency, not unbiasedness.
        </p>
      </section>
    </div>
  );
}
