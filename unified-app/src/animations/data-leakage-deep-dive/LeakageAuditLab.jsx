import React, { useMemo, useState } from 'react';
import { ControlBench, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { AUDIT_DEFAULTS, buildLeakageAuditLab } from './dataLeakageDeepDiveModel.js';

const pct = (value) => `${(value * 100).toFixed(1)}%`;
const FEATURE_STEPS = [10, 100, 1000];

export default function LeakageAuditLab() {
  const [scenario, setScenario] = useState(AUDIT_DEFAULTS);
  const lab = useMemo(() => buildLeakageAuditLab(scenario), [scenario]);
  const update = (key, value) => setScenario((current) => ({ ...current, [key]: value }));

  return (
    <Plate
      label="Leakage audit"
      title="Every leak has a price: apparent score versus honest score"
      note="Exact mixtures and binomial expectations, plus one seeded simulation for supervised feature selection. The audit above names the broken boundary; this plate prices it."
    >
      <ControlBench
        label="Move the leak, watch the inflation"
        actions={<button type="button" className="nb-reset" onClick={() => setScenario(AUDIT_DEFAULTS)}>Reset</button>}
      >
        <Slider label="Test rows with a twin in training" value={scenario.twinShare} min={0} max={0.8} step={0.05} format={pct} help="Exact duplicates or same-user rows across the split. Honest accuracy is 72%." onChange={(value) => update('twinShare', value)} />
        <Slider label="Recipes compared on the test set" value={scenario.candidates} min={1} max={100} step={1} format={(v) => `${v}`} help="All equally good: true accuracy 76% each. Only the reporting is dishonest." onChange={(value) => update('candidates', value)} />
        <Slider label="Pure-noise features to select from" value={FEATURE_STEPS.indexOf(scenario.noiseFeatures)} min={0} max={2} step={1} format={(v) => `${FEATURE_STEPS[v]}`} help="Seeded simulation: 100 train + 100 test rows, no feature has any real signal." onChange={(value) => update('noiseFeatures', FEATURE_STEPS[value])} />
        <Slider label="Deployment lag after fitting (months)" value={scenario.lagMonths} min={0} max={24} step={1} format={(v) => `${v}`} help="Accuracy decays as the world drifts from the fitting window." onChange={(value) => update('lagMonths', value)} />
      </ControlBench>

      <Readouts columns={4} items={[
        { label: 'Target leak: offline score', value: pct(lab.target.offline), detail: 'Post-outcome code agrees with the label' },
        { label: 'Target leak: at prediction time', value: pct(lab.target.deployment), detail: `Code does not exist yet; honest feature scores ${pct(lab.target.honest)}` },
        { label: 'Duplicates: apparent accuracy', value: pct(lab.duplicates.apparent), detail: `Honest ${pct(lab.duplicates.honest)}, inflation +${(lab.duplicates.inflation * 100).toFixed(1)} pts` },
        { label: 'Temporal: random vs forward split', value: `${pct(lab.temporal.randomSplit)} / ${pct(lab.temporal.forwardSplit)}`, detail: `Random split trains on future neighbours; forward split pays the ${lab.temporal.lagMonths}-month lag` },
      ]} />

      <Readouts columns={4} items={[
        { label: `Best of ${lab.selection.candidates} on test (n=50)`, value: pct(lab.selection.expectedBest50), detail: `Expected winner, +${(lab.selection.optimism50 * 100).toFixed(1)} pts of pure selection` },
        { label: `Best of ${lab.selection.candidates} on test (n=500)`, value: pct(lab.selection.expectedBest500), detail: `Bigger test, smaller prize: +${(lab.selection.optimism500 * 100).toFixed(1)} pts` },
        { label: 'Noise feature selected on all rows', value: lab.supervised.fullSelectionTestCorr.toFixed(3), detail: `Its "test" correlation survives because test rows helped choose it (selection |r| ${lab.supervised.selectionCorr.toFixed(3)})` },
        { label: 'Same selection inside training only', value: lab.supervised.trainSelectionTestCorr.toFixed(3), detail: 'Test correlation of the chosen noise feature: nothing there' },
      ]} />

      <Note tone="accent" label="Supervised preprocessing is the expensive kind" title="A leaked scaler shifts numbers; leaked selection invents signal">
        <p>
          Fitting a scaler on all rows mostly moves the centre and scale a little. Selecting features, imputing
          with the target, or target-encoding on all rows is different: the test labels choose what the model
          sees. With {lab.supervised.noiseFeatures} pure-noise features the winner still shows a test correlation
          of {lab.supervised.fullSelectionTestCorr.toFixed(3)} when selection saw every row, and{' '}
          {lab.supervised.trainSelectionTestCorr.toFixed(3)} when it saw training rows only. Every learned step —
          scaler, selector, encoder — belongs inside the fold, but the supervised ones are where the money is.
        </p>
      </Note>

      <p className="mt-4 text-sm font-bold text-slate-800">
        Check: honest accuracy 72%, and 30% of test rows have a twin in training. Is the reported score about
        74%? No — twins are memorised, so it reads 0.30 + 0.70 × 0.72 = 80.4%. Leakage inflation is a mixture,
        not a small correction.
      </p>
    </Plate>
  );
}
