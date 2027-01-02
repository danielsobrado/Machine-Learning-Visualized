import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, binomialPmf, buildGeneratingLab, chernoffBernoulli, cltCfError,
  pgfMoments, tailProb,
} from './generatingFunctionsModel.js';

const fmt = (v, d = 4) => v.toFixed(d);

export default function GeneratingFunctions() {
  const lab = useMemo(buildGeneratingLab, []);
  const [n, setN] = useState(SHIPPED.n);
  const [p, setP] = useState(SHIPPED.p);
  const [threshold, setThreshold] = useState(SHIPPED.threshold);
  const [showAnswer, setShowAnswer] = useState(false);
  const pmf = binomialPmf(n, p);
  const moments = pgfMoments(pmf);
  const thr = Math.min(threshold, n);
  const tail = tailProb(pmf, thr);
  const a = thr / n;
  const chernoff = a > p && a < 1 ? chernoffBernoulli(n, p, a) : null;
  const clt = cltCfError(n);
  const maxP = Math.max(...pmf);
  const xOf = (k) => 70 + (k / Math.max(1, n)) * 580;
  const bw = Math.max(3, 520 / Math.max(1, n));

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Generating functions: probability generating functions encode distributions as coefficients, products are convolutions of independent sums, derivatives at one give moments, moment generating functions may diverge while characteristic functions always exist and prove the central limit theorem, ordinary generating functions solve recurrences, radius of convergence is set by singularities, and Chernoff bounds are moment generating function optimization"
        title="One function, every coefficient: sums become products"
        note={`Exact toys, disclosed: fair dice, binomial and Poisson distributions computed by convolution, centred exponentials for the CLT characteristic-function measurement, Fibonacci by exact BigInt against Binet floats. Conventions: PGF G(z) = E[z^X] for nonnegative integer X, MGF M(t) = E[e^{tX}], CF phi(t) = E[e^{itX}]. Shipped bench n = 20, p = 0.3, threshold 10: mean ${fmt(lab.shippedMoments.mean, 2)}, variance ${fmt(lab.shippedMoments.variance, 2)}, exact tail P(X >= 10) = ${fmt(lab.shippedTail, 5)}. Approximations are labelled with measured error; divergent MGFs throw rather than returning a plausible number. Neighbours: combinatorics (counting coefficients), central-limit-theorem (the limit), concentration-inequalities (the Chernoff exponent in use), complex-fourier (the transform behind the CF).`}
      >
        <Steps items={[
          { title: 'Coefficients are the distribution', body: `The probability generating function G(z) = sum_k P(X = k) z^k stores the whole distribution as coefficients: read P(X = k) off as the coefficient of z^k, and G(1) = 1 because probabilities sum to one. A fair die has G(z) = (z + z^2 + ... + z^6)/6. Binomial(n, p) is (1 - p + pz)^n expanded: coefficient extraction is exactly the binomial formula, computed here by repeated convolution so no factorial ever overflows. Poisson(lambda) has G(z) = exp(lambda(z - 1)); at lambda = 2, P(X = 3) = ${fmt(lab.poisson3, 5)} exactly e^-2 2^3/3!. Ordinary generating functions do the same for counts: (1 + x + x^2 + ...)^k counts solutions, which is stars and bars from combinatorics wearing algebra.`, pass: true },
          { title: 'Product means sum: convolution for free', body: `For independent X and Y, G_{X+Y}(z) = G_X(z) G_Y(z), because E[z^{X+Y}] factors. Multiplying polynomials convolves coefficients, so the hard sum over ways to split a total becomes one multiplication. Two dice: coefficient of z^7 in ((z+...+z^6)/6)^2 is 6/36 = ${fmt(lab.pSeven, 4)}, the six splits of 7. Binomial(4, 0.3) times Binomial(6, 0.3) equals Binomial(10, 0.3) coefficient by coefficient, verified to 1e-12 in tests; Poisson(lambda1) times Poisson(lambda2) is Poisson(lambda1 + lambda2) because exp(lambda1(z-1)) exp(lambda2(z-1)) adds exponents. Independence is load-bearing: dependent sums do not factor, and no algebra rescues that.`, pass: true },
          { title: 'Derivatives at z = 1 are moments', body: `Differentiate term by term: G'(1) = E[X], and G''(1) = E[X(X-1)], the second factorial moment, so Var(X) = G''(1) + G'(1) - G'(1)^2. Binomial(10, 0.3): G'(1) = ${fmt(lab.binomMoments.mean, 2)}, G''(1) = ${fmt(lab.binomMoments.factorial2, 2)}, variance ${fmt(lab.binomMoments.variance, 2)}, matching direct summation to machine precision. The trap is reading G''(1) itself as variance or as E[X^2]: it is E[X(X-1)], off by exactly the mean from E[X^2]. Factorial moments are why PGFs suit counting: falling factorials are what differentiation produces.`, pass: true },
          { title: 'MGF: moments and uniqueness, where it exists', body: `The moment generating function M(t) = E[e^{tX}] = G(e^t) for integer X. Derivatives at 0 give raw moments M^(k)(0) = E[X^k], and if M exists in an open interval around 0 it determines the distribution uniquely. Binomial M(t) = (1 - p + p e^t)^n, Poisson exp(lambda(e^t - 1)), normal exp(mu t + sigma^2 t^2/2): sums of independents multiply, so closure properties (binomial, Poisson, normal sums stay in family) are one-line proofs. The price: existence. Heavy tails kill it, next step.`, pass: true },
          { title: 'Where the MGF does not exist, priced honestly', body: `Cauchy: E[e^{tX}] diverges for every t != 0 because e^{tx}/(pi(1+x^2)) is not integrable on the side t points to; this lesson's model throws RangeError instead of returning a truncated integral that grows without bound as the truncation widens. Lognormal is subtler: every moment exists, E[X^k] = e^{k^2/2} at sigma = 1, yet the MGF series sum t^k E[X^k]/k! diverges for t > 0 because terms grow: at t = 0.5 the k = 8 term alone is ${lab.lognormalTerms[4].term.toExponential(2)} and rising. All moments existing does not imply an MGF, and lognormal is not even determined by its moments. Moments are weaker than they look.`, pass: true },
          { title: 'Characteristic function: always exists, and proves the CLT', body: `phi(t) = E[e^{itX}] always exists because |e^{itX}| = 1; it is the Fourier transform of the distribution (complex-fourier), and it always determines the distribution. Cauchy phi(t) = e^{-|t|}, perfectly finite where its MGF diverges. CLT proof sketch: standardise, expand log phi(t/sqrt(n)) = -t^2/(2n) + o(1/n) using mean 0 and variance 1, raise to n, get e^{-t^2/2}, the Gaussian CF; Levy continuity turns CF convergence into distribution convergence. Measured here for centred exponentials, max |phi_{S_n}(t) - e^{-t^2/2}| on t in [-3, 3]: n = 1 gives ${fmt(lab.clt[0].maxError, 3)}, n = 20 gives ${fmt(lab.clt[2].maxError, 3)}, n = 400 gives ${fmt(lab.clt[4].maxError, 3)}, decaying like 1/sqrt(n) because skewness is the leading correction. Cauchy has no variance, its CF e^{-|t|} has a cusp at 0, the expansion fails, and its mean never concentrates: the CF shows exactly where the CLT hypotheses bite.`, pass: true },
          { title: 'Recurrences: Fibonacci by partial fractions', body: `The ordinary generating function of Fibonacci (F_0 = 0, F_1 = 1) is x/(1 - x - x^2): the recurrence F_n = F_{n-1} + F_{n-2} becomes algebra. Partial fractions over the roots phi and psi give Binet's formula F_n = (phi^n - psi^n)/sqrt(5), a closed form with irrational parts cancelling to an integer. In floating point the cancellation is not free: Binet error is 1.9e-5 at n = 50, 0.44 at n = 70, and ${fmt(lab.fib[3].error, 0)} at n = 80 against exact BigInt F_80 = ${lab.fib[3].exact}. The generating function is exact; evaluating its closed form in doubles is an approximation with measured, growing error. Round Binet only while error stays under 0.5, roughly n <= 70.`, pass: true },
          { title: 'Radius of convergence: singularities set the fence', body: `A power series converges inside the disc reaching the nearest singularity and diverges outside, however nice the function is there. 1/(1 + x^2) = sum (-1)^k x^{2k} has poles at x = +/- i, radius exactly 1: at x = 0.5 twelve terms give ${fmt(lab.radius.atHalf, 6)} against true 0.8, but at x = 2 partial sums run 1, -3, 13, -51, -819 while the function value is a calm 0.2. That is analytic continuation: the function extends beyond the disc, the series does not. Coefficient growth reads the radius back: 1/(1 - 2x) has coefficients 2^k and radius 1/2; Fibonacci coefficients grow like phi^n because the nearest pole of x/(1-x-x^2) sits at 1/phi. Growth rate of coefficients and distance to singularity are the same fact.`, pass: true },
          { title: 'Chernoff is MGF optimization; random sums compose', body: `P(S_n >= n a) <= e^{-t n a} M(t)^n for any t > 0 by Markov on e^{t S_n}; minimising over t is exactly the Chernoff exponent. Bernoulli p = 0.1, a = 0.15, n = 200 (the concentration-inequalities toy): optimal t* = ${fmt(lab.chernoff.tStar, 4)}, bound e^{-n D(a||p)} = ${fmt(lab.chernoff.bound, 5)}, exact tail ${fmt(lab.chernoffExactTail, 5)}, ratio ${fmt(lab.chernoff.bound / lab.chernoffExactTail, 2)}x. The KL divergence in that exponent is the Legendre transform of the log MGF: large deviations theory in one line. Composition handles random sums: N ~ Poisson(3) dice, G_S(z) = G_N(G_X(z)), Wald mean 3 x 3.5 = ${fmt(lab.wald.mean, 1)}, variance lambda E[X^2] = ${fmt(lab.wald.variance, 1)} exactly. Generating functions compose where distributions convolve: that is the whole toolkit.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 290" className="w-full" role="img"
          aria-label={`Binomial coefficient bars for n = ${n}, p = ${fmt(p, 2)}: mean ${fmt(moments.mean, 2)}, variance ${fmt(moments.variance, 2)}, exact tail at ${thr} is ${fmt(tail, 5)}.`}>
          <line x1="70" x2="650" y1="250" y2="250" stroke="#e2e8f0" />
          {pmf.map((v, k) => (
            <rect key={k} x={xOf(k) - bw / 2} y={250 - (v / maxP) * 190}
              width={bw} height={(v / maxP) * 190}
              fill={k >= thr ? '#e11d48' : '#334155'} />
          ))}
          <text x="70" y="20" fontSize="12.5" fill="#334155">
            Coefficients of (1 - p + pz)^n, n = {n}, p = {fmt(p, 2)}: rose tail k &gt;= {thr}
          </text>
          <text x="70" y="270" fontSize="11" fill="#64748b">k (coefficient index)</text>
          <text x="70" y="284" fontSize="11" fill="#64748b">
            Bar heights are exact P(X = k) by convolution. Mean and variance below come from derivatives at z = 1.
          </text>
        </svg>
        <ControlBench label="Generating-function bench (binomial coefficients)">
          <Slider label="Trials n" value={n} min={1} max={60} step={1}
            onChange={(v) => { setN(v); }} format={(v) => fmt(v, 0)}
            help="Power of the Bernoulli PGF. More factors, narrower relative spread, CF nearer Gaussian." />
          <Slider label="Success p" value={p} min={0.05} max={0.9} step={0.05}
            onChange={setP} format={(v) => fmt(v, 2)}
            help="Coefficient weights of one factor (1 - p + pz). Mean np, variance np(1-p) from G'(1), G''(1)." />
          <Slider label="Tail threshold k" value={threshold} min={1} max={60} step={1}
            onChange={setThreshold} format={(v) => fmt(v, 0)}
            help="Exact tail sum of rose coefficients, priced against the Chernoff MGF bound when k/n > p." />
        </ControlBench>
        <Readouts columns={3} items={[
          {
            label: `Derivatives at z = 1 (n = ${n}, p = ${fmt(p, 2)})`,
            value: `G'(1) = mean ${fmt(moments.mean, 3)}; G''(1) = E[X(X-1)] ${fmt(moments.factorial2, 3)}; variance ${fmt(moments.variance, 3)}`,
            detail: 'Variance is G\'\'(1) + G\'(1) - G\'(1)^2, not G\'\'(1) alone.',
          },
          {
            label: `Exact tail vs Chernoff (k >= ${thr})`,
            value: chernoff
              ? `exact ${tail.toExponential(3)}; Chernoff bound ${chernoff.bound.toExponential(3)} at t* = ${fmt(chernoff.tStar, 3)}; ratio ${fmt(chernoff.bound / Math.max(tail, 1e-300), 2)}x`
              : `exact ${tail.toExponential(3)}; threshold at or below the mean, so the upper-tail Chernoff bound does not apply`,
            detail: 'Chernoff is minimising e^{-tna} M(t)^n over t: MGF optimization, exponent n D(a||p).',
          },
          {
            label: 'CLT through the characteristic function',
            value: `centred exponentials, n = ${n}: max |phi(t) - e^{-t^2/2}| on [-3, 3] is ${fmt(clt.maxError, 4)} (n = 400: ${fmt(lab.clt[4].maxError, 4)})`,
            detail: 'Product of CFs converging to the Gaussian CF; skewness sets the 1/sqrt(n) rate.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Convolution checks (exact)',
            value: `two dice P(7) = ${fmt(lab.pSeven, 4)} = 6/36; Bin(4,.3) x Bin(6,.3) = Bin(10,.3) to 1e-12; Poisson(2) P(3) = ${fmt(lab.poisson3, 5)}`,
            detail: 'Product of PGFs is the pmf of the independent sum.',
          },
          {
            label: 'Failure modes measured',
            value: `Cauchy and lognormal MGFs diverge (lognormal series k=8 term ${lab.lognormalTerms[4].term.toExponential(2)} at t=0.5); Binet error ${fmt(lab.fib[3].error, 0)} at n=80; 1/(1+x^2) series at x=2 partial -819 vs function 0.2`,
            detail: 'CF always exists; series and closed forms have fences. Model throws instead of faking divergent values.',
          },
          {
            label: 'Random sum (Wald, exact)',
            value: `Poisson(3) fair dice: mean ${fmt(lab.wald.mean, 1)}, variance ${fmt(lab.wald.variance, 1)} = lambda E[X^2]`,
            detail: 'Composition G_N(G_X(z)): generating functions compose where counts randomise.',
          },
        ]}
        />
        <Formula lines={[
          'PGF G(z) = E[z^X] = sum_k P(X=k) z^k; G(1) = 1; coefficient of z^k is P(X = k)',
          'Independent sum: G_{X+Y} = G_X G_Y (convolution); two dice P(7) = 6/36; Bin(4,.3)Bin(6,.3) = Bin(10,.3)',
          'Moments: G\'(1) = E[X], G\'\'(1) = E[X(X-1)], Var = G\'\'(1) + G\'(1) - G\'(1)^2; Bin(10,.3): 3, 8.1, 2.1',
          'MGF M(t) = E[e^{tX}]; Bin (1-p+pe^t)^n, Poisson e^{lambda(e^t-1)}, normal e^{mu t + sigma^2 t^2/2}; unique where it exists near 0',
          'No MGF: Cauchy for any t != 0; lognormal for t > 0 despite all moments (series terms grow, k=8 term 7.7e6 at t=0.5)',
          'CF phi(t) = E[e^{itX}] always exists, |phi| <= 1, determines the law; Cauchy phi = e^{-|t|}; CLT: phi(t/sqrt(n))^n -> e^{-t^2/2}',
          'CLT measured (centred exponential): max CF error 0.379 at n=1, 0.087 at n=20, 0.019 at n=400 on t in [-3,3]',
          'Fibonacci OGF x/(1-x-x^2), Binet (phi^n-psi^n)/sqrt(5); float error 1.9e-5 at n=50, 60 at n=80 vs exact BigInt',
          'Radius = distance to nearest singularity: 1/(1+x^2) radius 1 (poles +/-i), series at x=2 diverges though f(2)=0.2',
          'Chernoff: min_t e^{-tna} M(t)^n = e^{-n D(a||p)}; n=200 p=.1 a=.15 bound 0.08655 vs exact tail 0.01633 (5.30x)',
          'Random sum: G_S = G_N o G_X; Wald E[S] = E[N]E[X]; Poisson(3) dice mean 10.5 variance 45.5',
        ]}
        />
        <Note tone="accent" label="Check" title="A distribution has all moments finite. A colleague concludes its MGF exists near 0 and the moments determine the distribution. Sound?">
          <p>{showAnswer
            ? 'No. Lognormal has every moment, E[X^k] = e^{k^2 sigma^2/2}, yet its MGF diverges for every t > 0: at sigma = 1, t = 0.5 the series terms t^k E[X^k]/k! reach 7.7e6 by k = 8 and keep growing, so the series cannot converge. Worse, lognormal is not determined by its moments at all: other distributions share the same moment sequence. What always exists and always determines the law is the characteristic function phi(t) = E[e^{itX}], bounded by 1 in modulus; Cauchy is the extreme case, no mean, no MGF, but phi(t) = e^{-|t|} exactly. Reach for the CF when tails are heavy, and check MGF existence in an interval around 0 before quoting uniqueness.'
            : 'Test it against lognormal: compute a few terms of sum t^k E[X^k]/k! at small t and watch whether they shrink.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../combinatorics">combinatorics &amp; counting</a>{' '}
          (the coefficients being counted),{' '}
          <a href="../central-limit-theorem">CLT &amp; LLN</a>{' '}
          (the limit the CF converges to),{' '}
          <a href="../concentration-inequalities">concentration inequalities</a>{' '}
          (Chernoff exponents in use), and{' '}
          <a href="../complex-fourier">complex numbers &amp; Fourier</a>{' '}
          (the transform behind the characteristic function).
        </p>
      </Plate>
    </div>
  );
}
