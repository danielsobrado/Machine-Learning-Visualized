import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  ACTIONS, CLIFFS, GOAL, HEIGHT, PHANTOM, START, WIDTH,
  buildPlanningLab, cellXY,
} from './planningModel.js';

const ARROWS = ['↑', '→', '↓', '←'];
const fmt = (v, d = 3) => v.toFixed(d);

export default function ModelBasedRlMcts() {
  const [planningSteps, setPlanningSteps] = useState(5);
  const [simulations, setSimulations] = useState(200);
  const [c, setC] = useState(1.4);
  const [samplesPerPair, setSamplesPerPair] = useState(3);
  const [corrupt, setCorrupt] = useState(false);
  const [corruptDepth, setCorruptDepth] = useState(6);
  const [seed, setSeed] = useState(7);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(() => buildPlanningLab({
    planningSteps, simulations, c, samplesPerPair, corruptDepth, corrupt, seed,
  }), [planningSteps, simulations, c, samplesPerPair, corruptDepth, corrupt, seed]);

  const { optimal } = lab;
  const mcts = lab.currentMcts;
  const learnedText = lab.learnedSweep
    .map((r) => `${r.samplesPerPair}/pair: TV ${fmt(r.meanTV, 3)}, regret ${fmt(r.meanRegret, 3)}`)
    .join(' · ');
  const compoundText = lab.compounding
    .map((r) => `h${r.horizon}: ${fmt(r.maxError, 3)}`)
    .join(' · ');
  const dynaText = lab.dynaSweep
    .map((run) => `${run.planningSteps} planning: ${run.checkpoints.map((p) => `${p.step}→${fmt(p.policyValue, 2)}`).join(', ')}`)
    .join(' · ');
  const budgetText = lab.mctsBudget
    .map((r) => `${r.simulations} sims: ${(r.optimalShare * 100).toFixed(0)}% optimal`)
    .join(' · ');
  const cText = lab.mctsCSweep
    .map((r) => `c=${r.c}: ${(r.optimalShare * 100).toFixed(0)}% optimal, cliff visits ${(r.cliffVisitShare * 100).toFixed(1)}%`)
    .join(' · ');
  const corruptText = lab.corruptDepths
    .map((r) => `${r.depth} sweeps: picks ${ACTIONS[r.chosen]}, true ${fmt(r.trueValue, 2)}`)
    .join(' · ');
  const corruptMctsText = lab.corruptMcts
    .map((r) => `${r.simulations} sims: cliff chosen ${(r.cliffShare * 100).toFixed(0)}%, true ${fmt(r.meanChosenTrueQ, 2)}`)
    .join(' · ');
  const northBias = lab.rolloutBias[0];

  const cellW = 92;
  const cellH = 62;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Model-based RL / MCTS"
        title="Planning amplifies the model, errors included"
        note="One tabular cliff grid (5×4, goal +1, cliff −1, step −0.02, discount 0.95, 10% total slip) whose exact optimum is known by value iteration, so Dyna-Q, learned-model planning and UCT search are all priced against ground truth. Disclosed simplifications: tabular states, no function approximation, the simulator is the true MDP except where a learned or corrupted model is the experiment, Dyna planning updates are expected updates under a count model, and MCTS rollouts are random or a hand-written heuristic — not the learned policy/value networks of AlphaZero-style search. Neighbours: value-iteration, q-learning, rl-exploration."
      >
        <Steps items={[
          { title: 'A model turns experience into rehearsals', body: 'Learn transition counts once, then plan inside them for free: Dyna-Q interleaves real steps with simulated updates, and MCTS rehearses whole trajectories from the current state before acting.', pass: true },
          { title: 'Rehearsals compound model error', body: 'Each simulated step trusts the model again. Per-step transition error compounds over the rollout horizon until discounting saturates it — the simulation lemma prices that growth.', pass: true },
          { title: 'Search allocates its budget by UCB', body: 'UCT balances the mean return of an action against an exploration bonus that shrinks with visits. The constant c has units of return: too small locks onto early noise.', pass: true },
          { title: 'The optimiser exploits the model, not the world', body: 'Planning harder finds whatever the model believes is best, including its mistakes. A phantom shortcut gets more attractive, not less, as depth and simulations grow.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${WIDTH * cellW} ${HEIGHT * cellH + 28}`} className="w-full" role="img" aria-label="Cliff grid with exact optimal values and policy arrows">
          {Array.from({ length: WIDTH * HEIGHT }, (_, s) => {
            const [x, y] = cellXY(s);
            const isCliff = CLIFFS.includes(s);
            const isGoal = s === GOAL;
            const isStart = s === START;
            const fill = isGoal ? '#f2c94c' : isCliff ? '#e8a0b4' : '#eef3fa';
            return (
              <g key={s}>
                <rect x={x * cellW + 1} y={y * cellH + 1} width={cellW - 2} height={cellH - 2} fill={fill} stroke="#94a3b8" />
                <text x={x * cellW + cellW / 2} y={y * cellH + 26} textAnchor="middle" fontSize="17" fill="#1e293b">
                  {isGoal ? 'goal +1' : isCliff ? (corrupt && s === PHANTOM ? 'phantom +1.5?' : 'cliff −1') : `${ARROWS[optimal.policy[s]]} ${fmt(optimal.V[s], 2)}`}
                </text>
                <text x={x * cellW + cellW / 2} y={y * cellH + 46} textAnchor="middle" fontSize="11" fill="#475569">
                  {isStart ? 'start · exact V* and optimal action' : isCliff && corrupt ? 'believed passable' : ''}
                </text>
              </g>
            );
          })}
          <text x={4} y={HEIGHT * cellH + 20} fontSize="12" fill="#334155">
            {`Exact optimum keeps a row of margin: V*(start) = ${fmt(optimal.startValue)} via ${ACTIONS[optimal.policy[START]]}; east into the cliff is worth ${fmt(optimal.Q[START][1])}. Hugging the cliff edge is faster but a southward slip ends the episode.`}
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Dyna planning steps per real step" value={planningSteps} min={0} max={50} step={1} format={(v) => v.toFixed(0)}
            help="0 is plain Q-learning. Planning updates rehearse the count model; environment steps are what cost." onChange={setPlanningSteps} />
          <Slider label="MCTS simulations" value={simulations} min={10} max={1000} step={10} format={(v) => v.toFixed(0)}
            help="UCT simulations from the start state before choosing an action (most-visited root action wins)." onChange={setSimulations} />
          <Slider label="Exploration constant c" value={c} min={0.05} max={3} step={0.05} format={(v) => v.toFixed(2)}
            help="UCB bonus scale, in units of return. Returns here span about −1 to +1, so textbook √2 is not automatically right." onChange={setC} />
          <Slider label="Learned model: transitions per state-action pair" value={samplesPerPair} min={1} max={100} step={1} format={(v) => v.toFixed(0)}
            help="Count-based model from uniform coverage (disclosed); unseen slips get probability zero, no smoothing." onChange={setSamplesPerPair} />
          <Slider label="Corrupted-model planning sweeps" value={corruptDepth} min={0} max={10} step={1} format={(v) => v.toFixed(0)}
            help="Value-iteration sweeps inside a model that believes the cliff is passable floor with a phantom treasure." onChange={setCorruptDepth} />
          <Slider label="Seed" value={seed} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="Sweeps average 24 paired seeds; the single runs below replay from this seed." onChange={setSeed} />
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            MCTS simulator
            <select value={corrupt ? 'corrupt' : 'true'} onChange={(event) => setCorrupt(event.target.value === 'corrupt')} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="true">True simulator</option>
              <option value="corrupt">Corrupted model (phantom shortcut)</option>
            </select>
          </label>
        </div>

        <Readouts columns={3} items={[
          {
            label: `This MCTS run (${corrupt ? 'corrupted' : 'true'} simulator)`,
            value: `chooses ${ACTIONS[mcts.chosen]} · true Q ${fmt(mcts.chosenTrueQ)} vs optimal ${fmt(optimal.startValue)}`,
            detail: `Root visits ${mcts.rootStats.map((s) => `${ACTIONS[s.action]}:${s.visits}`).join(' ')} over ${simulations} simulations at c=${c.toFixed(2)}, ${mcts.nodeCount} tree nodes. Root means ${mcts.rootStats.map((s) => `${ACTIONS[s.action]}:${s.mean === null ? '—' : fmt(s.mean, 2)}`).join(' ')} price the exploration policy inside the tree, not Q* — exact Q* is ${optimal.Q[START].map((v, a) => `${ACTIONS[a]}:${fmt(v, 2)}`).join(' ')}.`,
          },
          {
            label: 'MCTS budget sweep (true simulator, 24 seeds)',
            value: budgetText,
            detail: 'North beats west by only about 0.04 in exact Q*, so identification is a real statistical problem at small budgets; by 1000 simulations UCT finds the optimum essentially always. The budget is compute per decision, spent before acting.',
          },
          {
            label: 'Exploration constant sweep (200 simulations)',
            value: cText,
            detail: 'Too-small c locks onto whichever action got lucky first and rarely prices the others. Larger c spends more simulations confirming the cliff is bad — waste that is also insurance. c must be set against the return scale, not copied from a [0,1]-reward textbook.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Dyna-Q vs Q-learning (paired streams, exact policy value)',
            value: dynaText,
            detail: `Identical pre-generated environment randomness at every step count; only planning updates differ. At 200 environment steps the exact value of the greedy policy is about −0.50 with no planning, −0.03 with 5 planning steps and +0.23 with 50 (optimum ${fmt(optimal.startValue, 2)}). Planning buys sample efficiency with compute, and the gap closes as real experience accumulates. This run: ${planningSteps} planning steps, final greedy policy value ${fmt(lab.currentDyna.curve.at(-1).policyValue)} after 800 steps.`,
          },
          {
            label: 'Learned model: error and exact regret',
            value: learnedText,
            detail: `Mean total-variation distance to the true transitions falls steadily, and the policy planned in the learned model, priced exactly in the true MDP, recovers from regret about 0.23 at one transition per pair to about 0.004 at a hundred. The middle is noisy: one missing slip near the cliff can dominate regret even as average error falls. This model (${samplesPerPair}/pair): mean TV ${fmt(lab.currentModel.error.meanTV)}, believed start value ${fmt(lab.currentModel.regret.believedStartValue)}, true ${fmt(lab.currentModel.regret.trueStartValue)}, regret ${fmt(lab.currentModel.regret.regret)}.`,
          },
          {
            label: 'Error compounding over rollout horizon (per-step ε=0.1)',
            value: `max value error ${compoundText}`,
            detail: `Evaluating the optimal policy inside a model whose transitions are mixed 10% toward uniform: value error grows with horizon, then saturates as discounting and terminal states cap how wrong a long rollout can be. The simulation-lemma bound (reward error plus γ·TV·value-span, compounded) covers the measured error at every horizon but is loose — at horizon 32 it allows about ${fmt(lab.compounding.at(-1).bound, 1)} against a measured ${fmt(lab.compounding.at(-1).maxError, 2)}. With ε=0.02 the horizon-32 error is ${fmt(lab.compoundingSmall.at(-1).maxError, 3)} instead.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Rollout bias at the start (action N)',
            value: `true Q* ${fmt(northBias.trueQ)} · random rollout ${fmt(northBias.random)} · heuristic ${fmt(northBias.heuristic)}`,
            detail: 'A rollout estimates the value of the rollout policy, not the optimum. Random rollouts walk into the cliff and undervalue north by more than 1; the hand-written heuristic hugs the cliff edge, so it is biased too, by about 0.07. MCTS inherits whichever bias its leaf evaluation carries — in AlphaZero-style search a learned value network plays this role, with its own errors.',
          },
          {
            label: 'Corrupted model: planning depth',
            value: corruptText,
            detail: `Shallow planning cannot see the phantom treasure through the cliff and avoids the toll; from about 2 sweeps the shortcut is visible and every deeper plan commits east, believing ${fmt(lab.currentCorrupt.believedValue)} at ${corruptDepth} sweeps while the true value is ${fmt(lab.currentCorrupt.trueValue)}. More planning in a wrong model is worse, monotonically, once the error is within the horizon.`,
          },
          {
            label: 'Corrupted model: MCTS budget',
            value: corruptMctsText,
            detail: 'Search inside the corrupted simulator finds the phantom more reliably as simulations grow, so the chosen action gets worse in the true world — the optimiser’s curse with a budget knob. Switch the simulator control above to corrupted and raise simulations to watch the root visits move east.',
          },
        ]}
        />
        <Formula lines={[
          'Dyna-Q: real update Q(s,a) ← Q(s,a) + α[r + γ max Q(s′,·) − Q(s,a)], then n planning updates sampled from the learned model',
          'UCT: select argmax_a [ Q̄(s,a) + c · sqrt(ln N(s) / N(s,a)) ], expand one action, roll out, back up the discounted return',
          'Simulation lemma: |V − V̂| ≤ (ε_r + γ · ε_TV · span(V)) / (1 − γ) — per-step model error, compounded by the horizon',
          'Regret of planning in a model: V*(s) − V^π̂(s), where π̂ is greedy in the model and V^π̂ is priced in the true MDP',
        ]}
        />
        <Note tone="accent" label="Check" title="Your planner is choosing badly. Will doubling the planning depth and MCTS simulations fix it?">
          <p>{showAnswer
            ? 'Only if the model is right. With the true simulator, more simulations raised optimal-action identification from about 54% at 10 to 100% at 1000. In the corrupted model the same increase raised cliff choices from about 71% to 100% and dropped the true value to −0.85, and deeper value iteration switched from a safe action worth 0.40 to the phantom worth −0.85 while believing 1.21. Planning amplifies the model, errors included: fix the model, shorten the horizon, or price model uncertainty before buying more search.'
            : 'Compare the budget sweep on the true simulator with the corrupted-model depth and budget readouts before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../value-iteration">value iteration</a>,{' '}
          <a href="../q-learning">Q-learning</a> and{' '}
          <a href="../rl-exploration">exploration vs exploitation</a>.
        </p>
      </Plate>
    </div>
  );
}
