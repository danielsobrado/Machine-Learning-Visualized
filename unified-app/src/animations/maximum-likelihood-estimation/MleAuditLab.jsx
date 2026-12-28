import React, { useMemo, useState } from 'react';
import { BarTrack, Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildMleAudit } from './mleAuditModel.js';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

export default function MleAuditLab() {
  const [sampleSize, setSampleSize] = useState(6);
  const [strata, setStrata] = useState(50);
  const [slope, setSlope] = useState(2);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildMleAudit({ sampleSize, strata, slope }),
    [sampleSize, strata, slope],
  );
  const { gaussian, uniform, neymanScott, separation, misspecified } = audit;

  return (
    <Plate
      label="MLE audit"
      title="Consistent is not unbiased, and sometimes there is no maximum"
      note="Exact finite-sample numbers, no simulation: chi-square and beta moments for the bias figures, closed forms for separation, Neyman-Scott and the misspecified fit. Neighbours: probability-distributions, sampling-confidence-intervals, logistic-regression, loss-functions-likelihoods."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Sample size n" value={sampleSize} min={2} max={100} step={1} help="Gaussian variance and uniform maximum, true scale 1." onChange={setSampleSize} />
        <Slider label="Neyman-Scott strata" value={strata} min={5} max={500} step={5} help="Two observations per stratum, each stratum its own mean." onChange={setStrata} />
        <Slider label="Logistic slope w" value={slope} min={0.5} max={8} step={0.5} format={(value) => value.toFixed(1)} help="Separable data x = −2, −1, 1, 2. Watch log L and its gradient." onChange={setSlope} />
      </div>

      <Readouts columns={4} items={[
        { label: `E[σ² MLE] at n = ${sampleSize}`, value: gaussian.varianceRatio.toFixed(3), detail: `True σ² is 1. The /n divisor biases variance down by 1/n; E[σ MLE] is ${gaussian.sdRatio.toFixed(3)}, lower still` },
        { label: '√(unbiased variance)', value: gaussian.sqrtUnbiasedRatio.toFixed(3), detail: 'Invariance gives the MLE of σ, not an unbiased σ: the square root of an unbiased estimate is biased down (Jensen)' },
        { label: `Uniform(0,1) max, n = ${sampleSize}`, value: `E = ${uniform.expectation.toFixed(3)}`, detail: `The MLE never overshoots θ. Its MSE is ${uniform.mseRatio.toFixed(2)}× the unbiased ((n+1)/n)·max` },
        { label: 'Profile drop, 1 SE from μ MLE', value: gaussian.profileDropOneSe.toFixed(3), detail: 'Asymptotic theory says 0.5. Finite n profiles are flatter than the quadratic approximation claims' },
      ]} />

      <div className="nb-bar-stack mt-4">
        <BarTrack label="E[σ² MLE] / σ²" value={gaussian.varianceRatio.toFixed(3)} width={gaussian.varianceRatio * 100} tone={gaussian.varianceRatio < 0.9 ? 'warn' : 'good'} />
        <BarTrack label="Neyman-Scott E[σ² MLE] / σ²" value={neymanScott.expectation.toFixed(3)} width={neymanScott.expectation * 100} tone="warn" />
      </div>

      <Readouts columns={4} items={[
        { label: `Neyman-Scott, ${strata} strata`, value: `E[σ²] = ${neymanScott.expectation.toFixed(2)} ± ${neymanScott.sd.toFixed(3)}`, detail: `${neymanScott.parameters} parameters for ${neymanScott.observations} observations. More strata shrink the sd around half the truth: inconsistent, precisely` },
        { label: `Separable logistic, w = ${slope.toFixed(1)}`, value: `log L = ${separation.logLikelihood.toFixed(4)}`, detail: `Gradient still +${separation.gradient.toFixed(4)}. log L climbs toward 0 as w → ∞, so no finite MLE exists; where the optimizer stops is a tolerance, not an estimate` },
        { label: 'Gaussian fit, exponential truth', value: `μ* = ${misspecified.pseudoTrueMu}, σ* = ${misspecified.pseudoTrueSigma}`, detail: `Pseudo-true parameters match mean and variance, yet the model puts ${pct(misspecified.negativeMass)} of its mass below zero, where the truth has none` },
        { label: 'Tail P(X > 4), truth vs fit', value: `${pct(misspecified.trueTail4, 2)} vs ${pct(misspecified.modelTail4, 3)}`, detail: `The misspecified MLE understates this tail ${misspecified.tailRatio.toFixed(1)}× while matching both moments exactly` },
      ]} />

      <Formula lines={[
        'E[σ²_MLE] = ((n−1)/n)·σ², and Var(σ²_MLE) is (n−1)/n of the unbiased Cramér-Rao bound — the bound never promised to bind biased estimators',
        'invariance: g(θ̂_MLE) is the MLE of g(θ), biased or not; unbiasedness does not survive nonlinear g',
        'Neyman-Scott: parameters growing with n break consistency — profile out the stratum means and σ²_MLE → σ²/2',
        'under misspecification the MLE converges to the KL-closest member of the family (pseudo-true), not to the truth',
      ]} />

      <Note tone="accent" label="Check" title="Your logistic regression on separable data reports w = 12.3, converged. What is the MLE?">
        <p>
          {showAnswer
            ? 'There is none. With perfect separation the likelihood increases monotonically toward its supremum as w → ∞, so 12.3 is wherever the optimizer tolerance or iteration cap stopped — a different tolerance reports a different “estimate”, with standard errors to match. The fixes change the estimator: a prior or penalty (MAP / Firth), or report that separation occurred. The same boundary logic gives p̂ = 1 after 20 heads: exact as an MLE, useless as a probability.'
            : 'Use the slope slider: what happens to log L and the gradient as w grows, and where would they stop?'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>
    </Plate>
  );
}
