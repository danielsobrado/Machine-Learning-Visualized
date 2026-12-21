import React, { useMemo, useState } from 'react';
import { AlertTriangle, Gauge, ShieldCheck } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import PpoRepeatedEpochLab from './PpoRepeatedEpochLab.jsx';
import { PPO_DEFAULTS, PPO_PRESETS } from './ppoConfig';
import { buildPpoCounterexamples, clippedSurrogate, evaluatePpoBatch } from './ppoModel';
import {
  compareVariants, gaeMse, klEstimators, normalizeAdvantages,
  surrogateSlope, valueClipLoss,
} from './ppoLabModel';

function Stat({ label, value, detail }) {
  return <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p><strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong><span className="text-sm text-slate-600">{detail}</span></div>;
}

const MODE_LABEL = { unclipped: 'Unclipped r·A', clipped: 'PPO clipped', kl: 'KL penalty β=1' };

export default function PpoClippedPolicyGradientAnimation() {
  const [presetId, setPresetId] = useState(PPO_DEFAULTS.presetId);
  const [epsilon, setEpsilon] = useState(PPO_DEFAULTS.epsilon);
  const [epochs, setEpochs] = useState(10);
  const [learningRate, setLearningRate] = useState(3);
  const [batchSize, setBatchSize] = useState(256);
  const [lambda, setLambda] = useState(0.95);
  const [noise, setNoise] = useState(0.5);
  const [reveal, setReveal] = useState(false);
  const preset = PPO_PRESETS.find((item) => item.id === presetId);
  const batch = useMemo(() => evaluatePpoBatch(preset.samples, epsilon), [preset, epsilon]);
  const examples = useMemo(() => buildPpoCounterexamples(epsilon), [epsilon]);
  const training = useMemo(
    () => compareVariants({ epsilon, epochs, learningRate, batchSize }),
    [epsilon, epochs, learningRate, batchSize],
  );
  const clippedFinal = training.variants.find((v) => v.mode === 'clipped').final;
  const klEst = useMemo(
    () => klEstimators(training.batch, clippedFinal.theta),
    [training, clippedFinal.theta],
  );
  const gaeRows = useMemo(
    () => [0, 0.5, 0.8, 0.95, 1].map((lam) => ({ lam, ...gaeMse({ lambda: lam, noise }) })),
    [noise],
  );
  const gaeChosen = useMemo(() => gaeMse({ lambda, noise }), [lambda, noise]);
  const vclip = valueClipLoss({ oldValue: 1, newValue: 2, target: 0, clip: epsilon });
  const norm = normalizeAdvantages(training.batch.slice(0, 64).map((s) => s.advantage));
  const ratios = [0.4, 0.7, 1, 1.3, 1.8];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Policy optimization</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">PPO: clip the surrogate, not the whole policy</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">For an action sampled under πold, PPO uses the ratio <strong>r = πnew(a|s) / πold(a|s)</strong> and maximises min(rA, clip(r, 1−ε, 1+ε)A). Clipping zeroes the gradient only where the surrogate would improve too much. <strong>It does not bound KL or the policy change</strong> — the labs below measure that with an exact toy whose true return and KL are known.</p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/policy-gradients">Policy gradients</a> ·{' '}
          <a className="font-bold underline" href="/animation/actor-critic">Actor-critic</a> ·{' '}
          <a className="font-bold underline" href="/animation/reasoning-rlvr-grpo">GRPO</a> ·{' '}
          <a className="font-bold underline" href="/animation/dapo-reasoning-rl">DAPO</a> ·{' '}
          <a className="font-bold underline" href="/animation/rl-foundations">RL foundations</a>
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Gradient regions: d(objective)/dr</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">Slope is A inside the clip range and on the wrong-way side (where moving further already hurts, so the gradient pushes back). It is exactly 0 only in the helpful-overshoot region.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
          <thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500"><th className="p-2">Advantage</th>{ratios.map((r) => <th key={r} className="p-2">r = {r}</th>)}</tr></thead>
          <tbody>{[2, -2].map((adv) => (
            <tr key={adv} className="border-b border-slate-100"><td className="p-2 font-mono">A = {adv}</td>
              {ratios.map((r) => {
                const slope = surrogateSlope(r, adv, epsilon);
                const obj = clippedSurrogate({ ratio: r, advantage: adv, epsilon }).objective;
                return <td key={r} className={`p-2 font-mono ${slope === 0 ? 'bg-orange-50 font-black text-orange-800' : ''}`}>{obj.toFixed(2)} (slope {slope})</td>;
              })}
            </tr>))}
          </tbody></table></div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-3">{PPO_PRESETS.map((item) => <button key={item.id} type="button" onClick={() => setPresetId(item.id)} className={`rounded-lg border p-3 text-left ${presetId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}><strong className="block text-sm">{item.label}</strong><span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span></button>)}</div>
        <label className="mt-5 grid gap-2 text-sm font-bold text-slate-700">Clip ε: {epsilon.toFixed(2)}<input type="range" min="0.05" max="0.4" step="0.01" value={epsilon} onChange={(event) => setEpsilon(Number(event.target.value))} /></label>
      </section>

      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Mean clipped objective" value={batch.meanObjective.toFixed(3)} detail="min(rA, clip(r)A)" />
        <Stat label="Clip fraction" value={`${(batch.clipFraction * 100).toFixed(0)}%`} detail="samples where clipping is active" />
        <Stat label="Mean exact KL" value={batch.meanKl.toFixed(3)} detail="Bernoulli KL(πold || πnew)" />
        <Stat label="Max ratio drift" value={batch.maxRatioDeviation.toFixed(2)} detail="max |r − 1| in minibatch" />
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Gauge size={16} /> Valid policy-ratio minibatch</h3>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500"><th className="p-2">Action</th><th className="p-2">π old</th><th className="p-2">π new</th><th className="p-2">Ratio</th><th className="p-2">Advantage</th><th className="p-2">Objective</th><th className="p-2">KL</th><th className="p-2">Status</th></tr></thead><tbody>{batch.rows.map((row, index) => <tr key={index} className="border-b border-slate-100"><td className="p-2 font-mono">{row.action}</td><td className="p-2 font-mono">{row.oldProbability.toFixed(3)}</td><td className="p-2 font-mono">{row.newProbability.toFixed(3)}</td><td className="p-2 font-mono">{row.ratio.toFixed(3)}</td><td className="p-2 font-mono">{row.advantage.toFixed(2)}</td><td className="p-2 font-mono">{row.objective.toFixed(3)}</td><td className="p-2 font-mono">{row.kl.toFixed(3)}</td><td className="p-2"><span className={`rounded px-2 py-1 text-xs font-black ${row.clippingActive ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-700'}`}>{row.clippingActive ? 'clipped' : 'unclipped'}</span></td></tr>)}</tbody></table></div>
      </section>

      <PpoRepeatedEpochLab epsilon={epsilon} />

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Shared-parameter training lab (exact return &amp; KL)</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">Four contexts share one parameter θ (logit = base + θ). A seeded batch is collected under πold with exact advantages, then reused for several epochs — identical batch for all three variants. Exact return starts at {training.startJ.toFixed(3)} and peaks near θ ≈ 1.5, so overshoot really loses return. Because θ is shared, samples that are not clipped keep pushing clipped samples' ratios past 1+ε.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Epochs over stale batch: {epochs}<input type="range" min="1" max="30" step="1" value={epochs} onChange={(e) => setEpochs(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Learning rate: {learningRate.toFixed(1)}<input type="range" min="0.5" max="8" step="0.5" value={learningRate} onChange={(e) => setLearningRate(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Batch size: {batchSize}<input type="range" min="32" max="1024" step="32" value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} /></label>
        </div>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm">
          <thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500"><th className="p-2">Variant</th><th className="p-2">θ</th><th className="p-2">Exact return J</th><th className="p-2">Exact KL</th><th className="p-2">Clip fraction</th><th className="p-2">Gradient-active</th><th className="p-2">Ratio range</th></tr></thead>
          <tbody>{training.variants.map((v) => (
            <tr key={v.mode} className="border-b border-slate-100">
              <td className="p-2 font-bold">{MODE_LABEL[v.mode]}</td>
              <td className="p-2 font-mono">{v.final.theta.toFixed(2)}</td>
              <td className="p-2 font-mono">{v.final.exactJ.toFixed(3)}</td>
              <td className="p-2 font-mono">{v.final.exactKl.toFixed(3)}</td>
              <td className="p-2 font-mono">{(v.final.clipFraction * 100).toFixed(0)}%</td>
              <td className="p-2 font-mono">{(v.final.activeFraction * 100).toFixed(0)}%</td>
              <td className="p-2 font-mono">[{v.final.minRatio.toFixed(2)}, {v.final.maxRatio.toFixed(2)}]</td>
            </tr>))}
          </tbody></table></div>
        <p className="mt-3 text-sm leading-6 text-slate-700">At the defaults (ε=0.2, 10 epochs, lr=3): unclipped reuse drives exact KL to ≈0.25 with ratios to 2.58; PPO keeps KL ≈0.013 yet its max ratio is 1.29 — past the 1.20 clip bound, dragged there by unclipped samples through the shared θ. Clip fraction is not a KL bound. Raising the learning rate to 8 makes even the KL-penalty variant oscillate and lose return: a penalty is a gradient, not a constraint.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Which KL did you log?</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">On the clipped run's batch: exact KL {klEst.exact.toFixed(3)}, k1 estimator (−log r) {klEst.k1.toFixed(3)}, k3 estimator ((r−1) − log r) {klEst.k3.toFixed(3)}. Both are unbiased for KL(πold‖πnew), but k1 is negative for individual samples (min {klEst.minK1.toFixed(2)} here) and noisier; k3 is ≥ 0 per sample and tracks the exact value closely. A logged “approx KL” of −0.01 is an estimator artefact, not negative divergence.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Value clipping, entropy, normalisation</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">Value clip takes the <em>max</em> of clipped/unclipped squared losses: V 1→2, target 0, ε={epsilon.toFixed(2)} gives unclipped {vclip.unclipped.toFixed(2)}, clipped {vclip.clipped.toFixed(2)}, loss {vclip.loss.toFixed(2)} — it limits how much the loss can <em>improve</em> by moving V, and evidence for it helping is mixed. Entropy bonus adds −c·H(π) to the loss, fighting premature collapse but also fighting convergence late. Advantage normalisation per minibatch (mean {norm.mean.toFixed(2)}, sd {norm.sd.toFixed(2)} on this batch) rescales the effective learning rate and couples samples; if all advantages are equal the sd is 0 and the guard must zero them.</p>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">GAE λ: bias–variance is set by reward noise</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">Seeded trajectories, critic underfit at half the true value. Estimator Âλ + V(s₀) against exact Q(s₀): λ=0 bootstraps the biased critic, λ=1 is Monte Carlo. At low reward noise λ≈0.95 wins; at high noise λ=0 wins despite bias ≈ −0.91, because variance explodes with λ.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm font-bold text-slate-700">λ: {lambda.toFixed(2)} → bias {gaeChosen.mean.toFixed(2)}, MSE {gaeChosen.mse.toFixed(2)}<input type="range" min="0" max="1" step="0.05" value={lambda} onChange={(e) => setLambda(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Reward noise σ: {noise.toFixed(1)}<input type="range" min="0.1" max="1.5" step="0.1" value={noise} onChange={(e) => setNoise(Number(e.target.value))} /></label>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
          <thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500"><th className="p-2">λ</th><th className="p-2">Bias</th><th className="p-2">Variance</th><th className="p-2">MSE</th></tr></thead>
          <tbody>{gaeRows.map((row) => (
            <tr key={row.lam} className="border-b border-slate-100"><td className="p-2 font-mono">{row.lam}</td><td className="p-2 font-mono">{row.mean.toFixed(3)}</td><td className="p-2 font-mono">{row.variance.toFixed(3)}</td><td className="p-2 font-mono">{row.mse.toFixed(3)}</td></tr>))}
          </tbody></table></div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700"><h3 className="flex items-center gap-2 font-black text-slate-950"><ShieldCheck size={16} /> Helpful-direction clipping</h3><p className="mt-2">Positive advantage + excessively high ratio clips: {examples.positiveHelpful.objective.toFixed(2)}. Negative advantage + excessively low ratio also clips: {examples.negativeHelpful.objective.toFixed(2)}.</p></div>
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-5 text-sm leading-6 text-slate-800"><h3 className="flex items-center gap-2 font-black"><AlertTriangle size={16} /> Not a hard trust region</h3><p className="mt-2">Large wrong-way moves remain unclipped, one big step jumps past the range before clipping reacts, and shared parameters drag clipped ratios beyond 1+ε. Monitor exact or k3 KL, entropy and clip fraction separately; early-stop epochs on KL if drift matters.</p></div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm leading-6 text-slate-700">
        <h3 className="font-black text-slate-950">Check: clip ε = 0.2, so KL(πold‖πnew) ≤ about 0.02 and every ratio stays within [0.8, 1.2]?</h3>
        <button type="button" onClick={() => setReveal(!reveal)} className="mt-2 rounded-lg border border-orange-500 bg-white px-3 py-1 font-bold text-orange-700">{reveal ? 'Hide answer' : 'Reveal answer'}</button>
        {reveal && <p className="mt-2">No. In the training lab above the clipped run's max ratio is 1.29 at ε=0.2, and a single large step (repeated-epoch lab, lr=5) jumps the ratio past 1.2 with KL above 0.03 before clipping ever activates. Clipping removes gradient incentive, it does not constrain the parameter move.</p>}
      </section>
      <AssessmentPanel lessonId="ppo-clipped-policy-gradient" title="PPO clipped policy gradient check" />
    </div>
  );
}
