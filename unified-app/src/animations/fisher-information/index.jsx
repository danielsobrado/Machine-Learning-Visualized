import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, buildFisherLab, expectedLogLik, fisherFacts, quadraticApprox,
} from './fisherModel.js';

const fmt = (v, d = 4) => v.toFixed(d);

export default function FisherInformation() {
  const lab = useMemo(buildFisherLab, []);
  const [p, setP] = useState(SHIPPED.p);
  const [n, setN] = useState(SHIPPED.n);
  const [delta, setDelta] = useState(SHIPPED.delta);
  const [showAnswer, setShowAnswer] = useState(false);
  const current = fisherFacts({ p, n, delta: Math.min(delta, 0.9 - p > 0.01 ? delta : 0.01) });
  const shipped = lab.shipped;

  const qx = (q) => 70 + q * 580;
  const curve = (fn) => Array.from({ length: 97 }, (_, i) => {
    const q = 0.02 + (i / 96) * 0.96;
    return [q, fn(p, q)];
  });
  const exactPts = curve(expectedLogLik);
  const approxPts = curve(quadraticApprox);
  const top = expectedLogLik(p, p);
  const y = (v) => 40 + Math.min(210, (top - v) * 420);
  const pathOf = (pts) => pts
    .map(([q, v], i) => `${i === 0 ? 'M' : 'L'}${qx(q).toFixed(1)},${y(v).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Fisher information: score variance equals expected curvature, the Cramer-Rao bound p(1-p)/n attained by the sample mean, reparametrisation through the squared Jacobian, sufficiency, natural gradient as inverse-Fisher rescaling, KL curvature, observed against expected information, and the Uniform counterexample where regularity fails"
        title="Curvature is information, until regularity fails"
        note="Exact toy, nothing simulated: Bernoulli p = 0.3, n = 100 shipped, every quantity closed form. Score mean is exactly 0, score variance and expected negative Hessian both equal I(p) = 1/(p(1-p)) = 4.7619 per observation, and the Cramer-Rao variance bound 0.0021 is attained by the sample mean. The Uniform(0, theta) panel is the failure mode: support depends on theta, regularity fails, and an unbiased estimator beats the naive bound by exactly n + 2. Invalid inputs throw rather than clamp. Neighbours: maximum-likelihood-estimation (the estimator whose variance this bounds), second-order-optimization (Fisher as expected Hessian, Gauss-Newton), cross-entropy (KL, whose curvature is Fisher), central-limit-theorem (why the MLE variance is the bound asymptotically)."
      >
        <Steps items={[
          { title: 'The score has mean zero and variance I(p)', body: `For one Bernoulli draw the score d/dp log f(x; p) takes value 1/p = ${fmt(shipped.bernoulli.score1, 4)} when x = 1 and -1/(1-p) = ${fmt(shipped.bernoulli.score0, 4)} when x = 0. Its expectation under the truth is exactly ${fmt(shipped.bernoulli.scoreMean, 4)}: on average the log-likelihood is flat at the truth, which is why the MLE equation (total score = 0) is a fair fight. Its variance is ${fmt(shipped.bernoulli.scoreVariance, 4)}, and that variance is the Fisher information I(p) = 1/(p(1-p)). Information is how much the score swings: a parameter the data can barely move produces a quiet score.`, pass: true },
          { title: 'Two definitions, one number: score variance = expected curvature', body: `Differentiate again and take expectations: E[-d2/dp2 log f] = 1/(p(1-p)) = ${fmt(shipped.bernoulli.infoPerObs, 4)}, the same number. That identity is the regularity conditions doing work (swap derivative and integral, support independent of p), and it is why Fisher information is both a variance and a curvature: the expected log-likelihood curve below bends down at rate I(p) at the truth. Observed information replaces the expectation with the realised sample: at k = 40 successes in 100, observed information is ${fmt(lab.observed.observed, 1)} against expected-at-truth ${fmt(lab.observed.expectedAtTrue, 1)}, so the observed standard error ${fmt(lab.observed.observedSe, 4)} is honestly larger than the expected ${fmt(lab.observed.expectedSe, 4)}. For Bernoulli, observed at p-hat equals expected at p-hat exactly; in general they differ, and Fisher scoring uses expected where Newton uses observed.`, pass: true },
          { title: 'Cramer-Rao: no unbiased estimator beats 1/(nI)', body: `Information adds over independent draws: n = 100 gives total ${fmt(shipped.bernoulli.infoTotal, 1)}. Any unbiased estimator of p has variance at least 1/(nI(p)) = p(1-p)/n = ${fmt(shipped.bernoulli.crlbVariance, 4)}, a standard deviation floor of ${fmt(shipped.bernoulli.crlbSd, 4)}. The sample mean attains it exactly, so p-hat is efficient here, not merely consistent. The bound prices sample size before collecting data: halving the standard error needs four times the draws, and a rarer event (p near 0 or 1) carries more information per draw about p in absolute terms, I(p) = 100/21 at p = 0.3 against 4 at p = 0.5. Estimators that miss the bound pay measurably: the sample median on normal data has asymptotic variance pi/2 times the mean's, efficiency 2/pi = ${fmt(lab.families.medianEfficiency, 4)}, the price of robustness when the model is exactly right.`, pass: true },
          { title: 'Reparametrisation: information transforms, the bound agrees', body: `Change coordinates and I picks up the squared Jacobian. In logit coordinates phi = log(p/(1-p)) = ${fmt(shipped.reparam.logit, 4)}, information per observation is p(1-p) = ${fmt(shipped.reparam.logitInfoPerObs, 4)} and the CRLB variance for phi is ${fmt(shipped.reparam.logitCrlbVariance, 4)} (sd ${fmt(shipped.reparam.logitCrlbSd, 4)}): the same uncertainty, relabelled. For theta = p^2, I(theta) = ${fmt(shipped.reparam.squareInfoPerObs, 4)} and the bound ${fmt(shipped.reparam.squareCrlbVariance, 6)} matches the delta method (2p)^2 x 0.0021 exactly. This is why standard errors are coordinate-dependent but the underlying precision is not, and why Wald intervals on the logit scale behave better near boundaries: the geometry is straighter there.`, pass: true },
          { title: 'Sufficiency: the count is the whole dataset, for p', body: `The Bernoulli likelihood depends on the data only through the count k: ${lab.sufficiency.sequences} of the ${lab.sufficiency.totalSequences} sequences of 10 draws have k = 3, and every one of them gives the identical likelihood curve. Order carries zero information about p, which is what sufficient means. The sample sum is sufficient for a normal mean, the maximum for Uniform(0, theta). Sufficiency is data compression with a proof: keep the statistic, lose nothing about the parameter. It is also model-relative: the same count is not sufficient once draws are correlated or p drifts, because then order starts to speak.`, pass: true },
          { title: 'Natural gradient: steepest descent in distribution space', body: `An ordinary gradient step treats p = 0.3 and p = 0.01 as equally spaced coordinates; the distributions are not equally spaced. Premultiplying by I(p)^-1 = p(1-p) = 0.21 rescales the step to the local geometry: a raw gradient of 10 becomes a natural gradient of 2.1 at p = 0.3, 2.5 at p = 0.5, and under 0.1 at p = 0.01, where a unit step in p is an enormous move in distribution space. In logit coordinates the Fisher metric is the identity up to scale and the natural gradient is the plain gradient, which is one reason logistic regression is parametrised that way. K-FAC and Shampoo in second-order-optimization are this idea at network scale: approximate I^-1 cheaply, step in the geometry that matters.`, pass: true },
          { title: 'KL curvature: Fisher is the local metric on distributions', body: `KL(p || p + delta) at delta = 0.05 is exactly ${fmt(shipped.kl.exact, 6)}; the quadratic Fisher approximation delta^2 I(p)/2 reads ${fmt(shipped.kl.approx, 6)}, about 5.7% high. At delta = 0.01 the approximation is within about 1.2% (${fmt(lab.klSmall.exact, 6)} against ${fmt(lab.klSmall.approx, 6)}); at delta = 0.1 it overshoots by about 10%. And KL is asymmetric, KL(p+delta || p) = ${fmt(shipped.kl.reverse, 6)}, while any quadratic form is symmetric: Fisher geometry is exact infinitesimally and a priced approximation at finite distance. Cross-entropy training lives here: expected excess loss over the truth is KL, and its curvature at the optimum is the Fisher matrix.`, pass: true },
          { title: 'Uniform(0, theta): regularity fails and the bound collapses', body: `For Uniform(0, theta) the support itself depends on theta, the score identity breaks, and the naive CRLB theta^2/n = ${fmt(shipped.uniform.naiveCrlb, 4)} at theta = 2, n = 10 is simply false as a floor: the unbiased estimator (n+1)/n x max has variance theta^2/(n(n+2)) = ${fmt(shipped.uniform.unbiasedVariance, 4)}, beating the naive bound by exactly n + 2 = ${fmt(shipped.uniform.beatFactor, 0)}x, and at n = 100 by ${fmt(lab.uniformLarge.beatFactor, 0)}x. Variance falls like 1/n^2, not 1/n, because the maximum pins the boundary. The lesson is not that bounds are useless; it is that the CRLB is a theorem with hypotheses. Boundary parameters, support depending on theta, and non-identifiable directions (singular Fisher matrix) are where the formula must be checked before it is quoted, exactly the boundary-MLE warning in maximum-likelihood-estimation.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 290" className="w-full" role="img"
          aria-label={`Expected log-likelihood per observation against candidate q at truth p = ${p}: exact curve peaks at q = p, quadratic Fisher approximation tracks it near the peak and diverges away; information per observation ${fmt(current.bernoulli.infoPerObs, 3)}, CRLB sd ${fmt(current.bernoulli.crlbSd, 4)} at n = ${n}.`}>
          <line x1="70" x2="650" y1="250" y2="250" stroke="#e2e8f0" />
          {[0, 0.25, 0.5, 0.75, 1].map((q) => (
            <text key={q} x={qx(q)} y="270" fontSize="11" fill="#64748b" textAnchor="middle">q = {q}</text>
          ))}
          <path d={pathOf(approxPts)} fill="none" stroke="#9333ea" strokeWidth="1.8" strokeDasharray="6 3" />
          <path d={pathOf(exactPts)} fill="none" stroke="#b45309" strokeWidth="2.6" />
          <line x1={qx(p)} x2={qx(p)} y1="40" y2="250" stroke="#b45309" strokeDasharray="3 3" />
          <circle cx={qx(p)} cy={y(top)} r="4.5" fill="#b45309" />
          <text x="70" y="20" fontSize="12.5" fill="#334155">
            Expected log-likelihood per draw (amber) vs quadratic Fisher approximation (purple dashed), truth p = {fmt(p, 2)}
          </text>
          <text x="70" y="284" fontSize="11" fill="#64748b">
            Curvature at the peak is -I(p) = -{fmt(current.bernoulli.infoPerObs, 3)}; the approximation is local, KL asymmetry is what it misses.
          </text>
        </svg>

        <ControlBench label="Fisher bench">
          <Slider label="True p" value={p} min={0.05} max={0.9} step={0.01}
            onChange={setP} format={(v) => fmt(v, 2)}
            help="Information per draw is 1/(p(1-p)): rarer events inform more, in absolute terms." />
          <Slider label="Draws n" value={n} min={10} max={1000} step={10}
            onChange={setN} format={(v) => fmt(v, 0)}
            help="Information adds; the CRLB standard deviation falls like 1/sqrt(n)." />
          <Slider label="KL step delta" value={delta} min={0.01} max={0.2} step={0.01}
            onChange={setDelta} format={(v) => fmt(v, 2)}
            help="Exact KL against its quadratic Fisher approximation; watch the ratio drift from 1." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Bernoulli at p = ${fmt(p, 2)}, n = ${n}`,
            value: `I per draw ${fmt(current.bernoulli.infoPerObs, 4)}; total ${fmt(current.bernoulli.infoTotal, 1)}; CRLB variance ${fmt(current.bernoulli.crlbVariance, 5)}, sd floor ${fmt(current.bernoulli.crlbSd, 4)}; score values ${fmt(current.bernoulli.score1, 3)} / ${fmt(current.bernoulli.score0, 3)}, mean 0`,
            detail: 'Sample mean attains the bound exactly. No unbiased estimator of p does better at this n.',
          },
          {
            label: 'Reparametrisation and natural gradient',
            value: `logit I per draw ${fmt(current.reparam.logitInfoPerObs, 4)}, CRLB sd ${fmt(current.reparam.logitCrlbSd, 4)}; theta = p^2 bound ${fmt(current.reparam.squareCrlbVariance, 6)} = delta method; natural gradient rescales raw steps by p(1-p) = ${fmt(p * (1 - p), 4)}`,
            detail: 'Coordinates change the numbers, not the precision. Steps should be taken in distribution geometry.',
          },
          {
            label: `KL curvature at delta = ${fmt(current.kl.delta, 2)}`,
            value: `exact KL ${fmt(current.kl.exact, 6)}; quadratic ${fmt(current.kl.approx, 6)}; ratio ${fmt(current.kl.ratio, 4)}; reverse KL ${fmt(current.kl.reverse, 6)} (asymmetric)`,
            detail: 'Fisher is the infinitesimal metric. Finite steps pay the asymmetry the quadratic cannot see.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Observed vs expected (shipped sample k = 40/100)',
            value: `observed I ${fmt(lab.observed.observed, 1)} = expected at p-hat; expected at truth ${fmt(lab.observed.expectedAtTrue, 1)}; observed SE ${fmt(lab.observed.observedSe, 4)} vs expected ${fmt(lab.observed.expectedSe, 4)}`,
            detail: 'The realised sample was less informative than average. Fisher scoring uses expected, Newton observed.',
          },
          {
            label: 'Other families, median efficiency',
            value: `normal mean (sigma = 2, n = 25) CRLB sd ${fmt(lab.families.normalMean.crlbSd, 2)}; Poisson (lambda = 2, n = 50) sd ${fmt(lab.families.poisson.crlbSd, 2)}; normal median efficiency 2/pi = ${fmt(lab.families.medianEfficiency, 4)}`,
            detail: 'Same theorem, different I. Robustness on exactly-normal data costs about 36% efficiency.',
          },
          {
            label: 'Uniform counterexample (theta = 2, n = 10)',
            value: `naive CRLB ${fmt(shipped.uniform.naiveCrlb, 4)}; unbiased max variance ${fmt(shipped.uniform.unbiasedVariance, 4)}; beats bound ${fmt(shipped.uniform.beatFactor, 0)}x (exactly n + 2), ${fmt(lab.uniformLarge.beatFactor, 0)}x at n = 100`,
            detail: 'Support depends on theta, regularity fails, variance falls like 1/n^2. Check hypotheses before quoting bounds.',
          },
        ]}
        />
        <Formula lines={[
          'Score: s(x; p) = x/p - (1-x)/(1-p); shipped values 3.3333 / -1.4286, E[s] = 0 exactly',
          'Fisher: I(p) = Var(s) = E[-d2 log f/dp2] = 1/(p(1-p)) = 4.7619 per draw shipped; total nI = 476.2',
          'Cramer-Rao: Var(unbiased) >= 1/(nI(p)) = p(1-p)/n = 0.0021 shipped, sd floor 0.0458; p-hat attains it',
          'Reparametrisation: I(phi) = I(p) (dp/dphi)^2; logit I = p(1-p) = 0.21, CRLB var 0.0476; p^2 bound 0.000756 = delta method',
          'Observed vs expected: k = 40/100 observed 416.7 = expected at p-hat, expected at truth 476.2; SE 0.0490 vs 0.0458',
          'Natural gradient: I(p)^-1 grad = p(1-p) grad = 0.21 x grad shipped; plain gradient in logit coordinates',
          'KL curvature: KL(p || p+delta) ~ delta^2 I(p)/2; delta = 0.05 exact 0.005630 vs quadratic 0.005952, reverse 0.005989',
          'Uniform(0, theta): naive bound theta^2/n = 0.4 false as floor; unbiased max var theta^2/(n(n+2)) = 0.0333, beats it n+2 = 12x',
        ]}
        />
        <Note tone="accent" label="Check" title="A colleague estimates Uniform(0, theta) from n = 10 draws, computes the Fisher bound theta^2/n, and reports it as the best possible variance. The unbiased max estimator beats it 12x. Who is wrong?">
          <p>{showAnswer
            ? 'The bound application is wrong, not the estimator. The Cramer-Rao theorem needs regularity, including support independent of the parameter; Uniform(0, theta) violates it because the support [0, theta] moves with theta and the score identity E[s] = 0 fails. The maximum is sufficient and pins the boundary, so variance falls like 1/n^2: theta^2/(n(n+2)) = 0.0333 at theta = 2, n = 10 against the naive 0.4, a factor of exactly n + 2. Quote Fisher bounds only after checking regularity, identifiability and interior parameters.'
            : 'Check the theorem hypotheses: does the support depend on theta, and does the score still have mean zero?'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../maximum-likelihood-estimation">maximum likelihood</a>{' '}
          (the estimator whose variance this bounds),{' '}
          <a href="../second-order-optimization">second-order optimization</a>{' '}
          (Fisher as expected Hessian, natural-gradient approximations),{' '}
          <a href="../cross-entropy">cross-entropy</a>{' '}
          (KL, whose curvature is Fisher), and{' '}
          <a href="../central-limit-theorem">CLT &amp; LLN</a>{' '}
          (why MLE variance meets the bound asymptotically).
        </p>
      </Plate>
    </div>
  );
}
