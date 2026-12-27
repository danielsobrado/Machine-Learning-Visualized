import React, { useMemo, useState } from 'react';
import { ControlBench, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { ESTIMAND_AUDIT_DEFAULTS, buildEstimandAudit } from './propensityModel.js';

const pct = (value) => `${(value * 100).toFixed(1)}%`;
const pts = (value) => value.toFixed(2);

export default function EstimandAuditLab() {
  const [scenario, setScenario] = useState(ESTIMAND_AUDIT_DEFAULTS);
  const lab = useMemo(() => buildEstimandAudit(scenario), [scenario]);
  const update = (key, value) => setScenario((current) => ({ ...current, [key]: value }));

  return (
    <Plate
      label="Propensity audit"
      title="Overlap is the estimand: trimming answers a different question"
      note="Exact population arithmetic, no sampling. A core stratum (e = 0.50, effect 4) plus an extreme stratum that is almost always treated and has effect 20. The simulation above uses a constant effect, which hides what trimming, matching and overlap weighting do to the question itself."
    >
      <ControlBench
        label="Move the extreme stratum"
        actions={<button type="button" className="nb-reset" onClick={() => setScenario(ESTIMAND_AUDIT_DEFAULTS)}>Reset</button>}
      >
        <Slider label="Extreme stratum share" value={scenario.extremeShare} min={0} max={0.3} step={0.01} format={pct} help="Share of the population that is almost always treated, with the large effect." onChange={(value) => update('extremeShare', value)} />
        <Slider label="Extreme stratum propensity" value={scenario.extremePropensity} min={0.9} max={0.999} step={0.001} format={(v) => v.toFixed(3)} help="How close to always-treated that stratum is. Positivity fails as this approaches 1." onChange={(value) => update('extremePropensity', value)} />
        <Slider label="Weight cap (truncation)" value={scenario.weightCap} min={2} max={50} step={1} format={(v) => `${v}×`} help="Truncating weights is not stabilization: it reweights strata and biases the estimate." onChange={(value) => update('weightCap', value)} />
      </ControlBench>

      <Readouts columns={4} items={[
        { label: 'True ATE (whole population)', value: pts(lab.ate), detail: 'The question IPW aims at' },
        { label: 'ATT (treated population)', value: pts(lab.att), detail: 'What matching treated units estimates' },
        { label: 'Overlap-weighted ATO', value: pts(lab.ato), detail: 'Bounded weights, equipoise population' },
        { label: 'Trimmed effect (keep 0.05–0.95)', value: pts(lab.trimmedEffect), detail: `${pct(lab.retainedShare)} of the population retained` },
      ]} />

      <Readouts columns={4} items={[
        { label: 'Control ESS / control n', value: pct(lab.controlEssRatio), detail: `Treated ESS ratio ${pct(lab.treatedEssRatio)} — pooled ESS hides the weak arm` },
        { label: 'Largest weight', value: `${lab.maxWeight.toFixed(0)}×`, detail: `IPW variance ${lab.varianceInflation.toFixed(2)}× a 50/50 randomized design` },
        { label: `Capped IPW (cap ${scenario.weightCap}×)`, value: pts(lab.cappedEstimate), detail: `Uncapped recovers ${pts(lab.uncappedEstimate)} exactly in this population` },
        { label: 'Raw 0.1 caliper, logit distance', value: `${lab.caliperLogitCentre.toFixed(2)} / ${lab.caliperLogitTail.toFixed(2)}`, detail: 'At e = 0.5 versus e = 0.99 — calipers belong on the logit scale' },
      ]} />

      <Note tone="accent" label="Doubly robust is not doubly safe" title="AIPW bias is a product of the two model errors">
        <p>
          In the doubly robust lab above, breaking either nuisance model alone still recovers the ATE,
          but breaking both fully biases it by +0.96 — the protection is the product of the two errors,
          so two mediocre models can be worse than one good one. AIPW also inherits the extreme weights:
          double robustness fixes bias under one correct model, not the variance collapse when overlap fails.
        </p>
      </Note>

      <p className="mt-4 text-sm font-bold text-slate-800">
        Check: trimming moves the estimate from {pts(lab.ate)} to {pts(lab.trimmedEffect)}. Is that bias?
        No — with heterogeneous effects the trimmed number is exact for the retained {pct(lab.retainedShare)} of
        the population. It is a different estimand, and reporting it as the ATE is the error.
      </p>
    </Plate>
  );
}
