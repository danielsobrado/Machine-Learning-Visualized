import React, { useMemo, useState } from 'react';
import { BarTrack, Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildCoverageAudit } from './coverageAuditModel.js';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

const METHOD_LABELS = {
  wald: 'Wald',
  wilson: 'Wilson',
  'clopper-pearson': 'Clopper–Pearson',
  bootstrap: 'Bootstrap percentile',
};

export default function CoverageAuditLab() {
  const [trueRatePercent, setTrueRatePercent] = useState(5);
  const [sampleSize, setSampleSize] = useState(40);
  const [meanSampleSize, setMeanSampleSize] = useState(5);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildCoverageAudit({ trueRatePercent, sampleSize, meanSampleSize }),
    [trueRatePercent, sampleSize, meanSampleSize],
  );

  return (
    <Plate
      label="6 · Coverage audit"
      title="Nominal 95% is a claim about a procedure, and procedures differ"
      note="Exact coverage: every one of the n+1 possible outcomes weighted by its binomial probability, so these numbers carry no simulation noise. The laboratory above estimates coverage from a few hundred runs; this plate computes it. Neighbours: hypothesis-testing-intuition, power-sample-size, ab-testing-foundations, sequential-testing-peeking."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="True rate" value={trueRatePercent} min={1} max={50} step={1} format={(value) => `${value}%`} help="The fixed population rate the interval must cover." onChange={setTrueRatePercent} />
        <Slider label="Sample size n" value={sampleSize} min={10} max={200} step={10} help="Bernoulli trials per sample." onChange={setSampleSize} />
        <Slider label="Mean sample size (t vs z)" value={meanSampleSize} min={3} max={60} step={1} help="For a mean with estimated sigma, normal data." onChange={setMeanSampleSize} />
      </div>

      <Readouts columns={4} items={Object.entries(audit.methods).map(([method, result]) => ({
        label: `${METHOD_LABELS[method]} exact coverage`,
        value: pct(result.coverage),
        detail: `mean width ${(result.expectedWidth * 100).toFixed(1)} pts · worst over p ${pct(result.minimum.coverage)}`,
      }))} />

      <div className="nb-bar-stack mt-4">
        {Object.entries(audit.methods).map(([method, result]) => (
          <BarTrack
            key={method}
            label={`${METHOD_LABELS[method]} coverage (target 95%)`}
            value={pct(result.coverage)}
            width={result.coverage * 100}
            tone={result.coverage < 0.93 ? 'warn' : 'good'}
          />
        ))}
      </div>

      <Readouts columns={4} items={[
        { label: 'Wald collapse chance', value: pct(audit.methods.wald.collapsedProbability), detail: 'Zero-width interval at p̂ = 0 or 1; bootstrap percentile collapses the same way' },
        { label: 'Narrow-half Wald coverage', value: pct(audit.conditionalWald.narrow), detail: `Wide half covers ${pct(audit.conditionalWald.wide)}. A narrow Wald interval is worse news, not better` },
        { label: 'z = 1.96 with estimated sigma', value: pct(audit.zCoverage), detail: `Exact coverage at n = ${meanSampleSize}; the t critical value is ${audit.tCritical.toFixed(2)}, not 1.96` },
        { label: 'Wilson worst case', value: pct(audit.methods.wilson.minimum.coverage), detail: `At true rate ${pct(audit.methods.wilson.minimum.trueRate)} with n = ${sampleSize}; only Clopper–Pearson never dips under 95%` },
      ]} />

      <Formula lines={[
        'coverage(p) = Σk P(K = k | p) · 1[interval(k) contains p] — a finite sum, computed exactly',
        'at n = 40, p = 5%: Wald and bootstrap percentile both cover 86.8%, Wilson 95.2%, Clopper–Pearson 98.6%',
        'Clopper–Pearson guarantees at least nominal coverage for every p; the price is the widest interval',
        'mean ± 1.96·s/√n at n = 5 covers 87.8%, not 95%: estimating sigma needs the t critical value 2.78',
      ]} />

      <Note tone="accent" label="Check" title="Your Wald interval came out unusually narrow. Is that reassuring?">
        <p>
          {showAnswer
            ? 'No — the opposite. Narrow Wald intervals happen when p̂ lands near 0 or 1, exactly where the estimated standard error shrinks and the interval misses. At n = 40 and a 50% true rate, the narrower half of Wald intervals covers 84.9% while the wider half covers 100%. Width is data too, and conditioning on it changes what the interval is worth.'
            : 'Compare the narrow-half and wide-half Wald coverage readouts before answering.'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>

      <Note label="Procedure rule" title="Pick the interval whose coverage you can defend">
        <p>
          For a proportion, Wilson is the default worth defending, and Clopper–Pearson when a guarantee
          matters more than width. Wald and the percentile bootstrap share the same boundary collapse:
          a sample with zero events reports zero uncertainty, which is the one thing it cannot know.
          For a mean with estimated sigma, use t critical values until n is large enough that they meet z.
        </p>
      </Note>
    </Plate>
  );
}
