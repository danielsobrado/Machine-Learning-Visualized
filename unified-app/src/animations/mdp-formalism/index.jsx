import React, { useMemo, useState } from 'react';
import { Dices, GitBranch, Play, RotateCcw, Sigma, Workflow } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { MDP_DEFAULTS, MDP_HISTORIES, MDP_MODEL, MDP_POLICIES } from './mdpConfig';
import {
  buildMdpLab,
  effectiveHorizon,
  evaluatePolicyExact,
  expectationBackup,
  greedyChooser,
  historyIndependence,
  optimalityBackup,
  randomChooser,
  sampleMeans,
  sampleTransition,
  simulateEpisode,
  solveOptimal,
} from './mdpModel';

const fmt = (value, digits = 3) => {
  if (value === Infinity) return '∞';
  if (value === -Infinity) return '−∞';
  return Number(value).toFixed(digits);
};

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {detail ? <div className="mt-1 text-xs leading-5 text-slate-600">{detail}</div> : null}
    </div>
  );
}

function Section({ title, children, tone = 'border-slate-200 bg-white' }) {
  return (
    <section className={`rounded-2xl border p-5 shadow-sm ${tone}`}>
      <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function ChoiceButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-3 py-2 text-sm font-bold ${
        active
          ? 'border-orange-600 bg-orange-50 text-orange-950'
          : 'border-slate-200 bg-white text-slate-700'
      }`}
    >
      {children}
    </button>
  );
}

// State layout matching the value-iteration lesson. Edges are drawn from
// the MDP itself; the selected (state, action) distribution is orange.
const POSITIONS = {
  Crossroad: [95, 130],
  Bridge: [305, 62],
  Trap: [305, 205],
  Goal: [520, 130],
};

function StateGraph({ values, selectedState, selectedAction }) {
  const edges = [];
  for (const [state, actions] of Object.entries(MDP_MODEL.actions)) {
    for (const [actionId, transitions] of Object.entries(actions)) {
      for (const transition of transitions) {
        edges.push({
          state,
          actionId,
          ...transition,
          selected: state === selectedState && actionId === selectedAction,
        });
      }
    }
  }
  const curve = (from, to, bend) => {
    const [x1, y1] = POSITIONS[from];
    const [x2, y2] = POSITIONS[to];
    if (from === to) {
      return {
        path: `M ${x1 - 18} ${y1 + 26} C ${x1 - 52} ${y1 + 62}, ${x1 + 52} ${y1 + 62}, ${x1 + 18} ${y1 + 26}`,
        label: [x1, y1 + 70],
      };
    }
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 + bend;
    return { path: `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`, label: [mx, my] };
  };
  const seen = {};
  return (
    <svg
      viewBox="0 0 620 295"
      className="w-full rounded-lg border border-slate-200 bg-white"
      role="img"
      aria-label="MDP state graph with the selected action distribution highlighted"
    >
      <defs>
        <marker id="mdp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
        </marker>
        <marker id="mdp-arrow-selected" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#ea580c" />
        </marker>
      </defs>
      {edges.map((edge) => {
        const key = [edge.state, edge.to].sort().join('-');
        seen[key] = (seen[key] ?? 0) + 1;
        const bend = (seen[key] - 1) * 34 - 17;
        const { path, label } = curve(edge.state, edge.to, bend);
        return (
          <g key={`${edge.state}-${edge.actionId}-${edge.to}`}>
            <path
              d={path}
              fill="none"
              stroke={edge.selected ? '#ea580c' : '#cbd5e1'}
              strokeWidth={edge.selected ? 3.5 : 1.8}
              strokeDasharray={edge.selected ? undefined : '5 4'}
              markerEnd={`url(#${edge.selected ? 'mdp-arrow-selected' : 'mdp-arrow'})`}
            />
            <text
              x={label[0]}
              y={label[1]}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight={edge.selected ? '800' : '600'}
              fill={edge.selected ? '#c2410c' : '#64748b'}
            >
              {`${edge.actionId} p=${edge.probability} r=${edge.reward > 0 ? '+' : ''}${edge.reward}`}
            </text>
          </g>
        );
      })}
      {MDP_MODEL.states.map((state) => {
        const [x, y] = POSITIONS[state];
        const terminal = MDP_MODEL.terminalStates.includes(state);
        return (
          <g key={state}>
            <circle
              cx={x}
              cy={y}
              r="36"
              fill={terminal ? '#ecfdf5' : state === selectedState ? '#ffedd5' : '#fff7ed'}
              stroke={terminal ? '#059669' : '#ea580c'}
              strokeWidth="2.5"
            />
            <text x={x} y={y - 4} textAnchor="middle" fontSize="13.5" fontWeight="900" fill="#0f172a">
              {state}
            </text>
            <text x={x} y={y + 15} textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">
              {`V*=${fmt(values[state], 2)}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const CHECK_CHOICES = [
  'About 100 steps: the discount weights sum to 1/(1−γ) = 100',
  'About 10 steps: γ = 0.99 still discounts quickly',
  'Exactly 99 steps, then rewards count for nothing',
];

export default function MdpFormalismAnimation() {
  const [state, setState] = useState(MDP_DEFAULTS.state);
  const [actionId, setActionId] = useState(MDP_DEFAULTS.actionId);
  const [gamma, setGamma] = useState(MDP_DEFAULTS.gamma);
  const [seed, setSeed] = useState(MDP_DEFAULTS.seed);
  const [sampleCount, setSampleCount] = useState(1000);
  const [policyId, setPolicyId] = useState('cautious');
  const [rolloutMode, setRolloutMode] = useState('greedy');
  const [episodeSeed, setEpisodeSeed] = useState(31);
  const [manualTrace, setManualTrace] = useState([]);
  const [checkAnswer, setCheckAnswer] = useState(null);

  // Continuation values are the exact optimal values at this gamma, not
  // supplied constants: Q*(s, a) below is then a true optimal action value.
  const optimal = useMemo(() => solveOptimal(MDP_MODEL, gamma), [gamma]);
  const values = optimal.values;
  const lab = useMemo(
    () => buildMdpLab({ model: MDP_MODEL, state, actionId, values, gamma, seed }),
    [state, actionId, values, gamma, seed],
  );
  const actions = Object.keys(MDP_MODEL.actions[state] ?? {});
  const horizon = effectiveHorizon(gamma);

  const lln = useMemo(() => {
    if (lab.terminal) return null;
    return sampleMeans(MDP_MODEL.actions[state][actionId], values, gamma, {
      seed,
      count: sampleCount,
    });
  }, [lab.terminal, state, actionId, values, gamma, seed, sampleCount]);

  const policyEntry = MDP_POLICIES.find((entry) => entry.id === policyId);
  const evaluation = useMemo(
    () => evaluatePolicyExact(MDP_MODEL, policyEntry.policy, gamma),
    [policyEntry, gamma],
  );

  const episode = useMemo(() => {
    if (rolloutMode === 'manual') return null;
    const chooseAction =
      rolloutMode === 'greedy'
        ? greedyChooser(MDP_MODEL, values, gamma)
        : randomChooser(MDP_MODEL);
    return simulateEpisode(MDP_MODEL, {
      start: 'Crossroad',
      gamma,
      seed: episodeSeed,
      maxSteps: 25,
      chooseAction,
    });
  }, [rolloutMode, values, gamma, episodeSeed]);

  const manualState =
    manualTrace.length === 0 ? 'Crossroad' : manualTrace[manualTrace.length - 1].nextState;
  const manualDone = MDP_MODEL.terminalStates.includes(manualState);
  const manualReturn = manualTrace.reduce((sum, row) => sum + row.contribution, 0);

  const chooseState = (nextState) => {
    setState(nextState);
    setActionId(Object.keys(MDP_MODEL.actions[nextState] ?? {})[0] ?? '');
  };

  const changeGamma = (nextGamma) => {
    setGamma(nextGamma);
    setManualTrace([]);
  };

  const manualStep = (manualAction) => {
    const step = manualTrace.length;
    const transition = sampleTransition(
      MDP_MODEL.actions[manualState][manualAction],
      episodeSeed * 1000 + step,
    );
    const discount = gamma ** step;
    setManualTrace((trace) => [
      ...trace,
      {
        step,
        state: manualState,
        actionId: manualAction,
        reward: transition.reward,
        nextState: transition.to,
        discount,
        contribution: discount * transition.reward,
        cumulativeReturn: manualReturn + discount * transition.reward,
      },
    ]);
  };

  const traceRows = rolloutMode === 'manual' ? manualTrace : episode.trace;
  const traceReturn = rolloutMode === 'manual' ? manualReturn : episode.totalReturn;
  const histories = historyIndependence(MDP_MODEL, 'Bridge', 'finish', MDP_HISTORIES);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">
          Markov Decision Process
        </p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">
          An action owns a distribution over next state and reward.
        </h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          An MDP is the tuple <strong>(S, A, P, R, γ)</strong>. A policy π is not part of the
          tuple: it is a rule for choosing actions inside the MDP. The return is{' '}
          <strong>G<sub>t</sub> = R<sub>t+1</sub> + γR<sub>t+2</sub> + γ²R<sub>t+3</sub> + …</strong>{' '}
          with the first reward undiscounted, and values are expected returns:{' '}
          V<sup>π</sup>(s) = E<sub>π</sub>[G<sub>t</sub> | s<sub>t</sub> = s], Q<sup>π</sup>(s, a) the
          same after forcing action a first.
        </p>
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
          {[
            ['S — states', MDP_MODEL.states.join(', ')],
            ['A(s) — actions', 'risky/safe, finish/retreat, recover'],
            ['P — transitions', 'P(s′ | s, a), rows sum to 1'],
            ['R — rewards', 'R(s, a, s′), paid on the transition'],
            ['γ — discount', `${fmt(gamma, 2)} → horizon ≈ ${fmt(horizon, 1)} steps`],
          ].map(([label, detail]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-black uppercase tracking-wide text-orange-700">{label}</div>
              <div className="mt-1 leading-5 text-slate-700">{detail}</div>
            </div>
          ))}
        </div>
      </section>

      <Section title="Tuple explorer — pick a state and action, read its distribution">
        <div className="grid gap-2 sm:grid-cols-4">
          {MDP_MODEL.states.map((item) => (
            <ChoiceButton key={item} active={state === item} onClick={() => chooseState(item)}>
              {item}
            </ChoiceButton>
          ))}
        </div>
        {!lab.terminal && (
          <div className="mt-3 flex flex-wrap gap-2">
            {actions.map((id) => (
              <ChoiceButton key={id} active={actionId === id} onClick={() => setActionId(id)}>
                {id}
              </ChoiceButton>
            ))}
          </div>
        )}
        <label className="mt-5 grid gap-2 text-sm font-bold text-slate-700">
          Discount γ: {fmt(gamma, 2)} — effective horizon 1/(1−γ) ≈ {fmt(horizon, 1)} steps
          <input
            type="range"
            min="0"
            max="0.99"
            step="0.01"
            value={gamma}
            onChange={(event) => changeGamma(Number(event.target.value))}
            className="accent-orange-600"
          />
        </label>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          γ = 1 is allowed only for episodic tasks that are guaranteed to terminate; at γ = 1 the
          horizon is infinite and a policy that loops forever collecting +1 has infinite value.
          The slider stops at 0.99 so every value below stays finite.
        </p>
        <div className="mt-4">
          <StateGraph values={values} selectedState={state} selectedAction={actionId} />
        </div>
      </Section>

      {lab.terminal ? (
        <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6">
          <h3 className="text-xl font-black text-emerald-950">Goal is terminal</h3>
          <p className="mt-2 text-sm leading-6 text-emerald-900">
            No action is available after termination and V(Goal) = 0. Any reward for reaching Goal
            belongs on the transition into Goal, not as a reward paid again forever. This is an
            episodic MDP: episodes end at Goal, then a new one starts.
          </p>
        </section>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <Stat label="E[reward]" value={fmt(lab.selected.expectedImmediateReward, 2)} detail="Σ p·r for this action" />
            <Stat label="E[V*(s′)]" value={fmt(lab.selected.expectedNextValue, 2)} detail="Σ p·V*(s′), exact optimal values" />
            <Stat label="Q*(s,a)" value={fmt(lab.selected.actionValue, 2)} detail="Σ p[r + γV*(s′)]" />
            <Stat label="Best action" value={lab.bestActionId} detail={`optimal policy here: ${optimal.policy[state]}`} />
          </div>

          <Section title={`Transition distribution P(s′ | ${state}, ${actionId})`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2">next state s′</th>
                    <th>p</th>
                    <th>reward r</th>
                    <th>V*(s′)</th>
                    <th>p·r</th>
                    <th>p·γV*(s′)</th>
                    <th>total</th>
                  </tr>
                </thead>
                <tbody>
                  {lab.selected.transitions.map((row) => (
                    <tr key={`${row.to}-${row.reward}`} className="border-b border-slate-100">
                      <td className="py-3 font-bold">{row.to}</td>
                      <td>{fmt(row.probability, 2)}</td>
                      <td>{fmt(row.reward, 1)}</td>
                      <td>{fmt(values[row.to], 2)}</td>
                      <td>{fmt(row.immediateContribution, 2)}</td>
                      <td>{fmt(row.continuationContribution, 2)}</td>
                      <td className="font-black">{fmt(row.totalContribution, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {lab.comparisons.map((row) => (
                <div
                  key={row.actionId}
                  className={`flex items-center justify-between rounded-lg border p-3 ${
                    row.actionId === lab.bestActionId
                      ? 'border-orange-300 bg-orange-50'
                      : 'border-slate-200'
                  }`}
                >
                  <strong>{row.actionId}</strong>
                  <span className="font-mono font-black">Q* = {fmt(row.actionValue, 2)}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section title="One sample is not the expectation — law of large numbers">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm leading-6 text-slate-700">
                <Dices size={16} className="mr-1 inline" />
                One sampled transition: <strong>{state} → {lab.sampledTransition.to}</strong>,
                reward {lab.sampledTransition.reward}. Q* uses the full distribution, not this
                branch.
              </p>
              <button
                type="button"
                onClick={() => setSeed((value) => value + 1)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
              >
                Sample again
              </button>
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
                Samples
                <select
                  value={sampleCount}
                  onChange={(event) => setSampleCount(Number(event.target.value))}
                  className="rounded-lg border border-slate-300 px-2 py-2"
                >
                  {[100, 1000, 5000].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2">samples n</th>
                    <th>mean reward</th>
                    <th>mean r + γV*(s′)</th>
                    <th>error vs Q*</th>
                  </tr>
                </thead>
                <tbody>
                  {lln.series.map((row) => (
                    <tr key={row.n} className="border-b border-slate-100">
                      <td className="py-2 font-bold">{row.n}</td>
                      <td>{fmt(row.meanReward, 3)}</td>
                      <td>{fmt(row.meanReturn, 3)}</td>
                      <td>{fmt(Math.abs(row.meanReturn - lln.expectedReturn), 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Expectations: E[r] = {fmt(lln.expectedReward, 3)}, Q* = {fmt(lln.expectedReturn, 3)}.
              Sample means wander around them and tighten like 1/√n. Model-based backups use the
              expectation directly; model-free methods must average samples like these.
            </p>
          </Section>
        </>
      )}

      <Section title="Rollout — one episode, return as a discounted sum">
        <div className="flex flex-wrap items-center gap-2">
          {[
            ['greedy', 'Greedy policy π*'],
            ['random', 'Random policy'],
            ['manual', 'Manual (you choose)'],
          ].map(([id, label]) => (
            <ChoiceButton
              key={id}
              active={rolloutMode === id}
              onClick={() => {
                setRolloutMode(id);
                setManualTrace([]);
              }}
            >
              {label}
            </ChoiceButton>
          ))}
          <button
            type="button"
            onClick={() => {
              setEpisodeSeed((value) => value + 1);
              setManualTrace([]);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
          >
            <RotateCcw size={15} /> New episode
          </button>
          <span className="text-sm text-slate-600">
            γ = {fmt(gamma, 2)}, horizon ≈ {fmt(horizon, 1)} steps, V*(Crossroad) ={' '}
            {fmt(values.Crossroad, 2)} is the expected return, not a promise for one episode.
          </span>
        </div>

        {rolloutMode === 'manual' && !manualDone && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-700">
              At {manualState}, choose:
            </span>
            {Object.keys(MDP_MODEL.actions[manualState]).map((id) => (
              <ChoiceButton key={id} active={false} onClick={() => manualStep(id)}>
                <Play size={14} className="mr-1 inline" />
                {id}
              </ChoiceButton>
            ))}
          </div>
        )}
        {rolloutMode === 'manual' && manualDone && (
          <p className="mt-4 text-sm font-bold text-emerald-800">
            Episode terminated at Goal after {manualTrace.length} steps.
          </p>
        )}

        {traceRows.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2">t</th>
                  <th>s</th>
                  <th>a</th>
                  <th>r</th>
                  <th>s′</th>
                  <th>γᵗ</th>
                  <th>γᵗ·r</th>
                  <th>running G</th>
                </tr>
              </thead>
              <tbody>
                {traceRows.map((row) => (
                  <tr key={row.step} className="border-b border-slate-100">
                    <td className="py-2 font-bold">{row.step}</td>
                    <td>{row.state}</td>
                    <td>{row.actionId}</td>
                    <td>{row.reward}</td>
                    <td>{row.nextState}</td>
                    <td>{fmt(row.discount, 3)}</td>
                    <td>{fmt(row.contribution, 3)}</td>
                    <td className="font-black">{fmt(row.cumulativeReturn, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-600">Choose an action to take the first step.</p>
        )}
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Episode return G = <strong>{fmt(traceReturn, 3)}</strong>. Move γ and rerun: the same
          rewards produce a different return, and at high γ the greedy policy itself can change —
          at γ = 0.99 it prefers farming the +1 safe/retreat loop (V* ≈ 50.3) over finishing.
        </p>
      </Section>

      <Section title="Bellman expectation vs optimality — evaluate a fixed policy exactly">
        <div className="flex flex-wrap gap-2">
          {MDP_POLICIES.map((entry) => (
            <ChoiceButton
              key={entry.id}
              active={policyId === entry.id}
              onClick={() => setPolicyId(entry.id)}
            >
              {entry.label}
            </ChoiceButton>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          V<sup>π</sup> below is solved exactly from the linear system V<sup>π</sup> = r<sup>π</sup>{' '}
          + γP<sup>π</sup>V<sup>π</sup> (Bellman expectation residual{' '}
          {evaluation.residual.toExponential(1)}). The optimality backup applied once to V
          <sup>π</sup> shows where one greedy improvement step would gain; V* is the fixed point
          of repeating that max, which is the next lesson.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2">state</th>
                <th>π(a|s)</th>
                <th>V^π(s)</th>
                <th>(T^π V^π)(s)</th>
                <th>(T* V^π)(s)</th>
                <th>V*(s)</th>
                <th>gap V* − V^π</th>
              </tr>
            </thead>
            <tbody>
              {MDP_MODEL.states.map((item) => {
                const expectation = expectationBackup(
                  MDP_MODEL,
                  policyEntry.policy,
                  item,
                  evaluation.values,
                  gamma,
                );
                const optimality = optimalityBackup(MDP_MODEL, item, evaluation.values, gamma);
                const piText =
                  typeof policyEntry.policy[item] === 'string'
                    ? policyEntry.policy[item]
                    : item === 'Goal'
                      ? '—'
                      : Object.entries(policyEntry.policy[item])
                          .map(([a, p]) => `${a} ${p}`)
                          .join(', ');
                return (
                  <tr key={item} className="border-b border-slate-100">
                    <td className="py-3 font-bold">{item}</td>
                    <td>{piText}</td>
                    <td>{fmt(evaluation.values[item])}</td>
                    <td>{fmt(expectation)}</td>
                    <td>
                      {fmt(optimality.value)}
                      {optimality.actionId ? ` (${optimality.actionId})` : ''}
                    </td>
                    <td>{fmt(values[item])}</td>
                    <td className="font-black">{fmt(values[item] - evaluation.values[item])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Expectation backup averages over π; optimality backup takes the max over actions.
          V* ≥ V<sup>π</sup> in every state, with equality only where π is already optimal.
        </p>
      </Section>

      <Section title="Markov property — history matters only through the state">
        <div className="grid gap-3 md:grid-cols-2">
          {histories.map((row) => (
            <div key={row.history} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="font-mono text-sm font-bold text-slate-800">{row.history}</div>
              <div className="mt-2 text-sm leading-6 text-slate-700">
                Now at <strong>Bridge</strong>, action <strong>finish</strong>:{' '}
                {row.distribution
                  .map((t) => `P(${t.to}) = ${t.probability}, r = ${t.reward}`)
                  .join('; ')}
                .
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          <GitBranch size={15} className="mr-1 inline" />
          Same state, same action, same distribution — the route taken to Bridge is irrelevant
          once Bridge is known. That is the Markov property, and it is a property of the{' '}
          <em>state representation</em>, not of the world: a ball's position alone is not Markov
          (you also need velocity), while position + velocity is. If the future depends on
          history your state forgot, the state is wrong, not the maths.
        </p>
      </Section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          [
            'Episodic vs continuing',
            'This MDP is episodic: Goal terminates the episode. Continuing tasks have no terminal state and need γ < 1 (or average-reward criteria) for returns to stay finite.',
          ],
          [
            'Reward placement',
            'Reward can depend on s, a, and s′. Paying it on the transition into Goal avoids paying a terminal reward again after termination.',
          ],
          [
            'Model vs sample',
            'P and R are the model. An episode is one realization sampled from them; values are expectations over all realizations.',
          ],
        ].map(([title, body]) => (
          <div key={title} className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
            <strong className="block text-xs uppercase tracking-wide text-orange-700">{title}</strong>
            <span className="mt-1 block">{body}</span>
          </div>
        ))}
      </section>

      <Section title="Check yourself">
        <p className="text-sm leading-6 text-slate-700">
          <Sigma size={15} className="mr-1 inline" />
          With γ = 0.99, roughly how many future steps still carry real weight in the return?
        </p>
        <div className="mt-3 grid gap-2">
          {CHECK_CHOICES.map((choice, index) => {
            const answered = checkAnswer !== null;
            const correct = index === 0;
            return (
              <button
                key={choice}
                type="button"
                onClick={() => setCheckAnswer(index)}
                className={`rounded-lg border px-3 py-2 text-left text-sm font-bold ${
                  answered && correct
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                    : answered && checkAnswer === index
                      ? 'border-rose-300 bg-rose-50 text-rose-950'
                      : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {choice}
              </button>
            );
          })}
        </div>
        {checkAnswer !== null && (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            {checkAnswer === 0
              ? 'Correct. The weights γᵗ sum to 1/(1−γ) = 100, so rewards about 100 steps out still matter — which is why γ = 0.99 makes the +1 loop worth farming here.'
              : 'Not quite. The weights γᵗ sum to 1/(1−γ) = 100 at γ = 0.99: an effective horizon of about 100 steps, with no hard cutoff.'}
          </p>
        )}
      </Section>

      <div className="rounded-lg bg-slate-950 p-4 font-mono text-sm leading-6 text-slate-100">
        <Workflow size={15} className="mr-2 inline" />
        V^π(s) = Σₐ π(a|s) Σₛ′ P(s′|s,a)[R + γV^π(s′)] · V*(s) = maxₐ Q*(s,a)
      </div>
      <AssessmentPanel lessonId="mdp-formalism" title="MDP formalism check" />
    </div>
  );
}
