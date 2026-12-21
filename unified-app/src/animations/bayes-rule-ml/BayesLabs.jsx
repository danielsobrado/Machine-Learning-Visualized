import React, { useMemo, useState } from 'react';
import {
  betaPosterior,
  gaussianGenerative,
  gaussianScorePolicy,
  naiveCalibration,
  qdaBoundary,
  sequentialEvidence,
} from './bayesRuleModel.js';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const num = (value, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : '∞');

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <div className="mt-1 text-sm text-slate-600">{detail}</div>
    </div>
  );
}

function Slider({ id, label, value, min, max, step, display, onChange }) {
  return (
    <label htmlFor={id} className="grid gap-2 text-sm font-bold text-slate-700">
      <span className="flex items-center justify-between gap-3">
        <span>{label}</span>
        <strong>{display}</strong>
      </span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function LabShell({ eyebrow, title, intro, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-black uppercase tracking-wide text-orange-700">{eyebrow}</div>
      <h2 className="mt-1 text-xl font-black text-slate-950">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">{intro}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function SequentialEvidenceLab({ prior, sensitivity, falsePositive }) {
  const [positives, setPositives] = useState(2);
  const [negatives, setNegatives] = useState(1);
  const result = useMemo(
    () => sequentialEvidence({ prior, sensitivity, falsePositive, positives, negatives }),
    [prior, sensitivity, falsePositive, positives, negatives],
  );
  return (
    <LabShell
      eyebrow="Log-odds lab"
      title="Independent evidence adds in log-odds"
      intro="Each positive signal adds log LR+, each negative adds log LR−. The addition is exact only if the signals are independent given the class — copied or correlated evidence gets double-counted, which is the naive Bayes failure below."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Slider id="bayes-positives" label="Positive signals" value={positives} min={0} max={6} step={1} display={positives} onChange={setPositives} />
        <Slider id="bayes-negatives" label="Negative signals" value={negatives} min={0} max={6} step={1} display={negatives} onChange={setNegatives} />
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Step</th>
              <th className="py-2 pr-3">Log-odds</th>
              <th className="py-2">Posterior</th>
            </tr>
          </thead>
          <tbody>
            {result.steps.map((step) => (
              <tr key={step.label} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-bold text-slate-700">{step.label}</td>
                <td className="py-2 pr-3 font-mono">{num(step.logOdds, 2)}</td>
                <td className="py-2 font-mono">{pct(step.posterior)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">
        log LR+ = {num(result.logLrPositive, 2)}, log LR− = {num(result.logLrNegative, 2)}. A negative
        signal is evidence too: it multiplies the odds by LR− = {num(Math.exp(result.logLrNegative), 2)}.
      </p>
    </LabShell>
  );
}

export function CostThresholdLab({ prior }) {
  const [separation, setSeparation] = useState(2);
  const [logCostRatio, setLogCostRatio] = useState(1.3);
  const costRatio = Math.round(10 ** logCostRatio);
  const policy = useMemo(
    () => gaussianScorePolicy({ prior, separation, costRatio }),
    [prior, separation, costRatio],
  );
  return (
    <LabShell
      eyebrow="Decision lab"
      title="The action threshold comes from costs, not from 0.5"
      intro="Gaussian score toy: class 1 scores N(+d/2, 1), class 0 scores N(−d/2, 1), so the log likelihood ratio is exactly d·x and every posterior threshold is a score cut. Act when the posterior exceeds C_FP/(C_FP + C_FN). Costs are in units of one false positive."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Slider id="bayes-separation" label="Class separation d" value={separation} min={0.5} max={3.5} step={0.1} display={separation.toFixed(1)} onChange={setSeparation} />
        <Slider id="bayes-cost-ratio" label="Cost ratio C_FN : C_FP" value={logCostRatio} min={0} max={2} step={0.05} display={`${costRatio} : 1`} onChange={setLogCostRatio} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Optimal threshold" value={pct(policy.optimalThreshold)} detail="C_FP / (C_FP + C_FN)" />
        <Stat label="Expected cost at 0.5" value={num(policy.atHalf.expectedCost)} detail={`error rate ${pct(policy.atHalf.errorRate)}, missed ${pct(policy.atHalf.falseNegativeRate)} of class 1`} />
        <Stat label="Expected cost at optimum" value={num(policy.atOptimal.expectedCost)} detail={`error rate ${pct(policy.atOptimal.errorRate)}, missed ${pct(policy.atOptimal.falseNegativeRate)} of class 1`} />
        <Stat label="Score cut" value={num(policy.atOptimal.cut, 2)} detail={`vs ${num(policy.atHalf.cut, 2)} at threshold 0.5`} />
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">
        The cost-optimal policy makes <strong>more</strong> classification errors than the 0.5 threshold and
        still costs less, because it trades cheap false alarms against expensive misses. Threshold 0.5 is
        only optimal when both errors cost the same. Prior shift moves the score cut even when the cost
        threshold stays fixed.
      </p>
    </LabShell>
  );
}

export function GaussianGenerativeLab({ prior }) {
  const [separation, setSeparation] = useState(1);
  const [correlation, setCorrelation] = useState(0.9);
  const [sdRatio, setSdRatio] = useState(2);
  const generative = useMemo(
    () => gaussianGenerative({ prior: 0.5, separation, correlation }),
    [separation, correlation],
  );
  const calibration = useMemo(
    () => naiveCalibration({ prior: 0.5, separation, correlation }),
    [separation, correlation],
  );
  const qda = useMemo(
    () => qdaBoundary({ prior, separation: 2, sd0: 1, sd1: sdRatio }),
    [prior, sdRatio],
  );
  const worstBins = calibration.reliability.filter((bin) => bin.count >= 100);
  return (
    <LabShell
      eyebrow="Generative classifier lab"
      title="LDA, QDA and naive Bayes are Bayes rule with Gaussian likelihoods"
      intro="Two features, per-feature mean difference s, shared correlation ρ, equal priors. The true log likelihood ratio is s/(1+ρ)·(x₁+x₂); naive Bayes assumes independence and uses s·(x₁+x₂), inflating every log-odds by exactly (1+ρ). Calibration is measured on 4,000 seeded samples, identical for both posteriors."
    >
      <div className="grid gap-5 md:grid-cols-3">
        <Slider id="bayes-gen-separation" label="Per-feature separation s" value={separation} min={0.4} max={2} step={0.1} display={separation.toFixed(1)} onChange={setSeparation} />
        <Slider id="bayes-correlation" label="Feature correlation ρ" value={correlation} min={0} max={0.95} step={0.05} display={correlation.toFixed(2)} onChange={setCorrelation} />
        <Slider id="bayes-sd-ratio" label="QDA sd ratio σ₁/σ₀" value={sdRatio} min={1} max={3} step={0.1} display={sdRatio.toFixed(1)} onChange={setSdRatio} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Mahalanobis Δ" value={num(generative.delta, 2)} detail={`Bayes error ${pct(generative.bayesError)} at equal priors`} />
        <Stat label="Naive log-odds inflation" value={`×${num(generative.naiveInflation, 2)}`} detail="exactly 1 + ρ" />
        <Stat label="Log loss true / naive" value={`${num(calibration.trueLogLoss)} / ${num(calibration.naiveLogLoss)}`} detail={`Brier ${num(calibration.trueBrier)} / ${num(calibration.naiveBrier)}`} />
        <Stat label="Naive ECE" value={num(calibration.naiveEce)} detail={`accuracy true ${pct(calibration.trueAccuracy)} vs naive ${pct(calibration.naiveAccuracy)}`} />
      </div>
      {worstBins.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Naive predicted</th>
                <th className="py-2 pr-3">Actual frequency</th>
                <th className="py-2">Samples</th>
              </tr>
            </thead>
            <tbody>
              {worstBins.map((bin) => (
                <tr key={bin.bin} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{pct(bin.predicted)}</td>
                  <td className="py-2 pr-3 font-mono">{pct(bin.actual)}</td>
                  <td className="py-2 font-mono">{bin.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-sm leading-6 text-slate-700">
        At equal priors the naive and true boundaries coincide, so accuracy is identical — the damage is
        purely calibration: predicted probabilities are too extreme. Correlation also shrinks Δ itself, so
        the second feature adds less than independence promises.
      </p>
      <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-slate-800">
        <strong>QDA:</strong> with σ₁/σ₀ = {sdRatio.toFixed(1)} (separation 2, prior from the base-rate
        slider) the log-odds is quadratic and the Bayes boundary is{' '}
        {qda.roots.length === 0
          ? 'nowhere — one class wins everywhere'
          : `at x = ${qda.roots.map((root) => num(root, 2)).join(' and x = ')}`}
        . Bayes error {pct(qda.bayesError)} vs {pct(qda.linearCutError)} for a single linear cut at the
        midpoint on the same data. The wider class also wins both far tails: a very negative score can
        flip back to class 1.
      </div>
    </LabShell>
  );
}

export function BetaPriorLab({ prior }) {
  const [logStrength, setLogStrength] = useState(1.3);
  const strength = Math.round(10 ** logStrength);
  const result = useMemo(
    () => betaPosterior({ priorMean: prior, strength, successes: 30, trials: 100 }),
    [prior, strength],
  );
  return (
    <LabShell
      eyebrow="Prior strength lab"
      title="A prior is pseudo-data: strength decides how much it counts"
      intro="Beta prior with mean set by the base-rate slider and strength κ pseudo-observations, updated by 30 successes in 100 trials (data rate 30%). The posterior predictive probability for the next case is the posterior mean, not the MAP plug-in."
    >
      <Slider id="bayes-strength" label="Prior strength κ (pseudo-counts)" value={logStrength} min={0.3} max={2.7} step={0.05} display={strength} onChange={setLogStrength} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Posterior mean / predictive" value={pct(result.posteriorMean)} detail={`prior weight ${pct(result.priorWeight, 0)} of the total`} />
        <Stat label="MAP estimate" value={pct(result.map)} detail="mode, not the predictive" />
        <Stat label="90% credible interval" value={`${pct(result.credible90[0], 0)}–${pct(result.credible90[1], 0)}`} detail="exact Beta quantiles" />
        <Stat label="Pseudo-counts" value={`${num(result.alphaPrior, 1)} / ${num(result.betaPrior, 1)}`} detail="α / β before seeing data" />
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">
        Same prior mean, same data: only κ changes how far the posterior moves from {pct(prior)} toward the
        30% data rate. Reporting a prior without its strength hides how much evidence would overturn it.
      </p>
    </LabShell>
  );
}

export function MisconceptionCheck({ sensitivity, posterior }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-black uppercase tracking-wide text-orange-700">Check</div>
      <h2 className="mt-1 text-xl font-black text-slate-950">
        Sensitivity is {pct(sensitivity, 0)}. Does a positive signal mean the class is {pct(sensitivity, 0)} likely?
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">
        And once you have the posterior, is 0.5 always the right action threshold?
      </p>
      {revealed ? (
        <p className="mt-3 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-slate-800">
          No to both. Sensitivity is P(positive | class), a likelihood — the probability of the evidence
          given the hypothesis, not of the hypothesis. The posterior here is {pct(posterior)} because the
          prior and false-alarm mass enter too. And 0.5 is the optimal threshold only when false positives
          and false negatives cost the same; the decision lab above derives the threshold from costs.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="mt-3 rounded border border-slate-300 px-4 py-2 font-bold hover:border-orange-500"
        >
          Reveal answer
        </button>
      )}
    </section>
  );
}
