import React, { useMemo, useState } from 'react';
import { ControlBench, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { AUDIT_DEFAULTS, buildCupedAuditLab } from './cupedModel.js';

const pct = (value) => `${(value * 100).toFixed(1)}%`;
const signed = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(3)}`;

export default function CupedAuditLab() {
  const [scenario, setScenario] = useState(AUDIT_DEFAULTS);
  const lab = useMemo(() => buildCupedAuditLab(scenario), [scenario]);
  const update = (key, value) => setScenario((current) => ({ ...current, [key]: value }));

  return (
    <Plate
      label="6 · CUPED audit"
      title="Precision has conditions: stale θ, missing history, ratio metrics"
      note="Exact population quantities, no sampling noise. The simulation above shows one seeded experiment; this plate prices the assumptions it relies on."
    >
      <ControlBench
        label="Move the conditions, watch the gain change"
        actions={<button type="button" className="nb-reset" onClick={() => setScenario(AUDIT_DEFAULTS)}>Reset</button>}
      >
        <Slider label="Correlation in the experiment window ρ" value={scenario.rho} min={0} max={0.9} step={0.05} format={(v) => v.toFixed(2)} help="θ was estimated last quarter at 0.80, when the pre-period predicted better." onChange={(value) => update('rho', value)} />
        <Slider label="Treatment shift on post covariate δ" value={scenario.postShift} min={0} max={1.5} step={0.1} format={(v) => `${v.toFixed(1)}σ`} help="True effect is +0.25 throughout." onChange={(value) => update('postShift', value)} />
        <Slider label="Share of users with pre-period history" value={scenario.historyShare} min={0} max={1} step={0.05} format={pct} help="The rest are new users, mean-filled: nothing to subtract for them." onChange={(value) => update('historyShare', value)} />
      </ControlBench>

      <Readouts columns={4} items={[
        { label: 'Variance left, stale θ = 0.80', value: lab.stale.factor.toFixed(3), detail: lab.stale.worseThanRaw ? 'Worse than no CUPED at all' : `Break-even at ρ = ${lab.stale.breakEvenRho.toFixed(2)}` },
        { label: 'Variance left, θ re-estimated', value: lab.stale.optimalFactor.toFixed(3), detail: 'The 1 − ρ² the headline promises' },
        { label: 'Post-treatment estimand', value: signed(lab.post.estimand), detail: `True effect +0.250, bias ${signed(lab.post.bias)}` },
        { label: 'Pooled θ on post covariate', value: lab.post.theta.toFixed(3), detail: 'Contaminated by the effect itself' },
      ]} />

      <Readouts columns={4} items={[
        { label: 'Variance reduction with missing history', value: pct(lab.missing.reduction), detail: `Not the ${pct(lab.missing.fullReduction)} ρ² suggests` },
        { label: 'Equivalent sample multiplier', value: `${lab.missing.sampleMultiplier.toFixed(2)}×`, detail: 'What the gain is actually worth' },
        { label: 'Ratio metric: aggregate effect', value: pct(lab.ratio.aggregateEffect), detail: `Clicks ÷ sessions, baseline ${pct(lab.ratio.aggregateRate)}` },
        { label: 'Ratio metric: mean of per-user ratios', value: pct(lab.ratio.meanOfRatiosEffect), detail: `Baseline ${pct(lab.ratio.meanOfRatios)} — a different estimand` },
      ]} />

      <Note tone="accent" label="Ratio metrics and heterogeneity" title="Adjust numerator and denominator, and let θ differ by arm">
        <p>
          For a ratio metric, CUPED the numerator and denominator separately and take the ratio of adjusted totals.
          Averaging per-user ratios weights a one-session user like a ten-session user: here it nearly doubles the
          reported effect ({pct(lab.ratio.meanOfRatiosEffect)} vs {pct(lab.ratio.aggregateEffect)}), and users with
          zero sessions have no ratio at all. With a treatment × baseline interaction of γ = 0.90, one pooled θ
          leaves residual variance {lab.heterogeneity.pooledResidual.toFixed(3)} in each arm; arm-specific θ
          (an interaction model) leaves {lab.heterogeneity.armSpecificResidual.toFixed(3)}, a standard error
          {' '}{lab.heterogeneity.seRatio.toFixed(2)}× smaller.
        </p>
      </Note>

      <p className="mt-4 text-sm font-bold text-slate-800">
        Check: ρ = 0.80 and half your users are new. Does CUPED halve the variance? No — the reduction is
        0.5 × 0.64 = 32%. Missing history dilutes the gain linearly; it does not bias it, as long as
        missingness is settled before randomization.
      </p>
    </Plate>
  );
}
