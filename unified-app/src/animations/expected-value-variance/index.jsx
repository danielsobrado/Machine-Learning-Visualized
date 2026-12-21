import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack,
  ControlBench,
  Formula,
  Note,
  NoteRow,
  Plate,
  Readouts,
  Slider,
  Steps,
} from '../_shared/notebook';
import { CONTROL_LIMITS, DEFAULT_SCENARIO, DISTRIBUTION_PRESETS } from './momentsConfig.js';
import { buildMomentsLab, correlatedAverageMoments, discreteMedian, estimatorLab, exactMoments, heavyTailSample, jensenLab, lawOfTotalVariance, paretoMoments, tailLab, TRANSFORMS } from './momentsModel.js';

const number = (value) => value.toFixed(2);
const pct = (value) => `${(value * 100).toFixed(1)}%`;

function RunningMeanPlot({ points, target }) {
  const width = 500;
  const height = 180;
  const pad = 28;
  const values = points.map((point) => point.mean).concat(target);
  const minY = Math.min(...values);
  const maxY = Math.max(...values);
  const maxN = points[points.length - 1]?.n ?? 1;
  const x = (n) => pad + (n / maxN) * (width - pad * 2);
  const y = (value) => height - pad - ((value - minY) / Math.max(1e-9, maxY - minY)) * (height - pad * 2);
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${x(point.n).toFixed(1)} ${y(point.mean).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Running sample mean">
      <line x1={pad} x2={width - pad} y1={y(target)} y2={y(target)} stroke="#9a3412" strokeDasharray="6 5" />
      <path d={path} fill="none" stroke="#ea580c" strokeWidth="3" />
      <text x={width - pad} y={Math.max(12, y(target) - 6)} textAnchor="end" fontSize="11" fill="#9a3412">E[X]</text>
    </svg>
  );
}

export default function ExpectedValueVarianceAnimation() {
  const [scenario, setScenario] = useState(DEFAULT_SCENARIO);
  const preset = DISTRIBUTION_PRESETS.find((item) => item.id === scenario.presetId);
  const lab = useMemo(() => buildMomentsLab({ ...scenario, preset }), [scenario, preset]);
  const stable = exactMoments(
    DISTRIBUTION_PRESETS.find((item) => item.id === 'stable-five').outcomes,
    DISTRIBUTION_PRESETS.find((item) => item.id === 'stable-five').probabilities,
  );
  const risky = exactMoments(
    DISTRIBUTION_PRESETS.find((item) => item.id === 'risky-five').outcomes,
    DISTRIBUTION_PRESETS.find((item) => item.id === 'risky-five').probabilities,
  );
  const [revealed, setRevealed] = useState(false);
  const update = (key, value) => setScenario((current) => ({ ...current, [key]: value }));
  const corrAvg = correlatedAverageMoments(lab.moments, scenario.independentCopies, scenario.rho);
  const jensen = jensenLab(lab.transformedOutcomes, preset.probabilities, scenario.transformId);
  const ltv = lawOfTotalVariance([
    { weight: scenario.groupWeight, mean: 0, variance: 1 },
    { weight: 1 - scenario.groupWeight, mean: 10, variance: 1 },
  ]);
  const estimator = estimatorLab(preset.outcomes, preset.probabilities, scenario.estimatorN, 2000, 7);
  const tails = tailLab(lab.transformedOutcomes, preset.probabilities, scenario.tailK);
  const pareto = paretoMoments(scenario.alpha);
  const heavy = heavyTailSample(scenario.heavyKind, scenario.alpha, scenario.heavyN, 42);
  const heavyTarget = scenario.heavyKind === 'normal' ? 0 : scenario.heavyKind === 'lognormal' ? Math.exp(0.5) : scenario.heavyKind === 'pareto' ? (pareto.mean ?? pareto.median) : 0;

  return (
    <div className="nb-lesson">
      <Plate
        label="Moment workbench"
        title="Expected Value & Variance"
        note="Expectation is the probability-weighted long-run center. Variance measures squared spread around that center. Neither tells the full story alone."
      >
        <NoteRow>
          <Note label="Expectation" title="A weighted center"><p>E[X] need not be an outcome you can ever observe. A fair die has expectation 3.5.</p></Note>
          <Note label="Variance" title="Spread around the mean"><p>Var(X) = E[X²] − E[X]². Squaring makes large deviations count strongly.</p></Note>
          <Note label="Averaging" title="Noise can cancel"><p>For independent copies, averaging preserves the mean while dividing variance by the number of copies.</p></Note>
        </NoteRow>
      </Plate>

      <ControlBench
        label="Transform and sample a discrete random variable"
        actions={<button type="button" className="nb-reset" onClick={() => setScenario(DEFAULT_SCENARIO)}>Reset</button>}
      >
        <label className="nb-slider">
          <span className="nb-slider-head"><span>Distribution</span><b>{preset.label}</b></span>
          <select value={scenario.presetId} onChange={(event) => update('presetId', event.target.value)} className="rounded border border-slate-300 bg-white p-2">
            {DISTRIBUTION_PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <small>Presets expose cases where the same mean hides very different risk.</small>
        </label>
        <Slider label="Scale a" value={scenario.scale} {...CONTROL_LIMITS.scale} onChange={(value) => update('scale', value)} />
        <Slider label="Shift b" value={scenario.shift} {...CONTROL_LIMITS.shift} onChange={(value) => update('shift', value)} />
        <Slider label="Independent copies averaged" value={scenario.independentCopies} {...CONTROL_LIMITS.independentCopies} onChange={(value) => update('independentCopies', value)} />
        <Slider label="Downside threshold" value={scenario.lossThreshold} {...CONTROL_LIMITS.lossThreshold} onChange={(value) => update('lossThreshold', value)} />
        <Slider label="Simulation draws" value={scenario.sampleSize} {...CONTROL_LIMITS.sampleSize} onChange={(value) => update('sampleSize', value)} />
        <Slider label="Correlation ρ between copies" value={scenario.rho} {...CONTROL_LIMITS.rho} onChange={(value) => update('rho', value)} />
        <Slider label="Estimator sample size n" value={scenario.estimatorN} {...CONTROL_LIMITS.estimatorN} onChange={(value) => update('estimatorN', value)} />
        <Slider label="Tail distance k (in σ)" value={scenario.tailK} {...CONTROL_LIMITS.tailK} onChange={(value) => update('tailK', value)} />
        <Slider label="Pareto tail index α" value={scenario.alpha} {...CONTROL_LIMITS.alpha} onChange={(value) => update('alpha', value)} />
        <Slider label="Heavy-tail draws" value={scenario.heavyN} {...CONTROL_LIMITS.heavyN} onChange={(value) => update('heavyN', value)} />
      </ControlBench>
      <div className="flex flex-wrap gap-2 -mt-2 mb-2">
        {DISTRIBUTION_PRESETS.map((item) => <button key={item.id} type="button" className="ds-btn" onClick={() => update('presetId', item.id)}>{item.label}</button>)}
        <button type="button" className="ds-btn" onClick={() => update('seed', scenario.seed + 1)}>Resample</button>
      </div>

      <Plate label="1 · Exact moments" title={`Y = ${scenario.scale}X + ${scenario.shift}`}>
        <Readouts columns={4} items={[
          { label: 'E[Y]', value: number(lab.moments.mean), detail: `Identity: ${number(lab.affineIdentity.expected)}` },
          { label: 'E[Y²]', value: number(lab.moments.secondMoment), detail: `Median ${number(discreteMedian(lab.transformedOutcomes, preset.probabilities))} · SD ${number(lab.moments.standardDeviation)}` },
          { label: 'Var(Y)', value: number(lab.moments.variance), detail: `Identity: ${number(lab.affineIdentity.variance)}` },
          { label: 'P(Y ≤ threshold)', value: pct(lab.downsideProbability), detail: `Threshold ${scenario.lossThreshold}` },
        ]} />
        <Formula lines={[
          'E[aX + b] = aE[X] + b',
          'Var(aX + b) = a² Var(X)',
          'Var(X) = E[X²] − E[X]²',
        ]} />
      </Plate>

      <div className="nb-split">
        <Plate label="2 · Probability mass" title="Every outcome contributes value × probability">
          <div className="nb-bar-stack">
            {lab.transformedOutcomes.map((value, index) => (
              <BarTrack
                key={`${value}-${index}`}
                label={`Y = ${number(value)}`}
                value={pct(preset.probabilities[index])}
                width={preset.probabilities[index] * 100}
                tone={value <= scenario.lossThreshold ? 'warn' : 'accent'}
              />
            ))}
          </div>
          <Note tone={lab.meanIsPossibleOutcome ? 'neutral' : 'accent'} label="Expected value" title={lab.meanIsPossibleOutcome ? 'The mean is an outcome here' : 'The mean is not an outcome'}>
            <p>{lab.meanIsPossibleOutcome ? 'One support value equals the expectation.' : `No single draw can equal E[Y] = ${number(lab.moments.mean)} in this setting.`}</p>
          </Note>
        </Plate>

        <Plate label="3 · Repeated sampling" title="The running average learns the expectation">
          <RunningMeanPlot points={lab.simulation.runningMean} target={lab.moments.mean} />
          <Readouts columns={2} items={[
            { label: 'Sample mean', value: number(lab.simulation.mean), detail: `Exact ${number(lab.moments.mean)}` },
            { label: 'Sample variance', value: number(lab.simulation.variance), detail: `Exact ${number(lab.moments.variance)}` },
          ]} />
        </Plate>
      </div>

      <Plate label="4 · Why variance matters" title="Two strategies can have exactly the same expected value">
        <Readouts columns={4} items={[
          { label: 'Stable mean', value: number(stable.mean), detail: `Variance ${number(stable.variance)}` },
          { label: 'Risky mean', value: number(risky.mean), detail: `Variance ${number(risky.variance)}` },
          { label: `Average of ${scenario.independentCopies}`, value: number(lab.average.mean), detail: 'Expectation unchanged' },
          { label: 'Variance of average', value: number(lab.average.variance), detail: `Original ${number(lab.moments.variance)}` },
        ]} />
        <Steps items={[
          { title: 'Do not rank decisions by mean alone', pass: stable.variance === risky.variance, body: stable.variance === risky.variance ? 'These examples have the same spread.' : 'Stable-five and risky-five both average to 5, but their variance differs by orders of magnitude.' },
          { title: 'Keep units straight', pass: true, body: 'Standard deviation has the same units as X; variance has squared units.' },
          { title: 'Use independence when claiming 1/n variance', pass: true, body: 'The displayed averaging rule assumes independent copies. Correlation adds covariance terms and weakens the reduction.' },
        ]} />
      </Plate>


      <Plate label="5 · Dependence" title="Expectations add for free; variances charge for correlation">
        <Readouts columns={4} items={[
          { label: `Var(mean of ${scenario.independentCopies}), ρ=${scenario.rho}`, value: number(corrAvg.variance), detail: `Independent would be ${number(lab.average.variance)}` },
          { label: 'Effective copies', value: number(corrAvg.effectiveCopies), detail: 'Correlation caps what averaging buys' },
          { label: 'E[X₁+X₂]', value: number(2 * lab.moments.mean), detail: 'Linearity needs no independence' },
          { label: 'Var(X₁+X₂)', value: number(2 * lab.moments.variance * (1 + scenario.rho)), detail: '2σ²(1+ρ), covariance included' },
        ]} />
        <Formula lines={['Var(X̄) = (σ²/n)·(1 + (n−1)ρ)', 'At ρ=1 averaging buys nothing; at ρ=0.5, 20 copies act like fewer than 2']} />
      </Plate>

      <div className="nb-split">
        <Plate label="6 · Jensen" title="E[g(X)] is not g(E[X])">
          <div className="flex flex-wrap gap-2 mb-2">
            {Object.entries(TRANSFORMS).map(([id, t]) => <button key={id} type="button" className="ds-btn" onClick={() => update('transformId', id)}>{t.label}</button>)}
          </div>
          <Readouts columns={2} items={[
            { label: 'E[g(Y)]', value: number(jensen.expectedOfG), detail: jensen.convex ? 'Convex g: Jensen says ≥' : 'Concave g: Jensen says ≤' },
            { label: 'g(E[Y])', value: number(jensen.gOfExpected), detail: `Gap ${number(jensen.gap)}` },
          ]} />
          <p>For g(x)=x² the gap is exactly Var(Y). Plugging the mean into a nonlinear function is a bias, not an approximation detail.</p>
        </Plate>
        <Plate label="7 · Law of total variance" title="Within-group noise plus between-group spread">
          <Slider label="Weight of group A (mean 0, var 1); group B mean 10, var 1" value={scenario.groupWeight} {...CONTROL_LIMITS.groupWeight} onChange={(value) => update('groupWeight', value)} />
          <Readouts columns={2} items={[
            { label: 'E[Var(X|G)] within', value: number(ltv.within), detail: 'Average noise inside groups' },
            { label: 'Var(E[X|G]) between', value: number(ltv.between), detail: `Total ${number(ltv.total)}` },
          ]} />
          <p>At equal weights total variance is 26 although each group has variance 1: most spread is which group you are in.</p>
        </Plate>
      </div>

      <div className="nb-split">
        <Plate label="8 · Estimating variance" title="Divide by n or n−1? (2,000 seeded samples)">
          <Readouts columns={2} items={[
            { label: 'True Var(X)', value: number(estimator.trueVariance), detail: `Var(sample mean) = σ²/n = ${number(estimator.sampleMeanVariance)}` },
            { label: 'Average of Σ(x−x̄)²/n', value: number(estimator.biasedAverage), detail: `Exact expectation ${number(estimator.biasedExpectation)} — biased low` },
            { label: 'Average of Σ(x−x̄)²/(n−1)', value: number(estimator.unbiasedAverage), detail: 'Bessel correction: unbiased' },
            { label: 'Average sample mean', value: number(estimator.meanOfSampleMeans), detail: 'Unbiased for E[X] at any n' },
          ]} />
        </Plate>
        <Plate label="9 · Tails" title="Chebyshev is a guarantee, not a description">
          <Readouts columns={2} items={[
            { label: `Exact P(|Y−μ| ≥ ${scenario.tailK}σ)`, value: pct(tails.exact), detail: 'From the actual distribution' },
            { label: 'Chebyshev bound 1/k²', value: pct(tails.chebyshev), detail: 'Holds for every finite-variance law' },
            { label: 'Gaussian tail', value: pct(tails.gaussian), detail: 'Only if the shape really is Gaussian' },
            { label: 'Units', value: 'σ in units of Y', detail: 'Variance is in squared units' },
          ]} />
        </Plate>
      </div>

      <Plate label="10 · Heavy tails" title="Averages do not always converge to anything">
        <div className="flex flex-wrap gap-2 mb-2">
          {['normal', 'lognormal', 'pareto', 'cauchy'].map((kind) => <button key={kind} type="button" className="ds-btn" onClick={() => update('heavyKind', kind)}>{kind}</button>)}
        </div>
        <RunningMeanPlot points={heavy.running} target={heavyTarget} />
        <Readouts columns={4} items={[
          { label: `Running mean after ${scenario.heavyN}`, value: number(heavy.finalMean), detail: scenario.heavyKind === 'cauchy' ? 'Cauchy mean is undefined — this wanders forever' : scenario.heavyKind === 'pareto' && pareto.mean === null ? 'Pareto α≤1: mean infinite' : `Target ${number(heavyTarget)}` },
          { label: 'Sample median', value: number(heavy.sampleMedian), detail: 'Median stays put where the mean jumps' },
          { label: 'Largest draw share', value: pct(heavy.maxShare), detail: 'Of total absolute mass' },
          { label: `Pareto α=${scenario.alpha}`, value: pareto.mean === null ? 'mean ∞' : `mean ${number(pareto.mean)}`, detail: pareto.variance === null ? `variance ∞ · median ${number(pareto.median)}` : `variance ${number(pareto.variance)} · median ${number(pareto.median)}` },
        ]} />
        <p>Seeded simulation. Pareto needs α&gt;1 for a mean and α&gt;2 for a variance; below that the sample mean is dominated by the largest draw seen so far. The median exists throughout.</p>
      </Plate>

      <Plate label="Check" title="A portfolio averages +5% a year with σ=25%. Is +5% the typical year, and does averaging 20 such years (ρ=0.5) cut σ by √20?">
        <button type="button" className="ds-btn" onClick={() => setRevealed(!revealed)}>{revealed ? 'Hide answer' : 'Reveal answer'}</button>
        {revealed && <p>No and no. The mean is a balance point, not a typical outcome — with skew the median can sit far from it (rare jackpot: mean 0, median −1). And correlated averaging gives Var(X̄)=(σ²/n)(1+(n−1)ρ): at n=20, ρ=0.5 that is 20 copies acting like about 1.9 independent ones, so σ falls by ~1.4×, not √20≈4.5×.</p>}
      </Plate>

      <Note tone="accent" label="Takeaway" title="Expectation answers center; variance answers stability">
        <p>Machine-learning objectives often optimize averages, but deployment decisions also care about dispersion, downside probability, and whether repeated measurements are actually independent.</p>
      </Note>

      <p>
        <a className="font-bold underline" href="/animation/probability-distributions">Probability distributions</a> ·{' '}
        <a className="font-bold underline" href="/animation/conditional-probability">Conditional probability</a> ·{' '}
        <a className="font-bold underline" href="/animation/uncertainty-estimation">Uncertainty estimation</a> ·{' '}
        <a className="font-bold underline" href="/animation/bias-variance-tradeoff">Bias–variance tradeoff</a>
      </p>
      <AssessmentPanel lessonId="expected-value-variance" title="Expectation and variance check" />
    </div>
  );
}
