import React, { useMemo, useState } from 'react';
import { BarTrack, Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildDistributionAudit } from './distributionAuditModel.js';

const pct = (value, digits = 2) => `${(value * 100).toFixed(digits)}%`;
const ratio = (value) => `${value.toFixed(2)}×`;

export default function DistributionAuditLab() {
  const [trials, setTrials] = useState(100);
  const [probabilityPercent, setProbabilityPercent] = useState(5);
  const [paretoAlpha, setParetoAlpha] = useState(1.5);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildDistributionAudit({ trials, probabilityPercent, paretoAlpha }),
    [trials, probabilityPercent, paretoAlpha],
  );
  const param = audit.parameterization;
  const pareto = audit.pareto;

  return (
    <Plate
      label="5 · Distribution audit"
      title="Approximations and parameter names carry prices"
      note="Exact numbers only: total-variation distance and tails are finite PMF sums, and the Pareto, mixture and parameterization figures are closed forms. Neighbours: expected-value-variance, entropy, conditional-probability, maximum-likelihood-estimation."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Binomial trials n" value={trials} min={10} max={1000} step={10} help="Approximated by Poisson(np) and by a normal." onChange={setTrials} />
        <Slider label="Success probability p" value={probabilityPercent} min={1} max={50} step={1} format={(value) => `${value}%`} help="Poisson needs p small, not just n large." onChange={setProbabilityPercent} />
        <Slider label="Pareto tail index α" value={paretoAlpha} min={0.5} max={4} step={0.1} format={(value) => value.toFixed(1)} help="Scale 1. Mean exists only above 1, variance only above 2." onChange={setParetoAlpha} />
      </div>

      <Readouts columns={4} items={[
        { label: 'Binomial vs Poisson distance', value: audit.tvDistance.toFixed(4), detail: `Total variation; Barbour bound ${audit.tvBound.toFixed(4)}. Any event probability differs by at most this` },
        { label: `Exact tail P(X ≥ ${audit.threshold})`, value: pct(audit.exactTail), detail: `Mean count ${audit.mean.toFixed(1)}; threshold is mean + 2.5 sd` },
        { label: 'Poisson tail / exact tail', value: ratio(audit.poissonTailRatio), detail: 'Small total variation can still mean a large relative tail error' },
        { label: 'Normal tail / exact tail', value: `${ratio(audit.normalTailRatio)} → ${ratio(audit.normalCorrectedTailRatio)}`, detail: `Without, then with continuity correction. Normal also puts ${pct(audit.negativeMass)} on negative counts` },
      ]} />

      <div className="nb-bar-stack mt-4">
        <BarTrack label="Poisson approximation tail ratio" value={ratio(audit.poissonTailRatio)} width={Math.min(100, audit.poissonTailRatio * 40)} tone={audit.poissonTailRatio > 1.25 ? 'warn' : 'good'} />
        <BarTrack label="Normal, no continuity correction" value={ratio(audit.normalTailRatio)} width={Math.min(100, audit.normalTailRatio * 40)} tone={audit.normalTailRatio < 0.8 || audit.normalTailRatio > 1.25 ? 'warn' : 'good'} />
        <BarTrack label="Normal, continuity corrected" value={ratio(audit.normalCorrectedTailRatio)} width={Math.min(100, audit.normalCorrectedTailRatio * 40)} tone={audit.normalCorrectedTailRatio < 0.8 || audit.normalCorrectedTailRatio > 1.25 ? 'warn' : 'good'} />
      </div>

      <Readouts columns={4} items={[
        { label: 'Exponential: rate 2 vs scale 2', value: `mean ${param.exponentialRateMean} vs ${param.exponentialScaleMean}`, detail: `Same numeral, opposite convention: P(X > 1) is ${pct(param.exponentialRateTail, 1)} as a rate, ${pct(param.exponentialScaleTail, 1)} as a scale` },
        { label: 'Normal N(0, 0.25): variance or sd?', value: `${pct(param.normalVarianceTail, 1)} vs ${pct(param.normalSdTail, 1)}`, detail: `P(|X| > 0.5) if 0.25 is the variance (sd 0.5) or the sd. Peak density ${param.normalVariancePeak.toFixed(2)} vs ${param.normalSdPeak.toFixed(2)}` },
        { label: `Pareto α = ${pareto.alpha.toFixed(1)} mean / variance`, value: `${Number.isFinite(pareto.mean) ? pareto.mean.toFixed(2) : 'does not exist'} / ${Number.isFinite(pareto.variance) ? pareto.variance.toFixed(2) : 'does not exist'}`, detail: `Median stays finite at ${pareto.median.toFixed(2)}; P(X > 10) = ${pct(pareto.tail10)}, P(X > 100) = ${pct(pareto.tail100, 3)}` },
        { label: 'Mixture of N(−2,1) and N(2,1)', value: `variance ${audit.mixture.variance}`, detail: `Within-component variance is ${audit.mixture.withinVariance}; density at the marginal mean 0 is ${audit.mixture.densityAtMean.toFixed(3)}, in the valley between modes at ${audit.mixture.densityAtComponentMean.toFixed(3)}` },
      ]} />

      <Formula lines={[
        'dTV(Bin(n, p), Poisson(np)) ≤ (1 − e^−np)·p — small p is the condition, large n alone is not',
        'at n = 100, p = 5%: distance is 0.0126, yet the Poisson P(X ≥ 11) is 1.19× the exact tail',
        'exponential rate λ and scale θ = 1/λ are reciprocals; gamma shape–rate vs shape–scale is the same trap',
        'Pareto: mean needs α > 1, variance needs α > 2; a Cauchy sample mean has the same distribution as one draw, at any n',
      ]} />

      <Note tone="accent" label="Check" title="You average 10,000 Cauchy draws. How close is the mean to the centre?">
        <p>
          {showAnswer
            ? 'No closer than a single draw. The sample mean of independent standard Cauchy variables is itself standard Cauchy for every n, so P(|mean| > 1) stays 50% however much data you collect. The mean does not exist, so the law of large numbers has nothing to converge to; the median, which does exist, is the summary that stabilises.'
            : 'Use the Pareto readouts: what happens to the mean as α approaches 1 from above, and what stays finite?'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>

      <Note label="Convention rule" title="Read the parameterization before the number">
        <p>
          A distribution name plus numerals is not a specification. Rate versus scale,
          variance versus standard deviation, and shape–rate versus shape–scale each change
          every probability the model reports, silently. State the convention, then check a
          moment or a tail against the data before trusting the family.
        </p>
      </Note>
    </Plate>
  );
}
