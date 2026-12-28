import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildResidualAudit } from './residualAuditModel.js';

export default function ResidualAuditLab() {
  const [width, setWidth] = useState(1024);
  const [ratio, setRatio] = useState(8);
  const [amplitude, setAmplitude] = useState(50);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildResidualAudit({ width, ratio, amplitude }),
    [width, ratio, amplitude],
  );
  const { superposition: sup, attribution: dla, outlier, ablation, growth } = audit;

  return (
    <Plate
      label="Residual audit"
      title="A sum with interference: capacity, attribution and the final norm"
      note="Exact numbers, no simulation: random-direction second moments for superposition, a fixed attribution example, norm invariance identities and a deterministic outlier vector. Neighbours: transformer, layer-normalization, initialization, gradient-problems."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Stream width d" value={width} min={256} max={4096} step={256} format={(v) => v.toFixed(0)} help="Dimensions in the residual stream." onChange={setWidth} />
        <Slider label="Features per dimension" value={ratio} min={1} max={16} step={1} format={(v) => `${v.toFixed(0)}×`} help="Superposition ratio m/d, at 1% of features active." onChange={setRatio} />
        <Slider label="Outlier dimension size" value={amplitude} min={0} max={100} step={5} format={(v) => v.toFixed(0)} help="One dimension at this size, the rest at ±1." onChange={setAmplitude} />
      </div>

      <Readouts columns={4} items={[
        { label: `Superposition, ${sup.features.toLocaleString()} features`, value: `interference sd ${sup.interferenceSd.toFixed(3)} · SNR ${sup.snr.toFixed(1)}`, detail: `Reading one feature by its direction picks up every other active feature through their cosines. At 1% sparsity about ${sup.active.toFixed(0)} features are active and interference is sqrt(ratio × sparsity) — widening d at fixed ratio does not help. If all features were active the sd would be ${sup.denseSd.toFixed(2)}, larger than the signal: superposition only works because features are sparse` },
        { label: 'Direct logit attribution', value: `frozen-norm sum ${dla.frozenSum.toFixed(2)} = logit ${dla.logit.toFixed(2)}`, detail: `Components [2,0,0,0] + [0,1,0,0] + [0,0,3,0] through RMSNorm and unembedding [1,2,1,½]. Contributions add up only with the norm denominator frozen at its final value. Normalizing each component on its own sums to ${dla.naiveSum.toFixed(2)} — the final norm is the nonlinearity that breaks naive additivity, and LayerNorm adds a centering term on top` },
        { label: 'Final norm erases scale', value: 'LN(10x) = LN(x), LN(x + 10) = LN(x)', detail: 'LayerNorm is invariant to positive scaling and to adding a constant to every dimension; RMSNorm only to scaling (epsilon makes both approximate, vanishingly so at real stream sizes). So stream magnitude carries no information past the final norm — a write matters relative to the grown stream, not absolutely' },
        { label: `Outlier dimension, size ${amplitude}`, value: `${(outlier.varianceShare * 100).toFixed(0)}% of variance · ordinary dims ×${outlier.typicalAfterNorm.toFixed(2)}`, detail: `One dimension at ${amplitude} among ±1s holds ${(outlier.varianceShare * 100).toFixed(0)}% of the stream variance, so LayerNorm's denominator is set by it and every ordinary dimension is compressed to ${outlier.typicalAfterNorm.toFixed(2)} of its size while the outlier reads ${outlier.outlierAfterNorm.toFixed(1)}. This is why a few massive-activation dimensions dominate quantization and norm statistics` },
      ]} />

      <Readouts columns={4} items={[
        { label: 'Ablation has collateral', value: `cos 0.3 neighbour keeps ${(ablation.retainedReadout * 100).toFixed(0)}%`, detail: 'Projecting out one direction also removes the part of every overlapping feature along it: a feature at cosine 0.3 keeps 1 − 0.09 of its readout. Steering has the mirror cost — adding α along one direction moves every overlapping readout by α·cos' },
        { label: 'Zero vs mean ablation', value: `norm 10 → ${ablation.zeroAblatedNorm} vs ${ablation.meanAblatedNorm.toFixed(2)}`, detail: 'Zeroing a component of size 6 in a stream of norm 10 leaves norm 8, off the distribution later layers expect; replacing it with its mean (4) leaves 8.94. Part of any zero-ablation effect is the norm shock, not the missing information' },
        { label: `Pre vs post-norm, ${growth.depth} blocks`, value: `relative share ${growth.preNormRelativeShare.toFixed(2)} vs coefficient ${growth.postNormCoefficient.toFixed(2)}`, detail: 'Linear toy, branch variance 0.1. Pre-norm keeps the embedding coefficient at exactly 1 while stream std grows to 2.41, so its relative share falls to 0.42. Post-norm rescales every block, so the original coefficient itself decays to 0.10. Pre-norm dilutes; post-norm erases' },
        { label: 'Steering a grown stream', value: `unit vector = ${growth.steeringRelative.toFixed(2)} of stream std`, detail: 'The same steering vector added at layer 48, where the stream has grown to std 2.41, has under half the relative effect it would have at the embedding — and after the final norm only the relative size survives. Steering strength must scale with stream norm, per layer' },
      ]} />

      <Formula lines={[
        'superposition interference variance = (m − 1) · sparsity / d ≈ ratio × sparsity: capacity is bought with sparsity, not width alone',
        'direct logit attribution sums exactly only with the final norm frozen; per-component normalization overcounts (8.00 vs the true 3.74 above)',
        'LN(c·x) = LN(x) and LN(x + c·1) = LN(x) for c > 0; RMSNorm keeps only the first — magnitude past the final norm is not information',
        'one outlier dimension sets the norm denominator for all the others: ordinary dimensions shrink by 1/sd',
      ]} />

      <Note tone="accent" label="Check" title="Each layer's contribution to a logit can be computed by normalizing that layer's output and dotting with the unembedding, then summing. True?">
        <p>
          {showAnswer
            ? 'No. The stream is a sum, but the final norm is not linear: normalizing each component separately sums to 8.00 in the exact example above, against a true logit of 3.74. Attribution adds up only when the norm denominator (and, for LayerNorm, the centering) is frozen at its final-stream value — that frozen-norm convention is what direct logit attribution actually computes, and it is an approximation whenever removing a component would change the norm itself.'
            : 'Compare the frozen-norm sum with the naive sum in the attribution readout above.'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>
    </Plate>
  );
}
