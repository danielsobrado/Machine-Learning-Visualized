import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, adaptiveBH, benjaminiHochberg, benjaminiYekutieli, bonferroni,
  buildFdrLab, evaluateRejections, generatePlanted, holm,
} from './fdrModel.js';

const fmt = (v, d = 4) => v.toFixed(d);
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

export default function FdrBenjaminiHochberg() {
  const lab = useMemo(buildFdrLab, []);
  const [q, setQ] = useState(SHIPPED.q);
  const [signals, setSignals] = useState(SHIPPED.m1);
  const [dependence, setDependence] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const planted = generatePlanted({
    m0: 1000 - signals, m1: signals, seed: SHIPPED.seed, dependence,
  });
  const bh = benjaminiHochberg(planted.pValues, q);
  const by = benjaminiYekutieli(planted.pValues, q);
  const bonf = bonferroni(planted.pValues, q);
  const holmResult = holm(planted.pValues, q);
  const adaptive = adaptiveBH(planted.pValues, q, SHIPPED.lambda);
  const score = (r) => evaluateRejections(r.rejectedIndices, planted.isNull);
  const bhScore = score(bh);
  const handBh = benjaminiHochberg(lab.hand.pValues, q);
  const handScore = evaluateRejections(handBh.rejectedIndices, lab.hand.isNull);

  const xOf = (rank) => 70 + (rank / 20) * 580;
  const yOf = (p) => 250 - Math.min(1, p / 0.12) * 210;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="False discovery rate and Benjamini-Hochberg: per-comparison, family-wise and false discovery error rates, the BH step-up critical line rank q over m, q-values, Bonferroni and Holm, Benjamini-Yekutieli under arbitrary dependence with an exact counterexample, Storey pi0 adaptive BH, and FDP variability around its expectation"
        title="Control the fraction, not the fear"
        note={`Planted toys with known truth, disclosed: a hand-built m = 20 set (15 nulls, 5 alternatives) and a seeded m = 1000 set (900 nulls with uniform p-values, 100 alternatives with p = U^6, seed ${SHIPPED.seed}). Conventions: one-sided p-values, level q = 0.1 shipped, FDP defined as 0 when nothing is rejected, ties at the line reject. Ground truth is used only to score rejections, never by a procedure. Shipped BH rejects 60 with FDP exactly 0.100 and power 0.54, against Bonferroni 25 rejections at power 0.25. The failure modes are measured, not asserted: one run's FDP can sit far above q, and under arbitrary dependence BH's FDR is exactly q times H_m in the counterexample below. Neighbours: hypothesis-testing-intuition (one test), sequential-testing-peeking (error over time), power-sample-size (the power side), sampling-confidence-intervals (estimation uncertainty).`}
      >
        <Steps items={[
          { title: 'Three error rates, three different promises', body: `Run m = 1000 true-null tests each at alpha = 0.05 and the per-comparison rate promises each test individually: expected false positives ${fmt(lab.perComparison.expectedFalsePositives, 0)}, and under independence the chance of at least one is 1 - 0.95^1000, with only ${lab.perComparison.probNoneIndependent.toExponential(2)} probability of none. Family-wise error rate (FWER) promises P(at least one false rejection) <= q: strong, and expensive. False discovery rate promises E[FDP] <= q, where FDP is the false fraction among rejections (0 if none): it budgets the fraction of your discovery list that is wrong, averaged over runs. Which promise you need depends on what a false discovery costs: one false claim in a confirmatory trial is not one false lead in a screen of a thousand.`, pass: true },
          { title: 'BH step-up: the line rises with rank, and reaches back', body: `Sort the p-values. BH at level q draws the critical line rank x q / m and rejects ranks 1..k*, where k* is the largest rank whose p-value sits on or under the line. Hand toy, q = 0.1, m = 20: rank 4 (a null, p = 0.024) sits above its line 0.020 and rank 5 (p = 0.026) above its line 0.025, yet both are rejected because rank 6 (p = 0.029) passes its line 0.030. That reach-back is step-up; stopping at the first failure would be a different, weaker procedure. Result: 6 rejections, 5 true and 1 false, FDP = 1/6 = ${fmt(lab.hand.bhScore.fdp, 3)} in this single run, power ${fmt(lab.hand.bhScore.power, 2)}. FDP above q in one run breaks no promise: the promise is about the average.`, pass: true },
          { title: 'Why the threshold adapts to rank', body: `Rank 1 faces q / m, exactly Bonferroni: a lone discovery must be nearly certainly real, because if it is false the FDP is 1. Rank k faces k q / m, k times more room, because k discoveries can afford a false fraction q of k, roughly qk false ones, and under the null about m x (k q / m) = k q null p-values are expected below that line. The budget scales with the size of the list you are claiming. That is the whole intuition: BH spends the false-discovery budget in proportion to discoveries made, so strong signal anywhere licenses a longer list everywhere. Bonferroni's flat line cannot do this; it prices every discovery as if it might be the only one.`, pass: true },
          { title: 'Shipped m = 1000: what FDR buys over FWER', body: `Seeded planted set, 900 nulls and 100 alternatives, q = 0.1. BH rejects ${lab.large.bhScore.rejections} (${lab.large.bhScore.trueDiscoveries} true, ${lab.large.bhScore.falseDiscoveries} false), FDP ${fmt(lab.large.bhScore.fdp, 3)}, power ${fmt(lab.large.bhScore.power, 2)}, cutoff p = ${fmt(lab.large.bh.cutoff, 5)}. Bonferroni and Holm both reject ${lab.large.bonferroniScore.rejections}, all true, power ${fmt(lab.large.bonferroniScore.power, 2)}: FWER control costs more than half the discoveries. The BH guarantee here is FDR <= pi0 q = 0.09, tighter than q because only 90% of hypotheses are null. On the hand toy Holm (${lab.hand.holmScore.rejections} rejections) beats Bonferroni (${lab.hand.bonferroniScore.rejections}) at the same FWER guarantee, so plain Bonferroni is dominated: if you want FWER, Holm is free power.`, pass: true },
          { title: 'q-values: adjusted p-values you can threshold later', body: `The q-value of a hypothesis is the smallest FDR level at which BH would reject it: q_(i) = min over k >= i of m p_(k) / k, capped at 1. The right-to-left minimum enforces monotonicity, so equal p-values get equal q-values. Hand toy: q-values ${lab.hand.qValues.slice(0, 6).map((v) => fmt(v, 4)).join(', ')} for ranks 1..6; ranks 4, 5 and 6 share ${fmt(lab.hand.qValues[5], 4)} because rank 6 is the binding one, and q-value <= 0.1 exactly for the six BH rejections. Report q-values and a reader can re-threshold at their own q; report only reject/not at your q and they cannot. A q-value is not a posterior probability that this hypothesis is null, and not a p-value: it is a property of the whole list, and changes if the list changes.`, pass: true },
          { title: 'Dependence: BY pays H_m, and the counterexample is exact', body: `BH controls FDR under independence and under positive dependence of the PRDS kind. Under arbitrary dependence it can fail by exactly the harmonic factor: all-null construction, m = 3, q = 0.1, marginals exactly uniform at the grid points, yet BH rejects with probability ${fmt(lab.counterexample3.bhFdr, 4)} = q x H_3 (H_3 = ${fmt(lab.counterexample3.factor, 4)}), so FDR is ${fmt(lab.counterexample3.factor, 2)}x the level; at m = 2 it is ${fmt(lab.counterexample2.bhFdr, 2)} = 1.5 q. Benjamini-Yekutieli runs BH at q / H_m and controls FDR under any dependence; in the counterexample BY rejects with probability ${fmt(lab.counterexample3.byFdr, 2)}. The price at m = 1000 is H_1000 = ${fmt(lab.harmonic1000, 2)}: shipped BY rejects ${lab.large.byScore.rejections} at power ${fmt(lab.large.byScore.power, 2)} against BH's ${lab.large.bhScore.rejections}. Pay it when dependence is adversarial or unknown and the claim must hold regardless; do not pay it by default for positively correlated screens.`, pass: true },
          { title: 'pi0 and Storey adaptive BH: stop paying for nulls you do not have', body: `BH's bound is pi0 q, so when many hypotheses are truly alternative, plain BH is conservative. Storey estimates pi0 from the flat tail: pi0hat = #{p > lambda} / (m (1 - lambda)) at lambda = 0.5, capped at 1 (cap reported, never silent), then runs BH at q / pi0hat. Many-signal toy (500 nulls, 500 alternatives): pi0hat = ${fmt(lab.manySignals.pi0Estimate.estimate, 3)} against true pi0 = 0.5, inflated because alternatives hide above lambda, so the estimate is conservative in the safe direction. Adaptive BH rejects ${lab.manySignals.adaptiveScore.rejections} at FDP ${fmt(lab.manySignals.adaptiveScore.fdp, 3)} and power ${fmt(lab.manySignals.adaptiveScore.power, 2)}, against plain BH ${lab.manySignals.bhScore.rejections} at FDP ${fmt(lab.manySignals.bhScore.fdp, 3)}. On the shipped pi0 = 0.9 set pi0hat = ${fmt(lab.large.pi0Estimate.estimate, 3)} and adaptive gains one extra, false, rejection (${lab.large.adaptiveScore.rejections} total, FDP ${fmt(lab.large.adaptiveScore.fdp, 3)}): little to gain when pi0 is near 1, and lambda choice is a bias-variance trade, not a free lunch.`, pass: true },
          { title: 'FDP variability: the expectation is not your run', body: `Seeded replicates, q = 0.1. Large independent toy (900/100): mean FDP ${fmt(lab.variabilityLarge.meanFdp, 4)}, near the pi0 q = 0.09 bound, sd ${fmt(lab.variabilityLarge.sdFdp, 3)}, P(FDP > 0.2) = ${pct(lab.variabilityLarge.probFdpAbove2q)}. Few-rejection toy (45 nulls, 5 weak alternatives, mean ${fmt(lab.variabilityFew.meanRejections, 2)} rejections): mean FDP ${fmt(lab.variabilityFew.meanFdp, 4)} still controlled, but sd ${fmt(lab.variabilityFew.sdFdp, 3)}, P(FDP > 0.2) = ${pct(lab.variabilityFew.probFdpAbove2q)}, and ${pct(lab.variabilityFew.probZeroRejections)} of runs reject nothing (FDP 0 by convention, which is what makes the average work). Dependence at m = 200 (common-shock mixture, marginals still uniform): mean FDP ${fmt(lab.variabilityDependent200.meanFdp, 4)} against independent ${fmt(lab.variabilityIndependent200.meanFdp, 4)}, but sd ${fmt(lab.variabilityDependent200.sdFdp, 3)} against ${fmt(lab.variabilityIndependent200.sdFdp, 3)} and 99th percentile ${fmt(lab.variabilityDependent200.p99Fdp, 3)} against ${fmt(lab.variabilityIndependent200.p99Fdp, 3)}. Limit case exact: all 100 nulls sharing one uniform p-value gives FDP 1 with probability q and 0 otherwise, FDR exactly q, realised FDP never near q. If a single run's FDP must be bounded, FDR is the wrong guarantee; that is what FWER, or FDP-tail control, is for.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 290" className="w-full" role="img"
          aria-label={`Hand toy staircase: sorted p-values for m = 20 against the BH line at q = ${fmt(q, 2)}; BH rejects ${handBh.rejections} with FDP ${fmt(handScore.fdp, 3)} and power ${fmt(handScore.power, 2)}.`}>
          <line x1="70" x2="650" y1="250" y2="250" stroke="#e2e8f0" />
          <line x1={xOf(0)} x2={xOf(20)} y1={yOf(0)} y2={yOf(q)} stroke="#9333ea" strokeWidth="1.8" strokeDasharray="6 3" />
          {handBh.sorted.map((entry) => (
            <circle key={entry.rank} cx={xOf(entry.rank)} cy={yOf(entry.p)}
              r={entry.rank <= handBh.kStar ? 4.5 : 3}
              fill={entry.rank <= handBh.kStar
                ? (lab.hand.isNull[entry.index] ? '#e11d48' : '#b45309')
                : '#94a3b8'} />
          ))}
          <text x="70" y="20" fontSize="12.5" fill="#334155">
            Hand toy staircase (m = 20, y zoomed to p &lt;= 0.12): sorted p-values vs BH line at q = {fmt(q, 2)}
          </text>
          <text x="70" y="270" fontSize="11" fill="#64748b">rank</text>
          <text x="70" y="284" fontSize="11" fill="#64748b">
            Amber true discovery, rose false discovery, grey not rejected. At shipped q = 0.10 ranks 4-5 sit above the line yet are rejected: step-up reaches back to k* = 6.
          </text>
        </svg>

        <ControlBench label="FDR bench (seeded m = 1000 planted set)">
          <Slider label="Level q" value={q} min={0.01} max={0.3} step={0.01}
            onChange={setQ} format={(v) => fmt(v, 2)}
            help="The false-discovery budget. The line's slope is q / m; rank k faces k times Bonferroni." />
          <Slider label="True signals (of 1000)" value={signals} min={10} max={500} step={10}
            onChange={setSignals} format={(v) => fmt(v, 0)}
            help="Lower pi0 means plain BH leaves budget unspent; watch adaptive BH gain as signals grow." />
          <Slider label="Null dependence (common shock)" value={dependence} min={0} max={0.9} step={0.05}
            onChange={setDependence} format={(v) => fmt(v, 2)}
            help="Probability a null copies one shared uniform. Marginals stay uniform; FDP spread is the casualty." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `BH at q = ${fmt(q, 2)}, ${signals} signals, dependence ${fmt(dependence, 2)}`,
            value: `rejects ${bhScore.rejections} (${bhScore.trueDiscoveries} true, ${bhScore.falseDiscoveries} false); FDP ${fmt(bhScore.fdp, 3)} this run; power ${fmt(bhScore.power, 2)}; cutoff p = ${fmt(bh.cutoff, 5)}`,
            detail: 'One seeded run. FDR control is a statement about the average FDP over runs like this.',
          },
          {
            label: 'FWER and arbitrary-dependence prices',
            value: `Bonferroni ${score(bonf).rejections} rejections, power ${fmt(score(bonf).power, 2)}; Holm ${score(holmResult).rejections}, power ${fmt(score(holmResult).power, 2)}; BY ${score(by).rejections}, power ${fmt(score(by).power, 2)} (H_1000 = ${fmt(lab.harmonic1000, 2)})`,
            detail: 'Stronger guarantees, paid in discoveries. Holm dominates Bonferroni at the same FWER.',
          },
          {
            label: 'Storey adaptive BH (lambda = 0.5)',
            value: `pi0hat ${fmt(adaptive.pi0.estimate, 3)} (true pi0 ${fmt((1000 - signals) / 1000, 2)}${adaptive.pi0.capped ? ', capped at 1' : ''}); level ${fmt(adaptive.level, 3)}; rejects ${score(adaptive).rejections}, FDP ${fmt(score(adaptive).fdp, 3)}, power ${fmt(score(adaptive).power, 2)}`,
            detail: 'Alternatives above lambda inflate pi0hat, so the estimate errs conservative.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Hand toy (m = 20, shipped q = 0.1)',
            value: `BH 6 rejections, FDP ${fmt(lab.hand.bhScore.fdp, 3)}, power 1.00; Bonferroni 2, Holm 3, BY 2; q-values ranks 4-6 all ${fmt(lab.hand.qValues[5], 4)}`,
            detail: 'Ranks 4-5 above their own line, rejected by reach-back. Step-up, not step-down.',
          },
          {
            label: 'FDP variability (2000 seeded replicates, q = 0.1)',
            value: `large: mean ${fmt(lab.variabilityLarge.meanFdp, 4)}, sd ${fmt(lab.variabilityLarge.sdFdp, 3)}; few-rejection: mean ${fmt(lab.variabilityFew.meanFdp, 4)}, sd ${fmt(lab.variabilityFew.sdFdp, 3)}, P(FDP > 0.2) ${pct(lab.variabilityFew.probFdpAbove2q)}; dependent m = 200 p99 ${fmt(lab.variabilityDependent200.p99Fdp, 3)} vs independent ${fmt(lab.variabilityIndependent200.p99Fdp, 3)}`,
            detail: 'Mean controlled in every panel. Spread is what few rejections and dependence destroy.',
          },
          {
            label: 'Exact dependence counterexample (all null)',
            value: `m = 3, q = 0.1: BH FDR ${fmt(lab.counterexample3.bhFdr, 4)} = q H_3, BY FDR ${fmt(lab.counterexample3.byFdr, 2)}, Bonferroni FWER ${fmt(lab.counterexample3.bonferroniFwer, 2)}; common shock FDP is 1 with probability q, FDR exactly q`,
            detail: 'Marginals exactly uniform in both. Dependence structure, not marginal validity, is the issue.',
          },
        ]}
        />
        <Formula lines={[
          'FDP = false rejections / max(rejections, 1) with FDP = 0 when none; FDR = E[FDP]; FWER = P(at least one false)',
          'BH: sort p_(1) <= ... <= p_(m); k* = max{k : p_(k) <= k q / m}; reject ranks 1..k* (step-up, ties reject)',
          'Hand toy q = 0.1: line at rank 6 is 0.030, p_(6) = 0.029 passes, ranks 4-5 (0.024, 0.026) rejected by reach-back; FDP 1/6',
          'Guarantee: FDR <= pi0 q under independence or PRDS positive dependence; shipped pi0 q = 0.09, measured mean FDP 0.0896',
          'q-value: q_(i) = min_{k >= i} m p_(k) / k capped at 1; hand ranks 4-6 share 0.0967; q-value <= q iff BH rejects',
          'Bonferroni threshold q / m, Holm step-down q / (m - rank + 1); shipped both 25 rejections vs BH 60, power 0.25 vs 0.54',
          'BY: BH at q / H_m, H_m = sum 1/i; H_20 = 3.5977, H_1000 = 7.4855; controls FDR under arbitrary dependence',
          'Storey: pi0hat = #{p > lambda} / (m (1 - lambda)) capped at 1, adaptive level q / pi0hat; many-signal pi0hat 0.592 vs true 0.5',
        ]}
        />
        <Note tone="accent" label="Check" title="Your BH screen at q = 0.1 returns 40 discoveries. Follow-up shows 10 are false: FDP = 0.25, well above q. Is the procedure broken, or were the p-values invalid?">
          <p>{showAnswer
            ? 'Neither conclusion follows. FDR control bounds E[FDP] over repeated runs, not this run\u2019s FDP: shipped replicates at q = 0.1 have mean FDP 0.0896 but sd 0.045 even in the large independent toy, and with few rejections P(FDP > 0.2) reaches 15.9% while the mean stays 0.0917. Dependence widens the spread further (m = 200 p99 FDP 0.904 dependent vs 0.364 independent) without moving the mean much. What would indict the procedure is a systematically high average FDP across runs, or dependence of the arbitrary kind where BH\u2019s exact FDR is q H_m (0.1833 at m = 3, q = 0.1) and BY is the fix. If one run\u2019s FDP must be bounded, choose an FWER or FDP-tail guarantee and pay its power price up front.'
            : 'Ask what quantity q actually bounds: this run\u2019s fraction, or an average over runs? And how many rejections, under what dependence?'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../hypothesis-testing-intuition">hypothesis testing intuition</a>{' '}
          (one test, before multiplicity),{' '}
          <a href="../sequential-testing-peeking">sequential testing &amp; peeking</a>{' '}
          (error control over time instead of across hypotheses),{' '}
          <a href="../power-sample-size">power &amp; sample size</a>{' '}
          (the power side of every threshold here), and{' '}
          <a href="../sampling-confidence-intervals">sampling &amp; confidence intervals</a>{' '}
          (estimation uncertainty beside testing error).
        </p>
      </Plate>
    </div>
  );
}
