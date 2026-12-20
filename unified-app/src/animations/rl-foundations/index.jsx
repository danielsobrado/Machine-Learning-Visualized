import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Dices, RefreshCw, Route, Sigma } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { RL_DEFAULTS, RL_SCENARIOS } from './rlConfig';
import {
  buildRlFoundationsLab,
  compareCliffAgents,
  compareRandomWalkPrediction,
} from './rlModel';

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function LineChart({ series, xLabel, yLabel, formatY = (value) => value.toFixed(2) }) {
  const width = 560;
  const height = 210;
  const pad = { left: 52, right: 14, top: 14, bottom: 34 };
  const allPoints = series.flatMap((item) => item.points);
  const xMin = Math.min(...allPoints.map((point) => point.x));
  const xMax = Math.max(...allPoints.map((point) => point.x));
  const yMin = Math.min(...allPoints.map((point) => point.y));
  const yMax = Math.max(...allPoints.map((point) => point.y));
  const ySpan = yMax - yMin || 1;
  const scaleX = (x) => pad.left + ((x - xMin) / ((xMax - xMin) || 1)) * (width - pad.left - pad.right);
  const scaleY = (y) => height - pad.bottom - ((y - yMin) / ySpan) * (height - pad.top - pad.bottom);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[480px] w-full" role="img" aria-label={`${yLabel} by ${xLabel}`}>
        {[0, 0.5, 1].map((fraction) => {
          const y = yMin + fraction * ySpan;
          return (
            <g key={fraction}>
              <line x1={pad.left} x2={width - pad.right} y1={scaleY(y)} y2={scaleY(y)} stroke="#e2e8f0" />
              <text x={pad.left - 6} y={scaleY(y) + 4} textAnchor="end" fontSize="11" fill="#64748b">{formatY(y)}</text>
            </g>
          );
        })}
        {series.map((item) => (
          <g key={item.label}>
            <polyline
              fill="none"
              stroke={item.color}
              strokeWidth="2.5"
              points={item.points.map((point) => `${scaleX(point.x)},${scaleY(point.y)}`).join(' ')}
            />
            {item.points.map((point) => (
              <circle key={point.x} cx={scaleX(point.x)} cy={scaleY(point.y)} r="3" fill={item.color} />
            ))}
          </g>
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

const TAXONOMY = [
  {
    title: 'Exploration vs exploitation',
    body: 'Act on current estimates, or try something to improve them? ε-greedy, UCB and Thompson sampling trade regret against information.',
    href: '../rl-exploration/',
    link: 'RL Exploration: bandit regret lab',
  },
  {
    title: 'Model-based vs model-free',
    body: 'Learn or use a model of P and R and plan with it (value iteration), or learn values and policies directly from sampled experience.',
    href: '../value-iteration/',
    link: 'Value Iteration: planning with a known MDP',
  },
  {
    title: 'On-policy vs off-policy',
    body: 'Learn about the policy you are following (SARSA), or about a different, usually greedy, target policy (Q-learning). The cliff lab below shows the difference.',
    href: '../q-learning/',
    link: 'Q-Learning in depth',
  },
  {
    title: 'Value-based vs policy-based',
    body: 'Estimate V or Q and act greedily, or parameterise π(a|s) directly and climb its gradient. Actor-critic does both at once.',
    href: '../policy-gradients/',
    link: 'Policy Gradients',
  },
  {
    title: 'Tabular vs function approximation',
    body: 'One number per state does not scale. A function approximator generalises across states, at the price of bias and possible instability.',
    href: '../mdp-formalism/',
    link: 'MDP Formalism: the vocabulary',
  },
  {
    title: 'Credit assignment',
    body: 'A reward at the end must be shared among every earlier decision. Returns, TD errors δ and advantages are three ways to assign that credit.',
    href: '../reward-shaping/',
    link: 'Reward Shaping',
  },
];

const CHECK_OPTIONS = [
  {
    id: 'shorter',
    label: 'Q-learning is simply worse: its learned path must be longer',
    feedback: 'No. Q-learning learns the optimal 13-step cliff-edge path. Its online return is worse because ε-greedy exploration next to the cliff keeps falling while it learns.',
  },
  {
    id: 'target',
    label: 'Q-learning targets the greedy next action, so it ignores the falls its own ε-greedy behaviour causes; SARSA targets the action it will actually take',
    feedback: 'Correct. SARSA is on-policy: its target includes exploration risk, so it learns a safer route and earns more while learning. Q-learning is off-policy: it learns the optimal path but pays for exploration beside the cliff.',
  },
  {
    id: 'alpha',
    label: 'SARSA uses a larger step size α',
    feedback: 'No. Both use α = 0.5 and the same ε here. Only the target differs: Q(s′, a′) for the action actually taken vs max over a′.',
  },
];

export default function RlFoundationsAnimation() {
  const [scenarioId, setScenarioId] = useState(RL_DEFAULTS.scenarioId);
  const [gamma, setGamma] = useState(RL_DEFAULTS.gamma);
  const [seed, setSeed] = useState(RL_DEFAULTS.seed);
  const [alpha, setAlpha] = useState(0.1);
  const [epsilon, setEpsilon] = useState(0.1);
  const [checkChoice, setCheckChoice] = useState(null);

  const scenario = RL_SCENARIOS.find((item) => item.id === scenarioId);
  const lab = useMemo(
    () => buildRlFoundationsLab({ scenario, gamma, seed }),
    [scenario, gamma, seed],
  );
  const walk = useMemo(() => compareRandomWalkPrediction({ alpha }), [alpha]);
  const cliff = useMemo(() => compareCliffAgents({ epsilon }), [epsilon]);

  const sarsaPath = new Set(cliff.sarsa.greedyPath.map(([row, col]) => `${row}-${col}`));
  const qPath = new Set(cliff['q-learning'].greedyPath.map(([row, col]) => `${row}-${col}`));
  const lastWalk = walk.curve[walk.curve.length - 1];
  const check = CHECK_OPTIONS.find((option) => option.id === checkChoice);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Reinforcement-learning foundations</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Learn from consequences, not from labelled answers.</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          An agent acts, the environment responds with a reward and a new state, and the agent adjusts
          so that future <strong>return</strong> G<sub>t</sub> = R<sub>t+1</sub> + γR<sub>t+2</sub> + γ²R<sub>t+3</sub> + …
          is as large as possible. A <strong>policy</strong> π(a|s) says how it acts;
          a <strong>value</strong> V<sup>π</sup>(s) = E[G<sub>t</sub> | s<sub>t</sub> = s] says how good a state is under that policy.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-800">
          {['State sₜ', 'Action aₜ ~ π(·|sₜ)', 'Reward Rₜ₊₁', 'Next state sₜ₊₁'].map((step, index) => (
            <React.Fragment key={step}>
              {index > 0 && <ArrowRight size={16} className="text-orange-600" />}
              <span className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2">{step}</span>
            </React.Fragment>
          ))}
          <span className="text-xs font-normal text-slate-500">
            then repeat. The formal version is the{' '}
            <a className="font-bold text-orange-700 underline" href="../mdp-formalism/">MDP tuple (S, A, P, R, γ)</a>.
          </span>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Reward is one step. Return is the objective.</h3>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {RL_SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScenarioId(item.id)}
              className={`rounded-lg border p-3 text-left ${scenarioId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}
            >
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
        </div>
        <label className="mt-5 grid gap-2 text-sm font-bold text-slate-700">
          Discount factor γ: {gamma.toFixed(2)}
          <input type="range" min="0" max="1" step="0.01" value={gamma} onChange={(event) => setGamma(Number(event.target.value))} />
        </label>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <Stat label="Best expected action" value={lab.actions.find((action) => action.id === lab.bestActionId)?.label} detail="highest expected discounted return" />
          <Stat label="Discount horizon" value={Number.isFinite(lab.horizon) ? `~${lab.horizon} steps` : 'unbounded'} detail="until γ^k falls below 5%; effective horizon 1/(1−γ)" />
          <Stat label="Episode seed" value={seed} detail="controls sampled stochastic outcomes" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {lab.actions.map((action) => (
            <div key={action.id} className={`rounded-lg border p-5 ${action.id === lab.bestActionId ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-slate-500">Action</p>
                  <h4 className="text-lg font-black text-slate-950">{action.label}</h4>
                </div>
                {action.id === lab.bestActionId && <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-black text-white">best expectation</span>}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white p-3"><strong className="block text-xl">{action.immediateReward.toFixed(2)}</strong><span className="text-xs text-slate-600">expected Rₜ₊₁</span></div>
                <div className="rounded-lg bg-white p-3"><strong className="block text-xl">{action.expectedReturn.toFixed(2)}</strong><span className="text-xs text-slate-600">expected Gₜ</span></div>
                <div className="rounded-lg bg-white p-3"><strong className="block text-xl">{action.sampledReturn.toFixed(2)}</strong><span className="text-xs text-slate-600">sampled Gₜ</span></div>
              </div>
              <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-500">
                  <Route size={15} /> sampled trajectory: {action.sampledOutcome.label}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {action.sampledOutcome.rewards.map((reward, index) => (
                    <div key={index} className="rounded-lg bg-slate-100 px-3 py-2 text-sm">
                      R{index + 1} = <strong>{reward}</strong>
                      <span className="ml-2 text-xs text-slate-500">G = {action.sampledReturns[index].toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setSeed((value) => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
            <Dices size={16} /> Sample another episode
          </button>
          <button
            type="button"
            onClick={() => { setScenarioId(RL_DEFAULTS.scenarioId); setGamma(RL_DEFAULTS.gamma); setSeed(RL_DEFAULTS.seed); }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800"
          >
            <RefreshCw size={16} /> Reset
          </button>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          γ is part of the objective you define, not a law of nature: it sets how much delayed reward counts
          and can keep continuing returns finite. Expectation is also not one episode — a stochastic action
          is judged by its probability-weighted return.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">The map: six choices every RL method makes</h3>
        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {TAXONOMY.map((item) => (
            <div key={item.title} className="rounded-lg border border-slate-200 bg-white p-4">
              <strong className="block text-sm text-slate-950">{item.title}</strong>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.body}</p>
              <a className="mt-2 inline-block text-sm font-bold text-orange-700 underline" href={item.href}>{item.link}</a>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Monte Carlo vs TD(0): wait for the outcome, or bootstrap?</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Five-state random walk: start in the middle, step left or right with equal probability,
          reward 1 only at the right end. Exact values are V(i) = i/6. Both methods use constant
          step size α, averaged over {walk.seeds} seeds. MC updates toward the <em>observed</em> return G
          after the episode ends: unbiased, high variance. TD(0) updates every step toward R + V(s′)
          using its own current estimate: bootstrapping, some bias, much lower variance, and it learns
          online before the episode finishes.
        </p>
        <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
          Step size α: {alpha.toFixed(2)}
          <input type="range" min="0.01" max="0.3" step="0.01" value={alpha} onChange={(event) => setAlpha(Number(event.target.value))} />
        </label>
        <div className="mt-4 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <LineChart
            xLabel="episodes (log-spaced checkpoints)"
            yLabel="RMSE vs exact V"
            series={[
              { label: 'TD(0)', color: '#ea580c', points: walk.curve.map((point, index) => ({ x: index, y: point.tdRmse })) },
              { label: 'Monte Carlo', color: '#334155', points: walk.curve.map((point, index) => ({ x: index, y: point.mcRmse })) },
            ]}
          />
          <div>
            <div className="grid grid-cols-4 gap-2 text-center text-sm">
              <span className="font-black text-slate-500">state</span>
              <span className="font-black text-slate-500">exact</span>
              <span className="font-black text-orange-700">TD(0)</span>
              <span className="font-black text-slate-700">MC</span>
              {walk.exactValues.map((exact, index) => (
                <React.Fragment key={index}>
                  <span>{index + 1}</span>
                  <span>{exact.toFixed(3)}</span>
                  <span>{walk.tdValues[index].toFixed(3)}</span>
                  <span>{walk.mcValues[index].toFixed(3)}</span>
                </React.Fragment>
              ))}
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-700">
              After {walk.episodes} episodes: TD RMSE {lastWalk.tdRmse.toFixed(3)} vs MC {lastWalk.mcRmse.toFixed(3)}.
              Neither reaches zero at constant α — each update keeps chasing noise, so both settle into a
              noise floor that grows with α. Try α = 0.02: MC improves a lot, TD less dramatically.
              The TD error δ = R + γV(s′) − V(s) is also the credit signal: it says which prediction
              was wrong, one step at a time.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">On-policy vs off-policy: cliff walking</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          4×12 grid, start bottom-left, goal bottom-right, cliff along the bottom edge:
          −1 per step, −100 and back to start if you fall. Both agents act ε-greedily with α = 0.5,
          γ = 1, {cliff.episodes} episodes, averaged over {cliff.seeds} seeds for the curves.
          SARSA targets Q(s′, a′) for the action it will actually take; Q-learning targets max<sub>a′</sub> Q(s′, a′).
        </p>
        <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
          Exploration ε: {epsilon.toFixed(2)}
          <input type="range" min="0" max="0.3" step="0.01" value={epsilon} onChange={(event) => setEpsilon(Number(event.target.value))} />
        </label>
        <div className="mt-4 overflow-x-auto">
          <div className="grid min-w-[560px] grid-cols-12 gap-1">
            {Array.from({ length: 4 }, (_, row) => Array.from({ length: 12 }, (_, col) => {
              const key = `${row}-${col}`;
              const isCliff = row === 3 && col >= 1 && col <= 10;
              const isStart = row === 3 && col === 0;
              const isGoal = row === 3 && col === 11;
              const onSarsa = sarsaPath.has(key);
              const onQ = qPath.has(key);
              let classes = 'bg-slate-50 text-slate-400';
              if (isCliff) classes = 'bg-rose-100 text-rose-700';
              if (onSarsa && onQ) classes = 'bg-violet-200 text-violet-950';
              else if (onSarsa) classes = 'bg-orange-200 text-orange-950';
              else if (onQ) classes = 'bg-slate-700 text-white';
              return (
                <div key={key} className={`flex h-10 items-center justify-center rounded text-xs font-black ${classes}`}>
                  {isStart ? 'S' : isGoal ? 'G' : isCliff ? 'cliff' : onSarsa && onQ ? 'both' : onSarsa ? 'SARSA' : onQ ? 'Q' : ''}
                </div>
              );
            }))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Learned greedy paths from one seeded run each. Q-learning hugs the cliff edge
            (optimal, {cliff['q-learning'].greedyPath.length - 1} steps);
            SARSA takes the safe route ({cliff.sarsa.greedyPath.length - 1} steps).
          </p>
        </div>
        <div className="mt-4 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <LineChart
            xLabel="episodes (50-episode blocks)"
            yLabel="mean online return"
            formatY={(value) => value.toFixed(0)}
            series={[
              { label: 'SARSA (on-policy)', color: '#ea580c', points: cliff.sarsa.blockReturns.map((y, index) => ({ x: (index + 1) * 50, y })) },
              { label: 'Q-learning (off-policy)', color: '#334155', points: cliff['q-learning'].blockReturns.map((y, index) => ({ x: (index + 1) * 50, y })) },
            ]}
          />
          <div className="grid content-start gap-3">
            <Stat label="SARSA falls / run" value={cliff.sarsa.meanFalls.toFixed(0)} detail={`online return settles near ${cliff.sarsa.blockReturns[cliff.sarsa.blockReturns.length - 1].toFixed(0)}`} />
            <Stat label="Q-learning falls / run" value={cliff['q-learning'].meanFalls.toFixed(0)} detail={`online return settles near ${cliff['q-learning'].blockReturns[cliff['q-learning'].blockReturns.length - 1].toFixed(0)}`} />
            <p className="text-sm leading-6 text-slate-700">
              Q-learning learns the better final policy and the worse behaviour while learning:
              its target assumes greedy action next, but ε-greedy exploration beside the cliff keeps falling.
              As ε → 0 the gap closes; raise ε and it widens. Which one you want depends on whether
              learning happens live or offline.
            </p>
          </div>
        </div>
        <div className="mt-5 rounded-lg border border-orange-200 bg-orange-50 p-4">
          <strong className="block text-sm text-orange-950">Check: why is Q-learning's online return worse here?</strong>
          <div className="mt-3 grid gap-2">
            {CHECK_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setCheckChoice(option.id)}
                className={`rounded-lg border bg-white p-3 text-left text-sm ${checkChoice === option.id ? 'border-orange-500' : 'border-slate-200'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {check && (
            <p className="mt-3 flex gap-2 text-sm leading-6 text-orange-950">
              {check.id === 'target' && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />}
              {check.feedback}
            </p>
          )}
        </div>
      </section>

      <div className="rounded-lg bg-slate-950 p-4 font-mono text-sm text-slate-100">
        <Sigma size={15} className="mr-2 inline" />
        Gₜ = Σₖ γᵏRₜ₊ₖ₊₁ · δ = R + γV(s′) − V(s) · SARSA: r + γQ(s′,a′) · Q-learning: r + γ max Q(s′,·)
      </div>
      <p className="text-sm text-slate-600">
        Next steps: <a className="font-bold text-orange-700 underline" href="../mdp-formalism/">MDP Formalism</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../value-iteration/">Value Iteration</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../rl-exploration/">RL Exploration</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../q-learning/">Q-Learning</a>,{' '}
        <a className="font-bold text-orange-700 underline" href="../policy-gradients/">Policy Gradients</a>.
      </p>
      <AssessmentPanel lessonId="rl-foundations" title="RL Foundations check" />
    </div>
  );
}
