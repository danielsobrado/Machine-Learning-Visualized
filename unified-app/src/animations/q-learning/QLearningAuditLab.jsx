import React, { useMemo } from 'react';
import {
  constantAlphaNoiseFloor,
  deadlyTriadGrowth,
  discountHorizon,
  doubleEstimatorUnderestimate,
  expectedMaxBias,
  learnedTableError,
  terminalBootstrapPhantom,
} from './qLearningAuditModel.js';

const fmt = (value, digits = 2) => Number(value.toFixed(digits)).toString();

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-cyan-700">{title}</strong>
      {children}
    </div>
  );
}

export default function QLearningAuditLab() {
  const data = useMemo(() => ({
    greedy: learnedTableError({ epsilon: 0 }),
    balanced: learnedTableError({ epsilon: 0.1 }),
    exploring: learnedTableError({ epsilon: 0.5 }),
    bias2: expectedMaxBias(2),
    bias10: expectedMaxBias(10),
    bias100: expectedMaxBias(100),
    double: doubleEstimatorUnderestimate({ gap: 1, sigma: 1 }),
    alpha: constantAlphaNoiseFloor(0.5),
    horizon90: discountHorizon(0.9, 50),
    horizon99: discountHorizon(0.99, 50),
    phantom: terminalBootstrapPhantom({ reward: 1, gamma: 0.99 }),
    triad: deadlyTriadGrowth({ alpha: 0.1, gamma: 0.9, steps: 100 }),
  }), []);

  return (
    <section className="mx-auto max-w-5xl rounded-2xl border border-cyan-200 bg-cyan-50/50 p-5">
      <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Off-policy, optimistic max: coverage, bias and divergence, priced</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Every number below is computed against the exact Q* of the cliff MDP above
        (value iteration, γ=0.9, cliff and goal cells excluded because they are never
        occupied as states) or from its stated formula. The seeded training runs share
        the lesson defaults: α=0.5, 160 episodes, seed 17.
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Exploration buys the table, not the policy">
          At ε=0 the learned greedy policy already returns {data.greedy.greedyReturn} in
          {' '}{data.greedy.greedySteps} steps — optimal — while the table itself is far from Q*
          (RMSE {fmt(data.greedy.rmse, 1)}, worst entry off by {fmt(data.greedy.maxError, 0)}):
          untried actions keep their optimistic 0. ε=0.1 cuts RMSE to {fmt(data.balanced.rmse)}
          {' '}at a recent return of {fmt(data.balanced.recentAverageReturn, 1)}; ε=0.5 reaches RMSE
          {' '}{fmt(data.exploring.rmse, 3)} while falling off the cliff {data.exploring.cliffFalls} times
          (recent return {fmt(data.exploring.recentAverageReturn, 0)}). Coverage is what ε buys;
          the online return is what it costs.
        </Card>
        <Card title="The max bias grows with the action count">
          With every true value 0 and independent estimation noise σ, E[max Q] is
          {' '}{fmt(data.bias2)}σ for 2 actions, {fmt(data.bias10)}σ for 10 and {fmt(data.bias100)}σ
          for 100 — exact normal order statistics, no simulation. More actions means more
          chances for a lucky error to win the max, so wide action spaces are where
          overestimation bites.
        </Card>
        <Card title="Double Q trades one bias for another">
          Decoupling selection from evaluation removes the positive bias, but when the best
          action truly beats the runner-up by 1σ, the selector still picks the worse action
          {' '}{fmt(data.double.selectWorseProbability * 100, 0)}% of the time and the evaluated
          value averages {fmt(data.double.expectedValue)} instead of the true max 0. Double
          estimation is less biased, not unbiased — it can underestimate.
        </Card>
        <Card title="Constant α never converges, it tracks">
          A constant step size makes the estimate an exponential average with effective memory
          {' '}{fmt(data.alpha.effectiveMemory, 0)} updates at α=0.5 and a stationary noise floor of
          {' '}{fmt(data.alpha.sdFactor)}σ on a σ-noise target. Exact convergence needs decaying
          steps (Σα = ∞, Σα² &lt; ∞, e.g. α=1/n) plus every state-action pair visited infinitely
          often — the fixed α and ε in the training lab are a tracking regime, chosen so the
          policy keeps adapting.
        </Card>
        <Card title="γ is a horizon, not a knob">
          Effective horizon 1/(1−γ) is {fmt(data.horizon90.effectiveHorizon, 0)} steps at γ=0.9 and
          {' '}{fmt(data.horizon99.effectiveHorizon, 0)} at γ=0.99. A reward 50 steps away keeps weight
          {' '}{fmt(data.horizon90.delayedWeight, 3)} at γ=0.9 but {fmt(data.horizon99.delayedWeight)}
          {' '}at γ=0.99. Pick γ from how far ahead consequences matter, then check the task's
          delays fit inside it.
        </Card>
        <Card title="Terminal means stop bootstrapping">
          If a terminal reward of {data.phantom.correct} keeps being bootstrapped as if the episode
          continued, its fixed point inflates to r/(1−γ) =
          {' '}{fmt(data.phantom.phantomFixedPoint, 0)} at γ=0.99. The done flag is not bookkeeping;
          it is the difference between a reward and a hundred rewards.
        </Card>
        <Card title="The deadly triad, in miniature">
          One shared parameter, features 1 and 2 for two states, γ=0.9: updates sampled off the
          target distribution multiply θ by {fmt(data.triad.offPolicyMultiplier)} each step —
          {' '}×{fmt(data.triad.offPolicyGrowth, 0)} after {data.triad.steps} steps — while on-policy
          sampling multiplies by {fmt(data.triad.onPolicyMultiplier)} and decays. Function
          approximation plus bootstrapping plus off-policy data can diverge even when each is
          harmless alone; target networks and replay (DQN) damp this, they do not repeal it.
        </Card>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
        <strong className="text-slate-950">Check:</strong> the ε=0 run's greedy policy is already
        optimal, so is exploration unnecessary? <em>No. The policy is right by luck of tie-breaking
        while untried actions still read 0 — optimistic against Q* values near −104. Change the
        rewards and that stale optimism is exactly what the agent would chase. Exploration is what
        makes the table, not just today's path, trustworthy.</em>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Neighbours: <a className="font-bold underline" href="/animation/value-iteration">value iteration</a> for
        the exact backup this samples, <a className="font-bold underline" href="/animation/rl-exploration">exploration</a> for
        pricing ε properly, <a className="font-bold underline" href="/animation/actor-critic">actor-critic</a> for
        bootstrapped critics, and <a className="font-bold underline" href="/animation/policy-gradients">policy gradients</a> for
        the on-policy alternative.
      </p>
    </section>
  );
}
