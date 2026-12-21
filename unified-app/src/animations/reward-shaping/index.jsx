import React, { useMemo, useState } from 'react';
import { AlertTriangle, ShieldCheck, Sparkles } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { SHAPING_TRAJECTORIES, STATE_POTENTIALS } from './rewardShapingConfig';
import {
  buildRewardShapingLab,
  chainLearningSummary,
  chainPotential,
  chainValueIteration,
  naiveLoopReturn,
} from './rewardShapingModel';

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format = (v) => v.toFixed(2), disabled = false }) {
  return (
    <label className="grid gap-2 text-sm font-bold text-slate-700">
      {label}: {format(value)}
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

const policyArrows = (policy) => policy.map((a) => (a === 1 ? '→' : '←')).join(' ');

export default function RewardShapingAnimation() {
  const [gamma, setGamma] = useState(0.95);
  const [scale, setScale] = useState(1);
  const [quality, setQuality] = useState(1);
  const [matchGamma, setMatchGamma] = useState(true);
  const [gammaShape, setGammaShape] = useState(0.5);
  const [terminalPotential, setTerminalPotential] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const exact = useMemo(() => {
    const base = chainValueIteration({ type: 'none', gamma });
    const potential = chainValueIteration({
      type: 'potential', gamma, scale, quality,
      gammaShape: matchGamma ? null : gammaShape, terminalPotential,
    });
    const naive = chainValueIteration({ type: 'naive', gamma, scale });
    let shiftError = 0;
    for (let s = 0; s < 8; s += 1) {
      for (let a = 0; a < 2; a += 1) {
        shiftError = Math.max(shiftError,
          Math.abs(potential.Q[s][a] - (base.Q[s][a] - chainPotential(s, { scale, quality }))));
      }
    }
    return { base, potential, naive, shiftError };
  }, [gamma, scale, quality, matchGamma, gammaShape, terminalPotential]);

  const learning = useMemo(() => ({
    none: chainLearningSummary({ type: 'none', gamma, seeds: 24 }),
    potential: chainLearningSummary({ type: 'potential', gamma, scale, quality, seeds: 24 }),
    naive: chainLearningSummary({ type: 'naive', gamma, scale, seeds: 24 }),
    scaleSweep: [0, 0.1, 0.2, 0.5, 1, 2, 3].map((s) => ({
      scale: s,
      ...chainLearningSummary({ type: 'potential', gamma, scale: s, quality, seeds: 12 }),
    })),
    qualitySweep: [0, 0.25, 0.5, 0.75, 1].map((q) => ({
      quality: q,
      ...chainLearningSummary({ type: 'potential', gamma, scale, quality: q, seeds: 12 }),
    })),
  }), [gamma, scale, quality]);

  const trajectories = useMemo(() => buildRewardShapingLab({
    trajectories: SHAPING_TRAJECTORIES, potentials: STATE_POTENTIALS,
    gamma, weight: scale, naiveProgressBonus: 5,
  }), [gamma, scale]);

  const potentialPreserves = exact.potential.policy.every((a, s) => a === exact.base.policy[s]);
  const naivePreserves = exact.naive.policy.every((a, s) => a === exact.base.policy[s]);

  const exactRows = [
    { name: 'Sparse task only', result: exact.base, note: 'the real objective' },
    {
      name: 'Potential F = γΦ(s′) − Φ(s)', result: exact.potential,
      note: potentialPreserves ? 'same optimal policy' : 'policy changed — check the caveats below',
    },
    {
      name: 'Naive progress bonus (never a charge)', result: exact.naive,
      note: naivePreserves ? 'same policy at this scale' : 'optimum changed: reward hacking',
    },
  ];
  const learningRows = [
    { name: 'Sparse', summary: learning.none },
    { name: 'Potential-shaped', summary: learning.potential },
    { name: 'Naive bonus', summary: learning.naive },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Reward design</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Reward Shaping: guide learning without changing the task</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Sparse rewards give almost no signal until the goal. Shaping adds a denser hint — but an arbitrary
          bonus is a new objective, and the agent will optimise that instead. Potential-based shaping
          (Ng, Harada &amp; Russell, 1999) is the exception: adding <strong>F(s,s′) = γΦ(s′) − Φ(s)</strong> for
          <em> any</em> potential Φ provably keeps the same optimal policy, as long as the γ matches and
          Φ(terminal) = 0 in episodic tasks.
        </p>
      </section>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 md:grid-cols-3">
        <Slider label="Discount γ" value={gamma} min={0.8} max={0.99} step={0.01} onChange={setGamma} />
        <Slider label="Shaping scale" value={scale} min={0} max={3} step={0.1} onChange={setScale} format={(v) => v.toFixed(1)} />
        <Slider label="Potential quality (1 = true progress, 0 = reversed)" value={quality} min={0} max={1} step={0.05} onChange={setQuality} />
        <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
          <input type="checkbox" checked={matchGamma} onChange={(event) => setMatchGamma(event.target.checked)} />
          Shaping uses the same γ as the task
        </label>
        <Slider label="Shaping γ′ (when mismatched)" value={gammaShape} min={0.5} max={0.99} step={0.01}
          onChange={setGammaShape} disabled={matchGamma} />
        <Slider label="Terminal potential Φ(goal)" value={terminalPotential} min={-20} max={0} step={5}
          onChange={setTerminalPotential} format={(v) => v.toFixed(0)} />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
          Exact MDP lab: policy invariance, solved by value iteration
        </h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Chain of 8 states, goal at the right end, +10 for entering it and 0 otherwise. Φ(s) is minus the
          distance to the goal, blended toward a reversed meter as quality drops. Policies below are exact
          optima, not samples.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="p-2">Reward</th><th className="p-2">Optimal policy (states 0–7)</th>
                <th className="p-2">V*(0)</th><th className="p-2">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {exactRows.map((row) => (
                <tr key={row.name} className="border-b border-slate-100">
                  <td className="p-2 font-bold">{row.name}</td>
                  <td className="p-2 font-mono">{policyArrows(row.result.policy)} ★</td>
                  <td className="p-2 font-mono">{row.result.V[0].toFixed(2)}</td>
                  <td className="p-2">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The theorem in one line: <strong>Q′*(s,a) = Q*(s,a) − Φ(s)</strong>. The shift depends only on s, so the
          argmax over actions cannot move. Measured max deviation from that identity right now:{' '}
          <strong className="font-mono">{exact.shiftError.toExponential(1)}</strong>
          {matchGamma && terminalPotential === 0
            ? ' — exact, at any scale and any potential quality.'
            : ' — the identity is broken by the caveat you switched on.'}
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          The naive bonus pays for moving right and never charges for moving left, so oscillating
          6 → 7 → 6 → 7 earns <strong className="font-mono">{naiveLoopReturn({ gamma, scale }).toFixed(2)}</strong>{' '}
          forever (exact geometric series, scale / (1 − γ²)). Once that beats finishing, the optimum itself
          points left at state 7 — try scale 2.
        </p>
      </section>

      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="Sparse Q-learning" value={`${learning.none.medianEpisodes} episodes`}
          detail={`median of 24 seeds, ${Math.round(learning.none.medianSteps)} steps, ${Math.round(learning.none.successRate * 100)}% solved`} />
        <Stat label="Potential-shaped" value={`${learning.potential.medianEpisodes} episodes`}
          detail={`median, ${Math.round(learning.potential.medianSteps)} steps, ${Math.round(learning.potential.successRate * 100)}% solved`} />
        <Stat label="Naive bonus" value={`${learning.naive.medianEpisodes} episodes`}
          detail={`median, ${Math.round(learning.naive.medianSteps)} steps, ${Math.round(learning.naive.successRate * 100)}% solved`} />
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Learning speed: seeded Q-learning, identical randomness</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Tabular Q-learning (ε = 0.15, α = 0.3, random start state, cap 500 episodes × 60 steps). Every variant
          faces the same start states and exploration draws per seed; “solved” means the greedy policy goes
          right everywhere. Invariance says shaping cannot change <em>what</em> is optimal — this measures how
          fast it is found. Note the naive bonus can learn the policy while wasting most steps looping for
          bonus inside episodes.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-500">Potential scale sweep (median episodes, 12 seeds)</h4>
            <table className="mt-2 w-full text-left text-sm">
              <tbody>
                {learning.scaleSweep.map((row) => (
                  <tr key={row.scale} className="border-b border-slate-100">
                    <td className="p-1 font-mono">scale {row.scale}</td>
                    <td className="p-1 font-mono">{row.medianEpisodes} ep</td>
                    <td className="p-1 font-mono">{Math.round(row.successRate * 100)}% solved</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-sm text-slate-600">Scale 0 is the sparse task. A small potential already captures most of the gain; bigger is not better here.</p>
          </div>
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-500">Potential quality sweep (median episodes, 12 seeds)</h4>
            <table className="mt-2 w-full text-left text-sm">
              <tbody>
                {learning.qualitySweep.map((row) => (
                  <tr key={row.quality} className="border-b border-slate-100">
                    <td className="p-1 font-mono">quality {row.quality}</td>
                    <td className="p-1 font-mono">{row.medianEpisodes} ep</td>
                    <td className="p-1 font-mono">{Math.round(row.successRate * 100)}% solved</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-sm text-slate-600">Even a reversed potential keeps the exact optimum — but learning collapses. Invariance protects the destination, not the journey.</p>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="p-2">Variant</th><th className="p-2">Median episodes</th>
                <th className="p-2">Median steps</th><th className="p-2">Solved</th>
              </tr>
            </thead>
            <tbody>
              {learningRows.map((row) => (
                <tr key={row.name} className="border-b border-slate-100">
                  <td className="p-2 font-bold">{row.name}</td>
                  <td className="p-2 font-mono">{row.summary.medianEpisodes}</td>
                  <td className="p-2 font-mono">{Math.round(row.summary.medianSteps)}</td>
                  <td className="p-2 font-mono">{Math.round(row.summary.successRate * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
          <h3 className="flex items-center gap-2 font-black text-slate-950"><ShieldCheck size={16} className="text-orange-700" /> Why it telescopes</h3>
          <p className="mt-2">
            Along any trajectory the discounted shaping terms cancel pairwise, leaving −Φ(s₀) plus a terminal
            boundary term γ<sup>T</sup>Φ(s<sub>T</sub>). With Φ(goal) = 0 every goal-reaching trajectory gets the
            same offset, so their ordering — and the optimal policy — is untouched.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
          <h3 className="flex items-center gap-2 font-black text-slate-950"><AlertTriangle size={16} className="text-orange-700" /> The two caveats</h3>
          <p className="mt-2">
            Use a different γ′ in F than in the return, or leave Φ(goal) ≠ 0 in an episodic task, and the
            boundary term depends on <em>when</em> you finish — delaying or rushing can become profitable.
            Untick “same γ” or drag Φ(goal) to −20 and watch the exact policy flip.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Sparkles size={16} /> Trajectory returns (telescoping, by hand)
        </h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="p-2">Trajectory</th><th className="p-2">States</th><th className="p-2">Task return</th>
                <th className="p-2">Potential shaped</th><th className="p-2">Observed offset</th>
                <th className="p-2">Boundary offset</th><th className="p-2">Naive shaped</th>
              </tr>
            </thead>
            <tbody>
              {trajectories.rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-100">
                  <td className="p-2 font-bold">{row.label}</td>
                  <td className="p-2 font-mono text-xs">{row.states.join(' → ')}</td>
                  <td className="p-2 font-mono">{row.taskReturn.toFixed(2)}</td>
                  <td className="p-2 font-mono">{row.shapedReturn.toFixed(2)}</td>
                  <td className="p-2 font-mono">{row.actualOffset.toFixed(2)}</td>
                  <td className="p-2 font-mono">{row.expectedOffset.toFixed(2)}</td>
                  <td className="p-2 font-mono">{row.naiveReturn.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          The loop row never terminates, so it sits outside the episodic theorem — its offset keeps the
          γ<sup>T</sup>Φ(s<sub>T</sub>) boundary term. That is exactly why the exact MDP lab above, not a finite
          trajectory list, is the right place to check policy invariance.
        </p>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5 text-sm leading-6 text-slate-800">
        <h3 className="font-black">Check: “Any bonus that points toward the goal preserves the optimum — true or false?”</h3>
        <button type="button" onClick={() => setShowAnswer(!showAnswer)}
          className="mt-2 rounded-md border border-orange-300 bg-white px-3 py-1 font-bold text-orange-800">
          {showAnswer ? 'Hide answer' : 'Reveal answer'}
        </button>
        {showAnswer && (
          <p className="mt-2">
            False. Only the potential form γΦ(s′) − Φ(s) (matching γ, zero terminal potential) is guaranteed
            safe. A positive-only progress bonus points the right way on every step, yet at scale 2 the exact
            optimum above steps <em>away</em> from the goal at state 7 to farm it again.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
        <strong className="block text-xs uppercase tracking-wide text-orange-700">Next steps</strong>
        <a className="font-bold text-orange-700 underline" href="../mdp-formalism/">MDP Formalism</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../value-iteration/">Value Iteration</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../q-learning/">Q-Learning</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../policy-gradients/">Policy Gradients</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../rl-foundations/">RL Foundations</a>.
      </section>

      <AssessmentPanel lessonId="reward-shaping" title="Reward shaping check" />
    </div>
  );
}
