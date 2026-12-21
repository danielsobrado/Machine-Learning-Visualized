import React, { useMemo, useState } from 'react';
import { Activity, CheckCircle2, Sigma, TrendingUp } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { POLICY_GRADIENT_ACTIONS, POLICY_GRADIENT_DEFAULTS } from './policyGradientConfig';
import {
  buildPolicyGradientStep,
  exactPolicyGradient,
  gaussianScore,
  monteCarloGradientEstimates,
  optimalBaseline,
  reinforceGradientVariance,
  returnToGoComparison,
  trainSoftmaxPolicy,
} from './policyGradientModel';

const LOGITS = POLICY_GRADIENT_DEFAULTS.logits;
const MEANS = POLICY_GRADIENT_ACTIONS.map((action) => action.expectedReturn);

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function LineChart({ series, xLabel, yLabel }) {
  const width = 560;
  const height = 210;
  const pad = { left: 52, right: 14, top: 14, bottom: 34 };
  const allPoints = series.flatMap((item) => item.points);
  const xMax = Math.max(...allPoints.map((point) => point.x));
  const yMin = Math.min(...allPoints.map((point) => point.y));
  const yMax = Math.max(...allPoints.map((point) => point.y));
  const ySpan = (yMax - yMin) || 1;
  const scaleX = (x) => pad.left + (x / (xMax || 1)) * (width - pad.left - pad.right);
  const scaleY = (y) => height - pad.bottom - ((y - yMin) / ySpan) * (height - pad.top - pad.bottom);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[480px] w-full" role="img" aria-label={`${yLabel} by ${xLabel}`}>
        {[0, 0.5, 1].map((fraction) => {
          const y = yMin + fraction * ySpan;
          return (
            <g key={fraction}>
              <line x1={pad.left} x2={width - pad.right} y1={scaleY(y)} y2={scaleY(y)} stroke="#e2e8f0" />
              <text x={pad.left - 6} y={scaleY(y) + 4} textAnchor="end" fontSize="11" fill="#64748b">{y.toFixed(2)}</text>
            </g>
          );
        })}
        {series.map((item) => (
          <polyline
            key={item.label}
            fill="none"
            stroke={item.color}
            strokeWidth="2.5"
            points={item.points.map((point) => `${scaleX(point.x)},${scaleY(point.y)}`).join(' ')}
          />
        ))}
        <text x={pad.left} y={height - 8} fontSize="11" fill="#64748b">{xLabel}</text>
        <text x={width - pad.right} y={height - 8} textAnchor="end" fontSize="11" fill="#64748b">{yLabel}</text>
      </svg>
      <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-700">
        {series.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-2">
            <span className="inline-block h-1 w-6 rounded" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

const CHECK_OPTIONS = [
  {
    id: 'changes',
    label: 'It changes the expected gradient: subtracting b biases the update toward actions that beat b',
    feedback: 'No. E[b ∇log π(a|s)] = b ∇ Σa π(a|s) = b ∇1 = 0 when b does not depend on the sampled action. The expectation is identical; only the variance moves. The Monte Carlo lab above measures both means landing on the exact gradient.',
  },
  {
    id: 'variance',
    label: 'It leaves the expected gradient unchanged and only reduces variance',
    feedback: 'Correct, provided b is action-independent (a state value V(s) qualifies; a function of the sampled action does not). That is the whole licence for baselines and critics.',
  },
  {
    id: 'zero',
    label: 'It makes the gradient zero whenever the return equals the baseline on average',
    feedback: 'No. Individual samples still produce non-zero gradients; they average to the exact gradient, which is zero only at an optimum of J.',
  },
];

export default function PolicyGradientsAnimation() {
  const [sampledAction, setSampledAction] = useState(POLICY_GRADIENT_DEFAULTS.sampledAction);
  const [sampledReturn, setSampledReturn] = useState(POLICY_GRADIENT_DEFAULTS.sampledReturn);
  const [baseline, setBaseline] = useState(POLICY_GRADIENT_DEFAULTS.baseline);
  const [learningRate, setLearningRate] = useState(POLICY_GRADIENT_DEFAULTS.learningRate);
  const [offset, setOffset] = useState(100);
  const [batchSize, setBatchSize] = useState(16);
  const [noiseStd, setNoiseStd] = useState(1);
  const [gamma, setGamma] = useState(1);
  const [trainOffset, setTrainOffset] = useState(20);
  const [trainBatch, setTrainBatch] = useState(4);
  const [trainLr, setTrainLr] = useState(0.02);
  const [entropyBeta, setEntropyBeta] = useState(0);
  const [checkChoice, setCheckChoice] = useState(null);

  const step = useMemo(
    () => buildPolicyGradientStep({ logits: LOGITS, actionReturns: MEANS, sampledAction, sampledReturn, baseline, learningRate }),
    [sampledAction, sampledReturn, baseline, learningRate],
  );
  const exact = useMemo(() => exactPolicyGradient(LOGITS, MEANS), []);
  const meanBaselineVariance = reinforceGradientVariance(LOGITS, MEANS, exact.objective);
  const optimal = optimalBaseline(LOGITS, MEANS);
  const optimalVariance = reinforceGradientVariance(LOGITS, MEANS, optimal);

  const mc = useMemo(
    () => monteCarloGradientEstimates({ logits: LOGITS, actionMeans: MEANS, offset, noiseStd, batchSize, replicates: 600, seed: 7 }),
    [offset, noiseStd, batchSize],
  );
  const rtg = useMemo(
    () => returnToGoComparison({ logits: LOGITS, actionMeans: MEANS, noiseStd, gamma }),
    [noiseStd, gamma],
  );
  const training = useMemo(() => {
    const runs = [false, true].map((useBaseline) => {
      const histories = Array.from({ length: 20 }, (_, seed) => trainSoftmaxPolicy({
        initialLogits: LOGITS, actionMeans: MEANS, offset: trainOffset, noiseStd: 1,
        batchSize: trainBatch, learningRate: trainLr, iterations: 80,
        useBaseline, entropyBeta: useBaseline ? entropyBeta : 0, seed: seed + 1,
      }));
      const points = histories[0].map((row, index) => ({
        x: row.iteration,
        y: histories.reduce((sum, history) => sum + history[index].objective, 0) / histories.length,
      }));
      return { useBaseline, points, final: points.at(-1).y };
    });
    return runs;
  }, [trainOffset, trainBatch, trainLr, entropyBeta]);
  const gaussian = gaussianScore(0.3, 0.7, 1.1);
  const saturated = exactPolicyGradient([-3, -3, 4], MEANS);

  const estimatorRows = [
    ['No baseline (b = 0)', mc.estimators.none],
    ['Mean baseline (b = E[G])', mc.estimators.mean],
    ['Variance-optimal baseline', mc.estimators.optimal],
  ];
  const rtgRows = [
    ['Full return for both steps', rtg.variants.full],
    ['Return-to-go', rtg.variants.returnToGo],
    ['Return-to-go + baseline', rtg.variants.returnToGoBaseline],
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">REINFORCE lab</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Policy Gradients: increase log-probability in proportion to advantage</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          The log-derivative trick turns an expectation over trajectories into a sample average:
          <span className="font-mono"> ∇J = E[G ∇log π(a|s)]</span>. For a categorical softmax policy the sampled score is
          <strong> onehot(a) − π</strong>, so every logit participates. Toy bandit below: Left pays 1, Right pays 5, Jump pays −2
          in expectation, plus noise. The exact gradient is known, so every estimator can be measured against ground truth.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-3">
          {POLICY_GRADIENT_ACTIONS.map((action, index) => (
            <button key={action.id} type="button" onClick={() => setSampledAction(index)} className={`rounded-lg border p-3 text-left ${sampledAction === index ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              <strong className="block text-sm">{action.label}</strong>
              <span className="text-xs text-slate-600">environment E[G|a] = {action.expectedReturn}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Sampled return G: {sampledReturn}<input type="range" min="-6" max="10" step="0.5" value={sampledReturn} onChange={(event) => setSampledReturn(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Baseline b: {baseline.toFixed(2)}<input type="range" min="-4" max="8" step="0.25" value={baseline} onChange={(event) => setBaseline(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Learning rate: {learningRate.toFixed(2)}<input type="range" min="0" max="0.8" step="0.02" value={learningRate} onChange={(event) => setLearningRate(Number(event.target.value))} /></label>
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Advantage" value={step.advantage.toFixed(2)} detail="G − b for this sample" />
        <Stat label="Expected return J" value={step.objective.toFixed(3)} detail="under current policy" />
        <Stat label="Gradient sum" value={step.gradientSum.toExponential(1)} detail="softmax shift-invariance ⇒ 0" />
        <Stat label="Gradient variance" value={step.selectedBaselineVariance.toFixed(3)} detail={`without baseline ${step.zeroBaselineVariance.toFixed(3)}`} />
      </div>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><TrendingUp size={16} /> One sampled REINFORCE step</h3>
          <div className="mt-4 space-y-3">
            {POLICY_GRADIENT_ACTIONS.map((action, index) => (
              <div key={action.id} className={`rounded-lg border p-4 ${sampledAction === index ? 'border-orange-300 bg-orange-50' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex flex-wrap justify-between gap-3"><strong>{action.label}</strong><span className="font-mono text-sm">∂J/∂z ≈ {step.gradient[index].toFixed(4)}</span></div>
                <div className="mt-3 grid gap-2">
                  <div className="h-2 rounded bg-white"><div className="h-2 rounded bg-slate-400" style={{ width: `${step.before[index] * 100}%` }} /></div>
                  <div className="h-2 rounded bg-white"><div className="h-2 rounded bg-orange-500" style={{ width: `${step.after[index] * 100}%` }} /></div>
                </div>
                <p className="mt-2 text-xs text-slate-600">π before {(step.before[index] * 100).toFixed(1)}% → after {(step.after[index] * 100).toFixed(1)}% · exact expected gradient {step.exactGradient[index].toFixed(4)}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-5 text-sm leading-6 text-rose-950">
            <strong className="block text-xs uppercase tracking-wide text-rose-700">Fixed update bug</strong>
            Old toy rule: only add αA to the sampled logit. Correct softmax REINFORCE: <span className="font-mono">A(onehot(a) − π)</span>, so non-sampled logits receive gradient components too.
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm leading-6 text-emerald-950">
            <Sigma className="mr-2 inline" size={16} /> A baseline does <strong>not</strong> change the expected policy gradient when it does not depend on the sampled action. It changes variance.
            b = J = {exact.objective.toFixed(2)} gives variance {meanBaselineVariance.toFixed(3)}; the variance-optimal baseline is
            b* = E[G‖s‖²]/E‖s‖² = {optimal.toFixed(2)}, variance {optimalVariance.toFixed(3)}. J is a good baseline, not the optimal one.
          </div>
          <div className="rounded-lg border border-orange-200 bg-orange-50 p-5 text-sm leading-6 text-orange-950">
            <Activity className="mr-2 inline" size={16} /> A single Monte Carlo gradient can point away from the exact expected gradient because returns are noisy. REINFORCE is unbiased in expectation, not noiseless per trajectory.
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Monte Carlo estimator lab: reward offset, batch size, variance</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Add a constant offset to every reward. The exact gradient does not move — a constant added to all returns is
          invisible to the objective — but the no-baseline estimator's variance grows with offset². Seeded simulation
          (600 batches, identical draws for all three estimators) beside the exact trace variance of the batch mean.
          Reward scale behaves the same way in reverse: scaling rewards by c scales the gradient by c, which is a
          learning-rate change, not a different optimum.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Reward offset: +{offset}<input type="range" min="0" max="100" step="5" value={offset} onChange={(event) => setOffset(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Batch size: {batchSize}<input type="range" min="1" max="256" step="1" value={batchSize} onChange={(event) => setBatchSize(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Reward noise σ: {noiseStd.toFixed(1)}<input type="range" min="0" max="4" step="0.5" value={noiseStd} onChange={(event) => setNoiseStd(Number(event.target.value))} /></label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Estimator</th><th className="py-2 pr-3">Baseline</th><th className="py-2 pr-3">Mean gradient (simulated)</th><th className="py-2 pr-3">Exact variance</th><th className="py-2">Empirical MSE</th></tr></thead>
            <tbody>
              {estimatorRows.map(([label, estimator]) => (
                <tr key={label} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-bold">{label}</td>
                  <td className="py-2 pr-3 font-mono">{estimator.baseline.toFixed(2)}</td>
                  <td className="py-2 pr-3 font-mono">[{estimator.meanGradient.map((value) => value.toFixed(2)).join(', ')}]</td>
                  <td className="py-2 pr-3 font-mono">{estimator.exactVariance.toFixed(3)}</td>
                  <td className="py-2 font-mono">{estimator.empiricalMse.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Exact gradient: <span className="font-mono">[{mc.exactGradient.map((value) => value.toFixed(3)).join(', ')}]</span>, the same at every offset.
          Batch variance falls as 1/batch size; the offset penalty does not fall at all without a baseline.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Credit assignment: full return vs return-to-go</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Two steps under the same policy. Crediting the second action with the first reward adds pure noise: it cannot
          have caused it. Return-to-go drops past rewards (causality); a baseline drops the predictable part too.
          All three estimators have exactly the same mean — the exact gradient — computed by enumeration, not simulation.
        </p>
        <label className="mt-4 grid max-w-sm gap-2 text-sm font-bold text-slate-700">Discount γ: {gamma.toFixed(2)}<input type="range" min="0" max="1" step="0.05" value={gamma} onChange={(event) => setGamma(Number(event.target.value))} /></label>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Estimator</th><th className="py-2 pr-3">Exact mean</th><th className="py-2">Exact variance (trace)</th></tr></thead>
            <tbody>
              {rtgRows.map(([label, variant]) => (
                <tr key={label} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-bold">{label}</td>
                  <td className="py-2 pr-3 font-mono">[{variant.mean.map((value) => value.toFixed(2)).join(', ')}]</td>
                  <td className="py-2 font-mono">{variant.variance.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Training lab: seeded softmax policy, with and without baseline</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Mean exact objective over 20 seeds, identical random draws for both strategies (common random numbers).
          With a baseline the curve is exactly invariant to the reward offset; without one, a large offset turns each
          update into winner-take-all on whichever action was sampled, and mean performance drops even though any single
          seed can get lucky. On-policy means every batch is collected under the current policy and then thrown away.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Reward offset: +{trainOffset}<input type="range" min="0" max="100" step="5" value={trainOffset} onChange={(event) => setTrainOffset(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Batch size: {trainBatch}<input type="range" min="1" max="64" step="1" value={trainBatch} onChange={(event) => setTrainBatch(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Learning rate: {trainLr.toFixed(3)}<input type="range" min="0.002" max="0.1" step="0.002" value={trainLr} onChange={(event) => setTrainLr(Number(event.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Entropy bonus β (baseline run): {entropyBeta.toFixed(2)}<input type="range" min="0" max="1" step="0.05" value={entropyBeta} onChange={(event) => setEntropyBeta(Number(event.target.value))} /></label>
        </div>
        <div className="mt-4">
          <LineChart
            xLabel="iteration"
            yLabel="exact J (mean of 20 seeds)"
            series={[
              { label: `No baseline → J ${training[0].final.toFixed(2)}`, color: '#94a3b8', points: training[0].points },
              { label: `Mean baseline → J ${training[1].final.toFixed(2)}`, color: '#ea580c', points: training[1].points },
            ]}
          />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Entropy bonus trades objective for exploration: it keeps π spread out, which matters most when the policy is
          saturating on the wrong action. A policy already 99.8% on Jump has exact gradient norm{' '}
          {Math.hypot(...saturated.gradient).toFixed(3)} — the good action is almost never sampled, so there is almost
          no signal to escape with. Deterministic policies are the edge case where REINFORCE starves.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
          <strong className="block text-xs uppercase tracking-wide text-orange-700">Advantage and critics</strong>
          A(s,a) = Q(s,a) − V(s) is the baseline idea with a learned, state-dependent b. Actor-critic, PPO and GRPO
          differ in how they estimate that advantage and how far they let the policy move per batch.
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
          <strong className="block text-xs uppercase tracking-wide text-orange-700">Continuous actions</strong>
          Gaussian policy π(a) = N(μ, σ²): ∂log π/∂μ = (a−μ)/σ² = {gaussian.dLogProbDMu.toFixed(2)} and
          ∂log π/∂σ = (a−μ)²/σ³ − 1/σ = {gaussian.dLogProbDSigma.toFixed(2)} at μ=0.3, σ=0.7, a=1.1.
          Entropy ½log(2πeσ²) = {gaussian.entropy.toFixed(2)} nats. Same estimator, different score function.
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
          <strong className="block text-xs uppercase tracking-wide text-orange-700">Next steps</strong>
          <a className="font-bold text-orange-700 underline" href="../actor-critic/">Actor-Critic</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../ppo-clipped-policy-gradient/">PPO</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../reasoning-rlvr-grpo/">RLVR &amp; GRPO</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../rl-foundations/">RL Foundations</a>,{' '}
          <a className="font-bold text-orange-700 underline" href="../reward-shaping/">Reward Shaping</a>.
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check: what does a baseline do to the expected gradient?</h3>
        <div className="mt-4 grid gap-2">
          {CHECK_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setCheckChoice(option.id)}
              className={`rounded-lg border p-3 text-left text-sm ${checkChoice === option.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        {checkChoice && (
          <p className="mt-4 flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
            <CheckCircle2 className="mt-0.5 shrink-0" size={16} />
            {CHECK_OPTIONS.find((option) => option.id === checkChoice).feedback}
          </p>
        )}
      </section>

      <AssessmentPanel lessonId="policy-gradients" title="Policy gradients check" />
    </div>
  );
}
