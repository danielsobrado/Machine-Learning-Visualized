import React, { useMemo, useState } from 'react';
import { Sigma } from 'lucide-react';
import { TOKEN_CASES } from './layerNormalizationConstants.js';
import {
  epsilonAudit,
  invarianceAudit,
  normBackward,
  outlierAudit,
} from './layerNormalizationModel.js';

const UPSTREAM = [1, -0.5, 0.25, 2, -1, 0.75];
const fmt = (value, digits = 3) => Number(value).toFixed(digits);
const sci = (value) => Number(value).toExponential(1);

function Metric({ label, value, helper }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <p className="mt-1 text-xs leading-5 text-slate-600">{helper}</p>
    </div>
  );
}

export default function GradientPlate() {
  const [magnitude, setMagnitude] = useState(100);
  const [logEpsilon, setLogEpsilon] = useState(-5);
  const epsilon = 10 ** logEpsilon;
  const values = TOKEN_CASES.spiky.values;
  const layer = useMemo(() => normBackward(values, UPSTREAM, { kind: 'layernorm', epsilon }), [epsilon, values]);
  const rms = useMemo(() => normBackward(values, UPSTREAM, { kind: 'rmsnorm', epsilon }), [epsilon, values]);
  const invariance = useMemo(() => invarianceAudit(values, { epsilon }), [epsilon, values]);
  const nearConstant = useMemo(() => epsilonAudit([2, 2.001, 1.999, 2.0005, 1.9995, 2], epsilon), [epsilon]);
  const outlier = useMemo(() => outlierAudit({ dimension: 64, magnitude, epsilon }), [epsilon, magnitude]);

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header>
        <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-violet-700"><Sigma size={17} /> Gradient projection</div>
        <h2 className="mt-2 text-2xl font-black text-slate-950">Normalization deletes gradient directions.</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Exact backward pass for the spiky token and a fixed upstream gradient. LayerNorm removes both the constant
          direction and the standardized direction; RMSNorm removes only its normalized direction. Pre/post placement
          itself is covered by the transformer lesson.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          One outlier among 64 features: {magnitude}
          <input type="range" min="1" max="1000" step="1" value={magnitude} onChange={(event) => setMagnitude(Number(event.target.value))} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          ε = 10^{logEpsilon}
          <input type="range" min="-8" max="-2" step="1" value={logEpsilon} onChange={(event) => setLogEpsilon(Number(event.target.value))} />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="LayerNorm gradient sum" value={sci(layer.gradientSum)} helper="Exactly zero: adding a constant to every feature cannot change the output." />
        <Metric label="LayerNorm g · ŷ" value={sci(layer.gradientDotNormalized)} helper="Also zero up to ε: rescaling the centered vector is projected out." />
        <Metric label="RMSNorm gradient sum" value={fmt(rms.gradientSum)} helper="Not zero. RMSNorm never removed the mean, so the constant direction survives." />
        <Metric label="RMSNorm g · ŷ" value={sci(rms.gradientDotNormalized)} helper="Zero up to ε: positive rescaling is still projected out." />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Shift +5: LayerNorm Δ" value={sci(invariance.layerShiftDiff)} helper="Shift invariance is exact, ε included." />
        <Metric label="Scale ×3: LayerNorm Δ" value={sci(invariance.layerScaleDiff)} helper="Scale invariance is exact only as ε becomes negligible; fixed ε breaks it slightly." />
        <Metric label="Shift +5: RMSNorm Δ" value={fmt(invariance.rmsShiftDiff)} helper="RMSNorm is not shift-invariant. Negating the input negates both outputs." />
        <Metric label="Near-constant variance kept" value={fmt(nearConstant.normalizedVariance, 4)} helper={`σ²/(σ²+ε). Local gradient scale is ${fmt(nearConstant.localGradientScale, 1)}, so ε also caps backward amplification.`} />
      </div>

      <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm leading-6 text-violet-950">
        <strong>Outlier bound:</strong> the planted feature reaches {fmt(outlier.layerOutlier)} after LayerNorm,
        approaching √63 = {fmt(outlier.layerBound)}; every ordinary zero feature is pushed to {fmt(outlier.layerOrdinary)}.
        RMSNorm instead approaches √64 = {fmt(outlier.rmsBound)}. One huge feature does not produce a huge normalized
        value—it spends the whole unit-variance budget and compresses everything else. Check question: if γ₁ = 0,
        which gradient is forced to zero? The first feature's upstream path, because γ multiplies it before projection;
        β₁ still receives its upstream gradient unchanged.
      </div>
    </section>
  );
}
