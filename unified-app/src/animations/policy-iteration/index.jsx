import React, { useMemo, useState } from 'react';
import { CheckCircle2, GitBranch, RefreshCw } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { INITIAL_POLICY_PRESETS, POLICY_ITERATION_DEFAULTS, POLICY_ITERATION_MDP } from './policyIterationConfig';
import {
  compareAlgorithms,
  gammaSweep,
  greedyPolicy,
  maxValueError,
  runModifiedPolicyIteration,
  runValueIteration,
  scalingTable,
  tieOscillationLab,
  zeroValues,
} from './policyIterationModel';

const MDP = POLICY_ITERATION_MDP;
const STATES = MDP.states.filter((state) => !MDP.terminalStates.includes(state));
const fmt = (value, digits = 3) => Number(value).toFixed(digits);
const sci = (value) => (value === 0 ? '0' : Number(value).toExponential(1));
const int = (value) => Math.round(value).toLocaleString('en-US');

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            {head.map((cell) => <th key={cell} className="px-2 py-2 font-black">{cell}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-slate-100">
              {row.map((cell, j) => (
                <td key={j} className={`px-2 py-2 ${j === 0 ? 'font-bold text-slate-900' : 'font-mono text-slate-700'}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PolicyIterationAnimation() {
  const [discount, setDiscount] = useState(POLICY_ITERATION_DEFAULTS.discount);
  const [m, setM] = useState(2);
  const [preset, setPreset] = useState('bad');
  const [round, setRound] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const initialPolicy = INITIAL_POLICY_PRESETS[preset].policy;

  const comparison = useMemo(
    () => compareAlgorithms(MDP, initialPolicy, discount, m),
    [initialPolicy, discount, m],
  );
  const { exact, modified, modifiedInPlace, value, iterativeEvaluation, exactInitial } = comparison;
  const selectedRound = Math.min(round, exact.history.length - 1);
  const snapshot = exact.history[selectedRound];

  const mSweep = useMemo(() => [1, 2, 3, 5, 10, 20].map((sweeps) => {
    const run = runModifiedPolicyIteration(MDP, initialPolicy, discount, { m: sweeps });
    return [sweeps, run.rounds, run.sweeps, int(run.transitions), run.policyStableRound];
  }), [initialPolicy, discount]);

  const gammas = useMemo(
    () => gammaSweep(MDP, INITIAL_POLICY_PRESETS.bad.policy, [0.5, 0.9, 0.99, 0.999], m),
    [m],
  );

  const equivalence = useMemo(() => {
    const greedyZero = greedyPolicy(MDP, zeroValues(MDP), discount);
    const modifiedOne = runModifiedPolicyIteration(MDP, greedyZero, discount, { m: 1 });
    const vi = runValueIteration(MDP, discount);
    let maxDiff = 0;
    const length = Math.min(modifiedOne.valueHistory.length, vi.valueHistory.length);
    for (let i = 0; i < length; i += 1) {
      maxDiff = Math.max(maxDiff, maxValueError(MDP, modifiedOne.valueHistory[i], vi.valueHistory[i]));
    }
    const badOne = runModifiedPolicyIteration(MDP, INITIAL_POLICY_PRESETS.bad.policy, discount, { m: 1 });
    return { greedyZero, modifiedOne, vi, maxDiff, badOne };
  }, [discount]);

  const scaling = useMemo(() => scalingTable([5, 10, 20, 50, 100], 0.99, 1), []);
  const tie = useMemo(() => tieOscillationLab(discount), [discount]);

  const exactWork = exact.totalFlops + 2 * exact.improvementTransitions;
  const rows = [
    ['Exact policy iteration', exact.rounds, '— (linear solve)', int(exactWork), exact.rounds, '0'],
    [`Modified PI, m=${m} sweeps`, modified.rounds, modified.sweeps, int(2 * modified.transitions), modified.policyStableRound, sci(comparison.modifiedError)],
    [`Modified PI, m=${m}, in-place`, modifiedInPlace.rounds, modifiedInPlace.sweeps, int(2 * modifiedInPlace.transitions), modifiedInPlace.policyStableRound, sci(maxValueError(MDP, modifiedInPlace.values, exact.values))],
    ['Value iteration', '—', value.sweeps, int(2 * value.transitions), value.policyStableSweep, sci(comparison.valueError)],
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Dynamic programming</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Policy Iteration: evaluation does not have to be exact</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Exact policy iteration evaluates a policy by solving the linear system
          {' '}<span className="font-mono">(I − γP<sup>π</sup>) V<sup>π</sup> = r<sup>π</sup></span>, then improves it greedily.
          The policy improvement theorem says each exact round is at least as good as the last, in every state,
          and with finitely many deterministic policies it must terminate. But evaluation can also be truncated
          to m sweeps — modified policy iteration — and the family between m=1 and exact evaluation is
          generalised policy iteration (GPI). All four variants below run on the same MDP, from the same
          initial policy, to the same residual tolerance (10<sup>−6</sup>). Work is counted in multiply-adds:
          one transition evaluation counts 2, a dense solve counts its elimination inner loop.
        </p>
      </section>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 md:grid-cols-3">
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Discount γ: {discount.toFixed(3)}
          <input type="range" min="0" max="0.999" step="0.001" value={discount}
            onChange={(event) => { setDiscount(Number(event.target.value)); setRound(0); }} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Evaluation sweeps per round, m: {m}
          <input type="range" min="1" max="20" step="1" value={m}
            onChange={(event) => setM(Number(event.target.value))} />
        </label>
        <label className="grid gap-2 text-sm font-bold text-slate-700">
          Initial policy
          <select value={preset} onChange={(event) => { setPreset(event.target.value); setRound(0); }}
            className="rounded-lg border border-slate-300 px-3 py-2">
            {Object.entries(INITIAL_POLICY_PRESETS).map(([key, item]) => (
              <option key={key} value={key}>{item.label}</option>
            ))}
          </select>
        </label>
      </section>

      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Exact PI rounds" value={exact.rounds} detail={`${exact.distinctPolicies} distinct policies visited, at most 2³ = 8 exist`} />
        <Stat label="Modified PI sweeps" value={modified.sweeps} detail={`policy already stable from round ${modified.policyStableRound}`} />
        <Stat label="Value iteration sweeps" value={value.sweeps} detail={`greedy policy stable from sweep ${value.policyStableSweep}`} />
        <Stat label="κ∞(I − γP^π)" value={fmt(exactInitial.conditionInf, 1)} detail="condition number for the initial policy" />
      </div>

      <Section title="Same MDP, same start, four evaluation depths">
        <Table
          head={['Algorithm', 'Rounds', 'Eval sweeps', 'Work (mult-adds)', 'Policy stable at', 'Max |V − V*|']}
          rows={rows}
        />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Exact PI takes the fewest rounds but pays a linear solve each round. Modified PI and value iteration
          find the optimal <em>policy</em> almost immediately here and then spend most sweeps polishing values
          to the residual tolerance — policy stability and value convergence are different events, and stopping
          rules that conflate them either waste sweeps or stop with wrong values. In-place (Gauss–Seidel)
          evaluation sweeps use fresh values within the sweep and need fewer of them; asynchronous GPI still
          converges as long as every state keeps being updated.
        </p>
      </Section>

      <Section title="Exact rounds: monotone improvement, finite termination">
        <div className="mb-4 flex flex-wrap gap-2">
          {exact.history.map((item, index) => (
            <button key={item.round} type="button" onClick={() => setRound(index)}
              className={`rounded-lg border px-3 py-2 text-sm font-bold ${selectedRound === index ? 'border-orange-500 bg-orange-50 text-orange-900' : 'border-slate-200 text-slate-700'}`}>
              Round {index + 1}{item.stable ? ' · stable' : ''}
            </button>
          ))}
        </div>
        <Table
          head={['Round', 'Policy (Start/Bridge/Trap)', 'V(Start)', 'V(Bridge)', 'V(Trap)', 'Worst-state ΔV vs last round', 'Actions changed']}
          rows={exact.history.map((item) => [
            item.round + 1,
            STATES.map((state) => item.policy[state]).join(' / '),
            fmt(item.values.Start), fmt(item.values.Bridge), fmt(item.values.Trap),
            item.minValueDelta === null ? '—' : `+${fmt(item.minValueDelta)}`,
            item.changes.length,
          ])}
        />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The worst-state ΔV column never goes negative: that is the policy improvement theorem, checked
          numerically. A stable policy is greedy with respect to its own exact values, so it satisfies the
          Bellman optimality equation and is optimal. Goal is truly terminal, V(Goal) = 0, reward paid on entry.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {STATES.map((state) => (
            <div key={state} className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm">
              <strong className="text-slate-950">{state}</strong>
              <div className="mt-1 text-slate-700">π(s): <strong>{snapshot.policy[state]}</strong> · V<sup>π</sup>(s) = {fmt(snapshot.values[state])}</div>
              <div className="text-slate-600">exact-solve residual {sci(snapshot.residual)} · κ∞ {fmt(snapshot.conditionInf, 1)}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="The linear system, and why γ near 1 hurts iterative evaluation">
        <p className="text-sm leading-6 text-slate-700">
          For the initial policy at γ = {discount.toFixed(3)}, (I − γP<sup>π</sup>) and r<sup>π</sup> are:
        </p>
        <div className="mt-3 overflow-x-auto font-mono text-sm text-slate-800">
          {exactInitial.matrix.map((row, i) => (
            <div key={i}>[{row.map((cell) => fmt(cell, 3).padStart(7)).join(' ')} ] · V = {fmt(exactInitial.rewardVector[i], 3)}&nbsp;&nbsp;({exactInitial.states[i]})</div>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The exact solve leaves residual {sci(exactInitial.residual)}. Iterative evaluation of the same policy
          took {iterativeEvaluation.iterations} sweeps
          {iterativeEvaluation.converged ? ' to reach 10⁻⁸.' : ' and hit the 500-sweep cap without reaching 10⁻⁸.'}
          {' '}The bad initial policy waits in Trap forever — an improper policy — so P<sup>π</sup> has eigenvalue 1 and
          κ∞ = (1 + γ)/(1 − γ) exactly: {fmt(exactInitial.conditionInf, 1)} here, infinite at γ = 1, where the
          system is singular and V<sup>π</sup> does not exist. Conditioning is a property of the policy being
          evaluated, not just of γ: the optimal policy terminates, so its system stays tame.
        </p>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Sweep m: rounds fall, total sweeps do not">
          <Table
            head={['m', 'Rounds', 'Total sweeps', 'Transition evals', 'Policy stable round']}
            rows={mSweep}
          />
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Larger m buys fewer improvement rounds at roughly constant total sweeps on this MDP — the work
            moves between phases, it does not vanish. Evaluation need not be exact; it needs to be good
            enough that improvement steps point the right way, and warm-started values carry across rounds.
          </p>
        </Section>

        <Section title="γ sweep (bad initial policy)">
          <Table
            head={['γ', 'Exact rounds', 'κ∞ initial', 'Iterative eval sweeps', `Modified m=${m} sweeps`, 'VI sweeps']}
            rows={gammas.map((row) => [
              row.discount, row.exactRounds, fmt(row.conditionInf, 0),
              row.iterativeEvalConverged ? row.iterativeEvalSweeps : `${row.iterativeEvalSweeps} (cap, unconverged)`,
              row.modifiedSweeps, row.valueSweeps,
            ])}
          />
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Exact rounds barely move with γ; iterative evaluation of the improper policy explodes, because its
            contraction factor is γ itself. Modified PI and VI grow only mildly because improvement quickly replaces
            the improper policy with a terminating one.
          </p>
        </Section>
      </div>

      <Section title="Is value iteration just modified PI with m=1? Precisely: sometimes">
        <p className="text-sm leading-6 text-slate-700">
          With initial policy greedy with respect to V₀ = 0 ({STATES.map((s) => equivalence.greedyZero[s]).join(' / ')}),
          m=1 modified PI and value iteration produce <strong>identical</strong> value trajectories
          (max difference {sci(equivalence.maxDiff)} over {equivalence.vi.sweeps} sweeps): each evaluation sweep
          evaluates the policy that was greedy for the previous values, which is exactly the optimality backup.
          From the bad initial policy they differ from the first sweep — modified PI evaluates
          risk/reset/wait (Bridge value {fmt(equivalence.badOne.valueHistory[1].Bridge, 2)} after one sweep)
          while VI backs up the best action ({fmt(equivalence.vi.valueHistory[1].Bridge, 2)}).
          So VI is the m=1 end of GPI only when the policy starts greedy for the initial values; in general
          GPI is the family, and where you sit in it is a work-allocation choice.
        </p>
      </Section>

      <Section title="Scaling: dense solve O(n³) against sparse sweeps (chain MDP, γ = 0.99)">
        <Table
          head={['States n', 'Exact rounds', 'Exact solve mult-adds', 'Modified m=1 sweeps', 'Modified transition evals', 'VI sweeps', 'Transitions / sweep']}
          rows={scaling.map((row) => [
            row.n, row.exactRounds, int(row.exactSolveFlops), row.modifiedSweeps,
            int(row.modifiedTransitions), row.valueSweeps, row.transitionsPerSweep,
          ])}
        />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          On a 100-state chain, exact PI needs only {scaling[scaling.length - 1].exactRounds} rounds but
          {' '}{int(scaling[scaling.length - 1].exactSolveFlops)} dense-solve multiply-adds, against
          {' '}{int(scaling[scaling.length - 1].modifiedTransitions)} transition evaluations for m=1 modified PI.
          Policy iteration is not always faster: few rounds × expensive rounds can lose to many cheap sweeps,
          especially when each state touches few successors. The honest caveat runs the other way too — this
          chain is tridiagonal, so a sparse direct solver would crush the dense O(n³) count; the comparison
          is dense-exact against sparse-iterative, which is the choice most implementations actually face.
        </p>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Tie handling: switching on ties oscillates">
          <p className="text-sm leading-6 text-slate-700">
            One state, two identical self-loop actions, exact value {fmt(tie.value, 2)} either way.
            Improvement that keeps the incumbent on ties: {tie.keep.join(' → ')}.
            Improvement that switches on ties: {tie.switchOnTie.join(' → ')} — forever, with zero value change.
            Finite termination needs a tie rule; approximate evaluation can cycle the same way when two
            actions are within evaluation error of each other.
          </p>
        </Section>

        <Section title="Check: is policy iteration always faster than value iteration?">
          <p className="text-sm leading-6 text-slate-700">
            A colleague says: “Policy iteration converges in a handful of rounds, so it is always the faster
            planner, and evaluation must be exact or improvement is meaningless.” Both halves?
          </p>
          <button type="button" onClick={() => setRevealed((shown) => !shown)}
            className="mt-3 rounded-lg border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-bold text-orange-900">
            {revealed ? 'Hide answer' : 'Reveal answer'}
          </button>
          {revealed && (
            <p className="mt-3 text-sm leading-6 text-slate-700">
              <CheckCircle2 className="mr-2 inline text-orange-600" size={16} />
              Neither. Rounds are not work: each exact round is a dense O(n³) solve, and on the 100-state
              chain that is ~13× the multiply-adds of m=1 modified PI despite 8 rounds against 177 sweeps.
              And truncated evaluation is modified PI, a legitimate GPI point — on this MDP m=1 reaches the
              optimal policy and the same residual tolerance; exactness buys the monotone-improvement
              guarantee and finite termination, not correctness of the destination.
            </p>
          )}
        </Section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button"
          onClick={() => { setDiscount(POLICY_ITERATION_DEFAULTS.discount); setM(2); setPreset('bad'); setRound(0); }}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
          <RefreshCw size={16} /> Reset
        </button>
        <p className="text-sm text-slate-600">
          <GitBranch className="mr-1 inline text-orange-600" size={15} />
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/mdp-formalism">MDP formalism</a> ·{' '}
          <a className="font-bold underline" href="/animation/value-iteration">Value iteration</a> ·{' '}
          <a className="font-bold underline" href="/animation/rl-foundations">RL foundations</a> ·{' '}
          <a className="font-bold underline" href="/animation/q-learning">Q-learning</a> ·{' '}
          <a className="font-bold underline" href="/animation/reward-shaping">Reward shaping</a>
        </p>
      </div>

      <AssessmentPanel lessonId="policy-iteration" title="Policy iteration check" />
    </div>
  );
}
