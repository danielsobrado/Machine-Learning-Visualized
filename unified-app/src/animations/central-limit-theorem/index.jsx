import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  DISTRIBUTIONS, ar1Mean, berryEsseenBound, buildCltLab, equicorrelatedMean,
  knownSigmaCoverage, ksDistance, llnTail, meanDistribution, moments,
  normalPdf, planSampleSize, tIntervalCoverage,
} from './cltModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

export default function CentralLimitTheorem() {
  const lab = useMemo(buildCltLab, []);
  const [distId, setDistId] = useState('payout');
  const [n, setN] = useState(10);
  const [rho, setRho] = useState(0.1);
  const [margin, setMargin] = useState(0.2);
  const [showAnswer, setShowAnswer] = useState(false);

  const dist = DISTRIBUTIONS[distId];
  const mom = moments(distId);
  const atoms = meanDistribution(distId, n);
  const se = mom.sd / Math.sqrt(n);
  const ks = ksDistance(distId, n);
  const be = berryEsseenBound(distId, n);
  const tail = llnTail(distId, n, 0.5);
  const tCov = n >= 2 ? tIntervalCoverage(distId, n) : null;
  const knownCov = knownSigmaCoverage(distId, n);
  const equi = equicorrelatedMean(mom.sd, n, rho);
  const ar1 = ar1Mean(mom.sd, n, Math.min(rho * 3, 0.9));
  const plan = planSampleSize(mom.sd, margin, rho);
  const planIndependent = planSampleSize(mom.sd, margin, 0);

  const payout = lab.perDist.payout;
  const die = lab.perDist.die;
  const bern = lab.perDist.bernoulli;

  // Standardised axis: atoms as stems at z, normal density as curve.
  const zOf = (mean) => (mean - mom.mean) / se;
  const xOf = (z) => 360 + z * 78;
  const maxProb = Math.max(...atoms.map((a) => a.prob));
  const stemH = (p) => (maxProb === 0 ? 0 : (p / maxProb) * 170);
  const curve = Array.from({ length: 81 }, (_, i) => {
    const z = -4 + i * 0.1;
    // Scale density so its peak matches a stem of the modal atom mass
    // only in shape; the readout carries the exact KS number.
    return `${xOf(z)},${210 - (normalPdf(z) / normalPdf(0)) * 170}`;
  }).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Central limit theorem and law of large numbers: exact convolution of the sample mean, skewed convergence, Cauchy failure, dependence and effective sample size, Berry-Esseen, and exact t-interval coverage"
        title="Averages concentrate, when they can"
        note="Exact toy with planted ground truth, nothing simulated in the headline numbers: three discrete distributions (fair die; rare event p = 0.1; payout 0/1/10 with probabilities 0.8/0.15/0.05) whose sample-mean law is computed exactly by n-fold convolution, so every probability, coverage and distance below is summed, not estimated. The normal curve is the CLT limit; its CDF uses an erf approximation accurate to 1.5e-7, far below every gap reported. Berry-Esseen uses the Shevtsova constant C = 0.4748. True mu and sigma appear only in labelled evaluation (KS distance, exact coverage); the t interval itself uses only the sample, as a learner would compute it. Cauchy facts are the exact stability identity, not a simulation. One seeded running-mean trace is mentioned as simulation where it appears. Neighbours: probability distributions and expected value/variance (the moments spent here), confidence intervals (nominal coverage audited there), hypothesis testing and power/sample size (standard errors spent there)."
      >
        <Steps items={[
          { title: 'The sample mean is a random variable, and its law is a convolution', body: `Draw n iid copies of X and average them. The mean has its own distribution, the sampling distribution, and for a discrete X it is exact arithmetic: the law of the sum is the n-fold convolution of the law of X, and the mean is the sum divided by n. Two dice: P(mean = 3.5) = 6/36, the triangular peak, no simulation involved. Two facts hold for every n and every distribution with the moments in question: E[mean] = mu exactly, and Var(mean) = sigma^2/n exactly when the draws are independent with finite variance. The standard error sigma/sqrt(n) is that square root. For the payout (mu = ${fmt(payout.moments.mean, 2)}, sigma = ${fmt(payout.moments.sd, 3)}), n = 10 gives SE = ${fmt(payout.moments.sd / Math.sqrt(10), 3)}; quadrupling n halves it, which is the whole economics of sample size: precision is bought at sqrt(n) prices. Everything else on this page is about the shape around that centre and the assumptions the two exact facts smuggle in.`, pass: true },
          { title: 'LLN: the mean concentrates, at a price Chebyshev overstates', body: `The law of large numbers says the mean converges to mu: for any fixed epsilon, P(|mean - mu| > epsilon) -> 0, provided E|X| is finite. Priced exactly for the payout at epsilon = 0.5: the tail probability is ${pct(payout.lln[10].exact)} at n = 10, ${pct(payout.lln[30].exact)} at n = 30 and ${pct(payout.lln[100].exact)} at n = 100. Chebyshev's inequality, sigma^2/(n epsilon^2), bounds the same tail using only the variance: at n = 100 it promises at most ${pct(payout.lln[100].chebyshev)} against the exact ${pct(payout.lln[100].exact)}, nearly ten times loose, and at n = 10 the bound is ${fmt(payout.lln[10].chebyshev, 2)}, above 1 and therefore vacuous -- the model flags that instead of silently capping it. Concentration inequalities (the next lesson in this arc) exist because Chebyshev is honest but wasteful: bounded variables concentrate exponentially, not at 1/n. Note what the LLN does not say: nothing about the shape of the wobble, and nothing at any finite n without a rate.`, pass: true },
          { title: 'CLT: the wobble becomes normal, and skewness sets the speed', body: `Standardise: Z = (mean - mu)/(sigma/sqrt(n)). The central limit theorem says Z converges in distribution to N(0,1) when variance is finite. Convergence has a speed, measured here exactly as the Kolmogorov distance between the convolved law and Phi. The die (skewness 0) is already at KS = ${fmt(die.ks[10], 4)} by n = 10 and ${fmt(die.ks[30], 4)} by n = 30. The rare event (skewness ${fmt(bern.moments.skewness, 2)}) sits at ${fmt(bern.ks[10], 4)} at n = 10 and still ${fmt(bern.ks[100], 4)} at n = 100. The payout (skewness ${fmt(payout.moments.skewness, 2)}) is at ${fmt(payout.ks[10], 4)} at n = 10, ${fmt(payout.ks[30], 4)} at n = 30 and ${fmt(payout.ks[100], 4)} at n = 100 -- over five times the die's distance at n = 30. The mechanism is visible: skewness of the mean is gamma1/sqrt(n), so the payout mean still has skewness ${fmt(payout.moments.skewness / Math.sqrt(30), 2)} at n = 30. "n >= 30 is enough" is not a theorem; it is a hope that skewness vetoes. The lattice matters too: a discrete mean jumps in steps, so KS need not fall monotonically at small n even while the trend is 1/sqrt(n).`, pass: true },
          { title: 'Berry-Esseen: a bound on the error, honest and loose', body: `Berry-Esseen prices the CLT error before seeing data: sup|F_Z - Phi| <= C * rho/(sigma^3 sqrt(n)), where rho = E|X - mu|^3 and C = 0.4748 (Shevtsova). The shape factor rho/sigma^3 is ${fmt(die.moments.beRatio, 2)} for the die, ${fmt(bern.moments.beRatio, 2)} for the rare event and ${fmt(payout.moments.beRatio, 2)} for the payout, so the bound at n = 10 reads ${fmt(die.berryEsseen[10], 3)}, ${fmt(bern.berryEsseen[10], 3)} and ${fmt(payout.berryEsseen[10], 3)} against exact KS distances ${fmt(die.ks[10], 3)}, ${fmt(bern.ks[10], 3)} and ${fmt(payout.ks[10], 3)}. The bound holds in every cell of this toy and is roughly two to five times the truth: it is a worst-case guarantee over all distributions with that third moment, not a prediction for yours. At n = 1 for the payout it reads ${fmt(payout.berryEsseen[1], 2)}, above 1, vacuous as a probability bound -- again flagged, not capped. Use it to rank distributions and to size n conservatively; do not read it as the error you will actually get.`, pass: true },
          { title: 'Heavy tails: where the mean does not concentrate at all', body: `Both theorems have hypotheses, and heavy tails break them in two distinct ways. Cauchy(0,1) has no mean and no variance, and it is stable: the mean of n iid copies is exactly Cauchy(0,1) again, for every n. So P(|mean| > 1) = ${fmt(lab.cauchy.pAbsGreaterThan1, 2)} at n = 1, n = 100 and n = 100,000 alike, the interquartile range stays ${fmt(lab.cauchy.iqr, 0)}, and a seeded running-mean path (simulation, seed 7) still jumps past 10 in absolute value within 1,000 steps while the payout path settles at 0.68 against mu = 0.65. One enormous draw every so often re-randomises the average; more data does not help because the new draw can always outvote the accumulated sum. Pareto with tail index alpha = 1.5 splits the theorems: the mean exists (alpha > 1), so the LLN holds, but variance is infinite (alpha <= 2), so fluctuations of the mean scale as n^{-1/3} instead of n^{-1/2} and the limit is a skewed stable law, not the normal. Finite mean buys concentration; finite variance buys the normal shape and the sqrt(n) rate. Neither is automatic.`, pass: true },
          { title: 'Dependence: n correlated draws are fewer draws', body: `Var(mean) = sigma^2/n assumed independence. With every pair correlated at rho (equicorrelated: shared shocks, clustered samples, repeated measures), Var(mean) = sigma^2/n * [1 + (n-1)rho]. At rho = 0.1 and n = 100 the variance factor is ${fmt(lab.equicorr.varianceFactor, 1)}, the standard error inflates ${fmt(lab.equicorr.seInflation, 2)}x, and the effective sample size -- the independent n with the same variance -- is ${fmt(lab.equicorr.effectiveN, 1)}, not 100. Worse, the variance floors at rho sigma^2: n = 10,000 at rho = 0.1 still has effective n under 10.1, because averaging cannot remove the shared component. Serial dependence is the same story with decay: AR(1) at rho = 0.9, n = 100 has variance factor ${fmt(lab.ar1.varianceFactor, 1)} (asymptote (1+rho)/(1-rho) = ${fmt(lab.ar1.asymptoticFactor, 0)}) and effective n = ${fmt(lab.ar1.effectiveN, 1)}; at rho = 0.5 the factor is ${fmt(lab.ar1Half.varianceFactor, 2)} and effective n = ${fmt(lab.ar1Half.effectiveN, 1)}. This is why clustered and time-series standard errors exist, and why "we have a million rows" can mean an effective sample of dozens. Drag rho and watch effective n, not n.`, pass: true },
          { title: 'Coverage: nominal 95% is a claim the CLT must cash', body: `A confidence interval spends the CLT: mean +- 1.96 SE claims 95% coverage. Audited exactly (every composition of counts, multinomial probabilities, no simulation), the t interval mean +- t*s/sqrt(n) covers ${pct(die.tCoverage[10].coverage)} for the die at n = 10, close to nominal, but only ${pct(payout.tCoverage[10].coverage)} for the payout at n = 10 and ${pct(payout.tCoverage[30].coverage)} at n = 30, recovering to ${pct(payout.tCoverage[50].coverage)} at n = 50. The misses are almost entirely one-directional: at n = 10 the interval sits entirely below mu with probability ${pct(payout.tCoverage[10].missBelow)} and entirely above with probability ${pct(payout.tCoverage[10].missAbove, 2)}. The mechanism is the estimated sigma: samples with no 10 in them (probability ${pct(payout.tCoverage[10].zeroVariance)} of all-same samples at n = 10, mostly all zeros) report a small mean and a small s together, so the interval is narrow, low and wrong -- skewness couples the centre and the width. With the true sigma handed to it (labelled evaluation only), the same n = 10 z interval covers ${pct(payout.knownSigmaCoverage[10])}: the CLT shape is not the main failure, estimating sigma from a skewed sample is. The confidence-intervals lesson audits repairs (Wilson, Clopper-Pearson, bootstrap) for proportions; here the lesson is that "95%" inherits every assumption above.`, pass: true },
        ]}
        />

        <div className="flex flex-wrap gap-2" role="group" aria-label="Distribution">
          {Object.values(DISTRIBUTIONS).map((d) => (
            <button key={d.id} type="button" className="ds-btn" aria-pressed={distId === d.id}
              onClick={() => setDistId(d.id)}>
              {d.label}
            </button>
          ))}
        </div>
        <svg viewBox="0 0 720 260" className="w-full" role="img"
          aria-label={`Exact sampling distribution of the standardised mean for ${dist.label} at n = ${n}: stems are convolved atom probabilities, the gold curve is the normal limit shape. Kolmogorov distance ${fmt(ks, 4)}, Berry-Esseen bound ${fmt(be, 4)}.`}>
          {atoms.filter((a) => Math.abs(zOf(a.mean)) <= 4.2).map((a) => (
            <line key={a.mean} x1={xOf(zOf(a.mean))} y1={210} x2={xOf(zOf(a.mean))}
              y2={210 - stemH(a.prob)} stroke="#2563eb" strokeWidth="2" />
          ))}
          <polyline points={curve} fill="none" stroke="#b45309" strokeWidth="2" />
          <line x1="48" y1="210" x2="672" y2="210" stroke="#94a3b8" strokeWidth="1" />
          <line x1={xOf(0)} y1="30" x2={xOf(0)} y2="210" stroke="#cbd5e1" strokeDasharray="4 3" />
          <text x="48" y="22" fontSize="12.5" fill="#334155">
            Exact law of Z = (mean − μ)/(σ/√n), {dist.label}, n = {n} (blue stems) vs N(0,1) shape (gold)
          </text>
          <text x="48" y="232" fontSize="11.5" fill="#64748b">z = −4</text>
          <text x="348" y="232" fontSize="11.5" fill="#64748b">z = 0 (μ)</text>
          <text x="640" y="232" fontSize="11.5" fill="#64748b">z = +4</text>
          <text x="48" y="252" fontSize="11.5" fill="#64748b">
            KS distance {fmt(ks, 4)}; Berry–Esseen bound {fmt(be, 4)}; skewness of mean {fmt(mom.skewness / Math.sqrt(n), 3)}
          </text>
        </svg>

        <ControlBench label="Sampling bench">
          <Slider label="Sample size n" value={n} min={1} max={50} step={1}
            onChange={setN} format={(v) => fmt(v, 0)}
            help="Exact convolution and exact t coverage at this n. Watch KS fall like 1/sqrt(n), slower for skewed laws." />
          <Slider label="Pairwise correlation rho" value={rho} min={0} max={0.3} step={0.01}
            onChange={setRho} format={(v) => fmt(v, 2)}
            help="Equicorrelated draws: variance factor 1 + (n-1)rho, effective n collapses, variance floors at rho sigma^2." />
          <Slider label="Target margin (95% half-width)" value={margin} min={0.05} max={1} step={0.05}
            onChange={setMargin} format={(v) => fmt(v, 2)}
            help="Sample-size design at this distribution's sigma, with and without the correlation above." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Exact sampling law: ${dist.label}, n = ${n}`,
            value: `μ = ${fmt(mom.mean, 3)}, σ = ${fmt(mom.sd, 3)}, SE = ${fmt(se, 4)}; KS to normal ${fmt(ks, 4)} vs Berry–Esseen bound ${fmt(be, 4)}${be >= 1 ? ' (vacuous, above 1)' : ''}; skewness of mean ${fmt(mom.skewness / Math.sqrt(n), 3)}`,
            detail: `Reference KS at n = 30: die ${fmt(die.ks[30], 4)}, rare event ${fmt(bern.ks[30], 4)}, payout ${fmt(payout.ks[30], 4)}. Shape factor rho/sigma^3: ${fmt(die.moments.beRatio, 2)} / ${fmt(bern.moments.beRatio, 2)} / ${fmt(payout.moments.beRatio, 2)}.`,
          },
          {
            label: `LLN tail and interval coverage, n = ${n}`,
            value: `P(|mean − μ| > 0.5) exact ${pct(tail.exact, 2)} vs Chebyshev bound ${tail.vacuous ? `${fmt(tail.chebyshev, 2)} (vacuous)` : pct(tail.chebyshev, 2)}; t-interval coverage ${tCov ? pct(tCov.coverage) : 'needs n >= 2'}${tCov ? ` (miss below ${pct(tCov.missBelow)}, above ${pct(tCov.missAbove, 2)})` : ''}; known-σ z coverage ${pct(knownCov)} (labelled evaluation)`,
            detail: `Payout reference: t coverage ${pct(payout.tCoverage[10].coverage)} at n = 10, ${pct(payout.tCoverage[30].coverage)} at n = 30, ${pct(payout.tCoverage[50].coverage)} at n = 50, misses almost all below. Die at n = 10: ${pct(die.tCoverage[10].coverage)}.`,
          },
          {
            label: `Dependence and design at rho = ${fmt(rho, 2)}`,
            value: `Equicorrelated: variance factor ${fmt(equi.varianceFactor, 2)}, SE ${fmt(equi.se, 4)} (${fmt(equi.seInflation, 2)}x independent), effective n ${fmt(equi.effectiveN, 1)} of ${n}; AR(1) at rho = ${fmt(Math.min(rho * 3, 0.9), 2)}: factor ${fmt(ar1.varianceFactor, 2)}, effective n ${fmt(ar1.effectiveN, 1)}`,
            detail: `Margin ${fmt(margin, 2)} at sigma = ${fmt(mom.sd, 3)}: independent design needs n = ${planIndependent.n}; at rho = ${fmt(rho, 2)} ${plan.feasible ? `needs n = ${plan.n}` : `infeasible at any n (variance floor ${fmt(plan.varianceFloor, 4)} busts the budget ${fmt(plan.targetVariance, 4)})`}.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Heavy-tail verdicts (exact)',
            value: `Cauchy mean: P(|mean| > 1) = ${fmt(lab.cauchy.pAbsGreaterThan1, 2)} and IQR = ${fmt(lab.cauchy.iqr, 0)} at every n; no mean, no variance, no concentration. Pareto alpha = 1.5: mean exists, variance infinite, fluctuations n^{-1/3}, stable limit not normal`,
            detail: 'Finite mean buys the LLN; finite variance buys the CLT shape and sqrt(n) rate. Check the tail before quoting either.',
          },
          {
            label: 'Numbers to remember',
            value: `KS at n = 30: die ${fmt(die.ks[30], 4)} vs payout ${fmt(payout.ks[30], 4)}. Payout t coverage ${pct(payout.tCoverage[10].coverage)} at n = 10 vs known-sigma ${pct(payout.knownSigmaCoverage[10])}. Equicorr rho = 0.1, n = 100: effective n ${fmt(lab.equicorr.effectiveN, 1)}`,
            detail: 'Skewness prices convergence speed, estimated sigma prices coverage, correlation prices effective sample size.',
          },
          {
            label: 'Assumption checklist',
            value: 'Independent? Finite variance? Skewness small against sqrt(n)? Sigma estimated from the same skewed sample? Each no has a measured price above',
            detail: 'Hypothesis tests and power calculations spend the same standard error; they inherit every failure on this page.',
          },
        ]}
        />
        <Formula lines={[
          `Mean: E[mean] = mu, Var(mean) = sigma^2/n (independent, finite variance); SE = sigma/sqrt(n); payout sigma = ${fmt(payout.moments.sd, 3)}, n = 10 SE = ${fmt(payout.moments.sd / Math.sqrt(10), 3)}`,
          `LLN: P(|mean - mu| > eps) -> 0 if E|X| finite; Chebyshev <= sigma^2/(n eps^2); payout eps = 0.5 exact ${pct(payout.lln[100].exact)} at n = 100 vs bound ${pct(payout.lln[100].chebyshev)}`,
          `CLT: Z = (mean - mu)/(sigma/sqrt(n)) -> N(0,1) if variance finite; skewness of mean = gamma1/sqrt(n); KS payout ${fmt(payout.ks[10], 4)} at n = 10, ${fmt(payout.ks[100], 4)} at n = 100`,
          `Berry-Esseen: sup|F_Z - Phi| <= 0.4748 * rho/(sigma^3 sqrt(n)), rho = E|X-mu|^3; payout bound ${fmt(payout.berryEsseen[10], 3)} vs exact ${fmt(payout.ks[10], 3)} at n = 10`,
          `Dependence: equicorr Var(mean) = sigma^2/n [1 + (n-1)rho], floor rho sigma^2, ESS = n/[1+(n-1)rho]; rho = 0.1, n = 100: ESS ${fmt(lab.equicorr.effectiveN, 1)}; AR(1) factor -> (1+rho)/(1-rho)`,
          `Heavy tails: Cauchy mean is Cauchy at every n, P(|mean| > 1) = 0.5; Pareto alpha in (1,2): LLN yes, CLT no, fluctuations n^(1/alpha - 1)`,
        ]}
        />
        <Note tone="accent" label="Check" title="A payout-like metric (mostly 0, occasionally 10) is averaged over n = 30 users. The t interval is narrow and the team reports mu to two decimals, citing n >= 30 and the CLT. What does the exact audit say?">
          <p>{showAnswer
            ? `At n = 30 the exact t-interval coverage for this law is ${pct(payout.tCoverage[30].coverage)}, not 95%, and the misses sit almost entirely below mu (${pct(payout.tCoverage[30].missBelow)} below vs ${pct(payout.tCoverage[30].missAbove, 2)} above): samples missing the rare 10s report a low mean and a low s together, so the interval is narrow, low and wrong. The KS distance to normal is still ${fmt(payout.ks[30], 4)} because skewness of the mean is ${fmt(payout.moments.skewness / Math.sqrt(30), 2)}. n >= 30 is not a theorem. Repairs: much larger n (coverage ${pct(payout.tCoverage[50].coverage)} at n = 50, still short), a skew-aware interval (bootstrap BCa, transformation, or modelling the payout law), and reporting the asymmetry instead of a symmetric +- .`
            : 'Ask what samples with no large payout report for both the mean and s, and which direction the interval then misses.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../sampling-confidence-intervals">confidence intervals</a>{' '}
          (nominal coverage audited for proportions, with repairs),{' '}
          <a href="../hypothesis-testing-intuition">hypothesis testing</a>{' '}
          and <a href="../power-sample-size">power and sample size</a>{' '}
          (the same standard error, spent on decisions), and{' '}
          <a href="../expected-value-variance">expected value and variance</a>{' '}
          (the moments whose existence decides everything above).
        </p>
      </Plate>
    </div>
  );
}
