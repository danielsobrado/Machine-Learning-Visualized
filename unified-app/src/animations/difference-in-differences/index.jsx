import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildDidLab } from './didModel.js';

const fmt = (v, d = 2) => v.toFixed(d);
const pct = (v) => `${(v * 100).toFixed(0)}%`;

export default function DifferenceInDifferences() {
  const [att, setAtt] = useState(1.5);
  const [trendViolation, setTrendViolation] = useState(0.05);
  const [anticipation, setAnticipation] = useState(0);
  const [composition, setComposition] = useState(0);
  const [growth, setGrowth] = useState(1.5);
  const [neverShare, setNeverShare] = useState(0);
  const [clusters, setClusters] = useState(10);
  const [seed, setSeed] = useState(7);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(() => buildDidLab({
    att, trendViolation, anticipation, composition, growth, neverShare, clusters, seed,
  }), [att, trendViolation, anticipation, composition, growth, neverShare, clusters, seed]);

  const { panel, staggered, pretrend, cluster } = lab;
  const trendText = lab.trendSweep
    .map((r) => `δ=${fmt(r.delta)}: DiD ${fmt(r.did)} (bias ${fmt(r.bias)})`)
    .join(' · ');
  const eventText = panel.eventStudy
    .map((e) => `k=${e.k}: ${fmt(e.coef)}`)
    .join(' · ');
  const weightText = staggered.weights
    .map((w) => `${w.cohort} t=${w.t} τ=${fmt(w.tau, 1)} w=${fmt(w.weight, 3)}`)
    .join(' · ');
  const comparisonText = staggered.comparisons
    .map((c) => `${c.label}: ${fmt(c.value)}${c.clean ? '' : ' (forbidden)'}`)
    .join(' · ');
  const growthText = lab.growthSweep
    .map((r) => `growth ${fmt(r.growth, 1)}: TWFE ${fmt(r.twfe)} vs ATT ${fmt(r.trueAtt)}`)
    .join(' · ');
  const clusterText = lab.clusterSweep
    .map((c) => `G=${c.clusters}: naive ${pct(c.naiveRejectionRate)}, cluster-z ${pct(c.clusterZRejectionRate)}, cluster-t ${pct(c.clusterTRejectionRate)}`)
    .join(' · ');

  // Chart geometry for the two group-mean paths plus the parallel-trends
  // counterfactual. Scales are fixed so slider moves are comparable.
  const W = 720; const H = 260; const padL = 44; const padB = 30; const padT = 18;
  const yMin = 9.5; const yMax = 17;
  const x = (t) => padL + (t / (panel.periods - 1)) * (W - padL - 16);
  const y = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
  const path = (series) => series.map((v, t) => `${t === 0 ? 'M' : 'L'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Difference-in-differences"
        title="Parallel trends is the estimand, not a pretest"
        note="An exact toy panel with a planted ATT: treated units start 2 points above control (the level gap DiD differences away), both share a common trend, and every violation below is priced exactly against ground truth. Group means carry no noise, so identification bias is exact; pretrend power and cluster inference are seeded simulations of the stated process. Disclosed simplifications: linear trends, two groups then three cohorts, constant or linearly growing effects, normal noise, no covariates. Neighbours: causal-graphs-dags, propensity-scores, treatment-effects."
      >
        <Steps items={[
          { title: 'Difference away levels, bet on trends', body: 'DiD subtracts the control change from the treated change. That removes any fixed level gap and any common shock — and assumes the treated group would have followed the control trend without treatment. That counterfactual trend is the whole identification bet.', pass: true },
          { title: 'Flat pretrends do not prove the bet', body: 'Pre-period coefficients can look flat because the test is weak, not because trends are parallel. Conditioning on passing the pretest does not remove the bias it failed to detect.', pass: true },
          { title: 'Staggered timing breaks the TWFE average', body: 'Two-way fixed effects averages 2×2 comparisons, including late adopters against already-treated early adopters. With growing effects that comparison subtracts the early effect, and the weights on long-run effects go negative.', pass: true },
          { title: 'Clusters are the sample size', body: 'When policy is assigned to clusters, units inside a cluster share shocks. Naive standard errors pretend every unit is independent and reject true nulls most of the time; few clusters make even cluster-robust z optimistic.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Treated and control group means diverging at adoption, with the parallel-trends counterfactual dashed">
          {[10, 12, 14, 16].map((v) => (
            <g key={v}>
              <line x1={padL} x2={W - 16} y1={y(v)} y2={y(v)} stroke="#cbd5e1" strokeWidth="1" />
              <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#475569">{v}</text>
            </g>
          ))}
          <line x1={x(panel.adopt - 0.5)} x2={x(panel.adopt - 0.5)} y1={padT} y2={H - padB} stroke="#94a3b8" strokeDasharray="4 4" />
          <text x={x(panel.adopt - 0.5) + 4} y={padT + 10} fontSize="11" fill="#475569">adoption</text>
          <path d={path(panel.counterfactual)} fill="none" stroke="#64748b" strokeWidth="2" strokeDasharray="6 4" />
          <path d={path(panel.control)} fill="none" stroke="#2563eb" strokeWidth="2.5" />
          <path d={path(panel.treated)} fill="none" stroke="#c026d3" strokeWidth="2.5" />
          {panel.treated.map((v, t) => (
            <circle key={`t${t}`} cx={x(t)} cy={y(v)} r="3" fill="#c026d3" />
          ))}
          {panel.control.map((v, t) => (
            <circle key={`c${t}`} cx={x(t)} cy={y(v)} r="3" fill="#2563eb" />
          ))}
          <text x={x(7) - 4} y={y(panel.treated[7]) - 8} textAnchor="end" fontSize="12" fill="#86198f">treated</text>
          <text x={x(7) - 4} y={y(panel.control[7]) - 8} textAnchor="end" fontSize="12" fill="#1d4ed8">control</text>
          <text x={x(7) - 4} y={y(panel.counterfactual[7]) + 16} textAnchor="end" fontSize="12" fill="#475569">treated counterfactual (parallel trends)</text>
          {panel.treated.map((_, t) => (
            <text key={`x${t}`} x={x(t)} y={H - 10} textAnchor="middle" fontSize="11" fill="#475569">{`t=${t}`}</text>
          ))}
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="True ATT" value={att} min={0} max={3} step={0.1} format={(v) => v.toFixed(1)}
            help="Planted effect on the treated after adoption. Ground truth every estimate is priced against." onChange={setAtt} />
          <Slider label="Trend violation δ (extra treated slope)" value={trendViolation} min={-0.2} max={0.2} step={0.01} format={(v) => v.toFixed(2)}
            help="How much faster the treated group was already trending, per period. Zero is parallel trends." onChange={setTrendViolation} />
          <Slider label="Anticipation (share of ATT one period early)" value={anticipation} min={0} max={1} step={0.05} format={(v) => v.toFixed(2)}
            help="Effect leaking into the last pre period, contaminating the baseline and the event-study reference." onChange={setAnticipation} />
          <Slider label="Composition shift after adoption" value={composition} min={-1} max={1} step={0.1} format={(v) => v.toFixed(1)}
            help="Treated sample mix change in outcome points, with no individual effect behind it." onChange={setComposition} />
          <Slider label="Staggered effect growth per exposure period" value={growth} min={0} max={2} step={0.1} format={(v) => v.toFixed(1)}
            help="Cohort-time effects are 1 + growth × exposure. Zero is the homogeneous case TWFE handles." onChange={setGrowth} />
          <Slider label="Never-treated cohort (relative size)" value={neverShare} min={0} max={1} step={0.1} format={(v) => v.toFixed(1)}
            help="0 means everyone eventually adopts. A clean control group helps identification; it does not fix TWFE weights." onChange={setNeverShare} />
          <Slider label="Clusters G (policy assigned to clusters)" value={clusters} min={6} max={40} step={2} format={(v) => v.toFixed(0)}
            help="Half treated, 100 units each, cluster shock sd 0.5. True effect is zero in the inference simulation." onChange={setClusters} />
          <Slider label="Seed" value={seed} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="Pretrend and cluster simulations replay from this seed; exact panels do not move." onChange={setSeed} />
        </div>

        <Readouts columns={3} items={[
          {
            label: 'DiD estimate vs ground truth',
            value: `DiD ${fmt(panel.did)} · true ATT ${fmt(panel.att)} · bias ${fmt(panel.totalBias)}`,
            detail: `Bias priced by source: trend ${fmt(panel.bias.trend)}, anticipation ${fmt(panel.bias.anticipation)}, composition ${fmt(panel.bias.composition)}. At the defaults (δ=0.05, nothing else) the estimate reads 1.70 against a true 1.50 — a slope gap of five hundredths per period, compounded over the four periods between pre and post means. Set δ, anticipation and composition to zero and DiD recovers the ATT exactly, 2-point level gap notwithstanding.`,
          },
          {
            label: 'Trend-violation sweep (ATT fixed)',
            value: trendText,
            detail: 'Bias is δ times the distance between pre and post mean periods, so longer post windows amplify a given slope gap. A violation too small to see by eye in the pre-period (δ=0.1 moves the gap by 0.3 over three pre periods) already biases the estimate by 0.40.',
          },
          {
            label: 'Event-study coefficients (reference k=−1)',
            value: eventText,
            detail: 'Under parallel trends with no anticipation the pre coefficients are exactly zero and the post coefficients are the ATT. Raise anticipation: the reference period absorbs part of the effect, so earlier pre coefficients go negative and post coefficients shrink — the plot then seems to show a pretrend that is really early treatment. Composition shift lifts every post coefficient with no individual effect at all; in the planted example, high-type share rising 0.30 to 0.50 with a 1.5 type gap adds exactly 0.30.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Pretrend test power (seeded simulation)',
            value: `bias ${fmt(pretrend.bias)} · test rejects ${pct(pretrend.rejectionRate)} · passers still estimate ${fmt(pretrend.meanDidAmongPass)}`,
            detail: `Planted slope gap δ=0.15 with noise sd 1.5 and 30 units per group biases DiD by 0.45, 45% of the true ATT of 1 — yet the pretrend test rejects only about 14% of the time, and studies that pass still estimate about 1.43. Under exact parallel trends the same test rejects at roughly its nominal rate. Flat pretrends are mostly a statement about power; Roth's point is that screening on them neither proves parallel trends nor cleans the estimate, and can distort inference further. Sensitivity analysis over plausible δ is the honest replacement.`,
          },
          {
            label: 'Staggered adoption: TWFE vs true ATT',
            value: `TWFE ${fmt(staggered.twfe)} · true ATT ${fmt(staggered.trueAtt)} · negative weights sum ${fmt(staggered.negativeWeightSum, 3)}`,
            detail: `Early cohort adopts at t=2, late at t=5, effects 1 + ${fmt(growth, 1)}×exposure, every cohort-time effect positive. At growth 1.5 with no never-treated group, TWFE is −0.20 against a true ATT of 4.00: the estimator flips sign. Weights on the early cohort's long-run cells are negative (${weightText}), and they sum with the positive weights to exactly 1 — TWFE is a weighted average of effects, just not a convex one.`,
          },
          {
            label: 'The 2×2 comparisons inside TWFE (Goodman-Bacon)',
            value: comparisonText,
            detail: 'Early vs not-yet-treated late is clean and recovers the early effects. Late vs already-treated early subtracts the early cohort\u2019s effect growth from the late cohort\u2019s effect, giving −2.00 at growth 1.5 even though the late effect is positive. That forbidden comparison is where the negative weights come from. Adding a never-treated group of equal size moves TWFE to about 2.18 — better, still barely half the true 4.00.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Clean cohort-time aggregation (not-yet-treated controls)',
            value: `clean ${fmt(staggered.cleanAtt)} on identified cells (true ${fmt(staggered.cleanTrueAtt)}) · ${pct(staggered.identifiedShare)} of cells identified`,
            detail: 'Callaway–Sant\u2019Anna style cohort-time effects, each cohort against not-yet-treated controls anchored at g−1, recover the truth exactly on the cells they can identify. With no never-treated group only a third of cohort-time cells are identified — the early cohort\u2019s long-run effects have no clean control — and the honest answer says so instead of extrapolating through negative weights. With a never-treated group every cell is identified and the aggregate is exactly the ATT. Sun–Abraham and imputation estimators make the same refusal in different forms.',
          },
          {
            label: 'Effect-growth sweep (no never-treated group)',
            value: growthText,
            detail: 'Homogeneous effects (growth 0) are the safe case: TWFE equals the ATT. As effects grow with exposure the true ATT rises while TWFE falls through zero — more treatment effect, worse estimate. Heterogeneity across cohorts does the same damage more quietly; the sign flip needs dynamics, but bias does not.',
          },
          {
            label: 'Cluster inference under a true null (seeded)',
            value: `G=${cluster.clusters}: naive SE ${fmt(cluster.naiveSe, 3)} rejects ${pct(cluster.naiveRejectionRate)} · cluster SE ${fmt(cluster.meanClusterSe, 3)} rejects ${pct(cluster.clusterTRejectionRate)} (t, G−2 df)`,
            detail: `Policy assigned to ${cluster.clusters} clusters of 100 units, cluster shock sd 0.5, true effect zero. The naive SE pretends 1,000 units are independent and rejects a true null about 58% of the time; the estimator\u2019s actual sd is about ${fmt(cluster.estimatorSd, 3)}, matching the cluster SE. Even cluster-robust z over-rejects with few clusters (${pct(cluster.clusterZRejectionRate)} here); t critical values with G−2 degrees of freedom, or a wild cluster bootstrap, are the repair. Sweep: ${clusterText}. Adding units per cluster does not help — clusters are the sample size.`,
          },
        ]}
        />
        <Formula lines={[
          'DiD = (Ȳ_treated,post − Ȳ_treated,pre) − (Ȳ_control,post − Ȳ_control,pre) = ATT + δ·(t̄_post − t̄_pre) − anticipation·ATT/n_pre + composition',
          'Event study: Y_it = α_i + λ_t + Σ_{k≠−1} β_k·1[t − g_i = k] + ε_it, with β_k = 0 for k < 0 only under parallel trends and no anticipation',
          'TWFE: Y_it = α_i + λ_t + β·D_it + ε_it, and β = Σ_{g,t} w_{g,t}·τ_{g,t} with Σw = 1 but some w_{g,t} < 0 under staggered timing',
          'Cohort-time ATT(g,t) against not-yet-treated controls, aggregated with explicit weights over identified cells',
        ]}
        />
        <Note tone="accent" label="Check" title="Pretrends look flat and TWFE is negative. Is the policy harmful?">
          <p>{showAnswer
            ? 'Neither fact settles it. Flat pretrends are weak evidence: here a slope gap biasing DiD by 45% of the ATT passed the pretrend test about 86% of the time, and passers kept the bias. And a negative TWFE under staggered adoption with growing effects is an artefact of negative weights on the early cohort\u2019s long-run effects — in the planted panel every effect is positive, the true ATT is 4.00, and TWFE still reads −0.20. Price sensitivity to δ, use cohort-time estimators on identified cells, and cluster at the assignment level before concluding anything.'
            : 'Use the pretrend-power readout and the staggered weights readout before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../causal-graphs-dags">causal graphs and DAGs</a>,{' '}
          <a href="../propensity-scores">propensity scores</a> and{' '}
          <a href="../treatment-effects">treatment effects</a>.
        </p>
      </Plate>
    </div>
  );
}
