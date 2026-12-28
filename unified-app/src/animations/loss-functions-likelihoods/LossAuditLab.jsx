import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildLossAudit } from './lossAuditModel.js';

export default function LossAuditLab() {
  const [sigma, setSigma] = useState(0.5);
  const [delta, setDelta] = useState(1);
  const [quantile, setQuantile] = useState(0.9);
  const [smoothing, setSmoothing] = useState(0.1);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildLossAudit({ sigma, delta, quantile, smoothing }),
    [sigma, delta, quantile, smoothing],
  );

  return (
    <Plate
      label="Loss audit"
      title="Dropped constants are free only until you compare or tune"
      note="Exact numbers, no simulation: closed forms, the Huber normalizer integrated deterministically, and a golden search for the focal optimum. Neighbours: maximum-likelihood-estimation, cross-entropy, calibration, logistic-regression."
    >
      <div className="grid gap-4 md:grid-cols-4">
        <Slider label="Gaussian σ" value={sigma} min={0.1} max={2} step={0.05} format={(v) => v.toFixed(2)} help="Half-MSE silently assumes σ = 1." onChange={setSigma} />
        <Slider label="Huber δ" value={delta} min={0.1} max={3} step={0.05} format={(v) => v.toFixed(2)} help="Watch raw loss versus normalized NLL at residual 2." onChange={setDelta} />
        <Slider label="Pinball quantile q" value={quantile} min={0.5} max={0.99} step={0.01} format={(v) => v.toFixed(2)} help="Asymmetric Laplace normalizer." onChange={setQuantile} />
        <Slider label="Label smoothing ε" value={smoothing} min={0} max={0.3} step={0.01} format={(v) => v.toFixed(2)} help="Ten classes. The optimum is not p = 1." onChange={setSmoothing} />
      </div>

      <Readouts columns={4} items={[
        { label: `NLL gradient at σ = ${sigma.toFixed(2)}`, value: `${audit.gradientRatio.toFixed(2)}× half-MSE`, detail: 'Same argmin at fixed σ, different step size: MSE is 2σ² × (Gaussian NLL − constant), so swapping losses rescales the effective learning rate' },
        { label: `Huber δ = ${delta.toFixed(2)}, residual 2`, value: `raw ${audit.huber.rawAtResidual2.toFixed(3)} · NLL ${audit.huber.nllAtResidual2.toFixed(3)}`, detail: `Normalizer log Z(δ) = ${audit.huber.logNormalizer.toFixed(3)} depends on δ. Shrink δ and raw loss falls toward 0 while true NLL rises: tuning δ on raw training loss is degenerate` },
        { label: `Pinball q = ${quantile.toFixed(2)}`, value: `log Z = ${audit.pinball.logNormalizer.toFixed(3)}`, detail: 'Pinball is asymmetric-Laplace NLL minus log(1/(q(1−q))). Comparing pinball values across q without the constant compares different units' },
        { label: 'Poisson count 3, λ = 2', value: `NLL ${audit.poisson.full.toFixed(3)} · dropped ${audit.poisson.dropped.toFixed(3)}`, detail: 'Dropping log(y!) keeps the optimum at λ = mean count but lets the “loss” go negative. Negative loss is a dropped constant, not a bug — until values are compared across datasets' },
      ]} />

      <Readouts columns={4} items={[
        { label: `Label smoothing ε = ${smoothing.toFixed(2)}, 10 classes`, value: `p* = ${audit.labelSmoothing.trueClass.toFixed(3)}`, detail: `Minimum achievable cross-entropy is ${audit.labelSmoothing.minCrossEntropy.toFixed(3)}, not 0. A smoothed loss of 0.5 can be perfect; comparing it with an unsmoothed 0.5 is meaningless` },
        { label: 'Focal γ = 2, true rate 10%', value: `p* = ${audit.focal.optimum.toFixed(3)}`, detail: 'Focal loss is not a proper scoring rule: its optimum reports 3× the true rate. That may help ranking; the outputs are no longer probabilities' },
        { label: 'Class weight 9×, true rate 10%', value: `p* = ${audit.classWeight.optimum.toFixed(3)}`, detail: 'Weighting positives moves the optimum to w·π/(w·π + 1 − π). Undo it before reading outputs as probabilities, or recalibrate' },
        { label: 'Reporting 50% when truth is 10%', value: `log +${audit.proper.log.toFixed(3)} · Brier +${audit.proper.brier.toFixed(3)}`, detail: 'Both scores are proper — honesty is optimal — but log score charges KL divergence, far more for confident lies than Brier does' },
      ]} />

      <Formula lines={[
        'MSE = 2σ²·(Gaussian NLL − ½log(2π) − log σ) and MAE = b·(Laplace NLL − log 2b): constants and scale factors drop out of argmin only while σ, b stay fixed',
        'Huber and pinball are densities only after normalization: exp(−ρ) integrates to Z(δ) and 1/(q(1−q)), both parameter-dependent',
        `reduction is a constant too: sum versus mean rescales gradients by batch size, and mean-of-means over microbatches of ${audit.accumulation.small} and ${audit.accumulation.large} weights small-batch examples ${audit.accumulation.ratio.toFixed(1)}× the large-batch ones`,
        'proper scores (log, Brier) are minimized by the true probability; focal loss and class weighting deliberately move the optimum away from it',
      ]} />

      <Note tone="accent" label="Check" title="You tune Huber δ on training loss and it keeps shrinking toward 0. Is the model improving?">
        <p>
          {showAnswer
            ? 'No. Raw Huber ρδ(r) → 0 pointwise as δ → 0, so smaller δ always “wins” on raw loss regardless of fit. The likelihood version adds log Z(δ), which grows like log(2/δ) and restores an interior optimum. The same trap applies to comparing losses across label smoothing, pinball q, or sum-versus-mean reductions: dropped constants are only free inside one fixed objective.'
            : 'Use the δ slider: what happens to raw loss and to normalized NLL at the same residual as δ shrinks?'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>
    </Plate>
  );
}
