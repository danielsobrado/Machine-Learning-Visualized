import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  BO_OPTIMUM, boSurface, buildHyperLab, runBO, runRandomBO,
} from './hyperModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

export default function HyperparameterSearch() {
  const [trials, setTrials] = useState(30);
  const [noise, setNoise] = useState(0.02);
  const [dims, setDims] = useState(6);
  const [eta, setEta] = useState(3);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(
    () => buildHyperLab({ trials, noise, eta, dims }),
    [trials, noise, eta, dims],
  );
  const singleBo = useMemo(() => runBO({ budget: trials, seed: 7001 }), [trials]);
  const singleRandom = useMemo(() => runRandomBO({ budget: trials, seed: 7001 }), [trials]);

  const W = 720;
  const H = 420;
  const cells = 36;
  const heat = [];
  for (let i = 0; i < cells; i += 1) {
    for (let j = 0; j < cells; j += 1) {
      const v = boSurface((i + 0.5) / cells, (j + 0.5) / cells) / BO_OPTIMUM.value;
      heat.push(
        <rect
          key={`${i}-${j}`}
          x={(i / cells) * W}
          y={H - ((j + 1) / cells) * H}
          width={W / cells + 1}
          height={H / cells + 1}
          fill={`rgba(30, 90, 160, ${(0.08 + 0.75 * Math.max(0, v)).toFixed(3)})`}
        />,
      );
    }
  }
  const px = (x) => x * W;
  const py = (y) => H - y * H;
  const selText = lab.selection
    .map((r) => `${r.configs} configs: reported ${fmt(r.meanReported)}, winner true ${fmt(r.meanWinnerTrue)}, held-out ${fmt(r.meanHeldOut)}`)
    .join(' · ');
  const halvText = lab.halving
    .map((r) => `eta ${r.eta}: cost ${pct(r.costFraction)} of full, best eliminated early ${pct(r.bestEliminatedRate)}, selected quality ${fmt(r.meanSelectedQuality, 4)}`)
    .join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Hyperparameter search"
        title="Trials are a budget, selection is a bias"
        note="Known response surfaces, no trained model: a 6-D quadratic whose weights decay (1, 0.7, 0.05, 0.03, 0.02, 0.01) so only two dimensions matter much, a smooth 2-D two-bump surface with optimum found on a fine grid for GP Bayesian optimisation (exact GP posterior by Cholesky, expected improvement over a fixed 17x17 candidate grid, which floors BO regret near 0.02), planted learning curves for successive halving, and true scores plus Gaussian validation noise for selection bias. Everything is seeded and paired: BO and random share initial points and budget. Real searches add conditional spaces, failed trials, parallelism limits and surfaces that are not smooth; the budget arithmetic below survives all of that. Neighbours: gaussian-processes, cross-validation, overfitting."
      >
        <Steps items={[
          { title: 'Effective dimensionality decides grid vs random', body: 'A grid spends its trials multiplying levels across every dimension, important or not. Random search spends them on distinct values in every dimension at once. When few dimensions matter, that trade is brutal for the grid.', pass: true },
          { title: 'Scale is a prior', body: 'Sampling a learning rate uniformly on a linear scale puts almost all mass in the top decade. Log-uniform sampling spends equal mass per decade, which matches how learning-rate optima actually sit.', pass: true },
          { title: 'Bayesian optimisation buys information, when its model fits', body: 'A GP surrogate with expected improvement concentrates trials where the surface looks promising or uncertain. Noise plus a misspecified lengthscale turns that concentration into confident wandering.', pass: true },
          { title: 'Early stopping and selection both tax the winner', body: 'Successive halving kills slow starters before they finish. Picking the best of many noisy validation scores inflates the reported number. Both are budget decisions with a measurable price.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Two-bump response surface with Bayesian optimisation and random search trial points">
          {heat}
          {singleRandom.points.map((p, i) => (
            <circle key={`r${i}`} cx={px(p[0])} cy={py(p[1])} r="4" fill="#e11d63" opacity="0.75" />
          ))}
          {singleBo.points.map((p, i) => (
            <circle key={`b${i}`} cx={px(p[0])} cy={py(p[1])} r="4.5" fill="#0f766e" stroke="#ffffff" strokeWidth="1" />
          ))}
          <circle cx={px(BO_OPTIMUM.at[0])} cy={py(BO_OPTIMUM.at[1])} r="10" fill="none" stroke="#b8860b" strokeWidth="3" />
          <text x={px(BO_OPTIMUM.at[0]) + 14} y={py(BO_OPTIMUM.at[1]) - 10} fontSize="13" fill="#7a5b00">
            {`ground-truth optimum ${fmt(BO_OPTIMUM.value)}`}
          </text>
          <text x="12" y="20" fontSize="12" fill="#1e3a5f">
            {`Teal: GP-EI trials clustering on the peak. Rose: random trials, same budget (${trials}), same first points.`}
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <Slider label="Trial budget (BO vs random, hit probability)" value={trials} min={10} max={60} step={5} format={(v) => v.toFixed(0)}
            help="Trials are the currency. Watch regret fall and hit probability saturate." onChange={setTrials} />
          <Slider label="Validation noise sigma (selection bias; BO noise is 7.5x this)" value={noise} min={0} max={0.04} step={0.005} format={(v) => v.toFixed(3)}
            help="Zero noise means selection is honest. Raise it and the winner inflates." onChange={setNoise} />
          <Slider label="Search dimensions (grid levels fixed at 3 per dimension)" value={dims} min={2} max={6} step={1} format={(v) => v.toFixed(0)}
            help="Grid trials grow as 3^dims; only the first two dimensions carry real weight." onChange={setDims} />
          <Slider label="Successive-halving eta (keep 1 in eta each rung)" value={eta} min={2} max={4} step={1} format={(v) => v.toFixed(0)}
            help="Larger eta culls harder: cheaper, and more likely to kill the eventual best." onChange={setEta} />
        </div>

        <Readouts columns={3} items={[
          {
            label: `Grid vs random at ${dims} dims, ${lab.gridRandom.grid.trials} trials each`,
            value: `grid best ${fmt(lab.gridRandom.grid.best, 4)} (${lab.gridRandom.grid.distinctPerDim} distinct values per dim) · random mean best ${fmt(lab.gridRandom.meanRandomBest, 4)} (${lab.gridRandom.grid.trials} distinct) · random wins ${pct(lab.gridRandom.randomWinRate)} of seeds`,
            detail: 'At the shipped 6 dims, 3^6 = 729 grid trials try only 3 distinct values of each dimension that matters, and random search at the same 729 trials beats the grid on every one of 120 paired seeds: mean best -0.0044 against grid -0.0270, optimum 0. Drop dims to 2 and the grid is only 9 trials, so the comparison flips around. The mechanism is effective dimensionality, not magic: the four near-irrelevant dimensions eat 81x of the grid budget.',
          },
          {
            label: 'Even in 2-D, 729 trials: 27x27 grid vs random',
            value: `grid best ${fmt(lab.gridRandomLowDim.grid.best, 5)} · random mean best ${fmt(lab.gridRandomLowDim.meanRandomBest, 5)} · random wins ${pct(lab.gridRandomLowDim.randomWinRate)} of seeds`,
            detail: 'When every dimension matters and the grid is dense, grid and random are near tied on mean best, and the grid still loses about two seeds in three because its fixed levels can straddle the optimum. What the grid buys is a worst-case guarantee and reproducibility, not a better expected best. Random buys distinct values everywhere and an anytime stopping rule.',
          },
          {
            label: 'Hit probability and the log-scale prior',
            value: `top-5% region, ${trials} trials: hit chance ${pct(lab.hit.atTrials, 1)} · learning rate in [5e-4, 2e-3]: uniform ${pct(lab.lr.pUniform, 1)} per draw, log-uniform ${pct(lab.lr.pLog, 1)} · hit in 20 draws ${pct(lab.lr.hitUniform)} vs ${pct(lab.lr.hitLog)}`,
            detail: 'The hit formula 1-(1-q)^n is exact for iid trials: at q = 5% and 30 trials it is 78.5%, and doubling trials does not double it. Scale changes q itself: over 1e-5..1e-1 a uniform draw lands in the good interval 1.5% of the time (measured 1.3% of 20,000 seeded draws) because 90% of its mass sits in the top decade; log-uniform lands there 15.1% (measured 15.1%). Same budget, ten times the hit rate, purely from the prior over scale.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `GP-EI vs random regret, budget ${trials}, 12 paired seeds`,
            value: `BO mean regret ${fmt(lab.bo.meanBoRegret, 4)} · random ${fmt(lab.bo.meanRandomRegret, 4)} · BO wins ${pct(lab.bo.boWinRate)} of seeds`,
            detail: 'At budget 30, clean observations and lengthscale 0.25, BO regret is about 0.020 against random 0.195, winning all 12 paired seeds. Part of that 0.020 is the disclosed candidate-grid floor: EI chooses from a 17x17 grid, so BO cannot land exactly on the optimum. The regret curve drops in steps as EI finds the tall bump, while random improves only when a draw happens to land near it.',
          },
          {
            label: 'Where BO loses: noise and misspecified lengthscale',
            value: `noisy (sigma ${fmt(lab.boNoise, 3)}): BO ${fmt(lab.boNoisy.meanBoRegret, 4)} · lengthscale 1.2: BO ${fmt(lab.boMisspecified.meanBoRegret, 4)}, wins ${pct(lab.boMisspecified.boWinRate)} · both wrong (sigma 0.3, lengthscale 1.2): BO ${fmt(lab.boBroken.meanBoRegret, 4)}, wins ${pct(lab.boBroken.boWinRate)} vs random ${fmt(lab.boBroken.meanRandomRegret, 4)}`,
            detail: 'Noise alone is survivable: the GP averages it. A lengthscale five times too large makes the surrogate believe the surface is nearly flat, EI explores almost blindly, and the advantage over random mostly evaporates. Combine observation noise 0.3 with that lengthscale and BO loses outright, regret about 0.49 against random 0.19, zero of 12 seeds: it confidently chases noise bumps its smooth model cannot discount. BO is a model, and model error is spent trial budget.',
          },
          {
            label: 'Successive halving on planted learning curves (81 configs, full budget 27 each)',
            value: halvText,
            detail: 'Halving at eta 3 costs about 11% of training everything fully, and the selected config quality is 0.9904 against a true best of 0.9944: most of the prize for a ninth of the cost. The price is visible too: the eventual best config is eliminated before the final rung in about 44% of seeds at eta 3, 51% at eta 4, because slow starters (large time constant, high final quality) look mediocre at budget 1. Aggressive eta saves little extra cost here (12.0% to 9.7% from eta 2 to 4) while raising that elimination rate, which is the real tradeoff to price.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Selection bias: best of N validation scores, noise sigma ${fmt(noise, 3)}`,
            value: selText,
            detail: 'True scores spread with sigma 0.01 around 0.80. At noise 0.02, picking the best of 100 configs reports about 0.856 while the winner true score is about 0.812: 0.044 of pure selection inflation, growing to 0.058 at 1,000 configs and near zero for a single config. More trials genuinely find better configs (winner true rises from 0.800 to 0.814), but the reported number rises faster, and the winner still trails the true best config by about 0.018 at 1,000 configs because luck outranks quality at the top.',
          },
          {
            label: 'The correction: held-out re-evaluation / nested selection',
            value: `100 configs: reported ${fmt(lab.selection[2].meanReported)} → held-out ${fmt(lab.selection[2].meanHeldOut)} (winner true ${fmt(lab.selection[2].meanWinnerTrue)})`,
            detail: 'Re-scoring the winner on fresh data removes the inflation in expectation: held-out lands on the winner true score, not the reported one. It does not refund the selection regret: you still shipped the lucky config, not the best one. Nested cross-validation does the same job inside resampling, estimating the whole search procedure rather than the winning config. A test set touched once, after selection, is the cheap version of the same discipline.',
          },
          {
            label: 'Budget allocation, the actual decision',
            value: `eta ${eta}: cost ${pct(lab.halvingChosen.costFraction)} of full · best eliminated ${pct(lab.halvingChosen.bestEliminatedRate)} · ${trials} trials hit top 5% with ${pct(lab.hit.atTrials, 1)}`,
            detail: 'Spend first on scale and ranges (log-uniform where ratios matter), then on distinct values in dimensions that matter (random or BO over grid when effective dimension is low), then on cheap partial training to widen the funnel (halving), and reserve untouched data to price the winner honestly. Trials beyond the hit-probability knee mostly buy selection bias.',
          },
        ]}
        />
        <Formula lines={[
          'Hit probability, iid trials: P(at least one in top fraction q) = 1 - (1 - q)^n, exact',
          'Grid cost: levels^dims trials for levels distinct values per dimension; random: n trials, n distinct values per dimension',
          'Log-uniform: sample log10(lr) uniformly so each decade gets equal mass; uniform on [1e-5, 1e-1] puts ~90% in the top decade',
          'GP-EI: fit GP posterior (mean, sigma) to trials, evaluate argmax of E[max(f(x) - f_best, 0)] under that posterior',
          'Successive halving: rung budgets multiply by eta, keep top 1/eta by partial score; cost is sum over rungs of alive x budget increment',
          'Selection inflation: E[max observed - true of winner] grows with config count and validation noise; held-out re-evaluation is unbiased for the winner',
        ]}
        />
        <Note tone="accent" label="Check" title="Your search ran 1,000 configs and validation jumped from 0.81 to 0.87. Did more trials make the model that much better?">
          <p>{showAnswer
            ? 'Mostly no. In this lesson toy at validation noise 0.02, going from 10 to 1,000 configs moves the winner true score only from about 0.807 to 0.814, while the reported best inflates from 0.835 to 0.872. The extra trials did find a somewhat better config, but most of the headline gain is selection bias: the maximum of many noisy scores is a biased estimate of its own true value. Price the winner on untouched held-out data (or nested CV) before believing the jump, and expect the held-out number near 0.813, not 0.87. More trials are better for the config you ship and worse for the number you report, at the same time.'
            : 'Compare the reported, winner-true and held-out columns in the selection readout as config count grows, before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../gaussian-processes">Gaussian processes</a>,{' '}
          <a href="../cross-validation">cross-validation</a> and{' '}
          <a href="../overfitting">overfitting</a>.
        </p>
      </Plate>
    </div>
  );
}
