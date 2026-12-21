import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  STRATEGIES,
  chainDiscoveryProbability,
  epsilonGreedyProbabilities,
  simulateStrategies,
  sweepParameter,
  ucbBonus,
} from './explorationModel';

const STRATEGY_STYLE = {
  greedy: { stroke: '#94a3b8', dash: '2 3', width: 1.5 },
  epsilon: { stroke: '#fb923c', dash: '6 3', width: 1.5 },
  'epsilon-decay': { stroke: '#ea580c', dash: '6 3', width: 2 },
  optimistic: { stroke: '#64748b', dash: '1 0', width: 1.5 },
  ucb: { stroke: '#c2410c', dash: '1 0', width: 2.5 },
  thompson: { stroke: '#0f172a', dash: '1 0', width: 2.5 },
  boltzmann: { stroke: '#cbd5e1', dash: '4 4', width: 1.5 },
  'ucb-sw': { stroke: '#c2410c', dash: '1 0', width: 2 },
  'thompson-forgetting': { stroke: '#0f172a', dash: '1 0', width: 2 },
};
const LABELS = Object.fromEntries(STRATEGIES.map((s) => [s.id, s.label]));
LABELS['ucb-sw'] = 'Sliding-window UCB';
LABELS['thompson-forgetting'] = 'Thompson + forgetting';

function Slider({ label, value, min, max, step, format, onChange }) {
  return (
    <label className="grid gap-1 text-sm font-bold text-slate-700">
      {label}: {format(value)}
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function RegretChart({ strategies, horizon }) {
  const width = 640;
  const height = 260;
  const pad = 36;
  const maxRegret = Math.max(...strategies.flatMap((s) => s.curve.map((p) => p.mean + p.ciHalfWidth)));
  const x = (step) => pad + (step / horizon) * (width - pad - 8);
  const y = (value) => height - pad - (value / maxRegret) * (height - pad - 12);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Mean cumulative regret by strategy">
      <line x1={pad} y1={height - pad} x2={width - 8} y2={height - pad} stroke="#cbd5e1" />
      <line x1={pad} y1={12} x2={pad} y2={height - pad} stroke="#cbd5e1" />
      <text x={4} y={20} fontSize="11" fill="#64748b">{maxRegret.toFixed(0)}</text>
      <text x={width - 70} y={height - 12} fontSize="11" fill="#64748b">pulls → {horizon}</text>
      <text x={4} y={height - pad + 4} fontSize="11" fill="#64748b">0</text>
      {strategies.map((strategy) => {
        const style = STRATEGY_STYLE[strategy.id];
        const points = strategy.curve.map((p) => `${x(p.step)},${y(p.mean)}`).join(' ');
        return (
          <polyline key={strategy.id} points={points} fill="none"
            stroke={style.stroke} strokeWidth={style.width} strokeDasharray={style.dash} />
        );
      })}
    </svg>
  );
}

export default function RlExplorationAnimation() {
  const [armCount, setArmCount] = useState(5);
  const [gap, setGap] = useState(0.5);
  const [sigma, setSigma] = useState(1);
  const [horizon, setHorizon] = useState(500);
  const [epsilon, setEpsilon] = useState(0.1);
  const [ucbC, setUcbC] = useState(1);
  const [temperature, setTemperature] = useState(0.2);
  const [priorSd, setPriorSd] = useState(1);
  const [optimisticValue, setOptimisticValue] = useState(2);
  const [revealed, setRevealed] = useState(false);

  const base = { armCount, gap, sigma, horizon, epsilon, ucbC, temperature, priorSd, optimisticValue };
  const deps = [armCount, gap, sigma, horizon, epsilon, ucbC, temperature, priorSd, optimisticValue];
  const result = useMemo(() => simulateStrategies({ ...base, runs: 200 }), deps);
  const epsilonSweep = useMemo(() => sweepParameter('epsilon', [0, 0.01, 0.03, 0.1, 0.2, 0.4],
    { ...base, runs: 100, strategyIds: ['epsilon'] }), deps);
  const wideGapSweep = useMemo(() => sweepParameter('epsilon', [0, 0.01, 0.03, 0.1, 0.2, 0.4],
    { ...base, gap: gap * 4, runs: 100, strategyIds: ['epsilon'] }), deps);
  const cSweep = useMemo(() => sweepParameter('ucbC', [0.1, 0.3, 0.7, 1, 1.5, 2.5],
    { ...base, runs: 100, strategyIds: ['ucb'] }), deps);
  const nonstationary = useMemo(() => simulateStrategies({
    ...base, runs: 200, nonstationary: true,
    strategyIds: ['epsilon', 'ucb', 'ucb-sw', 'thompson', 'thompson-forgetting'],
  }), deps);
  const nonstationaryConst = useMemo(() => simulateStrategies({
    ...base, runs: 200, nonstationary: true, estimator: 'constant', strategyIds: ['epsilon'],
  }), deps);

  const sorted = [...result.strategies].sort((a, b) => a.meanFinalRegret - b.meanFinalRegret);
  const initialProbabilities = epsilonGreedyProbabilities(new Array(armCount).fill(0), epsilon);
  const nonGreedyProbability = epsilon * (armCount - 1) / armCount;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Bandit regret lab</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Exploration is buying information; regret is the price</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          {armCount} arms, one with mean {gap.toFixed(2)}, the rest mean 0, Gaussian noise σ={sigma.toFixed(1)}.
          Every strategy faces the <strong>identical reward table</strong> in each of 200 seeded runs — the reward for
          the k-th pull of an arm is pre-generated — so differences are strategy, not luck. Cumulative regret counts
          the mean reward given up against always pulling the best arm. The best arm rotates between runs so
          tie-breaking order never favours it.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Arms" value={armCount} min={2} max={20} step={1} format={(v) => v} onChange={setArmCount} />
          <Slider label="Gap (best-arm advantage)" value={gap} min={0.1} max={2} step={0.1} format={(v) => v.toFixed(1)} onChange={setGap} />
          <Slider label="Noise σ" value={sigma} min={0.2} max={3} step={0.1} format={(v) => v.toFixed(1)} onChange={setSigma} />
          <Slider label="Horizon (pulls)" value={horizon} min={100} max={2000} step={100} format={(v) => v} onChange={setHorizon} />
          <Slider label="ε (fixed / decay start)" value={epsilon} min={0} max={0.5} step={0.01} format={(v) => v.toFixed(2)} onChange={setEpsilon} />
          <Slider label="UCB bonus scale c" value={ucbC} min={0.1} max={3} step={0.1} format={(v) => v.toFixed(1)} onChange={setUcbC} />
          <Slider label="Boltzmann temperature τ" value={temperature} min={0.02} max={1} step={0.02} format={(v) => v.toFixed(2)} onChange={setTemperature} />
          <Slider label="Thompson prior sd" value={priorSd} min={0.1} max={3} step={0.1} format={(v) => v.toFixed(1)} onChange={setPriorSd} />
          <Slider label="Optimistic initial value Q₀" value={optimisticValue} min={0} max={5} step={0.5} format={(v) => v.toFixed(1)} onChange={setOptimisticValue} />
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Mean cumulative regret, 200 runs</h3>
        <RegretChart strategies={result.strategies} horizon={horizon} />
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-slate-700">
          {result.strategies.map((s) => (
            <span key={s.id}>
              <span className="mr-1 inline-block h-1 w-5 align-middle" style={{ background: STRATEGY_STYLE[s.id].stroke }} />
              {LABELS[s.id]}
            </span>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Final regret ±95% CI</th>
                <th className="py-2 pr-3">Optimal pulls</th><th className="py-2">Mean pulls of best arm</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-bold text-slate-900">{LABELS[s.id]}</td>
                  <td className="py-2 pr-3 font-mono">{s.meanFinalRegret.toFixed(1)} ± {s.ciHalfWidth.toFixed(1)}</td>
                  <td className="py-2 pr-3 font-mono">{(s.optimalRate * 100).toFixed(0)}%</td>
                  <td className="py-2 font-mono">{s.meanPullsBest.toFixed(0)} / {horizon}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Directed exploration (UCB, Thompson, optimistic init) spends pulls where uncertainty is highest and stops
          when the bonus shrinks. ε-greedy explores uniformly forever at rate ε — including re-pulling arms already
          known to be bad. Greedy can lock onto a mediocre arm after unlucky early pulls and never leave; its CI is
          the widest because some runs lock in and some do not. UCB does not explore randomly at all: given the same
          rewards it makes the same pulls, always the arm whose upper bound is highest
          (bonus c·√(ln t / n), currently {ucbBonus(ucbC, horizon, 5).toFixed(2)} for an arm pulled 5 times).
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">There is no universal ε</h3>
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">ε</th><th className="py-2 pr-3">Regret, gap {gap.toFixed(1)}</th>
                <th className="py-2">Regret, gap {(gap * 4).toFixed(1)}</th>
              </tr>
            </thead>
            <tbody>
              {epsilonSweep.map((row, i) => (
                <tr key={row.value} className="border-b border-slate-100">
                  <td className="py-1.5 pr-3 font-mono">{row.value}</td>
                  <td className="py-1.5 pr-3 font-mono">{row.regrets.epsilon.toFixed(1)}</td>
                  <td className="py-1.5 font-mono">{wideGapSweep[i].regrets.epsilon.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Exploration costs the gap on every exploratory pull, so the best ε shrinks as the gap grows and as the
            horizon lengthens. ε=0.1 is a convention, not an optimum. Note also ε is not the non-greedy probability:
            with {armCount} arms and a unique greedy arm, ε={epsilon.toFixed(2)} explores to a non-greedy arm with
            probability only {nonGreedyProbability.toFixed(3)} — the random branch can re-select the greedy arm.
            Initial action probabilities here: {initialProbabilities.map((v) => v.toFixed(3)).join(' · ')}.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">UCB bonus scale c</h3>
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">c</th><th className="py-2">Final regret</th>
              </tr>
            </thead>
            <tbody>
              {cSweep.map((row) => (
                <tr key={row.value} className="border-b border-slate-100">
                  <td className="py-1.5 pr-3 font-mono">{row.value}</td>
                  <td className="py-1.5 font-mono">{row.regrets.ucb.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Too small a bonus and UCB is greedy with extra steps; too large and it keeps re-checking arms long after
            they are known bad. The classic UCB1 constant assumes rewards in [0,1]; with Gaussian noise σ the bonus
            should scale with σ, which is why the optimum here moves when you change σ. Thompson sampling needs no
            such knob, but its prior sd is the same decision in disguise: a tight prior around 0 is slow to believe
            a genuinely good arm.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
          Nonstationary: the best arm switches at pull {nonstationary.changeStep}
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Strategy</th><th className="py-2">Final regret ±95% CI</th>
              </tr>
            </thead>
            <tbody>
              {[...nonstationary.strategies,
                { ...nonstationaryConst.strategies[0], id: 'epsilon-const' }]
                .sort((a, b) => a.meanFinalRegret - b.meanFinalRegret)
                .map((s) => (
                  <tr key={s.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-bold text-slate-900">
                      {s.id === 'epsilon-const' ? 'ε-greedy, constant α=0.1' : LABELS[s.id]}
                    </td>
                    <td className="py-2 font-mono">{s.meanFinalRegret.toFixed(1)} ± {s.ciHalfWidth.toFixed(1)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Sample averages and a tightening posterior remember the old regime forever: plain Thompson is the worst
          adapter here precisely because it was the most confident. Forgetting (discounting posterior precision),
          a sliding window, or a constant step size all trade stationary efficiency for the ability to notice the
          switch. Which trade is right depends on how often the world actually changes.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Deep exploration: where ε-greedy dies</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Bandits need one informative pull. A chain MDP needs d specific actions in a row before any reward
            appears. With ε={epsilon.toFixed(2)} and {armCount} actions, the probability of one such run is
            (ε/{armCount})<sup>d</sup>:
          </p>
          <table className="mt-3 w-full text-left text-sm">
            <tbody>
              {[3, 5, 10, 20].map((depth) => (
                <tr key={depth} className="border-b border-slate-100">
                  <td className="py-1.5 pr-3 font-mono">d = {depth}</td>
                  <td className="py-1.5 font-mono">{chainDiscoveryProbability(epsilon, armCount, depth).toExponential(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Count-based bonuses, novelty rewards and random network distillation (RND) exist to make exploration
            directed in state space instead of a coin flip per step — with their own failure modes: novelty bonuses
            can be farmed by uncontrollable noise (the noisy-TV problem), and counts stop meaning anything in
            continuous state spaces without a learned density.
          </p>
        </div>
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
            <strong className="block text-xs uppercase tracking-wide text-orange-700">Contextual bandits</strong>
            When each pull comes with features (user, page, patient), arms get a model per context — LinUCB and
            linear Thompson keep the same bonus/posterior idea in feature space. The regret accounting above is
            unchanged; what changes is that exploration generalises across similar contexts instead of restarting
            per arm.
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
            <strong className="block text-xs uppercase tracking-wide text-orange-700">Safe exploration</strong>
            Regret assumes every pull is allowed. With constraints — a dose ceiling, a budget, a robot near people —
            exploration must be restricted to actions already known to be safe enough, which can make the optimum
            unreachable until evidence accumulates. Constrained and conservative bandits formalise that trade; the
            unconstrained regret numbers here are a lower bound, not a licence.
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-orange-800">Check</h3>
        <p className="mt-2 text-sm leading-6 text-orange-950">
          A colleague sets ε=0.1 because “that is the standard optimal exploration rate”, and describes UCB as
          “exploring randomly with a bonus”. What is wrong with both?
        </p>
        <button type="button" onClick={() => setRevealed((v) => !v)}
          className="mt-3 rounded-lg border border-orange-300 bg-white px-4 py-2 text-sm font-bold text-orange-800">
          {revealed ? 'Hide answer' : 'Reveal answer'}
        </button>
        {revealed && (
          <p className="mt-3 text-sm leading-6 text-orange-950">
            The sweep above shows the best ε moving with gap and horizon — 0.1 is near-optimal for some settings and
            far from it for others, because each exploratory pull costs the gap. And UCB contains no randomness:
            it deterministically pulls the arm with the highest estimate-plus-bonus, so exploration is directed at
            the arm that is both promising and uncertain, and stops on its own as the bonus decays like 1/√n.
          </p>
        )}
      </section>

      <p className="text-sm text-slate-600">
        Cluster: <a className="font-bold text-orange-700 underline" href="../rl-foundations/">RL Foundations</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../policy-gradients/">Policy Gradients</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../reward-shaping/">Reward Shaping</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../q-learning/">Q-Learning</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../mdp-formalism/">MDP Formalism</a>
      </p>

      <AssessmentPanel lessonId="rl-exploration" title="Exploration vs Exploitation check" />
    </div>
  );
}
