import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { ACTIONS, buildOfflineLab } from './offlineRlModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const ARROWS = ['←', '→', '⇥'];

export default function OfflineRl() {
  const [quality, setQuality] = useState('medium');
  const [alpha, setAlpha] = useState(0.05);
  const [episodes, setEpisodes] = useState(200);
  const [seed, setSeed] = useState(7);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(
    () => buildOfflineLab({ quality, alpha, episodes, seed }),
    [quality, alpha, episodes, seed],
  );

  const methodText = lab.methods
    .map((m) => `${m.name}: ${fmt(m.value, 2)}`)
    .join(' · ');
  const alphaText = lab.alphaSweep
    .map((r) => `α=${r.alpha}: value ${fmt(r.value, 2)}, inflation ${fmt(r.inflation, 2)}`)
    .join(' · ');
  const qualityText = lab.qualitySweep
    .map((r) => `${r.quality}: behaviour ${fmt(r.behaviourValue, 2)}, BC ${fmt(r.bcValue, 2)}, CQL ${fmt(r.cqlValue, 2)}`)
    .join(' · ');
  const historyText = lab.naive.history
    .filter((_, i) => [0, 4, 9, 24].includes(i))
    .map((h) => `iter ${h.iteration}: Q̂(6,leap) ${fmt(h.leapQ6, 2)}`)
    .join(' · ');

  const cellW = 92;
  const cellH = 74;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Offline RL"
        title="The dataset cannot correct you"
        note="A 7-state chain (goal +1, cliff −1, step −0.05, leap +2 at landing cost −0.35, discount 0.95) whose exact optimum is known, and a fixed dataset whose behaviour policy never leaps — so leap is out of distribution everywhere. Q is linear in [1, s/6, delta/2, isLeap]; the delta feature extrapolates 'further is better' onto the unseen action. Behaviour cloning, naive fitted Q, a CQL-style penalty and a behaviour constraint all train on the same seeded dataset and are priced exactly in the true MDP. Disclosed simplifications: 1-D deterministic chain, linear Q, no reward noise; real offline RL adds function approximation over images, stochastic dynamics and coverage that varies smoothly instead of ending at a cliff edge. Neighbours: q-learning, model-based-rl-mcts, rl-exploration."
      >
        <Steps items={[
          { title: 'Offline means no corrections', body: 'The dataset is fixed. Whatever the learned policy does outside it, no new transition arrives to say it was wrong — the feedback loop that saves online RL is gone.', pass: true },
          { title: 'The bootstrap max hunts for errors', body: 'Fitted Q targets use max over actions at the next state, including actions the data never took. Function approximation gives those actions extrapolated values, and the max selects the most optimistic error.', pass: true },
          { title: 'Pessimism or constraint', body: 'CQL-style penalties push down Q for actions the behaviour policy would not take; behaviour constraints refuse to consider them at all. Both trade the chance of discovering something better for not falling off the cliff.', pass: true },
          { title: 'Stitching is the prize', body: 'Dynamic programming can combine the first half of one trajectory with the second half of another, reaching returns no single trajectory achieved — if coverage connects the pieces.', pass: true },
        ]}
        />
        <svg viewBox={`0 ${0} ${9 * cellW} ${cellH + 30}`} className="w-full" role="img" aria-label="Chain of states with dataset coverage and naive versus true leap values">
          {Array.from({ length: 9 }, (_, s) => {
            const isGoal = s === 7;
            const isCliff = s === 8;
            const fill = isGoal ? '#f2c94c' : isCliff ? '#e8a0b4' : '#eef3fa';
            return (
              <g key={s}>
                <rect x={s * cellW + 1} y={1} width={cellW - 2} height={cellH - 2} fill={fill} stroke="#94a3b8" />
                <text x={s * cellW + cellW / 2} y={24} textAnchor="middle" fontSize="15" fill="#1e293b">
                  {isGoal ? 'goal +1' : isCliff ? 'cliff −1' : `state ${s}`}
                </text>
                <text x={s * cellW + cellW / 2} y={44} textAnchor="middle" fontSize="11" fill="#475569">
                  {s < 7 ? `data ←${lab.counts[s][0]} →${lab.counts[s][1]} ⇥${lab.counts[s][2]}` : ''}
                </text>
                <text x={s * cellW + cellW / 2} y={62} textAnchor="middle" fontSize="11" fill="#475569">
                  {s < 7 ? `naive picks ${ARROWS[lab.naive.policy[s]]} · true best ${ARROWS[lab.optimal.policy[s]]}` : ''}
                </text>
              </g>
            );
          })}
          <text x={4} y={cellH + 20} fontSize="12" fill="#334155">
            {`Coverage ${lab.coveredPairs}/${lab.totalPairs} state-action pairs; leap appears 0 times. At state 6 naive Q̂(leap) = ${fmt(lab.naive.Q[6][2], 2)} against true ${fmt(lab.optimal.Q[6][2], 2)} — the extrapolated action looks best exactly where it is fatal.`}
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Dataset quality
            <select value={quality} onChange={(event) => setQuality(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="expert">Expert behaviour (95% advance)</option>
              <option value="medium">Medium behaviour (70% advance)</option>
              <option value="random">Random behaviour (50% advance)</option>
            </select>
          </label>
          <Slider label="CQL penalty alpha" value={alpha} min={0} max={1} step={0.01} format={(v) => v.toFixed(2)}
            help="Weight on logsumexp Q minus behaviour Q. Zero is naive fitted Q." onChange={setAlpha} />
          <Slider label="Dataset episodes" value={episodes} min={20} max={500} step={10} format={(v) => v.toFixed(0)}
            help="More of the same behaviour: coverage of leap stays exactly zero at any size." onChange={setEpisodes} />
          <Slider label="Seed" value={seed} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="All methods share this seeded dataset; only the algorithm differs." onChange={setSeed} />
        </div>

        <Readouts columns={3} items={[
          {
            label: `Exact policy values on this dataset (optimum ${fmt(lab.optimal.startValue, 2)})`,
            value: methodText,
            detail: `Naive fitted Q chooses the never-seen leap in ${lab.naive.oodChosen} of 7 states and falls off the cliff, worth about −2.16 against the optimum 0.43. The CQL-style penalty and the behaviour constraint both recover the optimal policy on the same data. Behaviour cloning copies the majority action, which here happens to be optimal — change quality to random and it loops forever instead.`,
          },
          {
            label: 'Q inflation: max Q̂ − Q* over all state-actions',
            value: `naive ${fmt(lab.naive.inflation, 2)} · CQL ${fmt(lab.cql.inflation, 2)} · constrained ${fmt(lab.constrained.inflation, 2)}`,
            detail: 'The constraint fixes the policy without fixing Q: its values are just as inflated, it simply never argmaxes over the inflated action. The penalty fixes Q itself, pushing the leap coefficient down until Q̂(6,leap) is honestly negative. Ask which object your method actually repairs.',
          },
          {
            label: 'Inflation is bootstrapped, iteration by iteration',
            value: historyText,
            detail: 'Each fitted-Q iteration targets the max over next actions, so the extrapolated leap value feeds the targets that train the next Q. The error is not in the first regression; it compounds through the backup, which is why offline divergence gets worse with more training, not better.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Penalty sweep (same dataset)',
            value: alphaText,
            detail: 'Even alpha 0.01 flips the policy back to advance everywhere. But alpha 1 re-inflates Q from the other side: the penalty term rewards raising behaviour-action Q, so data values overshoot truth by about 0.54. Pessimism has a dose, and the dose that fixes the policy is not the dose that makes Q honest.',
          },
          {
            label: 'Dataset quality sweep',
            value: qualityText,
            detail: 'Behaviour value falls from 0.38 (expert) to −0.63 (random), and BC falls off a cliff with it: majority-vote cloning of random data loops between states forever, worth −1.00. CQL and the constraint recover the optimum from every quality, because dynamic programming revalues the transitions instead of copying their frequencies. Naive fitted Q fails identically on all three — better data does not fix extrapolation.',
          },
          {
            label: 'Stitching: no trajectory reaches the goal',
            value: `BC ${fmt(lab.stitch.bcValue, 2)} · naive ${fmt(lab.stitch.naiveValue, 2)} · CQL ${fmt(lab.stitch.cqlValue, 2)} · constrained ${fmt(lab.stitch.constrainedValue, 2)}`,
            detail: `Half the trajectories start at 0 and are turned back at state 3; half start at 4. Trajectories from start to goal: ${lab.stitch.trajectoriesToGoal}. BC retreats at state 3 (the majority action there) and loops, worth −1.00. Offline DP stitches the halves through the value at state 4 and recovers the optimum 0.43 — returns no demonstrator achieved. That is the entire case for offline RL over cloning.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Coverage gap: delete every transition out of state 3',
            value: `naive ${fmt(lab.gap.naiveValue, 2)} · CQL ${fmt(lab.gap.cqlValue, 2)} · constrained ${fmt(lab.gap.constrainedValue, 2)}`,
            detail: `With no data at state 3 the constraint has no support to constrain to, and its fallback argmax picks the leap (${ACTIONS[lab.gap.constrainedPolicy[3]]}), worth ${fmt(lab.gap.constrainedValue, 2)} instead of 0.43. The penalty plus feature generalisation still advances correctly. Coverage is not a detail: every offline method has a defined behaviour only where the data, or its generalisation, reaches.`,
          },
          {
            label: 'What more data cannot buy',
            value: `${lab.dataSize} transitions · leap coverage 0 · naive value ${fmt(lab.naive.value, 2)}`,
            detail: 'Raise episodes to 500: the dataset grows, the leap count stays zero, and naive fitted Q still leaps off the cliff. Offline RL failures are usually coverage failures wearing a dataset-size costume. The fix is pessimism, constraint, or different data — not more of the same data.',
          },
          {
            label: 'The price of pessimism',
            value: `CQL leap coefficient ${fmt(lab.cql.weights[3], 2)} · constrained OOD choices ${lab.constrained.oodChosen}`,
            detail: 'Here leap really is bad, so pessimism is free. If leap were secretly optimal, the same penalty and constraint would refuse to discover it: offline methods cannot distinguish "unseen because bad" from "unseen because nobody tried". That ambiguity is priced into every offline algorithm choice.',
          },
        ]}
        />
        <Formula lines={[
          'Fitted Q: regress Q(s,a) onto r + γ max_a′ Q(s′,a′) over dataset transitions only — the max ranges over actions the data may never contain',
          'CQL-style: add α · ( logsumexp_a Q(s,a) − E_{a∼behaviour} Q(s,a) ) to the regression loss',
          'Behaviour constraint: bootstrap and argmax only over actions with data support at that state',
          'Extrapolation error: Q̂(s,a) − Q*(s,a) for (s,a) outside the data; the max operator selects its most positive value',
        ]}
        />
        <Note tone="accent" label="Check" title="Your offline agent leaps off a cliff it never saw. Will collecting ten times more of the same behaviour data fix it?">
          <p>{showAnswer
            ? 'No. Leap coverage stays exactly zero at any dataset size, the delta feature still extrapolates "further is better" onto it, and the bootstrap max still selects it — naive value stays about −2.16 from expert, medium and random data alike. What fixes it here is changing the algorithm, not the amount: a CQL-style penalty (even alpha 0.01) pushes Q̂(leap) honestly negative, and a behaviour constraint refuses the unseen action outright. More data only helps if it changes coverage.'
            : 'Check the coverage count, the quality sweep and what happens when you raise episodes before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../q-learning">Q-learning</a>,{' '}
          <a href="../model-based-rl-mcts">model-based RL / MCTS</a> and{' '}
          <a href="../rl-exploration">exploration vs exploitation</a>.
        </p>
      </Plate>
    </div>
  );
}
