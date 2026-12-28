import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildGradientAudit } from './gradientAuditModel.js';

const sci = (v) => (v >= 1000 || v < 0.01 ? v.toExponential(2) : v.toFixed(3));

export default function GradientAuditLab() {
  const [depth, setDepth] = useState(100);
  const [gain, setGain] = useState(1.02);
  const [branchVariance, setBranchVariance] = useState(0.1);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildGradientAudit({ depth, gain, branchVariance }),
    [depth, gain, branchVariance],
  );

  return (
    <Plate
      label="Gradient audit"
      title="Mean gain 1 is not isometry, and clipping is not unbiased"
      note="Exact numbers, no simulation: diagonal Jacobian products, second-moment identities, a two-point gradient distribution, binary16 limits and checkpoint accounting. Neighbours: initialization, relu, lstm, optimizers, residual-stream."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Depth L" value={depth} min={10} max={200} step={5} format={(v) => v.toFixed(0)} help="Layers in the product." onChange={setDepth} />
        <Slider label="Top gain per layer" value={gain} min={1} max={1.1} step={0.01} format={(v) => v.toFixed(2)} help="Bottom gain is 2 − gain: mean gain exactly 1." onChange={setGain} />
        <Slider label="Residual branch variance" value={branchVariance} min={0.01} max={0.5} step={0.01} format={(v) => v.toFixed(2)} help="Per-block E‖Jv‖²/‖v‖² for the branch Jacobian." onChange={setBranchVariance} />
      </div>

      <Readouts columns={4} items={[
        { label: `Jacobian product, L = ${depth}`, value: `σmax ${sci(audit.spectrum.top)} · σmin ${sci(audit.spectrum.bottom)}`, detail: `Condition number ${sci(audit.spectrum.condition)} even though every layer's mean gain is 1. Vanishing and exploding happen at once, in different directions; only all singular values near 1 (isometry) prevents both` },
        { label: 'Sigmoid with w = 4', value: `local derivative ${audit.sigmoid.localDerivative.toFixed(3)}`, detail: 'w = 4 cancels the max slope 0.25 at z = 0, but the forward pass runs to the saturated fixed point x ≈ 0.981 where the derivative is 0.076. Compensating the slope creates the saturation' },
        { label: `Residual stream, L = ${depth}`, value: `forward std ${audit.residual.streamStd.toFixed(2)} · gradient RMS ×${sci(audit.residual.rmsNorm)}`, detail: 'Forward variance adds (√(1+L·var)); expected squared gradient norm multiplies ((1+var)^L). Scaling branches by 1/√L bounds both — that is why deep residual nets scale branch init down with depth' },
        { label: 'Clipping bias, exact', value: `E[g] angle ${audit.clipping.meanAngle.toFixed(1)}° → E[clip g] ${audit.clipping.clippedAngle.toFixed(1)}°`, detail: 'g = (10,0) 10% of steps, (0,1) 90%. Global-norm clipping to 1 preserves each sample\'s direction but rotates the expected update: rare large gradients are downweighted, so clipping is a biased estimator, not just a guardrail' },
      ]} />

      <Readouts columns={4} items={[
        { label: 'fp16 gradient range', value: `${audit.fp16.minNormal.toExponential(1)} … ${audit.fp16.max.toLocaleString()}`, detail: `Min normal 2⁻¹⁴, max 65504: dynamic range ~10⁹. A gradient of 10⁻⁷ is subnormal mush; loss scale 2¹⁵ lifts it to ${audit.fp16.scaledSmall.toFixed(4)} but sends a gradient of 10 to ${audit.fp16.scaledLarge.toLocaleString()} = overflow. bf16 keeps fp32 range and pays in mantissa instead` },
        { label: 'Gradient noise scale', value: `Bcrit 4096 · B 16384 → SNR ${audit.noise.snr.toFixed(1)}`, detail: 'Below the critical batch, doubling B nearly halves steps; above it, steps barely fall while examples per step keep rising. “Bigger batch” past Bcrit buys wall-clock, not sample efficiency' },
        { label: `Checkpointing, L = ${depth}`, value: `${audit.checkpoint.storedActivations} stored vs ${audit.checkpoint.uncheckpointed}`, detail: `Checkpoint every √L layers and recompute segments in backward: memory O(√L) for one extra forward pass, about +33% compute. It trades arithmetic for activation memory; gradients are identical, not approximate` },
        { label: 'Dead ReLU path', value: 'exactly 0, forever', detail: 'A unit inactive on every example has gradient exactly zero — no learning rate revives it, only a bias/weight change from elsewhere or a leaky slope. Width rescues the layer: all-dead probability falls as (1−p)^width' },
      ]} />

      <Formula lines={[
        'product Jacobian singular values multiply per direction: σmax grows like g^L and σmin falls like (2−g)^L at mean gain 1 — check the spectrum, not the average',
        'residual: forward Var adds, E‖gradient‖² multiplies by (1 + branch variance) per block; 1/√L branch scaling keeps both O(1)',
        'E[clip(g)] ≠ clip(E[g]): clipping preserves per-sample direction and biases the expected direction toward frequent small gradients',
        'fp16 underflow and overflow are the same narrow exponent; loss scaling moves the window, it does not widen it',
      ]} />

      <Note tone="accent" label="Check" title="Every layer has mean gain exactly 1 and clipping preserves direction, so training is unbiased and stable. True?">
        <p>
          {showAnswer
            ? 'No on both. Mean gain 1 with spread gives σmax = 1.02¹⁰⁰ ≈ 7.2 and σmin = 0.98¹⁰⁰ ≈ 0.13 at L = 100: some directions explode while others vanish. And clipping preserves each sample\'s direction while rotating the expected update (42° → 84° in the exact example above), because it selectively shrinks rare large gradients. Stability needs the whole singular spectrum near 1, and clipping bias is the price of the guardrail.'
            : 'Use the gain slider at L = 100, then compare the two clipping angles above.'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>
    </Plate>
  );
}
