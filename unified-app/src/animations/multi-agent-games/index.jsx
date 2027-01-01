import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  POPULATION, RPS, RPS_ACTIONS, bestResponse, buildGamesLab,
  expectedPayoff, fictitiousPlay, regretMatching, rowPayoffs,
  strategyExploitability,
} from './gamesModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const strat = (s) => `(${s.map((v) => fmt(v, 2)).join(', ')})`;

export default function MultiAgentGames() {
  const lab = useMemo(buildGamesLab, []);
  const [rock, setRock] = useState(0.5);
  const [paper, setPaper] = useState(0.3);
  const [showAnswer, setShowAnswer] = useState(false);
  const raw = [rock, paper, Math.max(0, 1 - rock - paper)];
  const total = raw.reduce((a, b) => a + b, 0) || 1;
  const s = raw.map((v) => v / total);
  const values = rowPayoffs(RPS, s);
  const br = bestResponse(RPS, s);
  const expl = strategyExploitability(RPS, s);

  const fpTrace = useMemo(
    () => fictitiousPlay({ steps: 10000, traceEvery: 20 }).trace, [],
  );
  const rmTrace = useMemo(
    () => regretMatching({ steps: 10000, traceEvery: 20 }).trace, [],
  );
  // Simplex triangle: rock top, paper bottom-left, scissors bottom-right.
  const corners = [[185, 36], [52, 262], [318, 262]];
  const point = (p) => [
    corners.reduce((sum, c, i) => sum + c[0] * p[i], 0),
    corners.reduce((sum, c, i) => sum + c[1] * p[i], 0),
  ];
  const path = (trace, key) => trace
    .map((d, i) => `${i === 0 ? 'M' : 'L'}${point(d[key]).map((v) => v.toFixed(1)).join(' ')}`)
    .join(' ');
  // Exploitability against log10 steps, from the exact snapshots.
  const horizons = [100, 1000, 10000, 100000];
  const ex = (t) => 430 + (Math.log10(t) - 2) * 82;
  const ey = (v) => 262 - Math.min(v, 1.05) * 205;
  const explPath = (snaps, key) => horizons
    .map((t, i) => `${i === 0 ? 'M' : 'L'}${ex(t).toFixed(1)} ${ey(snaps[t][key]).toFixed(1)}`)
    .join(' ');

  const fp = lab.fp.snapshots;
  const rm = lab.rm.snapshots;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Multi-agent games: Nash equilibrium, exploitability and self-play"
        title="The average converges, the iterate cycles"
        note={`Exact toy, nothing sampled: two-player zero-sum games with known payoff matrices -- rock-paper-scissors and matching pennies, both with value 0 and a uniform Nash equilibrium. Every number is arithmetic on the matrix, so exploitability (how much a best-responding opponent wins per round, NashConv/2 convention) is measured exactly, not estimated from games played. Fictitious play is seeded with one past rock for each player and its reported average includes that seed; regret matching uses exact expected-regret updates from warm-start regrets (6, 3, 1) against (1, 3, 6), because zero regrets sit on the Nash strategy and never move. Real self-play (AlphaGo/AlphaZero leagues, GAN training, poker CFR) adds function approximation, partial information and sampling noise on top of these dynamics; what transfers is the mechanism -- averages converge, last iterates cycle, populations beat champions -- not these constants. Neighbours: exploration vs exploitation (one agent, stationary bandit), GANs (the same zero-sum dynamics between generator and discriminator), offline RL and imitation (a fixed opponent is a fixed dataset).`}
      >
        <Steps items={[
          { title: 'When the environment fights back, the optimum is a mix', body: `Single-agent RL maximises against a fixed world. Add an opponent who adapts and pure strategies collapse: pure rock wins every round against scissors and loses every round to paper. The payoff matrix A (row player's payoff, column minimises it) prices any pair of mixed strategies exactly: expected payoff x^T A y. A Nash equilibrium is a pair neither side can improve by deviating alone. For rock-paper-scissors and matching pennies alike it is uniform -- (1/3, 1/3, 1/3) and (1/2, 1/2) -- with game value 0: against the uniform mix every pure response earns exactly 0, so there is nothing to exploit. Randomisation here is not exploration noise; it is the strategy. A deterministic policy in a game with an adaptive opponent is a leaked answer key.`, pass: true },
          { title: 'Exploitability: the metric self-play win rate cannot see', body: `Grade a strategy s by what a best-responding opponent wins against it: exploitability = max_i (A s)_i - value. Pure rock scores 1 (paper wins every round); the slightly rock-leaning mix (0.50, 0.30, 0.20) scores ${fmt(strategyExploitability(RPS, [0.5, 0.3, 0.2]), 2)}, exploited by paper; uniform scores 0. In matching pennies, playing heads 70% of the time is exploited for ${fmt(lab.pennies.biasedExploitability, 2)} per round by always matching heads. Now the trap: in symmetric self-play the expected payoff of s against itself is 0 for every s in rock-paper-scissors, pure rock included (${fmt(expectedPayoff(RPS, [1, 0, 0], [1, 0, 0]), 2)} against itself, exploitability 1). Win rate against your own current policy therefore carries no information about strength -- a league table of one always reads 50%. Exploitability, or payoff against a held-out best response, is the honest scoreboard.`, pass: true },
          { title: 'Fictitious play: best-respond to history, cycle forever, converge on average', body: `Fictitious play is the oldest self-play loop: track the opponent's empirical action frequencies and best-respond to them. Seeded with one past rock, both players cycle paper, scissors, rock, paper... in runs that lengthen as the frequencies settle (first runs ${lab.fp.runs.slice(0, 5).map((r) => r.length).join(', ')} steps, still lengthening at step 100,000). The last iterate is always a pure action, so its exploitability is exactly 1 at step 100, 1,000, 10,000 and 100,000 -- the current policy never improves at all. The average frequency tells the opposite story: exploitability ${fmt(fp[100].averageExploitability)} at 100 steps, ${fmt(fp[1000].averageExploitability)} at 1,000, ${fmt(fp[10000].averageExploitability)} at 10,000, ${fmt(fp[100000].averageExploitability)} at 100,000, spiralling into the uniform Nash strategy. Ship the average, not the iterate: that is fictitious self-play, and it is why population methods keep old checkpoints around to average or sample opponents from.`, pass: true },
          { title: 'Regret matching: no-regret learning buys the same average', body: `Regret matching plays each action in proportion to its positive cumulative regret -- how much better that action would have done than the strategy actually played. It is the engine inside counterfactual regret minimisation (CFR), the algorithm that solved heads-up poker. From warm-start regrets, the time-average strategy's exploitability falls ${fmt(rm[100].averageExploitability)} at 100 steps to ${fmt(rm[1000].averageExploitability)} at 1,000, ${fmt(rm[10000].averageExploitability)} at 10,000 and ${fmt(rm[100000].averageExploitability)} at 100,000, the O(1/sqrt(T)) decay the no-regret guarantee promises. The last iterate, meanwhile, orbits the simplex and visits pure strategies: across the second half of the run its exploitability never drops below ${fmt(lab.rm.minLastExploitabilitySecondHalf, 2)} and reaches ${fmt(lab.rm.maxLastExploitabilitySecondHalf, 2)}. Two failure modes hide here. Evaluating only the final checkpoint reports a maximally exploitable policy from a converged run. And starting at exactly zero regrets -- the Nash strategy -- produces no regret signal and no movement, so a flat training curve can mean equilibrium or can mean the learner never left its initialisation; only an exploitability measurement distinguishes them.`, pass: true },
          { title: 'Nontransitivity: there is no best strategy, only a population', body: `Rock beats scissors, scissors beats paper, paper beats rock, each by 1. No scalar rating (Elo included) can rank the three: the pairwise verdicts form a cycle, and any total order contradicts one of them. The biased mixes inherit a scaled cycle -- rock-heavy beats scissors-heavy by 0.16, loses to paper-heavy by 0.16 -- and every non-uniform strategy in the population is exploitable: pure strategies at 1, the 60/20/20 mixes at 0.40, uniform at 0. This is why training against only the latest champion cycles: the champion is somebody's prey. The fix is a population. The uniform mixture of the three pure strategies is exactly the Nash mix (exploitability ${fmt(lab.uniformMixtureExploitability, 2)}), while a skewed 2:1:1 population mixture is the strategy ${strat(lab.skewedMixture)} with exploitability ${fmt(lab.skewedMixtureExploitability, 2)} -- population weights are strategy choices, and prioritised opponent sampling (play the opponents you lose to, as in AlphaStar's league) is weighting by design rather than by accident.`, pass: true },
          { title: 'The same cycle trains your GAN', body: `Generator against discriminator is a zero-sum game, and simultaneous gradient descent-ascent on the simplest one, min_x max_y x*y (the Dirac GAN), has update matrix [[1, -eta], [eta, 1]]: every step rotates the iterate and scales its radius by sqrt(1 + eta^2). At eta = 0.1 the radius grows from 1 to ${fmt(lab.gda.slow.radius, 2)} in 100 steps; at eta = 0.5 it reaches ${fmt(lab.gda.fast.radius, 1)} in 20. Neither player is diverging from a bad gradient -- each descends its own loss correctly and the pair spirals, the continuous twin of the rock-paper-scissors cycle. The remedies rhyme with the game lesson: average the iterates (Polyak averaging, the fictitious-play average), add optimism or extragradient steps (anticipate the opponent's move), or regularise toward the population. When a GAN oscillates instead of converging, check whether you are watching a last iterate of a game whose average is fine.`, pass: true },
          { title: 'Designing self-play that can be graded', body: `Four habits carry over to real multi-agent training. Keep the average or the population, not just the latest checkpoint: on this toy that is the difference between exploitability 1 and ${fmt(fp[10000].averageExploitability)} at 10,000 steps. Grade against a best response or a held-out exploiter, never against the current policy, whose self-payoff is 0 by symmetry. Weight the population deliberately -- uniform over the pure cycle is unexploitable, 2:1:1 costs ${fmt(lab.skewedMixtureExploitability, 2)} per round -- and add new strategies that beat the current mixture, which is the population-design loop behind league training. And expect nontransitivity in evaluation: report the pairwise matrix and exploitability, not a single Elo number, whenever strategies can counter each other. Exploration changes meaning too: against an adaptive opponent, covering responses the opponent might switch to is worth more than refining the response to the opponent you have.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`Left: strategy simplex for rock-paper-scissors; fictitious-play and regret-matching average strategies spiral into the uniform Nash centre over 10,000 steps while regret matching's last iterate orbits near the corners. Right: exploitability against steps on a log scale; both averages decay from about 0.07 and 0.11 at 100 steps to about 0.001 and 0.002 at 100,000, while the last iterate stays at 1.`}>
          <polygon points={corners.map((c) => c.join(',')).join(' ')}
            fill="none" stroke="#94a3b8" strokeWidth="1" />
          <path d={path(rmTrace, 'last')} fill="none" stroke="#e11d48" strokeWidth="1" opacity="0.45" />
          <path d={path(fpTrace, 'average')} fill="none" stroke="#b45309" strokeWidth="2" />
          <path d={path(rmTrace, 'average')} fill="none" stroke="#2563eb" strokeWidth="2" />
          <circle cx={point([1 / 3, 1 / 3, 1 / 3])[0]} cy={point([1 / 3, 1 / 3, 1 / 3])[1]}
            r="4" fill="#059669" />
          <circle cx={point(s)[0]} cy={point(s)[1]} r="5" fill="#7c3aed" />
          <text x="160" y="24" fontSize="12.5" fill="#334155">rock</text>
          <text x="24" y="284" fontSize="12.5" fill="#334155">paper</text>
          <text x="292" y="284" fontSize="12.5" fill="#334155">scissors</text>
          <text x="30" y="22" fontSize="12.5" fill="#334155">
            Average spirals to Nash (green); last iterate orbits (rose)
          </text>
          <line x1="430" y1="262" x2="700" y2="262" stroke="#94a3b8" strokeWidth="1" />
          <line x1="430" y1="40" x2="430" y2="262" stroke="#94a3b8" strokeWidth="1" />
          <path d={explPath(fp, 'lastExploitability')} fill="none" stroke="#e11d48" strokeWidth="2" />
          <path d={explPath(fp, 'averageExploitability')} fill="none" stroke="#b45309" strokeWidth="2" />
          <path d={explPath(rm, 'averageExploitability')} fill="none" stroke="#2563eb" strokeWidth="2" />
          {horizons.map((t) => (
            <text key={t} x={ex(t) - 14} y="280" fontSize="11" fill="#64748b">
              {t.toLocaleString()}
            </text>
          ))}
          <text x="430" y="22" fontSize="12.5" fill="#334155">
            Exploitability: averages decay, last iterate stays 1
          </text>
          <text x="436" y="62" fontSize="11.5" fill="#e11d48">last iterate = 1</text>
          <text x="520" y="180" fontSize="11.5" fill="#b45309">fictitious-play average</text>
          <text x="520" y="198" fontSize="11.5" fill="#2563eb">regret-matching average</text>
          <text x="540" y="294" fontSize="11.5" fill="#64748b">self-play steps (log scale)</text>
        </svg>

        <ControlBench label="Strategy bench">
          <Slider label="Rock share" value={rock} min={0} max={1} step={0.01}
            onChange={setRock} format={(v) => fmt(v, 2)}
            help="Drag the purple strategy around the simplex. Any lean is a leak: the best response and its per-round winnings update exactly." />
          <Slider label="Paper share" value={paper} min={0} max={1} step={0.01}
            onChange={setPaper} format={(v) => fmt(v, 2)}
            help="Scissors takes the remainder; shares are renormalised if rock plus paper exceeds 1. Only the centre (1/3, 1/3, 1/3) is unexploitable." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Your strategy ${strat(s)} against a best response`,
            value: `Payoffs vs it: rock ${fmt(values[0], 2)}, paper ${fmt(values[1], 2)}, scissors ${fmt(values[2], 2)}; best response ${RPS_ACTIONS[br.action]}, exploitability ${fmt(expl)}`,
            detail: `A perfect opponent wins ${fmt(expl)} per round against this mix, forever, while your self-play payoff against an identical copy is ${fmt(expectedPayoff(RPS, s, s), 2)}. That gap is the whole lesson: symmetry hides exploitability from self-evaluation.`,
          },
          {
            label: 'Average vs last iterate, exact exploitability',
            value: horizons.map((t) => `${t.toLocaleString()} steps: FP avg ${fmt(fp[t].averageExploitability)}, RM avg ${fmt(rm[t].averageExploitability)}, last iterate ${fmt(fp[t].lastExploitability, 2)}`).join(' · '),
            detail: `Regret matching's last iterate never drops below ${fmt(lab.rm.minLastExploitabilitySecondHalf, 2)} exploitability in the second half of 100,000 steps and visits pure strategies at 1. Convergence is a property of the average strategy; checkpoint selection must know which one it is holding.`,
          },
          {
            label: 'Population: cycle, mixtures, no scalar ranking',
            value: POPULATION.map((p, i) => `${p.name} expl ${fmt(lab.populationExploitability[i], 2)}`).join(' · '),
            detail: `Uniform mixture of the pure cycle: exploitability ${fmt(lab.uniformMixtureExploitability, 2)}. Skewed 2:1:1 mixture ${strat(lab.skewedMixture)}: ${fmt(lab.skewedMixtureExploitability, 2)}. Training against the latest champion alone means training against an exploitability-1 target that the next champion counters.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Matching pennies, the 2x2 twin',
            value: `Nash (0.50, 0.50) exploitability ${fmt(lab.pennies.nashExploitability, 2)}; heads-biased (0.70, 0.30) exploitability ${fmt(lab.pennies.biasedExploitability, 2)}`,
            detail: 'Always matching heads wins 0.40 per round against the biased mix. Any predictable lean in a zero-sum game is a priced leak, whatever the action space.',
          },
          {
            label: 'Why fictitious-play runs lengthen',
            value: `First runs ${lab.fp.runs.slice(0, 6).map((r) => `${RPS_ACTIONS[r.action]} x${r.length}`).join(', ')}; ${lab.fp.runs.length} runs in 100,000 steps`,
            detail: 'Each best response overshoots the frequencies it is correcting, but by less as counts grow. The cycle slows like the average converges; it does not stop, so "the policy stopped changing" is the wrong convergence test.',
          },
          {
            label: 'GAN dynamics are the same game',
            value: `Simultaneous GDA on min_x max_y x*y: radius 1 to ${fmt(lab.gda.slow.radius, 2)} in 100 steps at eta 0.1, to ${fmt(lab.gda.fast.radius, 1)} in 20 steps at eta 0.5`,
            detail: 'Each step rotates and scales by sqrt(1 + eta^2). Iterate averaging, optimism/extragradient and population regularisation are the game-theoretic fixes wearing optimisation clothes.',
          },
        ]}
        />
        <Formula lines={[
          'Payoff matrix A (row player), expected payoff x^T A y, column player minimises',
          'Nash: neither side gains by deviating; RPS uniform (1/3, 1/3, 1/3), matching pennies (1/2, 1/2), value 0',
          'Exploitability of s = max_i (A s)_i - value (NashConv/2 for a pair); pure rock 1, (0.5, 0.3, 0.2) 0.30, uniform 0',
          'Fictitious play: best-respond to opponent empirical frequencies; average expl 0.069 -> 0.0012 over 100 to 100,000 steps, last iterate 1 throughout',
          'Regret matching: play proportional to positive cumulative regret; average expl 0.111 -> 0.0023, last iterate cycles at 0.33-1',
          'Population mixture is a strategy: uniform over pure cycle expl 0, 2:1:1 mixture expl 0.25, latest champion expl 1',
        ]}
        />
        <Note tone="accent" label="Check" title="Your self-play agent wins 50% against its own current checkpoint and its latest policy plays pure paper. A teammate calls it converged. What do you measure, and what do you ship?">
          <p>{showAnswer
            ? `Measure exploitability, ship the average. Fifty percent against itself is guaranteed by symmetry for every strategy in rock-paper-scissors, pure paper included: self-payoff is 0 while pure paper's exploitability is 1, because scissors wins every round against it. On this toy the last iterate of fictitious play has exploitability exactly 1 at 100, 1,000, 10,000 and 100,000 steps, and regret matching's last iterate stays between ${fmt(lab.rm.minLastExploitabilitySecondHalf, 2)} and 1 in the second half of the run, while their average strategies reach ${fmt(fp[10000].averageExploitability)} and ${fmt(rm[10000].averageExploitability)} at 10,000 steps. Grade against a held-out best response or exploiter, keep the population or the running average as the deployable policy, and report the pairwise matrix instead of a single rating when strategies counter each other.`
            : 'Ask what a best-responding opponent wins against the latest policy, and what the time-average policy scores on the same measure.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../rl-exploration">exploration vs exploitation</a>{' '}
          (the single-agent version: a stationary bandit instead of an adaptive opponent),{' '}
          <a href="../gans">GANs</a>{' '}
          (generator against discriminator, where simultaneous gradient steps cycle exactly as the bilinear game does), and{' '}
          <a href="../offline-rl">offline RL</a>{' '}
          (the opposite extreme, where the opponent never moves and the dataset cannot correct you).
        </p>
      </Plate>
    </div>
  );
}
