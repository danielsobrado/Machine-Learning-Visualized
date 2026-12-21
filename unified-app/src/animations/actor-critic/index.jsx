import React, { useMemo, useState } from 'react';
import { Brain, SlidersHorizontal, Users } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { ACTOR_CRITIC_DEFAULTS, ACTOR_CRITIC_LIMITS } from './actorCriticConstants.js';
import { actorCriticStep, policySensitivityExperiment, tdTarget } from './actorCriticModel.js';
import { estimatorMoments, tdMseOptimalError, trainActorCritic } from './actorCriticLabModel.js';
import CriticBiasLab from './CriticBiasLab.jsx';

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <div className="mt-1 text-xs leading-5 text-slate-600">{detail}</div>
    </div>
  );
}

const fmt = (x, d = 3) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}`;

export default function ActorCriticAnimation() {
  const [policyLogit, setPolicyLogit] = useState(ACTOR_CRITIC_DEFAULTS.policyLogit);
  const [sampledAction, setSampledAction] = useState(ACTOR_CRITIC_DEFAULTS.sampledAction);
  const [criticValue, setCriticValue] = useState(ACTOR_CRITIC_DEFAULTS.criticValue);
  const [actorStep, setActorStep] = useState(ACTOR_CRITIC_DEFAULTS.actorStep);
  const [criticStep, setCriticStep] = useState(ACTOR_CRITIC_DEFAULTS.criticStep);
  const [targetMode, setTargetMode] = useState('td');
  const [criticError, setCriticError] = useState(1);
  const [lambda, setLambda] = useState(0.8);
  const [behaviorShift, setBehaviorShift] = useState(1);
  const [beta, setBeta] = useState(0.05);
  const [entropy, setEntropy] = useState(0);
  const [reveal, setReveal] = useState(false);

  const targetValue = targetMode === 'td'
    ? tdTarget({ reward: ACTOR_CRITIC_DEFAULTS.reward, gamma: ACTOR_CRITIC_DEFAULTS.gamma, nextValue: ACTOR_CRITIC_DEFAULTS.nextValue })
    : ACTOR_CRITIC_DEFAULTS.returnValue;

  const update = useMemo(() => actorCriticStep({
    policyLogit, sampledAction, targetValue, criticValue, actorStep, criticStep,
  }), [actorStep, criticStep, criticValue, policyLogit, sampledAction, targetValue]);
  const sensitivity = policySensitivityExperiment({ advantage: 4, actorStep, sampledAction: 1 });

  const moments = useMemo(
    () => estimatorMoments({ criticError, lambda, behaviorShift }),
    [criticError, lambda, behaviorShift],
  );
  const alias = useMemo(() => estimatorMoments({ criticMode: 'alias' }), []);
  const tdOpt = useMemo(() => tdMseOptimalError(0), []);
  const training = useMemo(() => ['reinforce', 'td', 'alias'].map(
    (method) => trainActorCritic({ method, beta, entropy }),
  ), [beta, entropy]);

  const estimatorRows = [
    ['REINFORCE Σ score·G', moments.rows.reinforce],
    ['Baseline Σ score·(G − V̂(s))', moments.rows.baseline],
    ['TD(0) Σ score·δ', moments.rows.td],
    [`λ-return (λ=${lambda.toFixed(2)})`, moments.rows.lambdaReturn],
    ['Q-critic Σ score·Q̂(s,a)', moments.rows.qCritic],
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Policy gradient + value baseline</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Actor–Critic</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          The critic does not grade actions. It supplies a baseline, and whether that baseline can bias the
          actor depends on how it enters the estimator: subtracted as a state-only baseline it never biases,
          bootstrapped into a TD target it does. Both claims are measured exactly below.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          <a className="font-bold underline" href="/animation/policy-gradients">Policy gradients</a> ·{' '}
          <a className="font-bold underline" href="/animation/ppo-clipped-policy-gradient">PPO</a> ·{' '}
          <a className="font-bold underline" href="/animation/rl-foundations">RL foundations</a> ·{' '}
          <a className="font-bold underline" href="/animation/value-iteration">Value iteration</a>
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-orange-700"><SlidersHorizontal size={16} /> Shared transition</div>

          <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-policy-logit">
            Policy logit θ: {policyLogit.toFixed(1)}
            <input id="ac-policy-logit" type="range" {...ACTOR_CRITIC_LIMITS.policyLogit} value={policyLogit} onChange={(event) => setPolicyLogit(Number(event.target.value))} className="mt-2 w-full accent-orange-600" />
          </label>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {[0, 1].map((action) => (
              <button key={action} type="button" aria-pressed={sampledAction === action} onClick={() => setSampledAction(action)} className={`rounded-xl border px-3 py-2 text-sm font-black ${sampledAction === action ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>sample action {action}</button>
            ))}
          </div>

          <label className="mt-5 block text-sm font-semibold text-slate-700" htmlFor="ac-critic">
            Critic V(s): {criticValue}
            <input id="ac-critic" type="range" {...ACTOR_CRITIC_LIMITS.value} value={criticValue} onChange={(event) => setCriticValue(Number(event.target.value))} className="mt-2 w-full accent-orange-600" />
          </label>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-actor-step">Actor step {actorStep.toFixed(2)}<input id="ac-actor-step" type="range" {...ACTOR_CRITIC_LIMITS.step} value={actorStep} onChange={(event) => setActorStep(Number(event.target.value))} className="mt-2 w-full accent-orange-600" /></label>
            <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-critic-step">Critic step {criticStep.toFixed(2)}<input id="ac-critic-step" type="range" {...ACTOR_CRITIC_LIMITS.step} value={criticStep} onChange={(event) => setCriticStep(Number(event.target.value))} className="mt-2 w-full accent-orange-600" /></label>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setTargetMode('td')} className={`rounded-xl border px-3 py-2 text-sm font-black ${targetMode === 'td' ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-200 bg-white'}`}>TD(0) target</button>
            <button type="button" onClick={() => setTargetMode('return')} className={`rounded-xl border px-3 py-2 text-sm font-black ${targetMode === 'return' ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-200 bg-white'}`}>Observed return</button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Stat label="π(action=1)" value={`${(update.probability * 100).toFixed(1)}%`} detail="before the update" />
            <Stat label="Advantage" value={update.advantage.toFixed(2)} detail={`target ${targetValue.toFixed(2)} - V(s) ${criticValue.toFixed(2)}`} />
            <Stat label="∂ log π / ∂θ" value={update.scoreGradient.toFixed(3)} detail={`sampled action ${sampledAction}`} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-orange-900"><Brain size={16} /> Actor</div>
              <div className="mt-3 font-mono text-sm text-orange-950">Δθ = α · A · ∂logπ/∂θ</div>
              <div className="mt-2 text-3xl font-black text-slate-900">{fmt(update.actorDelta)}</div>
              <p className="mt-2 text-sm text-slate-700">Policy probability moves to {(update.nextProbability * 100).toFixed(1)}% for action 1.</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Users size={16} /> Critic</div>
              <div className="mt-3 font-mono text-sm text-slate-700">V ← V + β(target - V)</div>
              <div className="mt-2 text-3xl font-black text-slate-900">{update.nextCritic.toFixed(2)}</div>
              <p className="mt-2 text-sm text-slate-700">Critic delta {fmt(update.criticDelta, 2)}.</p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 p-4 text-white">
            <div className="text-xs uppercase tracking-wide text-orange-200">Target used</div>
            <div className="mt-1 text-2xl font-black">{targetMode === 'td' ? 'r + γV(s′)' : 'trajectory return'}</div>
            <p className="mt-2 text-sm text-slate-300">TD(0) bootstraps from the next-state critic estimate. A full return does not. The exact lab below prices that difference in gradient bias and variance.</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-orange-200 bg-orange-50/50 p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Exact lab · estimator bias and variance</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">A wrong baseline cannot bias the actor. A wrong bootstrap can.</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Two-state MDP, horizon 5, γ=0.9, shared θ=0, exact return J={moments.J.toFixed(3)} and exact
          gradient ∇J={moments.grad.toFixed(3)}. Every trajectory is enumerated, so bias and sd are exact.
          Critic error pattern: V̂(s=0)=V+err, V̂(s=1)=V−err; Q̂ error is action-dependent, ±err.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-critic-error">
            Critic error err: {criticError.toFixed(2)}
            <input id="ac-critic-error" type="range" min="-2" max="2" step="0.1" value={criticError} onChange={(e) => setCriticError(Number(e.target.value))} className="mt-2 w-full accent-orange-600" />
          </label>
          <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-lambda">
            λ-return λ: {lambda.toFixed(2)}
            <input id="ac-lambda" type="range" min="0" max="1" step="0.05" value={lambda} onChange={(e) => setLambda(Number(e.target.value))} className="mt-2 w-full accent-orange-600" />
          </label>
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="p-3">Estimator (one trajectory)</th><th className="p-3">Bias</th><th className="p-3">sd</th><th className="p-3">MSE</th>
            </tr></thead>
            <tbody>
              {estimatorRows.map(([label, row]) => (
                <tr key={label} className="border-b border-slate-100 last:border-0">
                  <td className="p-3 font-semibold text-slate-800">{label}</td>
                  <td className="p-3 font-mono">{fmt(row.bias)}</td>
                  <td className="p-3 font-mono">{row.sd.toFixed(3)}</td>
                  <td className="p-3 font-mono">{row.mse.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Baseline bias stays exactly 0.000 at every err: E[score·b(s)]=0 for any action-independent b.
          TD bias and Q-critic bias grow linearly in err, and λ only interpolates the TD bias away —
          at λ=1 the λ-return is the baseline estimator again. With an exact critic (err=0) TD is unbiased
          with the lowest sd, which is the whole point of bootstrapping when the critic is right.
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Lower TD error is not a better critic: E[δ²] is minimised at err={tdOpt.err.toFixed(2)}
          {' '}({tdOpt.tdMse.toFixed(3)} vs {tdOpt.tdMseAtZero.toFixed(3)} at err=0), and that critic biases
          the actor by {fmt(tdOpt.tdBias)}. δ correlates with the error pattern through the next state.
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Aliasing: a critic forced to V̂(0)=V̂(1) — the best shared fit — still biases TD by
          {' '}{fmt(alias.rows.td.bias)}, while using that same aliased critic as a baseline stays unbiased.
          Approximation error is only harmless in the baseline slot.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wide text-orange-700">Off-policy</p>
          <h3 className="mt-1 text-lg font-black text-slate-950">Behaviour data needs correction, and correction costs variance</h3>
          <label className="mt-3 block text-sm font-semibold text-slate-700" htmlFor="ac-behavior">
            Behaviour logit shift: {behaviorShift.toFixed(2)}
            <input id="ac-behavior" type="range" min="0" max="1.5" step="0.1" value={behaviorShift} onChange={(e) => setBehaviorShift(Number(e.target.value))} className="mt-2 w-full accent-orange-600" />
          </label>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Trajectories sampled from μ≠π, baseline estimator: raw bias {fmt(moments.rows.offPolicyRaw.bias)}
            {' '}(sd {moments.rows.offPolicyRaw.sd.toFixed(2)}); importance-weighted bias
            {' '}{fmt(moments.rows.offPolicyIS.bias)} but sd {moments.rows.offPolicyIS.sd.toFixed(2)}.
            The weight is a product over the horizon, so the correction explodes with trajectory length —
            why off-policy actor-critic uses per-step corrections (Retrace, V-trace) instead.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wide text-orange-700">Training lab · two timescales</p>
          <h3 className="mt-1 text-lg font-black text-slate-950">The critic must move faster than the actor</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-beta">
              Critic lr β: {beta.toFixed(3)} (actor α=0.05)
              <input id="ac-beta" type="range" min="0.005" max="0.3" step="0.005" value={beta} onChange={(e) => setBeta(Number(e.target.value))} className="mt-2 w-full accent-orange-600" />
            </label>
            <label className="block text-sm font-semibold text-slate-700" htmlFor="ac-entropy">
              Entropy bonus τ: {entropy.toFixed(2)}
              <input id="ac-entropy" type="range" min="0" max="0.3" step="0.05" value={entropy} onChange={(e) => setEntropy(Number(e.target.value))} className="mt-2 w-full accent-orange-600" />
            </label>
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="p-2">Method (150 eps, 40 seeds)</th><th className="p-2">Exact J</th><th className="p-2">θ</th>
              </tr></thead>
              <tbody>
                {training.map((row) => (
                  <tr key={row.method} className="border-b border-slate-100 last:border-0">
                    <td className="p-2 font-semibold text-slate-800">{row.method === 'reinforce' ? 'REINFORCE + baseline' : row.method === 'td' ? 'TD actor-critic' : 'Aliased critic'}</td>
                    <td className="p-2 font-mono">{row.meanJ.toFixed(3)}</td>
                    <td className="p-2 font-mono">{row.meanTheta.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Drag β below α: TD actor-critic lags because the actor chases a stale, biased gradient, while
            REINFORCE barely notices — its baseline is unbiased at any speed. The aliased critic plateaus
            at every β. Entropy τ trades exact return for a less saturated policy.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-orange-200 bg-orange-50/50 p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Failure lab: advantage is not the update</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">Same advantage, 10× different actor parameter movement</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">For action 1 and A=4, compare a policy where the action has probability 0.50 with one where it already has probability 0.95.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {sensitivity.map((row) => (
            <div key={row.policyLogit} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-sm font-black text-slate-900">π(a=1) = {(row.probability * 100).toFixed(0)}%</div>
              <div className="mt-2 font-mono text-sm">score gradient = {row.scoreGradient.toFixed(3)}</div>
              <div className="mt-1 font-mono text-sm">actor Δθ = {row.actorDelta.toFixed(3)}</div>
            </div>
          ))}
        </div>
      </section>

      <CriticBiasLab />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Check</p>
        <h3 className="mt-1 text-lg font-black text-slate-950">
          Your critic is badly wrong, but you only subtract it as a baseline from the return. Is the actor gradient biased?
        </h3>
        <button type="button" onClick={() => setReveal(!reveal)} className="mt-3 rounded-xl border border-orange-600 bg-orange-600 px-4 py-2 text-sm font-black text-white">
          {reveal ? 'Hide answer' : 'Reveal answer'}
        </button>
        {reveal && (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            No. Any action-independent baseline has E[score·b(s)]=0, so the expected gradient is exact
            whatever the critic says — measured above as bias 0.000 at err=±2. The critic error only
            changes variance. Bias enters when the critic is bootstrapped into the target (TD, λ&lt;1)
            or grades actions directly (Q-critic with action-dependent error).
          </p>
        )}
      </section>

      <AssessmentPanel lessonId="actor-critic" title="Actor-critic check" />
    </div>
  );
}
