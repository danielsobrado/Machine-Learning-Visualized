import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, Pause, Play, RotateCcw, Sigma } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { VALUE_ITERATION_DEFAULTS, VALUE_ITERATION_MDP } from './valueIterationConfig';
import { buildValueIterationLab } from './valueIterationModel';

const fmt = (value, digits = 3) => {
  if (value === Infinity) return '∞';
  if (value === -Infinity) return '−∞';
  return Number(value).toFixed(digits);
};
const sci = (value) => (value === 0 ? '0' : value.toExponential(2));

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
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

// State layout for the diagram. Edges are drawn from the MDP itself, so the
// picture cannot drift from the model being solved.
const POSITIONS = {
  Start: [95, 130],
  Bridge: [305, 62],
  Trap: [305, 205],
  Goal: [520, 130],
};

function StateGraph({ values, policy }) {
  const edges = [];
  for (const [state, actions] of Object.entries(VALUE_ITERATION_MDP.actions)) {
    for (const [actionId, transitions] of Object.entries(actions)) {
      for (const transition of transitions) {
        edges.push({ state, actionId, ...transition, greedy: policy[state] === actionId });
      }
    }
  }
  const curve = (from, to, bend) => {
    const [x1, y1] = POSITIONS[from];
    const [x2, y2] = POSITIONS[to];
    if (from === to) {
      return { path: `M ${x1 - 18} ${y1 + 26} C ${x1 - 52} ${y1 + 62}, ${x1 + 52} ${y1 + 62}, ${x1 + 18} ${y1 + 26}`, label: [x1, y1 + 66] };
    }
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 + bend;
    return { path: `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`, label: [mx, my] };
  };
  // Stagger parallel edges between the same pair so labels stay readable.
  const seen = {};
  return (
    <svg
      viewBox="0 0 620 290"
      className="w-full rounded-lg border border-slate-200 bg-white"
      role="img"
      aria-label="MDP state graph with greedy policy highlighted"
    >
      <defs>
        <marker id="vi-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
        </marker>
        <marker id="vi-arrow-greedy" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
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
              stroke={edge.greedy ? '#ea580c' : '#cbd5e1'}
              strokeWidth={edge.greedy ? 3.5 : 1.8}
              strokeDasharray={edge.greedy ? undefined : '5 4'}
              markerEnd={`url(#${edge.greedy ? 'vi-arrow-greedy' : 'vi-arrow'})`}
            />
            <text
              x={label[0]}
              y={label[1]}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight={edge.greedy ? '800' : '600'}
              fill={edge.greedy ? '#c2410c' : '#64748b'}
            >
              {`${edge.actionId} p=${edge.probability} r=${edge.reward > 0 ? '+' : ''}${edge.reward}`}
            </text>
          </g>
        );
      })}
      {VALUE_ITERATION_MDP.states.map((state) => {
        const [x, y] = POSITIONS[state];
        const terminal = VALUE_ITERATION_MDP.terminalStates.includes(state);
        return (
          <g key={state}>
            <circle
              cx={x}
              cy={y}
              r="34"
              fill={terminal ? '#ecfdf5' : '#fff7ed'}
              stroke={terminal ? '#059669' : '#ea580c'}
              strokeWidth="2.5"
            />
            <text x={x} y={y - 4} textAnchor="middle" fontSize="14" fontWeight="900" fill="#0f172a">{state}</text>
            <text x={x} y={y + 15} textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#475569">
              {`V=${fmt(values[state], 2)}`}
            </text>
            <text x={x} y={y + 52} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#c2410c">
              {terminal ? 'terminal' : `π: ${policy[state]}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const CHECK = {
  question: 'A run stops with Bellman residual 0.001 at γ = 0.99. How far can the value table still be from V*?',
  options: ['At most 0.001', 'At most 0.01', 'At most 0.1'],
  answer: 2,
  explain: 'The guarantee is residual / (1 − γ) = 0.001 / 0.01 = 0.1. Near γ = 1 the residual understates the possible error by a large factor, which is why tolerance must shrink as γ grows.',
};

export default function ValueIterationAnimation() {
  const [gamma, setGamma] = useState(VALUE_ITERATION_DEFAULTS.gamma);
  const [tolerance, setTolerance] = useState(VALUE_ITERATION_DEFAULTS.tolerance);
  const [visibleSweeps, setVisibleSweeps] = useState(VALUE_ITERATION_DEFAULTS.visibleSweeps);
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState(null);

  const lab = useMemo(
    () => buildValueIterationLab({
      model: VALUE_ITERATION_MDP,
      gamma,
      tolerance,
      maxIterations: VALUE_ITERATION_DEFAULTS.maxIterations,
      visibleSweeps,
    }),
    [gamma, tolerance, visibleSweeps],
  );
  const maxVisibleSweep = Math.min(40, lab.history.length - 1);
  const shownSweep = Math.min(visibleSweeps, maxVisibleSweep);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      setVisibleSweeps((current) => {
        if (current >= maxVisibleSweep) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 650);
    return () => clearInterval(timer);
  }, [playing, maxVisibleSweep]);

  const reset = () => {
    setGamma(VALUE_ITERATION_DEFAULTS.gamma);
    setTolerance(VALUE_ITERATION_DEFAULTS.tolerance);
    setVisibleSweeps(VALUE_ITERATION_DEFAULTS.visibleSweeps);
    setPlaying(false);
  };

  const chartRows = lab.history.slice(0, maxVisibleSweep + 1);
  const maxLogResidual = Math.max(...chartRows.map((row) => Math.log10(Math.max(row.residual, 1e-12))));

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Planning with a known MDP</p>
        <h2 className="mt-1 flex items-center gap-2 text-2xl font-black text-slate-950">
          <Calculator size={24} /> Value Iteration
        </h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Repeated Bellman optimality backups on a known model. Each synchronous sweep reads only the
          previous value table, keeps the best action value per state, and repeats until the Bellman
          residual is small. Goal is terminal: the +10 is paid on entry, then V(Goal) = 0.
        </p>
        <div className="mt-3 rounded-lg bg-slate-950 p-4 font-mono text-sm text-slate-100">
          <Sigma size={15} className="mr-2 inline" />
          V<sub>k+1</sub>(s) = max<sub>a</sub> Σ<sub>s′</sub> P(s′|s,a)[r + γV<sub>k</sub>(s′)]
          <span className="ml-4 text-slate-400">residual = max<sub>s</sub> |(T*V)(s) − V(s)|</span>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Discount γ: {gamma.toFixed(2)}
            <input
              type="range" min="0" max="0.99" step="0.01" value={gamma}
              onChange={(event) => { setGamma(Number(event.target.value)); setPlaying(false); }}
              className="accent-orange-600"
            />
            <span className="text-xs font-semibold text-slate-500">
              γ = 0 is one sweep. γ = 0.99 makes the Start↔Bridge loop worth farming.
            </span>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Visible sweep: {shownSweep} of {lab.sweeps}
            <input
              type="range" min="0" max={maxVisibleSweep} step="1" value={shownSweep}
              onChange={(event) => { setVisibleSweeps(Number(event.target.value)); setPlaying(false); }}
              className="accent-orange-600"
            />
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!playing && shownSweep >= maxVisibleSweep) setVisibleSweeps(0);
                  setPlaying(!playing);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold"
              >
                {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play sweeps'}
              </button>
              <button
                type="button"
                onClick={() => { setVisibleSweeps(Math.min(shownSweep + 1, maxVisibleSweep)); setPlaying(false); }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold"
              >
                Step +1
              </button>
            </span>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Tolerance: {tolerance}
            <select
              value={tolerance}
              onChange={(event) => setTolerance(Number(event.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value={0.01}>1e-2</option>
              <option value={0.001}>1e-3</option>
              <option value={0.0001}>1e-4</option>
              <option value={0.000001}>1e-6</option>
            </select>
            <span className="text-xs font-semibold text-slate-500">Stop when residual ≤ tolerance.</span>
          </label>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Converged" value={lab.converged ? 'yes' : 'no'} note={`${lab.sweeps} synchronous sweeps used`} />
        <Stat label="Visible residual" value={sci(lab.visibleResidual)} note={`after sweep ${lab.visibleSweep}`} />
        <Stat label="Error bound" value={sci(lab.visibleErrorBound)} note="residual / (1 − γ), guaranteed distance to V*" />
        <Stat label="Policy stable from" value={`sweep ${lab.policyStableSweep}`} note={`values need ${lab.sweeps} sweeps; policy needs the right ordering only`} />
      </div>

      <Section title="State graph — orange edges are the greedy policy at the visible sweep">
        <StateGraph values={lab.visibleValues} policy={lab.visiblePolicy} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {VALUE_ITERATION_MDP.states.map((state) => {
            const value = lab.visibleValues[state];
            const delta = value - lab.previousValues[state];
            const terminal = VALUE_ITERATION_MDP.terminalStates.includes(state);
            return (
              <div
                key={state}
                className={`rounded-xl border p-4 ${terminal ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <strong className="text-slate-950">{state}</strong>
                    <p className="text-xs text-slate-500">{terminal ? 'terminal' : `policy: ${lab.visiblePolicy[state]}`}</p>
                  </div>
                  <span className="font-mono text-2xl font-black">{fmt(value)}</span>
                </div>
                <p className={`mt-2 text-xs font-bold ${delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  Δ {delta >= 0 ? '+' : ''}{fmt(delta)} this sweep
                </p>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title={`Q-values under the visible table — why the greedy action wins (sweep ${lab.visibleSweep})`}>
        <div className="grid gap-3 md:grid-cols-3">
          {VALUE_ITERATION_MDP.states.filter((state) => !VALUE_ITERATION_MDP.terminalStates.includes(state)).map((state) => {
            const table = lab.visibleQ[state];
            const maxAbs = Math.max(1, ...table.rows.map((row) => Math.abs(row.value)));
            return (
              <div key={state} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-baseline justify-between">
                  <strong className="text-slate-950">{state}</strong>
                  <span className="text-xs font-bold text-slate-500">
                    margin {table.margin === Infinity ? 'only action' : fmt(table.margin)}
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {table.rows.map((row) => (
                    <div key={row.actionId}>
                      <div className="flex justify-between text-sm">
                        <span className={row.isGreedy ? 'font-black text-orange-700' : 'font-semibold text-slate-600'}>
                          {row.actionId}{row.isGreedy ? ' ★' : ''}
                        </span>
                        <span className="font-mono font-bold">
                          {fmt(row.value)}
                          {!row.isGreedy ? <span className="ml-2 text-xs text-rose-700">−{fmt(row.shortfall)}</span> : null}
                        </span>
                      </div>
                      <div className="mt-1 h-2 rounded bg-slate-200">
                        <div
                          className={`h-2 rounded ${row.isGreedy ? 'bg-orange-600' : 'bg-slate-400'}`}
                          style={{ width: `${Math.max(2, (Math.abs(row.value) / maxAbs) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The margin is the gap to the runner-up. Once the error bound drops below half the smallest
          margin, no further sweep can flip the greedy action — that is why the policy settles at
          sweep {lab.policyStableSweep} while values keep moving until sweep {lab.sweeps}.
        </p>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Residual contraction — log scale">
          <div className="flex h-40 items-end gap-1 overflow-x-auto">
            {chartRows.map((row) => {
              const height = Math.max(3, ((Math.log10(Math.max(row.residual, 1e-12)) + 12) / (maxLogResidual + 12)) * 100);
              return (
                <div
                  key={row.iteration}
                  title={`sweep ${row.iteration}: residual ${sci(row.residual)}`}
                  className={`min-w-4 flex-1 rounded-t ${row.iteration === lab.visibleSweep ? 'bg-orange-600' : 'bg-orange-300'}`}
                  style={{ height: `${height}%` }}
                />
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-xs text-slate-500">
            <span>sweep 0</span>
            <span>each synchronous residual ≤ γ × previous</span>
            <span>sweep {maxVisibleSweep}</span>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            T* is a contraction with factor γ, so the residual shrinks geometrically. At γ = 0.99 that
            factor is nearly 1: this MDP needs {gamma >= 0.99 ? lab.sweeps : 'hundreds of'} sweeps, and the
            bound residual/(1−γ) is 100× the residual. Actual distance from the visible table to the
            converged table: <strong className="font-mono">{sci(lab.visibleDistanceToFinal)}</strong>,
            inside the bound <strong className="font-mono">{sci(lab.visibleErrorBound)}</strong>.
          </p>
        </Section>

        <Section title="Synchronous vs in-place (Gauss-Seidel)">
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label="Synchronous" value={`${lab.comparison.synchronousSweeps} sweeps`} note="every backup reads the previous table" />
            <Stat label="In-place" value={`${lab.comparison.inPlaceSweeps} sweeps`} note="backups read the newest values in the same sweep" />
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Same fixed point, same final policy, values agree to{' '}
            <strong className="font-mono">{sci(lab.comparison.maxValueGap)}</strong> at this tolerance.
            In-place wins here because fresh Bridge and Trap values are reused immediately instead of
            one sweep later. Order matters for speed, never for the answer.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Final policy: Start→{lab.policy.Start}, Bridge→{lab.policy.Bridge}, Trap→{lab.policy.Trap}.
            {gamma >= 0.99
              ? ' At this γ, Bridge prefers reset: looping Start→Bridge collects +1 forever, which beats risking the Trap.'
              : ' Raise γ to 0.99 and Bridge flips to reset — farming the +1 loop beats the gamble.'}
          </p>
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
        <Section title="Check yourself">
          <p className="text-sm font-semibold leading-6 text-slate-800">{CHECK.question}</p>
          <div className="mt-3 grid gap-2">
            {CHECK.options.map((option, index) => {
              const state = picked === null ? '' : index === CHECK.answer
                ? 'border-emerald-400 bg-emerald-50'
                : index === picked ? 'border-rose-400 bg-rose-50' : 'opacity-60';
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setPicked(index)}
                  className={`rounded-lg border border-slate-300 bg-white px-4 py-2 text-left text-sm font-bold ${state}`}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {picked !== null ? (
            <p className="mt-3 text-sm leading-6 text-slate-700">
              {picked === CHECK.answer ? 'Correct. ' : 'Not quite. '}{CHECK.explain}
            </p>
          ) : null}
        </Section>

        <section className="rounded-2xl border border-rose-300 bg-rose-50 p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-rose-700">
            <AlertTriangle size={15} /> Terminal-state bug
          </h3>
          <p className="mt-3 text-sm leading-6 text-rose-950">
            Paying +10 once when entering Goal gives{' '}
            <strong>{lab.terminalComparison.rewardOnEntry}</strong>. A +10 self-loop at Goal with
            γ={gamma.toFixed(2)} would instead imply value{' '}
            <strong>{fmt(lab.terminalComparison.repeatedSelfLoopValue, 2)}</strong>. Those are
            different MDPs. Terminal states get no actions and no future rewards.
          </p>
          <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <CheckCircle2 size={16} />
            Final residual {sci(lab.residual)} after {lab.sweeps} sweeps.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold"
          >
            <RotateCcw size={16} /> Reset
          </button>
        </section>
      </div>

      <AssessmentPanel lessonId="value-iteration" title="Value iteration check" />
    </div>
  );
}
