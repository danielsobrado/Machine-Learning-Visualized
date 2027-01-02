import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, boundRows, buildConcentrationLab, cantelliBound,
  dependenceFacts, sampleComplexity, subGaussianFacts, tailCurve,
  unionFacts, unionSamplePrice, weightedInfluenceExample,
} from './concentrationModel.js';

const fmt = (v, d = 4) => (v === Infinity ? 'infeasible' : v.toFixed(d));
const fmtProb = (v) => (v >= 0.001 ? v.toFixed(4) : v.toExponential(2));
const CURVE_NS = Array.from({ length: 41 }, (_, i) => Math.round(10 ** (1 + (2 * i) / 40)));
const SERIES = [
  { id: 'exact', label: 'exact tail', color: '#b45309', width: 2.6, dash: '' },
  { id: 'chernoff', label: 'Chernoff', color: '#047857', width: 1.8, dash: '' },
  { id: 'bernstein', label: 'Bernstein', color: '#0e7490', width: 1.8, dash: '6 3' },
  { id: 'hoeffding', label: 'Hoeffding = McDiarmid', color: '#334155', width: 1.8, dash: '2 3' },
  { id: 'chebyshev', label: 'Chebyshev', color: '#9333ea', width: 1.6, dash: '' },
  { id: 'markov', label: 'Markov', color: '#dc2626', width: 1.6, dash: '8 4' },
];

export default function ConcentrationInequalities() {
  const lab = useMemo(buildConcentrationLab, []);
  const [n, setN] = useState(SHIPPED.n);
  const [p, setP] = useState(SHIPPED.p);
  const [eps, setEps] = useState(SHIPPED.eps);
  const [deltaExp, setDeltaExp] = useState(-2);
  const [mExp, setMExp] = useState(2);
  const [rho, setRho] = useState(SHIPPED.rho);
  const [showAnswer, setShowAnswer] = useState(false);

  const delta = 10 ** deltaExp;
  const m = Math.round(10 ** mExp);
  const shipped = lab.shipped;
  const byId = Object.fromEntries(shipped.rows.map((r) => [r.id, r]));
  const current = boundRows(n, p, eps);
  const currentById = Object.fromEntries(current.rows.map((r) => [r.id, r]));
  const complexity = useMemo(() => sampleComplexity(p, eps, delta), [p, eps, delta]);
  const union = unionFacts(m, current.exact);
  const unionPrice = unionSamplePrice(p, eps, delta, m);
  const dependence = dependenceFacts(n, p, eps, rho);
  const subGaussian = subGaussianFacts(n, p, eps);
  const weighted = weightedInfluenceExample(eps);
  const curve = tailCurve(p, eps, CURVE_NS);

  const xOf = (value) => 70 + ((Math.log10(value) - 1) / 2) * 580;
  const yOf = (value) => 30 + (Math.min(0, Math.max(-7, Math.log10(Math.max(value, 1e-12)))) / -7) * 240;
  const pathOf = (id) => curve
    .map((point, i) => `${i === 0 ? 'M' : 'L'}${xOf(point.n).toFixed(1)},${yOf(point[id]).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Concentration inequalities: exact binomial tail against Markov, Chebyshev, Hoeffding, Chernoff, Bernstein and McDiarmid bounds on the same event, looseness ratios, vacuous bounds flagged, union bound cost, sample complexity inverted per bound, sub-Gaussian proxy, and an exact correlated counterexample where independence fails"
        title="Averages concentrate exponentially, if independence holds"
        note="Exact analytic toy, nothing simulated: X_i iid Bernoulli(p), one-sided event {sample mean >= p + eps}, shipped p = 0.1, eps = 0.05, n = 200. The exact tail is the binomial tail P(Bin(200, 0.1) >= 30) = 0.01633, computed by incomplete beta and pinned against brute-force summation in the tests; that brute force is labelled evaluation, never a bound. Every bound is priced on the same event and inputs, returned uncapped: above 1 means vacuous and is flagged, not clipped. The dependence counterexample is an exact mixture (with probability rho all draws copy one common draw), so its tail floor is arithmetic, not simulation. Neighbours: central-limit-theorem (typical wobble, normal shape), sampling-confidence-intervals (inverting a tail into an interval), power-sample-size (inverting it into a design)."
      >
        <Steps items={[
          { title: 'The question every bound answers, and what each one is allowed to know', body: `Fix the event: the mean of n iid Bernoulli(p) draws overshoots p by at least eps. Shipped, that is P(Bin(200, 0.1) >= 30) = ${fmt(shipped.exact, 5)} exactly. A concentration inequality upper-bounds that number using only part of the truth, and the part it may use is its price list. Markov may use only the mean and nonnegativity. Chebyshev may add the variance. Hoeffding and McDiarmid may use boundedness plus independence. Bernstein may use variance and a bound on centred terms. Chernoff may use the whole Bernoulli law. Read the shipped table as that trade: Markov ${fmt(byId.markov.value)} (${fmt(byId.markov.ratio, 1)}x the exact tail), Hoeffding ${fmt(byId.hoeffding.value)} (${fmt(byId.hoeffding.ratio, 1)}x), Chebyshev ${fmt(byId.chebyshev.value)} (${fmt(byId.chebyshev.ratio, 1)}x), Bernstein ${fmt(byId.bernstein.value)} (${fmt(byId.bernstein.ratio, 1)}x), Chernoff ${fmt(byId.chernoff.value)} (${fmt(byId.chernoff.ratio, 1)}x). A bound is a guarantee over a class of distributions, not a prediction for yours; the looseness ratio is the cost of the class.`, pass: true },
          { title: 'Markov and Chebyshev: polynomial decay, honest and weak', body: `Markov: P(Xbar >= p + eps) <= p/(p + eps) = 0.667 shipped, and it does not decay in n at all, because it never uses that Xbar is an average of independent terms. Chebyshev uses variance: P(|Xbar - p| >= eps) <= p(1-p)/(n eps^2) = 0.180 shipped (the two-sided form, valid one-sided; Cantelli sharpens it to ${fmt(lab.cantelli)}). Decay is 1/n, polynomial. At n = 1000 the exact tail is 4.49e-7 while Chebyshev still says 0.036, about 80,000x loose. And Chebyshev can be vacuous: at n = 10, p = 0.5, eps = 0.05 it returns 10, which this page flags rather than capping at 1, because a capped 1.00 would look like information. Weak assumptions, weak conclusions, no lies: that is the polynomial tier.`, pass: true },
          { title: 'Hoeffding, Chernoff, Bernstein: exponential decay, priced by variance knowledge', body: `Independence plus boundedness buys exponential decay. Hoeffding: exp(-2 n eps^2) = ${fmt(byId.hoeffding.value)} shipped, using only that each term lies in [0, 1]. Chernoff optimises the exponential Markov step over the true law: exp(-n D(p + eps || p)) with binary KL D(0.15 || 0.1) = 0.01224 against Hoeffding's exponent rate 2 eps^2 = 0.005, hence ${fmt(byId.chernoff.value)} instead of ${fmt(byId.hoeffding.value)}. Bernstein splits the difference with variance and a centred bound M = 1 - p: exp(-n eps^2 / (2 sigma^2 + 2M eps/3)), denominator terms 0.180 (variance) and 0.030 (bound) shipped, so it sits near Chernoff at ${fmt(byId.bernstein.value)}. The ranking is variance knowledge: at p = 0.5, where sigma^2 = 0.25 is maximal, Chernoff ${fmt(lab.atP50.rows[3].value)} and Hoeffding ${fmt(lab.atP50.rows[2].value)} nearly coincide and Bernstein is slightly worse; at p = 0.05 Hoeffding is 138x loose while Chernoff is 6.0x. Hoeffding pays for the worst p every time.`, pass: true },
          { title: 'Sub-Gaussian intuition, and the proxy you may not upgrade', body: `A centred variable is sub-Gaussian with proxy variance s^2 when its log moment generating function is at most s^2 t^2 / 2, which gives Gaussian-shaped tails exp(-n eps^2 / (2 s^2)) for the mean. Hoeffding's lemma says a centred [0, 1] variable has proxy 1/4 whatever p is, and exp(-n eps^2 / (2 * 1/4)) is exactly Hoeffding. The trap is substituting the true variance p(1-p) = 0.09 shipped as the proxy: that exponent is ${(0.25 / 0.09).toFixed(2)}x larger and the resulting number is not a bound. Proof by counterexample: at n = 100, p = 0.1, eps = 0.2 the naive variance-proxy value is 2.3e-10, below the exact tail 2.45e-8. It undershoots, so it guarantees nothing. Bernstein is the legal version of the idea: variance in the exponent, with the 2M eps/3 term paying for the non-Gaussian far tail. Small eps is the Gaussian regime, large eps the exponential regime, and the bound term's share of the denominator (1/7 shipped) says which one you are in.`, pass: true },
          { title: 'McDiarmid: concentration of functions, priced by influence', body: `McDiarmid generalises Hoeffding from means to any function f of independent inputs: if changing coordinate i moves f by at most c_i, then P(f - E f >= eps) <= exp(-2 eps^2 / sum c_i^2). For the plain mean c_i = 1/n and sum c_i^2 = 1/n, so McDiarmid is Hoeffding to the last digit, ${fmt(byId.mcdiarmid.value)} shipped: same information in, same bound out. It earns its keep when influences are unequal. Give one observation weight 1/2 and let 99 others share the rest: sum c_i^2 = ${fmt(lab.weighted.sumSq, 4)}, effective n = 1/sum c_i^2 = ${fmt(lab.weighted.effectiveN, 2)}, and the bound at eps = 0.05 is ${fmt(lab.weighted.bound)} against ${fmt(lab.weighted.equalBound)} for 100 equal weights. A hundred rows, four effective ones. This is the bound behind uniform convergence over hypothesis classes and stability of algorithms: what matters is how much any single example can move the answer.`, pass: true },
          { title: 'Union bound: many events cost log m, if each is rare enough', body: `P(any of m events) <= m q needs no independence, which is its power and its waste. Shipped q = ${fmt(shipped.exact, 5)} and m = 100 gives bound ${fmt(lab.union.bound, 3)}, vacuous, while the exact union is ${fmt(lab.union.independentUnion)} if the events are independent and ${fmt(lab.union.identicalUnion, 5)} if they are the same event 100 times. The bound only bites when q << 1/m: at q = 0.0001, m = 100, bound 0.0100 against exact independent union 0.00995. In sample terms the cost is gentle: guaranteeing all m = 100 events at total delta = 0.01 means each at delta/m = 0.0001, so log(1/delta) becomes log(m/delta) and Hoeffding n goes ${lab.unionPrice.hoeffdingSingle} to ${lab.unionPrice.hoeffdingUnion}, Chernoff ${lab.unionPrice.chernoffSingle} to ${lab.unionPrice.chernoffUnion}. Additive log m in the exponent, not a factor m in n. That one line is why searching over exponentially many hypotheses can still concentrate, and why peeking at 100 metrics without paying it cannot.`, pass: true },
          { title: 'Inverting the bounds: sample complexity n(eps, delta)', body: `Solve bound <= delta for n at eps = 0.05, delta = 0.01. Markov is infeasible at every n (0.667 > 0.01 forever, reported as infeasible, not a big number). Chebyshev needs n = 3600, Hoeffding and McDiarmid 922, Bernstein 387, Chernoff 377. The exact tail first dips under 0.01 at n = 207 but the lattice sawtooths: at n = 209 the exact tail is back above 0.01, and it stays under only from n = ${lab.complexity.exact.n}. So the honest exact answer is 227 and every guarantee overpays it, Chernoff by 1.7x, Hoeffding by 4.1x, Chebyshev by 15.9x. That overpay is the product: a bound must hold for every distribution in its class, at every n, with no peeking at the exact law. Design with the bound whose assumptions you can defend, and know which multiple of the truth you are paying. Two-sided guarantees cost a factor 2 in delta (split it across tails), which is another log 2 in the exponent.`, pass: true },
          { title: 'Dependence: the assumption that does the work', body: `Every exponential bound above spends independence, and the counterexample is exact. Let all n draws copy one common Bernoulli(0.1) draw: the mean is 0 or 1, so P(mean >= 0.3) = 0.1 at n = 100, while Hoeffding claims exp(-8) = 0.00034. The claim is false by a factor of ${fmt(lab.perfectCorrelation.violationRatio, 0)}, not loose, false, because its hypothesis failed. Partial dependence is enough: in the exact mixture where draws copy a common draw with probability rho (pairwise correlation exactly rho), the tail is rho p + (1 - rho) x exact-independent, a floor of rho p no n removes. At rho = 0.1 shipped the floor is 0.01, so by n = 1000 Hoeffding's 0.0067 already claims less than the true tail. Clustered rows, shared users, duplicated records, one dominant weight: each is this floor wearing a costume. Check independence and influence before quoting any exponential.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 330" className="w-full" role="img"
          aria-label={`Log-scale tail against sample size at p = ${p}, eps = ${eps}. Exact tail at n = ${n} is ${fmtProb(current.exact)}; Chernoff ${fmtProb(currentById.chernoff.value)}, Bernstein ${fmtProb(currentById.bernstein.value)}, Hoeffding and McDiarmid ${fmtProb(currentById.hoeffding.value)}, Chebyshev ${fmtProb(currentById.chebyshev.value)}, Markov ${fmtProb(currentById.markov.value)} and flat in n.`}>
          {[0, -1, -2, -3, -4, -5, -6, -7].map((power) => (
            <g key={power}>
              <line x1="70" x2="650" y1={yOf(10 ** power)} y2={yOf(10 ** power)} stroke="#e2e8f0" />
              <text x="62" y={yOf(10 ** power) + 4} fontSize="11" fill="#64748b" textAnchor="end">
                {power === 0 ? '1' : `1e${power}`}
              </text>
            </g>
          ))}
          {[10, 100, 1000].map((value) => (
            <text key={value} x={xOf(value)} y="292" fontSize="11" fill="#64748b" textAnchor="middle">
              n = {value}
            </text>
          ))}
          {SERIES.map((series) => (
            <path key={series.id} d={pathOf(series.id)} fill="none" stroke={series.color}
              strokeWidth={series.width} strokeDasharray={series.dash} />
          ))}
          <line x1={xOf(n)} x2={xOf(n)} y1="30" y2="270" stroke="#b45309" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx={xOf(n)} cy={yOf(current.exact)} r="4.5" fill="#b45309" />
          {SERIES.map((series, i) => (
            <g key={series.id}>
              <line x1={70 + i * 108} x2={92 + i * 108} y1="314" y2="314" stroke={series.color}
                strokeWidth={series.width} strokeDasharray={series.dash} />
              <text x={96 + i * 108} y="318" fontSize="10.5" fill="#334155">{series.label}</text>
            </g>
          ))}
          <text x="70" y="18" fontSize="12.5" fill="#334155">
            Upper tail P(mean &gt;= p + eps) against n, log scale, p = {fmt(p, 2)}, eps = {fmt(eps, 2)}
          </text>
        </svg>

        <ControlBench label="Concentration bench">
          <Slider label="Sample size n" value={n} min={10} max={1000} step={10}
            onChange={setN} format={(v) => fmt(v, 0)}
            help="Exact tail and every bound recompute on the same event. Markov will not move." />
          <Slider label="True rate p" value={p} min={0.05} max={0.5} step={0.05}
            onChange={setP} format={(v) => fmt(v, 2)}
            help="Variance p(1-p) is the dial: near 0.5 Hoeffding is honest, near 0 it overpays." />
          <Slider label="Deviation eps" value={eps} min={0.02} max={0.2} step={0.01}
            onChange={setEps} format={(v) => fmt(v, 2)}
            help="How far above p the mean must land. Large eps is the exponential regime." />
          <Slider label="Failure budget delta (log10)" value={deltaExp} min={-3} max={-1} step={0.5}
            onChange={setDeltaExp} format={(v) => fmtProb(10 ** v)}
            help="Inverts every bound into a required n. Ten times stricter costs additive log 10." />
          <Slider label="Events m (log10)" value={mExp} min={0} max={4} step={0.5}
            onChange={setMExp} format={(v) => fmt(Math.round(10 ** v), 0)}
            help="Union bound over m events at the current exact q, plus its sample price." />
          <Slider label="Correlation rho (exact mixture)" value={rho} min={0} max={1} step={0.05}
            onChange={setRho} format={(v) => fmt(v, 2)}
            help="With probability rho all draws copy one common draw. Watch the tail floor rho p." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Exact tail vs bounds at n = ${n}, p = ${fmt(p, 2)}, eps = ${fmt(eps, 2)}`,
            value: `exact P(Bin >= ${current.k}) = ${fmtProb(current.exact)}; Chernoff ${fmtProb(currentById.chernoff.value)} (${fmt(currentById.chernoff.ratio, 1)}x), Bernstein ${fmtProb(currentById.bernstein.value)} (${fmt(currentById.bernstein.ratio, 1)}x), Chebyshev ${fmtProb(currentById.chebyshev.value)}${currentById.chebyshev.vacuous ? ' VACUOUS' : ''} (${fmt(currentById.chebyshev.ratio, 1)}x), Hoeffding = McDiarmid ${fmtProb(currentById.hoeffding.value)} (${fmt(currentById.hoeffding.ratio, 1)}x), Markov ${fmtProb(currentById.markov.value)} (${fmt(currentById.markov.ratio, 1)}x); Cantelli ${fmtProb(cantelliBound(n, p, eps))}`,
            detail: 'Same event, same inputs, uncapped values. The ratio is the price of the assumptions each bound is allowed to use.',
          },
          {
            label: `Sample complexity at eps = ${fmt(eps, 2)}, delta = ${fmtProb(delta)}`,
            value: `${complexity.rows.map((row) => `${row.name} ${row.n === Infinity ? 'infeasible' : row.n}`).join(', ')}; exact stable n = ${complexity.exact.capped ? `above cap ${complexity.exact.cap} (flagged)` : complexity.exact.n} (first dip ${complexity.exact.firstN ?? 'none by cap'})`,
            detail: 'Exact n is where the tail stays under delta, not the first lattice dip. Guarantees overpay it by design.',
          },
          {
            label: `Union bound over m = ${m} events at q = ${fmtProb(current.exact)}`,
            value: `bound m q = ${fmt(union.bound, 3)}${union.vacuous ? ' VACUOUS' : ''}; exact union independent ${fmt(union.independentUnion, 3)}, identical events ${fmtProb(union.identicalUnion)}; sample price Hoeffding ${unionPrice.hoeffdingSingle} to ${unionPrice.hoeffdingUnion}, Chernoff ${unionPrice.chernoffSingle} to ${unionPrice.chernoffUnion} at per-event delta ${fmtProb(unionPrice.perEventDelta)}`,
            detail: 'No independence needed for the bound, which is why it wastes so much when events overlap or q is not tiny.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Dependence at rho = ${fmt(rho, 2)}`,
            value: `true tail ${fmtProb(dependence.correlatedTail)} with floor rho p = ${fmtProb(dependence.floor)}; Hoeffding claims ${fmtProb(dependence.hoeffding)}${dependence.violated ? ` -- VIOLATED by ${fmt(dependence.violationRatio, 1)}x` : ' (not yet violated at this n)'}`,
            detail: 'Raise n or rho and the claim crosses under the floor: the bound is false, not loose, once independence fails.',
          },
          {
            label: 'Sub-Gaussian proxy vs true variance',
            value: `proxy 1/4 gives Hoeffding ${fmtProb(subGaussian.proxyBound)}; true variance ${fmt(subGaussian.trueVariance)} as proxy would claim ${fmtProb(subGaussian.naiveVarianceBound)}, exponent ${fmt(subGaussian.exponentRatio, 2)}x larger and not a bound (undershoots the exact far tail)`,
            detail: `Bernstein is the legal repair. One dominant weight instead: effective n ${fmt(weighted.effectiveN, 2)} of 100, McDiarmid ${fmt(weighted.bound)} vs equal-weight ${fmt(weighted.equalBound)}.`,
          },
          {
            label: 'Numbers to remember (shipped)',
            value: 'Exact 0.01633; Chernoff 0.0866 (5.3x), Bernstein 0.0925 (5.7x), Chebyshev 0.180 (11.0x), Hoeffding = McDiarmid 0.3679 (22.5x), Markov 0.667 (40.8x); n(delta = 0.01): exact stable 227, Chernoff 377, Hoeffding 922, Chebyshev 3600, Markov infeasible',
            detail: 'Each headline claim of the lesson with its measured number attached.',
          },
        ]}
        />
        <Formula lines={[
          'Event: P(Xbar - p >= eps), X_i iid Bernoulli(p); exact = P(Bin(n, p) >= ceil(n(p + eps))) = 0.01633 shipped',
          'Markov: <= p/(p + eps) (mean only, no decay in n); Chebyshev: <= p(1-p)/(n eps^2) (variance only, 1/n); Cantelli one-sided: sigma_mean^2/(sigma_mean^2 + eps^2)',
          'Hoeffding: <= exp(-2 n eps^2) for [0, 1] terms; two-sided costs a factor 2. Sub-Gaussian proxy 1/4 is the same statement',
          'Chernoff: <= exp(-n D(p + eps || p)), D(q || p) = q log(q/p) + (1-q) log((1-q)/(1-p)) = 0.01224 shipped',
          'Bernstein: <= exp(-n eps^2 / (2 sigma^2 + 2M eps/3)), sigma^2 = p(1-p), M = 1 - p; Gaussian regime small eps, exponential large eps',
          'McDiarmid: P(f - E f >= eps) <= exp(-2 eps^2 / sum c_i^2); plain mean c_i = 1/n reproduces Hoeffding; one weight 1/2 gives effective n 3.96',
          'Union: P(any of m) <= m q, no independence needed; sample price log(1/delta) -> log(m/delta)',
          'Inverted: Hoeffding n >= log(1/delta)/(2 eps^2) = 922 shipped; Chernoff n >= log(1/delta)/D = 377; exact stable 227',
          'Dependence floor: exact mixture tail = rho p + (1 - rho) x independent tail; perfect correlation tail = p at every n',
        ]}
        />
        <Note tone="accent" label="Check" title="A dashboard averages 100 daily metrics that all copy one shared upstream signal, sees the mean 0.2 above baseline, and quotes Hoeffding: exp(-8) = 0.00034, so it must be real. What is wrong, and what number replaces it?">
          <p>{showAnswer
            ? 'Hoeffding spends independence, and copied draws are the opposite: with perfect correlation the mean is the single shared draw, so P(mean >= p + 0.2) = p = 0.1 here, about 298x the quoted 0.00034. The bound is false, not conservative, once its hypothesis fails. Partial sharing still floors the tail at rho p however large n grows. The repair is to count independent units (clusters, users, days that do not share the signal), price influence with McDiarmid-style weights, and only then quote an exponential.'
            : 'Ask what Hoeffding assumes about the 100 draws, and what the mean actually is when they all copy one signal.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../central-limit-theorem">CLT and LLN</a>{' '}
          (the typical wobble these tails bound),{' '}
          <a href="../sampling-confidence-intervals">confidence intervals</a>{' '}
          (a tail bound inverted into an interval), and{' '}
          <a href="../power-sample-size">power and sample size</a>{' '}
          (a tail bound inverted into a design).
        </p>
      </Plate>
    </div>
  );
}
