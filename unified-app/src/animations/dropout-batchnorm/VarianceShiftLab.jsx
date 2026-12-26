import React, { useMemo, useState } from 'react';
import {
  batchEstimatorNoise,
  dropoutBatchNormOrder,
  momentumLag,
} from './dropoutBatchNormModel.js';

function Metric({ label, value, helper }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <span className="text-xs font-black uppercase text-slate-500">{label}</span>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <p className="mt-1 text-xs leading-5 text-slate-500">{helper}</p>
    </div>
  );
}

export default function VarianceShiftLab() {
  const [dropoutRate, setDropoutRate] = useState(0.5);
  const [mean, setMean] = useState(0);
  const [batchSize, setBatchSize] = useState(32);
  const order = useMemo(
    () => dropoutBatchNormOrder({ mean, variance: 1, dropoutRate }),
    [mean, dropoutRate],
  );
  const noise = useMemo(() => batchEstimatorNoise(batchSize), [batchSize]);
  const lag = momentumLag(0.1);

  return (
    <section className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50/50 p-5 shadow-sm">
      <div>
        <h2 className="text-xl font-black text-slate-950">Order matters: running state remembers dropout</h2>
        <p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">
          Inverted dropout preserves the mean, not the variance: Var grows by
          {' '}<span className="font-mono">p/(1−p)·E[x²]</span>. Put dropout before BatchNorm and the
          running variance is accumulated on that inflated distribution; at eval dropout is off,
          so outputs shrink. A nonzero activation mean makes it far worse, because E[x²] includes μ².
          Dropout after BatchNorm keeps the running state clean and inflates only the train output.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          <span className="flex justify-between"><span>Dropout rate p</span><span className="font-mono">{dropoutRate.toFixed(2)}</span></span>
          <input type="range" min="0" max="0.8" step="0.05" value={dropoutRate} onChange={(e) => setDropoutRate(Number(e.target.value))} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          <span className="flex justify-between"><span>Activation mean μ (σ=1)</span><span className="font-mono">{mean.toFixed(1)}</span></span>
          <input type="range" min="0" max="3" step="0.5" value={mean} onChange={(e) => setMean(Number(e.target.value))} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          <span className="flex justify-between"><span>Batch size m</span><span className="font-mono">{batchSize}</span></span>
          <input type="range" min="2" max="256" step="1" value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} />
        </label>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Metric label="Dropout → BN: eval variance" value={order.before.evalOutputVariance.toFixed(3)} helper="Target 1. Running variance remembered the dropped, inflated activations." />
        <Metric label="BN → dropout: eval variance" value={order.after.evalOutputVariance.toFixed(3)} helper={`Train output variance is ${order.after.trainOutputVariance.toFixed(2)}; eval is exact.`} />
        <Metric label="Batch variance noise" value={`±${(noise.varianceRelativeSd * 100).toFixed(0)}%`} helper={`Relative sd of the variance estimate at m=${batchSize}; batch mean noise ${noise.meanSdInSigma.toFixed(2)}σ.`} />
        <Metric label="Biased running variance" value={`×${noise.evalScaleIfBiasedRunning.toFixed(3)}`} helper="Eval scale error if running state stored the biased variance. Frameworks store the unbiased m/(m−1) correction." />
      </div>
      <p className="rounded-lg border border-rose-200 bg-white p-3 text-xs leading-5 text-rose-950">
        Momentum naming inverts between frameworks: PyTorch momentum 0.1 is the weight on the new
        batch (half-life {lag.halfLifeSteps.toFixed(1)} steps, lagging a drifting mean by {lag.lagSteps} steps
        of drift); Keras momentum 0.99 is the weight on the old state, an effective new-batch weight
        of 0.01 (half-life {momentumLag(0.01).halfLifeSteps.toFixed(0)} steps). Normalized train outputs
        also sum to zero, so pairs correlate at {noise.normalizedPairCorrelation.toFixed(3)} at this batch size —
        batch coupling is measurable, not just conceptual.
      </p>
      <p className="text-sm leading-6 text-slate-700">
        <strong>Check:</strong> dropout p=0.5 before BatchNorm, activations with μ=0, σ=1. Eval output
        variance is about <strong>0.5</strong>, not 1 — inverted dropout preserved the mean, and the
        running variance remembered the doubled train variance.
      </p>
    </section>
  );
}
