import React, { useMemo, useState } from 'react';
import { BarTrack, Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildPowerAudit } from './powerAuditModel.js';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

export default function PowerAuditLab() {
  const [designPower, setDesignPower] = useState(20);
  const [compliance, setCompliance] = useState(50);
  const [observedP, setObservedP] = useState(20);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildPowerAudit({ designPower, compliance, observedP }),
    [designPower, compliance, observedP],
  );

  return (
    <Plate
      label="5 · Power audit"
      title="Significance is a filter, and low power makes it a distorting one"
      note="Exact normal theory, two-sided alpha 5%, estimate scaled by its standard error. The workbench above plans the design; this plate prices what the design does to the results that survive it. Neighbours: hypothesis-testing-intuition, ab-testing-foundations, cuped-variance-reduction, sequential-testing-peeking."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Design power for the true effect" value={designPower} min={10} max={95} step={5} format={(value) => `${value}%`} help="Chance this design reaches significance when the declared effect is real." onChange={setDesignPower} />
        <Slider label="Take-up difference" value={compliance} min={30} max={100} step={5} format={(value) => `${value}%`} help="Share actually treated in treatment minus control. Dilutes the intention-to-treat effect." onChange={setCompliance} />
        <Slider label="Observed p-value" value={observedP} min={1} max={50} step={1} format={(value) => `${value}%`} help="For the post-hoc power readout below." onChange={setObservedP} />
      </div>

      <Readouts columns={4} items={[
        { label: 'Type M exaggeration', value: `${audit.typeM.toFixed(2)}×`, detail: 'Mean |estimate| among significant results, over the true effect' },
        { label: 'Type S sign error', value: pct(audit.typeS, 2), detail: 'Share of significant results with the wrong sign' },
        { label: 'Sample multiplier for dilution', value: `${audit.dilution.toFixed(2)}×`, detail: `Take-up ${compliance}% shrinks the effect, sample scales with 1/c²` },
        { label: 'Post-hoc observed power', value: pct(audit.observed), detail: `At p = ${observedP}%. A transform of p, not new evidence` },
      ]} />

      <div className="nb-bar-stack mt-4">
        <BarTrack label="Exaggeration of significant estimates" value={`${audit.typeM.toFixed(2)}×`} width={Math.min(100, audit.typeM * 25)} tone={audit.typeM > 1.5 ? 'warn' : 'good'} />
        <BarTrack label="Observed power" value={pct(audit.observed)} width={audit.observed * 100} tone="accent" />
      </div>

      <Formula lines={[
        'power = Φ(λ − zα/2) + Φ(−λ − zα/2),  λ = true effect / SE',
        'at 10% power a significant estimate averages 3.71× the true effect, and 4.5% have the wrong sign',
        'observed power at p = 0.05 is 50% by construction; every non-significant p gives under 50%',
        `one-sided switch saves sample to ${audit.oneSidedRatio.toFixed(2)}× — chosen after seeing the direction, real alpha is 10%`,
        `80/20 allocation costs ${audit.allocation8020.toFixed(2)}× the variance of 50/50; clusters of 50 at ICC 0.05 give design effect ${audit.clusteredDesignEffect.toFixed(2)}×`,
      ]} />

      <Note tone="accent" label="Check" title="A study with 20% power reports a significant effect of +4.6 points. What is the best first guess of the true effect?">
        <p>
          {showAnswer
            ? 'About +2 points. At 20% power, significant estimates average 2.26× the true effect, so divide before believing: 4.6 / 2.26 ≈ 2.0. Replication at higher power should be expected to shrink toward that, not to repeat 4.6.'
            : 'Use the Type M readout at 20% design power before answering.'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>

      <Note label="Design rule" title="Plan for the effect you will actually estimate">
        <p>
          Dilution, clustering and attrition belong in the sample-size arithmetic, not in excuses afterwards:
          50% take-up quadruples the required sample, random attrition of 20% multiplies it by 1.25, and
          differential attrition biases the contrast in a way no multiplier repairs. After the data arrive,
          report the interval and the design sensitivity; post-hoc power only restates the p-value.
        </p>
      </Note>
    </Plate>
  );
}
