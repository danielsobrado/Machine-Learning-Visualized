import React, { useMemo, useState } from 'react';
import { ControlBench, Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import {
  ADJUSTMENT_DEFAULTS,
  ADJUSTMENT_LIMITS,
  buildAdjustmentRoleLab,
  buildOverlapLab,
  buildSensitivityLab,
} from './causalAdjustmentModel.js';

const pct = (value) => `${(value * 100).toFixed(1)}%`;
const signedPct = (value) => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} pp`;
const number = (value, digits = 1) => value.toFixed(digits);

function EstimatorRow({ label, estimate }) {
  return (
    <tr className="border-b border-slate-200">
      <td className="py-2 pr-3 font-semibold">{label}</td>
      <td className="py-2 pr-3 tabular-nums">{signedPct(estimate.bias)}</td>
      <td className="py-2 pr-3 tabular-nums">{signedPct(estimate.sd)}</td>
      <td className="py-2 tabular-nums font-semibold">{signedPct(estimate.rmse)}</td>
    </tr>
  );
}

export default function CausalAdjustmentLab({ scenario, lab }) {
  const [controls, setControls] = useState(ADJUSTMENT_DEFAULTS);
  const [revealed, setRevealed] = useState(false);
  const update = (key, value) => setControls((current) => ({ ...current, [key]: value }));

  const roles = useMemo(
    () => buildAdjustmentRoleLab({ effect: scenario.withinLift }),
    [scenario.withinLift],
  );
  const overlap = useMemo(() => buildOverlapLab({
    overlapFloor: controls.overlapFloor,
    simulationSize: controls.simulationSize,
    effect: lab.metrics.populationEffect,
    baselineGap: scenario.baselineGap,
  }), [controls.overlapFloor, controls.simulationSize, lab.metrics.populationEffect, scenario.baselineGap]);
  const sensitivity = useMemo(() => buildSensitivityLab({
    adjustedEffect: lab.metrics.adjustedEffect,
    prevalenceGap: controls.prevalenceGap,
    unmeasuredOutcomeEffect: controls.unmeasuredOutcomeEffect,
  }), [lab.metrics.adjustedEffect, controls.prevalenceGap, controls.unmeasuredOutcomeEffect]);

  return (
    <>
      <Plate
        label="5 · Adjustment-set logic"
        title="Stratified is not always right: the variable's causal role decides"
        note="Exact structural toys. The statistical move is the same in every row; only Z's position in the graph changes."
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Role of Z</th>
                <th className="py-2 pr-3">Graph</th>
                <th className="py-2 pr-3">Crude</th>
                <th className="py-2 pr-3">Stratify / standardize Z</th>
                <th className="py-2 pr-3">True total effect</th>
                <th className="py-2">Decision</th>
              </tr>
            </thead>
            <tbody>
              {roles.rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-200 align-top">
                  <td className="py-2 pr-3 font-semibold">{row.role}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{row.graph}</td>
                  <td className="py-2 pr-3 tabular-nums">{signedPct(row.crude)}</td>
                  <td className="py-2 pr-3 tabular-nums font-semibold">{signedPct(row.adjusted)}</td>
                  <td className="py-2 pr-3 tabular-nums">{signedPct(row.truth)}</td>
                  <td className="py-2">{row.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Formula lines={[
          'confounder: crude mixes effect + composition; standardization recovers the effect',
          'mediator: total = direct + indirect; holding Z fixed reports only the direct part',
          'collider: conditioning on selection makes independent causes informative about each other',
        ]} />
        <Note tone="accent" label="Same numbers, different answer" title="A changed estimate does not tell you whether adjustment helped">
          <p>
            Adjustment is justified by temporal/causal structure and the estimand, not by whether the
            stratified number looks cleaner. The aggregate can be wrong under confounding, right for a
            mediator's total effect, and right before collider selection is imposed.
          </p>
        </Note>
      </Plate>

      <Plate
        label="6 · Positivity, IPW and randomization"
        title="Adjustment needs comparable units in every stratum"
        note="Seeded simulation: 500 repetitions, known propensities, identical potential outcomes. High-risk treatment probability is 1 − floor; low-risk is floor."
      >
        <ControlBench
          label="Overlap controls"
          actions={<button type="button" className="nb-reset" onClick={() => setControls(ADJUSTMENT_DEFAULTS)}>Reset</button>}
        >
          <Slider label="Overlap floor" value={controls.overlapFloor} {...ADJUSTMENT_LIMITS.overlapFloor} format={pct} help="Smallest treatment/control probability in either stratum. 50% is randomized assignment." onChange={(value) => update('overlapFloor', value)} />
          <Slider label="Units per repetition" value={controls.simulationSize} {...ADJUSTMENT_LIMITS.simulationSize} help="Finite-sample size for each simulated study." onChange={(value) => update('simulationSize', value)} />
        </ControlBench>

        <Readouts columns={4} items={[
          { label: 'Propensities', value: `${pct(overlap.eLow)} / ${pct(overlap.eHigh)}`, detail: 'Low-risk / high-risk treated' },
          { label: 'Largest IPW weight', value: `${number(overlap.maxWeight)}×`, detail: 'Rarest arm carries the correction' },
          { label: 'Effective sample size', value: `${number(overlap.effectiveSampleSize, 0)} / ${overlap.simulationSize}`, detail: `${pct(overlap.effectiveSampleFraction)} after weighting` },
          { label: 'Expected smallest cell', value: number(overlap.expectedSmallestCell), detail: `${pct(overlap.emptyCellRate)} of reps have an empty cell` },
        ]} />

        <div className="overflow-x-auto mt-4">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Estimator</th>
                <th className="py-2 pr-3">Bias</th>
                <th className="py-2 pr-3">SD</th>
                <th className="py-2">RMSE</th>
              </tr>
            </thead>
            <tbody>
              <EstimatorRow label="Crude aggregate" estimate={overlap.estimators.crude} />
              <EstimatorRow label="Standardization" estimate={overlap.estimators.standardized} />
              <EstimatorRow label="IPW (Hájek, known e)" estimate={overlap.estimators.ipw} />
              <EstimatorRow label="Randomized crude" estimate={overlap.estimators.randomized} />
            </tbody>
          </table>
        </div>
        <Formula lines={[
          'standardization: Σs P(s)[Ȳ(T=1,s) − Ȳ(T=0,s)]',
          'IPW: treated weight 1/e(s), control weight 1/[1−e(s)]',
          'positivity: 0 < e(s) < 1 for every stratum in the target population',
        ]} />
        <Note tone="accent" label="Overlap is information" title="Weights cannot manufacture missing counterfactuals">
          <p>
            As the floor approaches zero, standardization and IPW remain aimed at the same effect but
            their variance explodes; at exactly zero the target effect is not identified from those
            strata without extrapolation. Randomization prevents the composition problem by design,
            though finite-sample imbalance still leaves ordinary sampling error.
          </p>
        </Note>
      </Plate>

      <Plate
        label="7 · Unmeasured confounding"
        title="How strong would a hidden confounder need to be?"
        note="Additive binary-U sensitivity model: prevalence differs between arms by δ and U shifts the outcome by γ, with no interaction."
      >
        <ControlBench label="Sensitivity controls">
          <Slider label="U prevalence gap δ" value={controls.prevalenceGap} {...ADJUSTMENT_LIMITS.prevalenceGap} format={signedPct} help="P(U=1 | treated) − P(U=1 | control), after measured adjustment." onChange={(value) => update('prevalenceGap', value)} />
          <Slider label="U outcome effect γ" value={controls.unmeasuredOutcomeEffect} {...ADJUSTMENT_LIMITS.unmeasuredOutcomeEffect} format={signedPct} help="Outcome shift associated with U inside treatment arms." onChange={(value) => update('unmeasuredOutcomeEffect', value)} />
        </ControlBench>

        <Readouts columns={4} items={[
          { label: 'Measured-adjusted effect', value: signedPct(sensitivity.adjustedEffect), detail: 'Current target-population estimate' },
          { label: 'Hidden bias δγ', value: signedPct(sensitivity.bias), detail: 'Omitted-variable bias in this toy' },
          { label: 'Corrected effect', value: signedPct(sensitivity.correctedEffect), detail: sensitivity.explainsAway ? 'Sign explained away' : 'Sign survives this U' },
          { label: 'Tipping γ at this δ', value: sensitivity.tippingOutcomeEffect === null ? '—' : signedPct(sensitivity.tippingOutcomeEffect), detail: 'Outcome effect needed to reach zero' },
        ]} />

        <div className="overflow-x-auto mt-4">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">If prevalence gap δ is</th>
                <th className="py-2">γ needed to explain the adjusted effect away</th>
              </tr>
            </thead>
            <tbody>
              {sensitivity.grid.map((row) => (
                <tr key={row.prevalenceGap} className="border-b border-slate-200">
                  <td className="py-2 pr-3 tabular-nums">{signedPct(row.prevalenceGap)}</td>
                  <td className="py-2 tabular-nums font-semibold">{signedPct(row.outcomeEffectNeeded)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Formula lines={[
          'adjusted estimate = causal effect + δγ  (additive binary-U toy)',
          'tipping point: δγ = adjusted estimate',
        ]} />
        <Note tone="accent" label="Sensitivity, not proof" title="The table prices an assumption; it does not test it">
          <p>
            A small tipping point means a modest hidden variable could overturn the conclusion. A large
            one makes the result harder to explain away, but no sensitivity calculation proves that no
            such variable exists.
          </p>
        </Note>
      </Plate>

      <Plate label="8 · Check" title="Two common claims">
        <p className="text-sm">
          Claim A: “Always report the stratified estimate.” Claim B: “The aggregate is always wrong
          when strata differ.” Are either true?
        </p>
        <button type="button" className="ds-btn mt-3" onClick={() => setRevealed((value) => !value)}>
          {revealed ? 'Hide answer' : 'Reveal answer'}
        </button>
        {revealed && (
          <Note tone="accent" label="Answer" title="Neither">
            <p>
              Stratify a confounder, but stratifying a mediator changes the estimand and conditioning
              on a collider can create bias. Conversely, the crude aggregate is the right total-effect
              contrast under randomization or when the differing variable is a mediator. The graph and
              estimand decide — not a universal preference for aggregate or strata.
            </p>
          </Note>
        )}
        <p className="nb-plate-note mt-4">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/conditional-probability">Conditional probability</a>{' · '}
          <a className="font-bold underline" href="/animation/causal-graphs-dags">Causal graphs &amp; DAGs</a>{' · '}
          <a className="font-bold underline" href="/animation/propensity-scores">Propensity scores</a>{' · '}
          <a className="font-bold underline" href="/animation/model-fairness">Model fairness</a>
        </p>
      </Plate>
    </>
  );
}
