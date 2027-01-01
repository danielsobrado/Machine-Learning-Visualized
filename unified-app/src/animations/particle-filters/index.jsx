import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  TOY, WELL, buildParticleLab, gridFilter, runParticleFilter,
} from './particleModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));

export default function ParticleFilters() {
  const [particles, setParticles] = useState(200);
  const [sensorSd, setSensorSd] = useState(TOY.sensorSd);
  const [threshold, setThreshold] = useState(TOY.resampleThreshold);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildParticleLab, []);

  const bench = useMemo(() => {
    const { history: gridHistory } = gridFilter(lab.observations, { sensorSd });
    const run = runParticleFilter({
      observations: lab.observations,
      particles,
      sensorSd,
      resampleThreshold: threshold,
      seed: 7,
      gridPosteriors: gridHistory,
    });
    return { run, gridHistory };
  }, [lab, particles, sensorSd, threshold]);
  const finalGrid = bench.gridHistory[bench.gridHistory.length - 1];
  const finalRun = bench.run.history[bench.run.history.length - 1];
  const truthFinal = lab.states[lab.states.length - 1];
  const proposal = (name) => lab.proposals.find((p) => p.proposal === name);
  const dim = (d) => lab.dimension.find((r) => r.dimensions === d);
  const modeLoss = (n) => lab.modeLoss.find((r) => r.particles === n);

  const xScale = (x) => 40 + ((x + 4) / 8) * 640;
  const maxDensity = Math.max(...finalGrid.posterior);
  const curve = bench.gridHistory.length
    ? finalGrid.posterior
      .map((p, i) => {
        const x = TOY.gridMin + i * TOY.gridStep;
        return `${xScale(Math.max(-4, Math.min(4, x))).toFixed(1)},${(170 - (p / maxDensity) * 130).toFixed(1)}`;
      })
      .join(' ')
    : '';

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Particle filters: sequential Monte Carlo"
        title="Half the posterior can die by resampling drift"
        note={`Exact seeded toy, honestly disclosed: a one-dimensional state with double-well dynamics x' = 1.15x - 0.04x^3 + w, w ~ N(0, ${TOY.processSd}^2), stable wells at +/-${fmt(WELL, 2)}, and a magnitude-only sensor y = |x| + v, v ~ N(0, ${TOY.sensorSd}^2) -- a range sensor that cannot tell left from right. The prior is N(0, ${TOY.priorSd}^2), symmetric, so the exact posterior is exactly symmetric and bimodal at every one of the ${TOY.horizon} steps: half its mass in each well, mean exactly 0. Ground truth for scoring is that exact posterior on a grid (spacing ${TOY.gridStep}); the grid is used only to score the particle filter (total-variation distance, mode mass), never inside it. The planted truth (seed ${TOY.seed}, starting in the right well, ending at ${fmt(truthFinal, 2)}) generates the observations and prices point estimates; the filter sees observations only. Bootstrap, auxiliary and exact optimal proposals are all implemented for real, as are multinomial and systematic resampling; the dimension experiment is a disclosed one-step stand-in with independent dimensions. Neighbours: Kalman filter (exact when linear-Gaussian, one Gaussian forever), hidden Markov models (exact forward recursion over a finite state), MCMC (the same weight-degeneracy arithmetic in a static posterior).`}
      >
        <Steps items={[
          { title: 'When the posterior is not Gaussian, carry samples of it', body: `The Kalman filter carries a mean and covariance because linear-Gaussian dynamics keep the posterior Gaussian. Here neither holds: the dynamics have two wells and the sensor measures |x|, so the exact posterior is bimodal with half its mass near +${fmt(WELL, 2)} and half near -${fmt(WELL, 2)}, and its mean is exactly 0 -- on the barrier, where the state almost certainly is not. A particle filter (sequential Monte Carlo) represents the posterior by N weighted samples: propagate each particle through the dynamics (predict), multiply its weight by the sensor likelihood (update), renormalise. That is the whole algorithm; everything else in this lesson is about how the representation fails. The exact grid posterior is the referee: at N = 200 the filter's mean total-variation distance to it is ${fmt(lab.byCount[1].meanTv, 3)}, against ${fmt(lab.tvFloor[1].meanTv, 3)} for exact samples from the grid itself binned the same way, so roughly a third of the gap is binning, the rest is filter error.`, pass: true },
          { title: 'Weight degeneracy: ESS collapses without resampling', body: `Weights multiply every step, so their variance grows and a few particles take everything. The effective sample size ESS = 1 / sum(w^2) counts how many particles the weighted set is worth. With resampling switched off at N = 1000, ESS falls from ${fmt(lab.noResample.history[0].ess, 0)} after the first observation to about 1 by step 9 and stays there: a thousand particles carrying one particle's opinion, while the exact posterior remains two healthy modes. This is not a bug in the weighting -- it is importance sampling in a growing dimension (the whole trajectory), and it is why sequential Monte Carlo resamples. Drag the resample threshold to 0 on the bench and watch mean ESS collapse at any particle count.`, pass: true },
          { title: 'Resampling cures degeneracy and causes impoverishment', body: `Resampling redraws particles in proportion to weight and resets weights to uniform, so ESS recovers -- but duplicates replace diversity. At N = 200 with the standard ESS < N/2 trigger, the filter resamples in most steps, each resample keeps only about 85 unique particles of 200, and by step ${TOY.horizon} all 200 particles descend from ${lab.byCount[1].uniqueAncestors} of the original ancestors. Worse, the two wells compete by genetic drift: nothing in the sensor prefers either well, so resampling noise alone decides which mode survives. Over 40 seeds, N = 50 loses an entire well -- every particle in one sign, while the exact posterior is still 50/50 -- in ${modeLoss(50).lost} of 40 runs (${fmt(modeLoss(50).rate * 100, 0)}%); N = 200 still loses it in ${modeLoss(200).lost} of 40. A filter that has lost a mode reports a confident single answer, and half the time it is the wrong well: the failure looks like certainty.`, pass: true },
          { title: 'Systematic resampling: same expectation, far less noise', body: `Multinomial resampling draws N independent offspring, so a particle of weight w gets a Binomial(N, w) count with variance Nw(1-w) -- extra noise injected on top of the posterior, and the drift that kills modes. Systematic resampling uses one uniform offset and equally spaced points, so every count lands within one of Nw. Measured over 1,000 repeats of a fixed weight vector (100 offspring): the w = 0.5 particle's offspring variance is ${fmt(lab.offspring.multinomial[0].variance, 1)} under multinomial (theory 25) and ${fmt(lab.offspring.systematic[0].variance, 2)} under systematic -- it gets exactly 50 every time. Systematic (or stratified/residual) resampling is free variance reduction; there is no regime where multinomial is the right default. It slows mode loss, it does not repeal it: the drift is reduced, the competition remains.`, pass: true },
          { title: 'Proposal choice: look at the observation before you move', body: `The bootstrap filter proposes from the dynamics and only then discovers which particles the sensor likes -- wasteful when the sensor is precise. The auxiliary filter pre-selects ancestors by predictive likelihood p(y | x) before propagating, then corrects the weights. The optimal proposal samples from p(x' | x, y) itself -- here exactly, a two-piece truncated-Gaussian mixture, because the magnitude sensor splits at x' = 0 -- so its incremental weight is the predictive likelihood, the least variable choice possible. Priced at N = 200 over 10 seeds on identical observations: mean ESS ${fmt(proposal('bootstrap').meanEss, 0)} bootstrap, ${fmt(proposal('auxiliary').meanEss, 0)} auxiliary, ${fmt(proposal('optimal').meanEss, 0)} optimal, and worst-step ESS ${fmt(proposal('bootstrap').minEss, 0)} vs ${fmt(proposal('optimal').minEss, 0)}. The gap widens as the sensor sharpens relative to the dynamics, which is exactly the regime where bootstrap particles mostly land where the likelihood is negligible.`, pass: true },
          { title: 'The dimension curse: ESS dies exponentially', body: `Log-weight variance adds across independent dimensions, so ESS/N falls exponentially and the particle count for a fixed ESS grows exponentially. Measured in the disclosed one-step experiment (independent copies of this weighting, 2,000 particles): ESS fraction ${fmt(dim(1).essFraction, 2)} at d = 1, ${fmt(dim(4).essFraction, 2)} at d = 4, ${fmt(dim(8).essFraction, 3)} at d = 8, ${fmt(dim(32).essFraction, 4)} at d = 32; particles needed for ESS = 200 grow from ${dim(1).particlesForTarget.toLocaleString()} to ${dim(32).particlesForTarget.toLocaleString()}. Real high-dimensional filters survive only by structure -- Rao-Blackwellisation (marginalise what is linear-Gaussian, sample the rest), proposals that use the observation, tempering, or local resampling -- not by brute particle count. Before choosing a particle filter, ask what the effective dimension of the weighting is; that number, not the state dimension on paper, sets the bill.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 230" className="w-full" role="img"
          aria-label={`Exact grid posterior at the final step: two equal modes near plus and minus ${fmt(WELL, 2)}, particle cloud ticks below, planted truth at ${fmt(truthFinal, 2)} in the right well`}>
          <text x="40" y="20" fontSize="12.5" fill="#334155">
            {`Final-step exact posterior (curve, two equal modes) vs bench particle cloud (ticks), N = ${particles}`}
          </text>
          <line x1="40" x2="680" y1="170" y2="170" stroke="#0f172a" strokeWidth="1.2" />
          {[-4, -2, 0, 2, 4].map((x) => (
            <g key={x}>
              <line x1={xScale(x)} x2={xScale(x)} y1="170" y2="176" stroke="#64748b" />
              <text x={xScale(x) - 4} y="190" fontSize="11" fill="#64748b">{x}</text>
            </g>
          ))}
          <polyline points={curve} fill="none" stroke="#0f172a" strokeWidth="2" />
          {bench.run.particles.map((x, i) => (
            <line key={i} x1={xScale(Math.max(-4, Math.min(4, x)))} x2={xScale(Math.max(-4, Math.min(4, x)))}
              y1="196" y2="208" stroke={x > 0 ? '#059669' : '#e11d48'} strokeWidth="1" opacity="0.55" />
          ))}
          <line x1={xScale(truthFinal)} x2={xScale(truthFinal)} y1="34" y2="170" stroke="#b45309" strokeWidth="1.6" strokeDasharray="4 3" />
          <text x={xScale(truthFinal) + 6} y="44" fontSize="11.5" fill="#b45309">
            {`planted truth ${fmt(truthFinal, 2)} (filter never sees it)`}
          </text>
          <text x="40" y="224" fontSize="12.5" fill="#334155">
            Green ticks right well, red left well; exact posterior keeps both at 50/50 -- a one-colour cloud has lost a mode.
          </text>
        </svg>

        <ControlBench label="Particle bench">
          <Slider label="Particles N" value={particles} min={25} max={2000} step={25}
            onChange={setParticles} format={(v) => v.toFixed(0)}
            help="Mode loss at N = 50 is 62% of seeds; N = 200 still loses a well in 10%." />
          <Slider label="Assumed sensor sd (true 0.15)" value={sensorSd} min={0.05} max={0.4} step={0.01}
            onChange={setSensorSd} format={(v) => v.toFixed(2)}
            help="Sharper assumed sensor, harsher weighting, faster ESS collapse and mode death." />
          <Slider label="Resample when ESS below this fraction of N" value={threshold} min={0} max={0.9} step={0.05}
            onChange={setThreshold} format={(v) => v.toFixed(2)}
            help="0 disables resampling: ESS degenerates to about one particle." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Bench run vs exact grid posterior (seed 7)',
            value: `mean ESS ${fmt(bench.run.meanEss, 0)} of ${particles}, min ESS ${fmt(bench.run.minEss, 0)}, mean TV ${fmt(bench.run.meanTv, 3)}, right-well share ${fmt(bench.run.rightShare * 100, 0)}% (exact 50%)`,
            detail: `Final weighted mean ${fmt(finalRun.mean, 2)} against planted truth ${fmt(truthFinal, 2)} and exact posterior mean 0. Unique ancestors surviving to the final step: ${bench.run.uniqueAncestors} of ${particles}. ${bench.run.modeLost ? 'This run has lost a mode entirely: one colour in the tick row, confident and possibly wrong.' : 'Both modes survive in this run; change N or the sensor sd and watch the tick row go one colour.'} The assumed sensor sd moves both the grid referee and the filter together, so TV stays an apples-to-apples score of representation error, not of model misspecification against the truth.`,
          },
          {
            label: 'Degeneracy and impoverishment, measured',
            value: `no resampling ESS ${fmt(lab.noResample.history[0].ess, 0)} -> ~1 by step 9 (N = 1000); mode loss ${modeLoss(50).lost}/40 seeds at N = 50, ${modeLoss(200).lost}/40 at N = 200`,
            detail: `Resampling trades one failure for another: without it weights degenerate, with it ancestry impoverishes (about 85 unique of 200 per resample, ${lab.byCount[1].uniqueAncestors} founding ancestors left at N = 200, ${lab.byCount[2].uniqueAncestors} at N = 1000). Adaptive resampling on an ESS threshold (the bench slider) resamples only when needed, slowing the drift; roughening or rejuvenation moves (MCMC steps after resampling) restore diversity at extra compute. None of these create information the sensor did not provide -- the sign ambiguity is exact, and a healthy filter reports both wells forever.`,
          },
          {
            label: 'TV to exact posterior by particle count (binning floor shown)',
            value: lab.byCount.map((r, i) => `N=${r.count}: TV ${fmt(r.meanTv, 3)} (exact-sample floor ${fmt(lab.tvFloor[i].meanTv, 3)})`).join(' · '),
            detail: 'TV is computed by binning particles onto the grid, which charges even exact samples a floor; reporting the floor beside the score keeps the binning cost from being blamed on the filter. The excess over the floor is the representation error, and it is dominated by mode-mass error: a cloud that drifts to 80/20 across the wells has TV at least 0.3 no matter how well each mode is shaped. Score mode mass separately whenever the posterior is multimodal.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Proposal pricing at N = 200 (10 seeds, same observations)',
            value: `mean ESS bootstrap ${fmt(proposal('bootstrap').meanEss, 0)}, auxiliary ${fmt(proposal('auxiliary').meanEss, 0)}, optimal ${fmt(proposal('optimal').meanEss, 0)}; worst-step ESS ${fmt(proposal('bootstrap').minEss, 0)} / ${fmt(proposal('auxiliary').minEss, 0)} / ${fmt(proposal('optimal').minEss, 0)}`,
            detail: 'The optimal proposal is exact here only because the state is one-dimensional and the sensor splits into two Gaussian pieces; in general it is approximated (linearised, Gaussian-mixture, or learned proposals). The ordering is the lesson: every step of looking at the observation before proposing buys ESS, and ESS is particles you do not have to simulate. Auxiliary filtering is the cheap middle: one predictive-likelihood evaluation per ancestor, no special sampler.',
          },
          {
            label: 'Resampling scheme offspring variance (100 offspring, 1,000 repeats)',
            value: lab.offspring.weights.map((w, i) => `w=${w}: multinomial var ${fmt(lab.offspring.multinomial[i].variance, 1)}, systematic var ${fmt(lab.offspring.systematic[i].variance, 2)}`).join(' · '),
            detail: 'Both schemes are unbiased -- expected offspring Nw either way -- so the choice is pure variance. Multinomial adds Binomial noise that feeds genetic drift and mode loss; systematic keeps every count within one of Nw. Stratified and residual resampling sit between. There is no accuracy reason to ship multinomial; if a codebase defaults to it, that default is a measured defect, not a style choice.',
          },
          {
            label: 'Dimension curse: particles needed for ESS = 200',
            value: lab.dimension.map((r) => `d=${r.dimensions}: ${r.particlesForTarget.toLocaleString()}`).join(' · '),
            detail: `One weighting step, independent dimensions, disclosed stand-in -- and still the right scaling law: log-weight variance adds, so the bill multiplies per dimension (about ${(dim(32).particlesForTarget / dim(1).particlesForTarget).toFixed(0)}x from d = 1 to d = 32 here). Practical escapes are structural: Rao-Blackwellise the linear-Gaussian part (the Kalman neighbour does that part exactly), use observation-aware proposals, temper the likelihood, or resample locally. A particle filter proposed for a 50-dimensional weighting without one of these is a proposal to lose every mode.`,
          },
        ]}
        />
        <Formula lines={[
          'Predict: x_i ~ p(x | x_i_prev); update: w_i proportional to w_i_prev * p(y | x_i); renormalise (bootstrap filter)',
          'ESS = 1 / sum(w_i^2), between 1 (one particle owns the posterior) and N (uniform weights); resample when ESS < N/2',
          `Toy: x' = 1.15x - 0.04x^3 + w, wells at +/-${fmt(WELL, 2)}; y = |x| + v; exact posterior symmetric, mean 0, half mass per well at every step`,
          'Optimal proposal: x_i ~ p(x | x_i_prev, y), incremental weight p(y | x_i_prev); auxiliary: pre-select ancestors by p(y | x_i_prev), correct by likelihood ratio',
          'Systematic resampling: offspring count within 1 of Nw; multinomial: Binomial(N, w), variance Nw(1-w)',
          'Dimension: Var(log w) adds over independent dimensions, ESS/N falls exponentially, N for fixed ESS grows exponentially',
        ]}
        />
        <Note tone="accent" label="Check" title="A robot localises with a range-only sensor and 100 particles. After a minute the cloud sits in one of two symmetric corridors and the reported position is confident. The exact posterior is still 50/50 between corridors. What happened, and what do you change first?">
          <p>{showAnswer
            ? `Resampling drift killed a mode. The sensor never distinguished the corridors, so the exact posterior keeps both; but each resample redraws the cloud in proportion to noisy weights, duplicates replace diversity (about 85 unique of 200 per resample on the toy, ${lab.byCount[1].uniqueAncestors} founding ancestors left by step ${TOY.horizon}), and the two modes compete by genetic drift until one is extinct. On the toy that happens in ${modeLoss(50).lost}/40 seeds at N = 50 and ${modeLoss(200).lost}/40 at N = 200, and the surviving answer is the wrong well half the time -- confidence manufactured by resampling, not earned from data. First changes, in order: systematic instead of multinomial resampling (offspring variance ${fmt(lab.offspring.multinomial[0].variance, 1)} to ${fmt(lab.offspring.systematic[0].variance, 2)} for the largest weight, free), adaptive resampling only below an ESS threshold, more particles if the dimension allows, and an observation-aware (auxiliary or optimal) proposal, worth ESS ${fmt(proposal('bootstrap').meanEss, 0)} to ${fmt(proposal('optimal').meanEss, 0)} at N = 200 here. Then report mode mass, not just the mean: a 50/50 posterior summarised as one confident corridor is the real defect.`
            : 'Ask what the sensor can distinguish, what the exact posterior therefore looks like, and what resampling does to diversity over time.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../kalman-filter">Kalman filter</a>{' '}
          (the exact recursion when dynamics and sensor are linear-Gaussian -- one Gaussian, no particles, no mode to lose),{' '}
          <a href="../hidden-markov-models">hidden Markov models</a>{' '}
          (exact forward filtering over a finite state, the discrete ancestor of this recursion), and{' '}
          <a href="../mcmc">MCMC</a>{' '}
          (ESS and mode trapping in a static posterior, where the same degeneracy arithmetic applies).
        </p>
      </Plate>
    </div>
  );
}
