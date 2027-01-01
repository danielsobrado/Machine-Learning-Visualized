import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  TOY, bcCounts, buildImitationLab, errorAt, evaluatePolicy, runDagger,
} from './imitationModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));

export default function ImitationLearning() {
  const [horizon, setHorizon] = useState(TOY.horizon);
  const [epsFloor, setEpsFloor] = useState(TOY.epsFloor);
  const [rounds, setRounds] = useState(TOY.daggerRounds);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildImitationLab, []);

  const bc = useMemo(
    () => evaluatePolicy(bcCounts(), horizon, epsFloor),
    [horizon, epsFloor],
  );
  const dagger = useMemo(
    () => runDagger({ rounds, horizon, epsFloor }),
    [rounds, horizon, epsFloor],
  );
  const daggerLast = dagger[dagger.length - 1];
  const at = (h) => lab.horizonSweep.find((row) => row.horizon === h);
  const c = lab.confusion;

  const pathPoints = (path) => path.map((d, t) => (
    `${(30 + (t / (TOY.horizon - 1)) * 660).toFixed(1)},${(110 - d * 13).toFixed(1)}`
  )).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Imitation learning: behavioral cloning and DAgger"
        title="A 2% error rate is not a 2% problem"
        note={`Exact seeded toy, honestly disclosed: a planted lane-keeping gridworld, lateral offset d in {-${TOY.halfWidth}..${TOY.halfWidth}}, actions steer left, straight or right, and the exact expert policy always steers back to the centre lane. Expert demonstrations all sit in the centre lane, so the demo distribution supports exactly one state -- stark, and stated plainly. The learner is a planted error model, not a trained network: at a state with n aggregated expert labels its non-expert-action probability is epsFloor + (2/3 - epsFloor) * ${TOY.labelScale}/(${TOY.labelScale} + n), so an unlabelled state is a uniform guess and error decays toward the floor ${TOY.epsFloor} as labels accumulate. Behavioral cloning starts with ${TOY.demoLabels.toLocaleString()} labels at d = 0 and none elsewhere, giving measured error epsilon = ${fmt(lab.epsilon, 4)} under the expert distribution. Expected cost (per-step cost |d|, expert cost 0), off-support time and occupancy divergence are computed exactly by dynamic programming over the offset distribution; only DAgger aggregation rollouts (${TOY.rolloutsPerRound} per round, seed ${TOY.seed}) and the displayed trajectories are seeded samples, and the BC control spends the identical label budget at d = 0. Causal confusion below is exact probability arithmetic on a planted turn signal. Neighbours: RL foundations (the MDP this policy lives in), offline RL (learning from a fixed dataset with rewards, where the dataset also cannot correct you), and reward modelling (learning the objective instead of the actions).`}
      >
        <Steps items={[
          { title: 'Behavioral cloning is supervised learning on someone else\'s states', body: 'Imitation learning copies an expert: collect demonstrations of state-action pairs and train a policy by ordinary supervised learning -- behavioral cloning (BC). No reward, no exploration, no environment interaction. The catch is in the data distribution: training states come from the expert, but at deployment the learner visits states produced by its own earlier actions. That mismatch is covariate shift, and it is the whole subject of this lesson. On the planted toy the expert never leaves the centre lane, so BC trains on one state; a real expert covers more, but always far less than the learner can wander into. Validation error on held-out demonstrations measures performance under the expert distribution, which is not the distribution that decides deployment cost.', pass: true },
          { title: 'Compounding error: small epsilon, quadratic horizon', body: `BC's measured error under the expert distribution is epsilon = ${fmt(lab.epsilon, 4)} -- about 2.3% of actions wrong, which looks deployable. Exact DP says otherwise. Expected cost is ${fmt(at(10).cost, 2)} over T = 10 steps, ${fmt(at(25).cost, 2)} over 25, ${fmt(at(50).cost, 2)} over 50 and ${fmt(at(100).cost, 2)} over 100: cost per step grows from ${fmt(at(10).costPerStep, 2)} to ${fmt(at(100).costPerStep, 2)} instead of staying near epsilon. The mechanism is compounding: each mistake moves the learner to a state the expert never demonstrated, where its error is not epsilon but ${fmt(lab.unseenError, 2)} (a uniform guess), so one error buys many more. Ross and Bagnell's analysis bounds BC surrogate cost by O(epsilon T^2) against O(epsilon T) for interactive methods; measured cost here sits between the two scales at every horizon -- ${fmt(at(50).cost / at(50).linearBound, 1)}x the epsilon T scale at T = 50, under the epsilon T^2 = ${fmt(at(50).quadraticBound, 0)} scale, which itself exceeds the maximum possible cost ${TOY.halfWidth * 50} and so is vacuous as a guarantee at this horizon. The bound is a scaling warning, not a prediction.`, pass: true },
          { title: 'Covariate shift, measured', body: `The learner spends ${fmt(at(50).offSupport * 100, 1)}% of its time at offsets the expert never visits at T = 50, rising from ${fmt(at(10).offSupport * 100, 1)}% at T = 10 to ${fmt(at(100).offSupport * 100, 1)}% at T = 100, and ${fmt(at(50).everOff * 100, 0)}% of rollouts leave the demo support at least once within 50 steps. Mean total-variation distance between learner and expert occupancy equals the off-support fraction here (${fmt(at(50).meanTv, 3)} at T = 50) because expert occupancy is a point mass -- in general TV is the right divergence to report, since it bounds how much any bounded per-step cost can differ between the two distributions. This is why held-out demo accuracy is the wrong selection metric: it averages error over states the learner increasingly does not visit, and says nothing about error where it actually goes.`, pass: true },
          { title: 'DAgger: ask the expert about the states you actually visit', body: `DAgger (Dataset Aggregation) fixes the distribution, not the model class: roll out the current learner, ask the expert to label the states it visited, aggregate those labels with all previous data, retrain, repeat. On the toy, ${TOY.daggerRounds} rounds of ${TOY.rolloutsPerRound} rollouts cost ${daggerLast.queries.toLocaleString()} expert queries and cut exact expected cost from ${fmt(lab.dagger[0].cost, 2)} to ${fmt(daggerLast.cost, 2)}, with off-support time falling from ${fmt(lab.dagger[0].offSupport * 100, 1)}% to ${fmt(daggerLast.offSupport * 100, 1)}%. The paired control matters: BC given the identical ${daggerLast.queries.toLocaleString()} extra labels, all at d = 0 as more demonstrations would be, only reaches ${fmt(daggerLast.bcExtraCost, 2)}. Same label budget, same learner, different state distribution -- the gain is coverage of learner-visited states, not data volume. The price is real: an expert who can label arbitrary learner-visited states on demand, plus the safety problem of rolling out a half-trained learner to collect them.`, pass: true },
          { title: 'Causal confusion: the feature that copies the expert', body: `Covariate shift is not the only trap. Suppose demonstrations include a turn signal that the expert switches on when about to steer: it matches the expert action ${fmt(TOY.signalMatchDemo * 100, 0)}% of the time, while the genuine state feature identifies the right action ${fmt(TOY.stateAccuracy * 100, 0)}% of the time. BC minimises demo loss, so it clones the signal -- error ${fmt(c.signalDemoError, 2)} against ${fmt(c.stateDemoError, 2)} for the state feature. Now intervene: a different driver, a simulator, or the learner's own signal policy flips the correlation so the signal matches the expert action only ${fmt(TOY.signalMatchShifted * 100, 0)}% of the time. Signal-cloning error becomes ${fmt(c.signalShiftedError, 2)}; the state feature is untouched at ${fmt(c.stateShiftedError, 2)}. The signal was an effect of the expert's intention, not a cause of the right action, and BC cannot tell the difference from demonstrations alone. DAgger does not automatically fix this: if the signal is still generated by expert intention during aggregation, the confound survives aggregation. Fixes are causal, not statistical -- drop effect-features, randomise the signal during collection, or collect interventional data.`, pass: true },
          { title: 'Choosing: budget queries where the learner goes', body: `The decision is an expert-query budget allocation. Non-interactive BC is free of queries after demonstrations but pays compounding error that grows with horizon; DAgger spends queries to convert the scaling from quadratic-flavoured to linear-flavoured, with the first round buying most of it here (cost ${fmt(lab.dagger[0].cost, 2)} to ${fmt(lab.dagger[1].cost, 2)} for the first ${(TOY.rolloutsPerRound * TOY.horizon).toLocaleString()} queries, then diminishing returns to ${fmt(daggerLast.cost, 2)}). Drag the horizon and error floor below: at short horizons or tiny epsilon, BC's compounding may be acceptable and queries are wasted; at long horizons even epsilon = ${fmt(lab.epsilon, 3)} is ruinous without interaction. If no expert can label learner states, the alternatives are offline RL on logged data with rewards, reward modelling plus RL, or constraining deployment to stay near demo support -- each trades the query cost for a different assumption.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 230" className="w-full" role="img"
          aria-label={`Paired seeded trajectories over ${TOY.horizon} steps: expert stays in centre lane, behavioral cloning drifts to offset -4 and wanders, DAgger learner recovers to centre`}>
          <text x="30" y="20" fontSize="12.5" fill="#334155">
            {`Paired seeded trajectories (same uniform stream): offset by step, T = ${TOY.horizon}`}
          </text>
          {[-6, -3, 0, 3, 6].map((d) => (
            <g key={d}>
              <line x1="30" x2="690" y1={110 - d * 13} y2={110 - d * 13}
                stroke={d === 0 ? '#0f172a' : '#cbd5e1'} strokeWidth={d === 0 ? 1.4 : 0.7} />
              <text x="8" y={114 - d * 13} fontSize="11" fill="#64748b">{d}</text>
            </g>
          ))}
          <polyline points={pathPoints(lab.expertPath)} fill="none" stroke="#0f172a" strokeWidth="2" />
          <polyline points={pathPoints(lab.bcPath)} fill="none" stroke="#e11d48" strokeWidth="2" />
          <polyline points={pathPoints(lab.daggerPath)} fill="none" stroke="#059669" strokeWidth="2" />
          <text x="30" y="212" fontSize="12.5" fill="#334155">
            Black expert (centre lane) · red BC drifts off-support and wanders · green DAgger (after 6 rounds) recovers
          </text>
        </svg>

        <ControlBench label="Imitation bench">
          <Slider label="Horizon T" value={horizon} min={10} max={100} step={5}
            onChange={setHorizon} format={(v) => v.toFixed(0)}
            help="Compounding is a horizon effect: cost per step grows with T under BC." />
          <Slider label="Error floor (best achievable per-state error)" value={epsFloor} min={0} max={0.1} step={0.005}
            onChange={setEpsFloor} format={(v) => v.toFixed(3)}
            help="Error at a fully labelled state; unlabelled states stay uniform guesses." />
          <Slider label="DAgger rounds" value={rounds} min={0} max={10} step={1}
            onChange={setRounds} format={(v) => v.toFixed(0)}
            help={`Each round is ${TOY.rolloutsPerRound} learner rollouts labelled by the expert.`} />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'BC expected cost vs horizon (exact DP, shipped settings)',
            value: lab.horizonSweep.map((row) => `T=${row.horizon}: cost ${fmt(row.cost, 2)} (${fmt(row.costPerStep, 2)}/step)`).join(' · '),
            detail: `Bench now: T = ${horizon}, epsilon = ${fmt(bc.epsilon, 4)} measured under the expert distribution, exact BC cost ${fmt(bc.cost, 2)} (${fmt(bc.costPerStep, 3)} per step), off-support ${fmt(bc.offSupport * 100, 1)}% of the time, ever off-support ${fmt(bc.everOff * 100, 0)}% of rollouts. The epsilon T scale is ${fmt(bc.linearBound, 2)} and epsilon T^2 is ${fmt(bc.quadraticBound, 1)} (maximum possible cost ${TOY.halfWidth * horizon}); measured cost sits between them and its ratio to epsilon T grows with T, which is the compounding signature. At error floor 0 the centre lane is still not perfectly cloned -- finite demo labels leave epsilon = ${fmt(errorAt(0, bcCounts(), 0), 4)} -- and off-support error stays 2/3 regardless.`,
          },
          {
            label: 'Covariate shift: occupancy divergence BC vs expert',
            value: lab.horizonSweep.map((row) => `T=${row.horizon}: off-support ${fmt(row.offSupport * 100, 1)}%, mean TV ${fmt(row.meanTv, 3)}`).join(' · '),
            detail: `Expert occupancy is a point mass at d = 0, so mean TV distance equals off-support time exactly here; the DP computes both independently. Occupancy at T = 50 spreads over all ${2 * TOY.halfWidth + 1} offsets, with ${fmt(at(50).occupancy[0] * 100, 1)}% of time in the centre lane and the rest smeared to the walls -- states where BC error is ${fmt(lab.unseenError, 2)}, not epsilon. Held-out demonstration accuracy averages over the expert occupancy and therefore cannot see any of this. Report deployment-distribution error, or at least off-support time, alongside demo accuracy.`,
          },
          {
            label: 'DAgger rounds priced in expert queries (paired BC control)',
            value: dagger.map((row) => `round ${row.round}: ${row.queries.toLocaleString()} queries, cost ${fmt(row.cost, 2)} (BC +same labels ${fmt(row.bcExtraCost, 2)})`).join(' · '),
            detail: `Bench now: ${rounds} rounds, ${daggerLast.queries.toLocaleString()} expert queries, exact cost ${fmt(daggerLast.cost, 2)} and off-support ${fmt(daggerLast.offSupport * 100, 1)}%, against BC spending the identical label count at d = 0 for cost ${fmt(daggerLast.bcExtraCost, 2)}. Aggregation rollouts are seeded (seed ${TOY.seed}) and the policy is frozen within each round; evaluation is exact DP, so round-to-round differences are coverage, not sampling noise in the metric. Returns diminish: the first round labels the states BC actually reaches, later rounds mostly re-label states already covered. Zero rounds is plain BC.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Causal confusion: signal feature vs state feature (exact)',
            value: `demo error signal ${fmt(c.signalDemoError, 2)} vs state ${fmt(c.stateDemoError, 2)} -> BC picks ${c.bcPicks}; shifted error signal ${fmt(c.signalShiftedError, 2)} vs state ${fmt(c.stateShiftedError, 2)}`,
            detail: 'The turn signal is an effect of expert intention, correlated with the action in demonstrations and anti-correlated under the intervention. BC loss prefers it precisely because it leaks the answer. No amount of additional same-distribution demonstrations fixes this, and DAgger aggregation preserves the confound if the signal is still expert-generated during rollouts. The diagnostic is interventional: randomise or ablate the suspect feature and watch deployment error, not demo loss. Feature audits for effects-of-intention (brake lights, gaze, tool vibration after the decision) belong in every imitation pipeline.',
          },
          {
            label: 'Interactive vs non-interactive, same label budget',
            value: `shipped settings: BC cost ${fmt(lab.dagger[0].cost, 2)}; BC + ${daggerLast.queries.toLocaleString()} demo labels ${fmt(lab.dagger[lab.dagger.length - 1].bcExtraCost, 2)}; DAgger ${daggerLast.queries.toLocaleString()} queries ${fmt(lab.dagger[lab.dagger.length - 1].cost, 2)}`,
            detail: 'This is the honest comparison imitation papers owe: not DAgger against BC with fewer labels, but both spending the same expert budget in different state distributions. Extra demonstrations refine error where the expert already goes (epsilon barely moves, since 5,000 labels already saturate d = 0); aggregation labels reduce error where the learner goes, which is where cost accumulates. When expert queries are impossible, the same budget logic points to offline RL or support-constrained deployment instead of more cloning data.',
          },
          {
            label: 'When BC is enough, and when it is not',
            value: `cost/step ${fmt(at(10).costPerStep, 2)} at T=10 vs ${fmt(at(100).costPerStep, 2)} at T=100 at epsilon ${fmt(lab.epsilon, 3)}; DAgger off-support ${fmt(lab.dagger[lab.dagger.length - 1].offSupport * 100, 1)}% vs BC ${fmt(at(50).offSupport * 100, 1)}% at T=50`,
            detail: 'Short horizons, recoverable mistakes, and demo coverage that already spans deployment states all shrink compounding; long horizons, absorbing failures (crashes, dropped objects) and narrow expert support amplify it. Estimate epsilon under the expert distribution, multiply by horizon both ways (epsilon T and epsilon T^2) as scales, measure off-support time in shadow deployment, and only then decide whether expert queries, offline RL, or plain cloning carries the risk. A demo-accuracy number alone answers none of these.',
          },
        ]}
        />
        <Formula lines={[
          'BC: minimise E_{(s,a) ~ expert}[-log pi(a|s)]; deployment states s ~ learner occupancy, not expert occupancy',
          `Toy learner error: err(d) = epsFloor + (2/3 - epsFloor) * ${TOY.labelScale}/(${TOY.labelScale} + n_d), n_d = aggregated labels at offset d; epsilon = err(0) = ${fmt(lab.epsilon, 4)} at shipped settings`,
          'Compounding scales (Ross & Bagnell): BC surrogate cost O(epsilon T^2), DAgger O(epsilon T); measured cost here lies between, ratio to epsilon T growing in T',
          'Covariate shift: mean TV between learner and expert occupancy; here expert occupancy is a point mass, so TV = off-support fraction',
          'DAgger: aggregate D <- D union {(s, pi*(s)) : s visited by current learner}, retrain on all of D; price = total expert queries',
          'Causal confusion: feature caused by expert intention correlates with action in demos; under intervention its error is set by the shifted match rate, not demo loss',
        ]}
        />
        <Note tone="accent" label="Check" title="A cloned driving policy scores 98% action accuracy on held-out expert demonstrations, yet drifts out of lane within a minute of closed-loop deployment. The team proposes collecting ten times more demonstrations. What is wrong, and what measurement settles it?">
          <p>{showAnswer
            ? `The 98% is measured under the expert state distribution; deployment visits the learner's own distribution. Each of the 2% errors moves the car to states demonstrations rarely cover, where error is far higher, so errors compound with horizon -- on the toy, epsilon = ${fmt(lab.epsilon, 3)} still gives ${fmt(at(50).everOff * 100, 0)}% of rollouts leaving demo support within 50 steps and cost per step rising from ${fmt(at(10).costPerStep, 2)} at T = 10 to ${fmt(at(100).costPerStep, 2)} at T = 100. Ten times more demonstrations refine the same support: the paired control here spends ${daggerLast.queries.toLocaleString()} extra labels at the expert state and cost barely moves (${fmt(lab.dagger[0].cost, 2)} to ${fmt(lab.dagger[lab.dagger.length - 1].bcExtraCost, 2)}), while DAgger spending the same labels on learner-visited states reaches ${fmt(lab.dagger[lab.dagger.length - 1].cost, 2)}. The settling measurement is closed-loop: off-support time and cost under the learner's own occupancy (shadow mode or simulation), not held-out demo accuracy. If expert labelling of learner states is impossible, that constraint -- not data volume -- is what pushes toward offline RL or support-constrained deployment.`
            : 'Ask which state distribution the 98% was averaged over, and which one deployment averages over.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../rl-foundations">RL foundations</a>{' '}
          (the MDP, policies and returns this cloned policy is deployed into),{' '}
          <a href="../offline-rl">offline RL</a>{' '}
          (the fixed dataset cannot correct you there either -- extrapolation error instead of compounding error), and{' '}
          <a href="../reward-modelling">reward modelling</a>{' '}
          (learning the objective from preferences, then optimising it, instead of cloning actions).
        </p>
      </Plate>
    </div>
  );
}
