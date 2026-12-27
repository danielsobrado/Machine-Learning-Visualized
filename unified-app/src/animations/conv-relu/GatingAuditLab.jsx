import React, { useState } from 'react';
import { deadChannelRisk, foldBatchNorm, gatingStats, pairedWithBias } from './convReluModel.js';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;

export default function GatingAuditLab() {
  const [bias, setBias] = useState(-1);
  const stats = gatingStats({ bias, sigma: 1 });
  const dead = deadChannelRisk({ bias: -2, patches: 100 });
  const folded = foldBatchNorm({ weight: 2, bias: 0.5, mean: 1, variance: 4, gamma: 3, beta: -1 });
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:p-5">
      <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">Gating audit</div>
      <h2 className="mt-1 text-xl font-bold text-slate-950">The bias is a threshold, and sparsity is priced in gradient</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Exact numbers for a Gaussian pre-activation z with spread σ = 1, gated by ReLU(z + b). At b = 0 exactly half the
        cells are active and exactly half the signal energy survives — the other half was the opposite polarity. The
        gradient flows only through active cells, so the active share is also the share of positions that can teach
        this filter anything.
      </p>
      <label className="mt-4 block max-w-xl text-sm font-bold text-slate-700">
        Bias b (in units of σ): {bias.toFixed(1)}
        <input className="mt-1 w-full accent-emerald-700" type="range" min="-3" max="1" step="0.5" value={bias} onChange={(e) => setBias(Number(e.target.value))} />
      </label>
      <p className="text-sm leading-6 text-slate-700">
        Active cells {pct(stats.activeShare)}, sparsity {pct(stats.sparsity)}, mean activation {stats.meanActivation.toFixed(3)},
        energy kept {pct(stats.energyKeptShare, 2)}. At b = −2σ only 2.3% of cells fire and 0.12% of the energy survives;
        over 100 patches such a channel has a {pct(dead.probNoneActive, 0)} chance of never firing at all — and a channel
        that never fires receives exactly zero gradient, so it cannot learn its way back. That is the dead-filter trap,
        and it is a statement about the whole dataset, not one image.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Paired filters cost double, and bias breaks the pair.</strong> ReLU(z) + ReLU(−z) = |z| recovers both
          polarities, at twice the channels and twice the next layer's input weights. But with a shared bias the identity
          dies: at b = −1 a response of z = 0.5 gives {pairedWithBias(0.5, -1)} from the pair — a dead zone |z| ≤ 1 where
          both channels are silent — and z = 2 gives {pairedWithBias(2, -1)}, not 2. At b = +1 flat areas (z = 0) fire at{' '}
          {pairedWithBias(0, 1)}. Pairing works cleanly only at zero bias.
        </div>
        <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Batch norm folds into the conv exactly.</strong> Conv weight 2, bias 0.5, then BN with mean 1, variance 4,
          γ = 3, β = −1 is one affine map: scale {folded.scale.toFixed(1)}, folded weight {folded.weight.toFixed(1)},
          folded bias {folded.bias.toFixed(2)}. Same outputs to machine precision, one kernel at inference. It also makes
          the conv bias redundant during training: shifting it shifts the BN mean by the same amount and the folded
          result is unchanged, which is why conv layers before BN are usually built without bias. BN's β is the bias
          that actually sets the ReLU threshold.
        </div>
      </div>
      <p className="mt-4 text-sm font-bold text-slate-800">
        Check: a channel is 98% sparse on your training set. Healthy selectivity or a dead filter? Neither follows from
        sparsity alone — at b = −2σ that sparsity is expected, but the channel still fires on 2.3% of patches and learns.
        Dead means active share zero over the whole dataset, where the gradient is exactly zero too.
      </p>
    </section>
  );
}
