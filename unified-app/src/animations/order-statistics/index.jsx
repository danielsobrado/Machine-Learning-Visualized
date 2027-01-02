import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, buildOrderStatisticsLab, germanTank, minMaxCoverage,
  seededSortedSample, spacingMean, uniformOrderMean, uniformOrderVariance,
} from './orderStatisticsModel.js';

const fmt = (v, d = 4) => v.toFixed(d);

export default function OrderStatistics() {
  const lab = useMemo(buildOrderStatisticsLab, []);
  const [n, setN] = useState(SHIPPED.n);
  const [k, setK] = useState(SHIPPED.k);
  const [tankSample, setTankSample] = useState(SHIPPED.tankSample);
  const [showAnswer, setShowAnswer] = useState(false);
  const sample = seededSortedSample(n, SHIPPED.seed);
  const mean = uniformOrderMean(n, k);
  const sd = Math.sqrt(uniformOrderVariance(n, k));
  const tank = germanTank(SHIPPED.tankN, tankSample);
  const xOf = (v) => 70 + v * 580;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Order statistics: sorted samples have exact distributions, uniform order statistics are Beta, spacings are Dirichlet and exchangeable with mean one over n plus one, quantile estimator variance is p times one minus p over n times density squared, the sample maximum is biased low and the German tank estimator corrects it, records occur with probability one over k, exponential maxima follow a Gumbel limit, and ranks alone give distribution-free coverage and conformal quantiles"
        title="Sorting creates structure: every rank has a distribution"
        note={`Exact toy, disclosed: n iid Uniform(0,1) draws sorted as X_(1) <= ... <= X_(n), ranks 1-based, shipped n = 9, k = 5, one seeded sample (seed ${SHIPPED.seed}, no Math.random) shown only to make spacings visible; every headline number is exact, not estimated from that sample. Median X_(5) is Beta(5,5): mean 0.5, sd ${fmt(lab.shipped.sd)}, P(0.4 < X_(5) < 0.6) = ${fmt(lab.shipped.probMedianInBand)}. The n+1 spacings including both edges are Dirichlet(1,...,1), each mean 0.1. General laws enter through F and f; quantile and Gumbel formulas are approximations labelled with measured error. Neighbours: probability-distributions (the laws being sorted), fisher-information (the Uniform endpoint where regularity fails), sampling-confidence-intervals and uncertainty-estimation (coverage from ranks).`}
      >
        <Steps items={[
          { title: 'Sorting is a transformation with a law', body: `Draw n iid Uniform(0,1) values and sort them. The k-th smallest X_(k) is not uniform: it needs k-1 draws below it and n-k above, so its density is n! / ((k-1)! (n-k)!) x^(k-1) (1-x)^(n-k), which is Beta(k, n+1-k). Mean k/(n+1), variance k(n+1-k) / ((n+1)^2 (n+2)). Shipped n = 9: expected positions are exactly 0.1, 0.2, ..., 0.9, one per rank, and the median X_(5) is Beta(5,5) with mean 0.5, sd ${fmt(lab.shipped.sd)}, density ${fmt(lab.shipped.pdfAtMean)} at its centre, and P(0.4 < X_(5) < 0.6) = ${fmt(lab.shipped.probMedianInBand)} by the Beta-binomial identity P(X_(k) <= x) = P(Bin(n, x) >= k). The denominator is n+1, not n: ranks divide the interval into n+1 pieces, which is the whole lesson in one fact.`, pass: true },
          { title: 'Spacings: n+1 gaps, exchangeable, mean 1/(n+1)', body: `Include the edges: S_0 = X_(1), S_i = X_(i+1) - X_(i), S_n = 1 - X_(n). Jointly they are Dirichlet(1, ..., 1) on the simplex, so they are exchangeable: the left edge gap, a middle gap and the right edge gap have identical distributions, each Beta(1, n) with mean 1/(n+1) and, at n = 9, sd ${fmt(lab.shipped.spacingSd)} around mean 0.1. They are not independent: covariance is -1/((n+1)^2 (n+2)) = ${fmt(lab.shipped.spacingCovariance, 6)} at n = 9, because the gaps must sum to exactly 1. Exchangeability is why E[X_(k)] = k/(n+1): X_(k) is a sum of k gaps each averaging 1/(n+1). In the seeded shipped sample the gaps run from ${fmt(Math.min(...lab.shipped.sample.spacings))} to ${fmt(lab.shipped.sample.largestSpacing)}: equal in expectation, wildly unequal in any one sample, and the largest gap being triple the mean gap is normal, not a defect.`, pass: true },
          { title: 'Min, max, median: three Beta shapes', body: `Minimum X_(1) is Beta(1, n), skewed toward 0 with mean 1/(n+1); maximum X_(n) is Beta(n, 1), skewed toward 1 with mean n/(n+1); median is symmetric Beta((n+1)/2, (n+1)/2) for odd n. At n = 9: E[min] = 0.1, E[max] = 0.9, yet P(max < 0.9) = 0.9^9 = ${fmt(lab.shipped.probMaxBelowPoint9)} and P(min > 0.1) is the same ${fmt(lab.shipped.probMinAbovePoint1)}: the extremes usually fall short of their means' mirror points because all n draws must cooperate. Extremes concentrate at rate 1/n (sd of max at n = 9 is ${fmt(Math.sqrt(uniformOrderVariance(9, 9)))}), while the median concentrates at rate 1/sqrt(n): different ranks, different asymptotics, priced below.`, pass: true },
          { title: 'General laws: F does the sorting, f sets the scale', body: `For iid draws from a continuous law with cdf F and density f, P(X_(k) <= x) = P(Bin(n, F(x)) >= k) and the density is n! / ((k-1)! (n-k)!) F(x)^(k-1) (1-F(x))^(n-k) f(x). The probability integral transform U = F(X) is Uniform(0,1), so every continuous problem is the uniform toy pushed through F inverse: ranks live in probability space, values live in data space, and f is the exchange rate between them. Continuity is load-bearing: with ties or atoms (discrete data, rounded scores) U is not uniform, ranks need tie rules, and exact Beta statements become approximations. Sorted p-values in fdr-benjamini-hochberg are this machinery with F uniform under the null.`, pass: true },
          { title: 'Quantile variance: p(1-p) / (n f(q_p)^2), density is the price', body: `A sample quantile at level p has asymptotic variance p(1-p) / (n f(q_p)^2): the numerator is binomial wobble in probability space, the denominator converts probability wobble to value wobble through the local density. Median, n = 100, exact densities: Uniform(0,1) f = 1 gives variance 0.0025 (sd 0.05); Laplace f = 0.5 gives 0.01 (sd 0.1); Normal f = 0.3989 gives ${fmt(lab.densities[2].variance, 5)} (sd ${fmt(lab.densities[2].sd)}); Cauchy f = 1/pi gives ${fmt(lab.densities[3].variance, 5)} (sd ${fmt(lab.densities[3].sd)}, exactly pi/20). Same n, same p, sd differing 3.14x purely by density at the quantile. Where f(q_p) = 0 (a gap in support, a flat cdf) the formula is infinite and the sqrt(n) theory fails outright; this lesson's model throws RangeError there instead of capping. Approximation check, labelled: uniform median n = 99 exact variance 0.25/101 = ${fmt(lab.quantileError.exact, 6)} against asymptotic 0.25/99 = ${fmt(lab.quantileError.approximate, 6)}, a +${fmt(lab.quantileError.relativeError * 100, 2)}% overstatement that shrinks like 2/n.`, pass: true },
          { title: 'The maximum is biased: German tank, priced', body: `Serials 1..N, sample n without replacement, m = largest seen. E[m] = n(N+1)/(n+1), always below N: the maximum of a sample underestimates the endpoint by construction. Shipped N = 1000, n = 10: E[m] = ${fmt(lab.tank.expectedMax, 0)}, bias ${fmt(lab.tank.biasNaive, 0)}, and reporting m as N has RMSE ${fmt(lab.tank.rmseNaive, 1)}. The unbiased estimator (n+1)/n * m - 1 (here 1.1 m - 1, so m = 910 maps to exactly 1000) has variance (N-n)(N+1)/(n(n+2)) = ${fmt(lab.tank.varUnbiased, 2)} and RMSE ${fmt(lab.tank.rmseUnbiased, 1)}: correcting bias also wins on MSE, because the bias term dominates. Continuous twin Uniform(0, theta): MLE is the max, E[max] = n theta/(n+1), at theta = 100, n = 9 that is 90 with MSE ${fmt(lab.endpoint.mseNaive, 1)} against unbiased (10/9) max variance ${fmt(lab.endpoint.varUnbiased, 1)}. This is the fisher-information regularity failure in work clothes: endpoint estimation converges at rate 1/n, not 1/sqrt(n), and the naive bound does not apply. Winner's curse is the same bias with the sign flipped: the best of n noisy scores overestimates its true value.`, pass: true },
          { title: 'Records: probability 1/k, expected count H_n', body: `Call a draw a record if it beats everything before it. For iid continuous draws, the k-th draw is the largest of the first k with probability exactly 1/k, by symmetry among those k values, whatever the distribution. Record indicators are independent Bernoulli(1/k) (a rare gift), so expected records in n draws is the harmonic number H_n: ${fmt(lab.records.expected10)} at n = 10, ${fmt(lab.records.expected100)} at n = 100, sd ${fmt(lab.records.sd100)}. Records thin out logarithmically: going from 100 to 10000 draws only doubles the expected count. Any leaderboard, all-time-high series or best-so-far training curve inherits this: early records are cheap, later ones are evidence. Ties break the symmetry argument, which is why rounded metrics produce record inflation.`, pass: true },
          { title: 'Extreme values: exponential max and the Gumbel limit', body: `Max of n Exp(1) draws: CDF (1 - e^-x)^n exactly, mean H_n and variance sum 1/k^2 (independent exponential spacings with rates n, n-1, ..., 1: the Renyi representation). At n = 100, mean ${fmt(lab.expMax.mean100)}, sd ${fmt(lab.expMax.sd100)}: the max grows like ln n while its spread stops shrinking, settling at pi/sqrt(6) = 1.2825. Centred max M_n - ln n converges to Gumbel, CDF exp(-e^-x), mean gamma = 0.5772. Approximation measured at n = 100: exact P(M_100 <= ln 100) = 0.99^100 = ${fmt(lab.expMax.gumbel.exactCdfAtLogN, 6)} against Gumbel e^-1 = ${fmt(lab.expMax.gumbel.gumbelCdfAtZero, 6)}, error ${fmt(lab.expMax.gumbel.cdfError, 6)}; exact mean exceeds ln 100 + gamma by ${fmt(lab.expMax.gumbel.meanError, 6)}. Which extreme-value family applies (Gumbel, Frechet, Weibull) is decided by the tail: bounded support gives Weibull-type endpoint behaviour like the uniform max, power tails give Frechet.`, pass: true },
          { title: 'Ranks alone give coverage: intervals and conformal', body: `Exchangeability turns ranks into guarantees with no distributional assumption. A fresh draw falls inside [X_(1), X_(n)] with probability (n-1)/(n+1): 0.8 at n = 9, so min-max of 9 points is an 80% prediction interval, not a bound on the possible. Split conformal prediction is the same rank arithmetic: with n = 99 calibration scores and alpha = 0.1, take rank ceil(100 x 0.9) = ${lab.conformal.rank}, expected coverage exactly ${fmt(lab.conformal.expectedCoverage, 2)}; if the required rank exceeds n the honest quantile is infinite and more calibration data is the only fix, which the model throws on rather than capping at the max. Distribution-free median interval at n = 20: [X_(6), X_(15)] covers the population median with exact probability ${fmt(lab.medianInterval)} from binomial counts, no density estimate needed. That is the trade against the quantile-variance formula: ranks give exact coverage, density gives width.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 290" className="w-full" role="img"
          aria-label={`Seeded sorted Uniform sample, n = ${n}, seed ${SHIPPED.seed}: rank ${k} value ${fmt(sample.sorted[k - 1])} against exact Beta mean ${fmt(mean)} with sd ${fmt(sd)}; spacing mean ${fmt(spacingMean(n))}, largest observed spacing ${fmt(sample.largestSpacing)}.`}>
          <line x1="70" x2="650" y1="110" y2="110" stroke="#e2e8f0" />
          {Array.from({ length: n }, (_, i) => (
            <line key={`e${i}`} x1={xOf((i + 1) / (n + 1))} x2={xOf((i + 1) / (n + 1))}
              y1="96" y2="124" stroke="#94a3b8" strokeDasharray="3 3" />
          ))}
          {sample.spacings.map((s, i) => {
            const start = i === 0 ? 0 : sample.sorted[i - 1];
            const isLargest = s === sample.largestSpacing;
            return (
              <rect key={`s${i}`} x={xOf(start)} y="190" width={Math.max(1, s * 580)}
                height="26" fill={isLargest ? '#e11d48' : '#334155'} opacity={isLargest ? 1 : 0.75} />
            );
          })}
          {sample.sorted.map((v, i) => (
            <circle key={`p${i}`} cx={xOf(v)} cy="110" r={i + 1 === k ? 8 : 5}
              fill={i + 1 === k ? '#e11d48' : '#0f766e'} />
          ))}
          <text x="70" y="24" fontSize="12.5" fill="#334155">
            Seeded sorted sample (seed {SHIPPED.seed}), n = {n}: points are draws, dashed ticks are exact expected positions k/(n+1)
          </text>
          <text x="70" y="44" fontSize="11" fill="#64748b">
            Rose point is rank k = {k}: observed {fmt(sample.sorted[k - 1])}, exact Beta({k}, {n + 1 - k}) mean {fmt(mean)}, sd {fmt(sd)}
          </text>
          <text x="70" y="176" fontSize="11" fill="#64748b">
            Spacing bars below (edges included, sum to 1): mean gap {fmt(spacingMean(n))}, largest observed {fmt(sample.largestSpacing)} in rose
          </text>
          <text x="70" y="240" fontSize="11" fill="#64748b">
            One seeded sample only: gaps are exchangeable in distribution, unequal in any realisation.
          </text>
          <text x="70" y="262" fontSize="11" fill="#64748b">
            Fresh draw lands in [min, max] with exact probability (n-1)/(n+1) = {fmt(minMaxCoverage(n))} at this n.
          </text>
        </svg>
        <ControlBench label="Order-statistics bench (uniform toy, seeded sample)">
          <Slider label="Sample size n" value={n} min={9} max={40} step={1}
            onChange={setN} format={(v) => fmt(v, 0)}
            help="More draws: expected positions k/(n+1) crowd toward 0 for fixed rank, gaps shrink like 1/(n+1)." />
          <Slider label="Rank k" value={k} min={1} max={9} step={1}
            onChange={setK} format={(v) => fmt(v, 0)}
            help="Which order statistic: min k=1, median near (n+1)/2, max k=n. Beta(k, n+1-k) throughout." />
          <Slider label="Tank sample size" value={tankSample} min={1} max={50} step={1}
            onChange={setTankSample} format={(v) => fmt(v, 0)}
            help="Serials 1..1000 sampled without replacement: watch max bias and the unbiased correction trade off." />
        </ControlBench>
        <Readouts columns={3} items={[
          {
            label: `Rank ${k} of n = ${n}: Beta(${k}, ${n + 1 - k})`,
            value: `exact mean ${fmt(mean)}, sd ${fmt(sd)}; seeded observed ${fmt(sample.sorted[k - 1])}`,
            detail: 'Mean is k/(n+1), never k/n: ranks split [0,1] into n+1 spacings.',
          },
          {
            label: 'Spacings (Dirichlet, exchangeable)',
            value: `mean gap ${fmt(spacingMean(n))}; largest observed gap ${fmt(sample.largestSpacing)} (${fmt(sample.largestSpacing / spacingMean(n), 2)}x mean)`,
            detail: 'Edge gaps have the same law as middle gaps; covariance is negative because gaps sum to 1.',
          },
          {
            label: `German tank N = 1000, sample ${tankSample}`,
            value: `E[max] = ${fmt(tank.expectedMax, 1)}, bias ${fmt(tank.biasNaive, 1)}; RMSE naive ${fmt(tank.rmseNaive, 1)} vs unbiased ${fmt(tank.rmseUnbiased, 1)}`,
            detail: 'Estimator (n+1)/n m - 1 removes bias and wins on MSE at shipped settings.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Quantile variance is density-priced (median, n = 100)',
            value: lab.densities.map((d) => `${d.name} sd ${fmt(d.sd)}`).join('; '),
            detail: 'Asymptotic p(1-p)/(n f^2); uniform n=99 exact check overstates by 2.02%.',
          },
          {
            label: 'Records and exponential extremes',
            value: `records in 100 draws: mean H_100 = ${fmt(lab.records.expected100)}, sd ${fmt(lab.records.sd100)}; Exp max n=100 mean ${fmt(lab.expMax.mean100)}, sd ${fmt(lab.expMax.sd100)}`,
            detail: 'Record probability 1/k for any continuous law; Gumbel CDF error -0.001847 at n = 100.',
          },
          {
            label: 'Rank-only coverage (exact)',
            value: `min-max n=9 coverage 0.8; conformal n=99 alpha=0.1 rank ${lab.conformal.rank} coverage 0.9; median interval [X_(6), X_(15)] n=20 coverage ${fmt(lab.medianInterval)}`,
            detail: 'Exchangeability only: no density, no distributional assumption, ties aside.',
          },
        ]}
        />
        <Formula lines={[
          'Uniform toy: X_(k) ~ Beta(k, n+1-k); E[X_(k)] = k/(n+1); Var = k(n+1-k)/((n+1)^2 (n+2)); n=9 median mean 0.5 sd 0.1508',
          'CDF: P(X_(k) <= x) = P(Bin(n, x) >= k); P(0.4 < median < 0.6) = 0.4669 at n=9; P(max < 0.9) = 0.9^9 = 0.3874',
          'Spacings Dirichlet(1,...,1): exchangeable, mean 1/(n+1), var n/((n+1)^2(n+2)), cov -1/((n+1)^2(n+2))',
          'General law: pdf of X_(k) is n!/((k-1)!(n-k)!) F^(k-1) (1-F)^(n-k) f; U = F(X) uniform iff continuous',
          'Quantile variance approx p(1-p)/(n f(q_p)^2); median n=100 sd: Uniform 0.05, Laplace 0.1, Normal 0.1253, Cauchy 0.1571',
          'Approximation priced: uniform median n=99 exact var 0.25/101 vs asymptotic 0.25/99 (+2.02%); f(q_p)=0 throws',
          'German tank: E[m] = n(N+1)/(n+1); unbiased (n+1)/n m - 1; N=1000 n=10 bias -90, RMSE 122.2 naive vs 90.9 unbiased',
          'Uniform(0,theta) endpoint: E[max] = n theta/(n+1), unbiased var theta^2/(n(n+2)); rate 1/n, MLE biased low',
          'Records: P(k-th is record) = 1/k, independent indicators, E = H_n (5.187 at n=100), sd 1.885',
          'Exp(1) max: CDF (1-e^-x)^n, mean H_n, var sum 1/k^2; Gumbel error at n=100: CDF -0.001847, mean +0.004992',
          'Coverage from ranks: P(new in [min,max]) = (n-1)/(n+1); conformal rank ceil((n+1)(1-alpha)), n=99 alpha=.1 rank 90',
          'Median interval [X_(6), X_(15)] at n=20: exact coverage 0.9586 from binomial counts, distribution-free',
        ]}
        />
        <Note tone="accent" label="Check" title="Two medians, both n = 100: one from Normal(0,1), one from Cauchy(0,1). A colleague says the sample medians are equally precise since n and p match. Sound?">
          <p>{showAnswer
            ? 'No. Quantile variance is p(1-p)/(n f(q_p)^2), and the density at the median differs: Normal f(0) = 0.3989 gives sd 0.1253, Cauchy f(0) = 1/pi = 0.3183 gives sd 0.1571, exactly pi/20, about 25% wider. Uniform(0,1) at f = 1 would give sd 0.05 and Laplace f = 0.5 gives 0.1, a 3.14x spread at identical n and p. Ranks wobble in probability space at a rate set by p and n alone; converting that wobble to data units divides by the local density, so flat spots in the distribution are where quantiles are expensive. At f(q_p) = 0 the sqrt(n) formula does not merely get large, it stops applying.'
            : 'Compare the densities at the median before comparing n: precision is bought with local density, not sample size alone.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../probability-distributions">probability distributions</a>{' '}
          (the laws being sorted),{' '}
          <a href="../fisher-information">Fisher information</a>{' '}
          (why the Uniform endpoint beats the naive bound),{' '}
          <a href="../sampling-confidence-intervals">confidence intervals</a>{' '}
          (coverage claims priced exactly), and{' '}
          <a href="../uncertainty-estimation">uncertainty estimation</a>{' '}
          (rank-based prediction sets in practice).
        </p>
      </Plate>
    </div>
  );
}
