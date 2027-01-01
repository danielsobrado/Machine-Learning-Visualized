import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  RD_TAU, SC_PRE, buildQuasiLab, densityCounts, generateRd, generateSc,
  rdEstimate, scEstimate,
} from './quasiModel.js';

const fmt = (v, d = 2) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const signed = (v, d = 2) => `${v >= 0 ? '+' : ''}${fmt(v, d)}`;

export default function RegressionDiscontinuitySyntheticControl() {
  const lab = useMemo(buildQuasiLab, []);
  const [bandwidth, setBandwidth] = useState(0.2);
  const [manipulation, setManipulation] = useState(0);
  const [donut, setDonut] = useState(0);
  const [hullLambda, setHullLambda] = useState(0);
  const [contamination, setContamination] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const points = useMemo(
    () => generateRd({ seed: 7, n: 900, manipulation }),
    [manipulation],
  );
  let rd = null;
  let rdError = null;
  try {
    rd = rdEstimate(points, bandwidth, { donut });
  } catch (error) {
    rdError = error.message;
  }
  const density = densityCounts(points);
  const { panel, sc } = useMemo(() => {
    const generated = generateSc({ seed: 7, hullLambda, contamination });
    return { panel: generated, sc: scEstimate(generated) };
  }, [hullLambda, contamination]);

  const sweep = lab.rd.sweep;
  const at = (h) => sweep.local.find((row) => row.h === h);
  const degree = (d) => sweep.global.find((row) => row.degree === d);
  const manip = lab.rd.manip;

  // RD chart geometry: x in [-1, 1], y in [-1, 6].
  const rx = (x) => 60 + ((x + 1) / 2) * 600;
  const ry = (y) => 272 - ((y + 1) / 7) * 240;
  const fitSegment = (side) => {
    if (!rd || rd.estimate === null) return null;
    const fit = side < 0 ? rd.left : rd.right;
    const inner = side * donut;
    const outer = side * bandwidth;
    return {
      x1: rx(inner), y1: ry(fit.intercept + fit.slope * inner),
      x2: rx(outer), y2: ry(fit.intercept + fit.slope * outer),
    };
  };
  const leftSeg = fitSegment(-1);
  const rightSeg = fitSegment(1);

  // SC chart geometry: periods 0..35, y from donor/treated range.
  const allY = [...panel.treated, ...sc.synthetic];
  const yMin = Math.floor(Math.min(...allY)) - 1;
  const yMax = Math.ceil(Math.max(...allY)) + 1;
  const sx = (t) => 60 + (t / 35) * 600;
  const sy = (y) => 272 - ((y - yMin) / (yMax - yMin)) * 240;
  const line = (series) => series
    .map((y, t) => `${t === 0 ? 'M' : 'L'}${sx(t).toFixed(1)} ${sy(y).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Regression discontinuity and synthetic control: quasi-experimental counterfactuals"
        title="The jump is local, the donor is a blend"
        note={`Two exact planted toys, seeded, with known ground truth. RD: 900 units, running variable uniform on [-1, 1], cutoff 0, planted jump ${RD_TAU} on a smooth mean whose curvature differs by side, noise sd 0.6; manipulation lets units just below the cutoff sort just above it carrying +1.2 of unobserved quality. Synthetic control: 19 donors over 36 periods (treatment from period ${SC_PRE}), one common factor, and a treated unit whose untreated mean is exactly 0.5/0.3/0.2 of three donor means, so it starts inside the donor convex hull; the planted effect averages ${fmt(lab.sc.meanEffect)} over the post periods. Estimators never see the planted truth; bias and RMSE readouts are the labelled evaluation against it, and every comparison shares seeds and draws. Real work adds fuzzy take-up, covariates, predictor weighting and messier assignment; what transfers is where each counterfactual comes from and how it breaks. Neighbours: difference-in-differences (counterfactual trend), treatment effects (which estimand), propensity scores (overlap as the same locality problem in covariate space).`}
      >
        <Steps items={[
          { title: 'Two designs, one move: build the counterfactual nearby', body: `Randomisation failed or never happened, but assignment still has structure. Regression discontinuity (RD) exploits a cutoff: units just below a threshold (exam score, income limit, eligibility rule) are untreated, units just above are treated, and if potential outcomes evolve smoothly through the cutoff, the jump in outcomes at the cutoff is the treatment effect -- at the cutoff, for units near it. That locality is the estimand, not a nuisance: sharp RD estimates E[Y(1) - Y(0) | x = 0], and says nothing about units far from the threshold without extrapolation assumptions. Synthetic control (SC) exploits a donor pool: one treated unit (a region, a firm, a country) and many untreated donors, weighted so the blend reproduces the treated unit's pre-treatment path; the post-treatment gap between treated and blend is the effect. DiD is the special case where the blend is the plain control average and only trends must match. Both designs replace the untestable "no confounding anywhere" with a narrower, partly checkable claim: smoothness at a point, or a pre-period fit you can inspect.`, pass: true },
          { title: 'Bandwidth is a bias-variance dial, and the optimum is interior', body: `Local-linear RD fits separate lines each side of the cutoff inside a bandwidth h, with triangular weights, and reads off the intercept gap. Over ${sweep.reps} paired replications of n=${sweep.n}: at h=0.05 the estimate is nearly unbiased (bias ${signed(at(0.05).bias, 3)}) but sd ${fmt(at(0.05).sd)} -- few points near the cutoff, and boundary fits are variance-hungry. At h=0.35 bias is ${signed(at(0.35).bias, 3)} with sd ${fmt(at(0.35).sd)}; at h=0.8 bias reaches ${signed(at(0.8).bias)} and at h=1.0 ${signed(at(1).bias)}, because the mean curves harder above the cutoff than below and a wide window lets that curvature leak into the intercept gap. RMSE is U-shaped, minimised near h=0.5 (${fmt(at(0.5).rmse)}) on this toy, worse at both ends (${fmt(at(0.05).rmse)} and ${fmt(at(1).rmse)}). There is no free precision: every point you add far from the cutoff is bought with smoothness you must assume. Data-driven bandwidth selectors (Imbens-Kalyanaraman, Calonico-Cattaneo-Titiunik) formalise this trade; reporting estimates at half and double the chosen h is the honesty check. A placebo cutoff at x=-0.4, where nothing changes, estimates ${fmt(sweep.placebo.mean, 3)} on average -- the design's own falsification test.`, pass: true },
          { title: 'Global polynomials: all the data, worse boundary', body: `The tempting alternative fits one polynomial over the whole support, interacted with treatment, and reads the treatment coefficient. On the same paired datasets: degree 2 has bias ${signed(degree(2).bias, 3)}, sd ${fmt(degree(2).sd)}; degree 4 sd ${fmt(degree(4).sd)}; degree 6 sd ${fmt(degree(6).sd)} with RMSE ${fmt(degree(6).rmse)} -- worse than local linear at h=0.35 (RMSE ${fmt(at(0.35).rmse)}) despite using every point. High-degree fits are steered by far-away data and oscillate at the boundary, exactly where the estimand lives; this is the Gelman-Imbens result that high-order global polynomials have poor coverage and overweight distant points. Flexibility far from the cutoff is not robustness. Local linear (or local quadratic with bias correction) inside a stated bandwidth, plus sensitivity across bandwidths, is the defensible default.`, pass: true },
          { title: 'Sorting at the cutoff breaks smoothness; the donut pays to repair it', body: `RD's identifying claim dies if units manipulate the running variable: students retaking to clear a pass mark, firms reporting income just under a tax threshold. Here ${Math.round(manip.manipulation * 100)}% of units in [-0.08, 0) sort just above the cutoff carrying +1.2 unobserved quality. Two things happen. The density bunches: counts in the 0.05-wide bins either side go from ratio ${fmt(manip.densityRatioClean)} clean to ${fmt(manip.densityRatioManip)} manipulated -- the McCrary density diagnostic in raw form, and covariate balance at the cutoff should break the same way. And the naive estimate at h=0.2 biases up by ${signed(manip.naive.bias)} (mean ${fmt(manip.naive.mean)} against truth ${RD_TAU}), because the treated side near the cutoff is selected on quality and the control side is depleted of exactly those units. Donut RD excludes |x| < 0.1, wider than the sorting window, and extrapolates the local lines across the hole: bias falls to ${signed(manip.donut.bias)}, but sd rises from ${fmt(manip.naive.sd)} to ${fmt(manip.donut.sd)} and the estimand now leans on the line holding across the excluded ring. The donut is a priced repair, not a free one, and it only works if you know how wide the sorting window is. Drag manipulation up and watch the density ratio and the estimate move together; then open the donut.`, pass: true },
          { title: 'Synthetic control: weights on the simplex, fit on pre-periods only', body: `SC chooses donor weights w >= 0, sum w = 1, minimising pre-period squared error between the treated unit and the blend. The simplex constraint is the design: the synthetic is an interpolation of real donors, never an extrapolation with negative weights cancelling. On the clean toy the fit puts weight on ${lab.sc.clean.topWeights.length} donors above 0.01 (largest donor ${lab.sc.clean.topWeights[0].donor} at ${fmt(lab.sc.clean.topWeights[0].weight)}; effective donor count ${fmt(lab.sc.clean.effectiveDonors, 1)} of 19), pre-period RMSPE ${fmt(lab.sc.clean.preRmspe, 3)}, and the mean post gap is ${fmt(lab.sc.clean.meanGap)} against a planted mean effect of ${fmt(lab.sc.meanEffect)}. Note the fitted weights are not the planted 0.5/0.3/0.2: many blends fit the pre-period almost equally well, and the gap is what must be stable, not the weights. The same draws with no effect planted give mean gap ${fmt(lab.sc.null.meanGap, 3)} and post/pre RMSPE ratio ${fmt(lab.sc.null.ratio)} -- the machinery does not invent effects when the pre-fit is honest. Weights must be fitted without post-period data; choosing donors or predictors by post-period fit is leakage wearing a design's clothes.`, pass: true },
          { title: 'Placebo inference, and its granularity floor', body: `With one treated unit there is no sampling distribution to appeal to, so SC inference is permutation: pretend each donor was treated, fit its synthetic from the remaining donors, and rank the treated unit's post/pre RMSPE ratio among the placebos. Here the treated ratio is ${fmt(lab.sc.placebo.treatedRatio, 1)}, the largest placebo ratio is ${fmt(lab.sc.placebo.maxPlaceboRatio)}, rank 1 of 20, p = ${fmt(lab.sc.placebo.pValue)}. That p is also the floor: with 19 donors the smallest attainable rank p-value is 1/20 = 0.05, however large the effect. A small donor pool caps the evidence before any data arrive, and quoting p < 0.01 from 12 donors is arithmetic fiction. The ratio (not the raw post gap) is the statistic because donors with poor pre-fit mechanically produce large post gaps; screening placebos by pre-RMSPE is the usual refinement. In-time placebos -- pretending treatment started earlier -- check the same machinery inside the pre-period.`, pass: true },
          { title: 'Outside the hull, and contaminated donors: the two SC failures', body: `The simplex can only interpolate. Give the treated unit factor loading 0.9 above anything a convex blend can reach and pre-period RMSPE floors at ${fmt(lab.sc.hull.preRmspe, 3)}, over twice the clean ${fmt(lab.sc.clean.preRmspe, 3)}, weights collapse onto ${lab.sc.hull.topWeights.length} donors (effective count ${fmt(lab.sc.hull.effectiveDonors, 1)}), and the mean gap reads ${fmt(lab.sc.hull.meanGap)} against truth ${fmt(lab.sc.meanEffect)} -- bias ${signed(lab.sc.hull.meanGap - lab.sc.meanEffect)} that no bandwidth-style dial can tune away, because the counterfactual unit does not exist in the pool. A poor pre-fit is not a cosmetic issue; it is the design telling you the estimand is not identified by these donors. Contamination is quieter: give the heaviest fitted donor (weight ${fmt(lab.sc.clean.weights[2])}) the same post-period effect -- spillover, a shared policy, a supply chain -- and the synthetic rises with it, shrinking the gap from ${fmt(lab.sc.clean.meanGap)} to ${fmt(lab.sc.contaminated.meanGap)}, exactly weight times effect (${fmt(lab.sc.clean.weights[2] * lab.sc.meanEffect)}), with pre-fit unchanged and no diagnostic in the fit itself. Donor-pool hygiene -- excluding units plausibly exposed to the treatment or its spillovers -- is identification work, not data cleaning. Drag both sliders and watch which failure announces itself in the pre-period and which does not.`, pass: true },
          { title: 'Choosing between the quasi-experiments', body: `Match the design to the assignment structure you actually have. A threshold rule with a running variable you trust: RD, local linear, stated bandwidth with sensitivity, density and covariate-balance checks, donut only with a reason. One treated aggregate with a long pre-period and a clean donor pool: SC, pre-fit reported, placebo rank with its granularity floor stated, donors screened for contamination. Many treated units adopting over time: DiD with cohort-time comparisons. Cross-sectional assignment on observables: propensity methods, where overlap is the same locality requirement in covariate space. In every case the estimate is only as good as the counterfactual construction, and the construction is checkable in exactly one place -- at the cutoff, in the pre-period, in the overlap region. Report that check beside the headline, with the ground-truth-free diagnostics first: density ratio, pre-RMSPE, placebo rank. Fuzzy RD, where the cutoff shifts take-up probability rather than assigning treatment, divides the outcome jump by the take-up jump and estimates a local effect for compliers -- the instrument is the threshold.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`RD scatter of 900 seeded units around a cutoff at zero with planted jump ${RD_TAU}. Local linear fits inside the chosen bandwidth are drawn each side; manipulation bunches points just above the cutoff and lifts the naive estimate, and a donut hole excludes the sorted ring.`}>
          <rect x={rx(-bandwidth)} y="32" width={rx(bandwidth) - rx(-bandwidth)} height="240" fill="#2563eb" opacity="0.06" />
          {donut > 0 && (
            <rect x={rx(-donut)} y="32" width={rx(donut) - rx(-donut)} height="240" fill="#e11d48" opacity="0.10" />
          )}
          {points.map((p, i) => (
            <circle key={i} cx={rx(p.x)} cy={ry(Math.max(-1, Math.min(6, p.y)))} r="1.8"
              fill={p.moved ? '#e11d48' : p.treated ? '#b45309' : '#2563eb'} opacity="0.55" />
          ))}
          <line x1={rx(0)} y1="32" x2={rx(0)} y2="272" stroke="#334155" strokeWidth="1.5" />
          {leftSeg && <line {...leftSeg} stroke="#2563eb" strokeWidth="2.5" />}
          {rightSeg && <line {...rightSeg} stroke="#b45309" strokeWidth="2.5" />}
          <line x1="60" y1="272" x2="660" y2="272" stroke="#94a3b8" strokeWidth="1" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            RD: local-linear fits inside h={fmt(bandwidth)} (shaded), cutoff at 0, planted jump {RD_TAU}
          </text>
          <text x={rx(0) + 6} y="48" fontSize="11.5" fill="#334155">treated</text>
          <text x={rx(0) - 62} y="48" fontSize="11.5" fill="#334155">control</text>
          <text x="330" y="292" fontSize="11.5" fill="#64748b">running variable x</text>
          {manipulation > 0 && (
            <text x="430" y="22" fontSize="11.5" fill="#e11d48">rose: sorted units</text>
          )}
        </svg>

        <ControlBench label="RD bench">
          <Slider label="Bandwidth h" value={bandwidth} min={0.05} max={1} step={0.01}
            onChange={setBandwidth} format={(v) => fmt(v)}
            help="Wider buys points and precision, pays curvature bias. Replication RMSE is U-shaped, best near h=0.5 on this toy." />
          <Slider label="Manipulation share" value={manipulation} min={0} max={0.8} step={0.05}
            onChange={setManipulation} format={(v) => fmt(v)}
            help="Share of units just below the cutoff who sort just above it, carrying unobserved quality. Watch the density ratio." />
          <Slider label="Donut radius" value={donut} min={0} max={0.15} step={0.01}
            onChange={setDonut} format={(v) => fmt(v)}
            help="Exclude |x| below this radius. Wider than the 0.08 sorting window repairs bias; the hole is extrapolated across." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `RD estimate at h=${fmt(bandwidth)}, donut=${fmt(donut)}`,
            value: rdError
              ? `undefined: ${rdError}`
              : `Jump ${fmt(rd.estimate)} against planted ${RD_TAU} (error ${signed(rd.estimate - RD_TAU)}), from ${rd.left.n} control and ${rd.right.n} treated points in window`,
            detail: `Single seeded sample, so this number carries sampling noise; the replication table below separates bias from sd. Clean at h=0.2 this seed reads ${fmt(lab.rd.cleanAt02.estimate)}, at h=0.8 ${fmt(lab.rd.cleanAt08.estimate)}.`,
          },
          {
            label: 'Density at the cutoff (0.05 bins)',
            value: `${density.below} below, ${density.above} above, ratio ${fmt(density.ratio)}`,
            detail: `Clean replications average ratio ${fmt(manip.densityRatioClean)}; at manipulation ${fmt(manip.manipulation)} the average is ${fmt(manip.densityRatioManip)}. Bunching just above the cutoff is sorting made visible.`,
          },
          {
            label: 'Bandwidth replication table (paired, 300 x n=600)',
            value: sweep.local.map((row) => `h=${row.h}: bias ${signed(row.bias, 3)}, sd ${fmt(row.sd, 3)}, RMSE ${fmt(row.rmse, 3)}`).join(' · '),
            detail: `Global polynomials on the same data: degree 2 RMSE ${fmt(degree(2).rmse, 3)}, degree 4 ${fmt(degree(4).rmse, 3)}, degree 6 ${fmt(degree(6).rmse, 3)}. Placebo cutoff -0.4 estimates ${fmt(sweep.placebo.mean, 3)} on average.`,
          },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`Synthetic control: treated unit in gold, synthetic blend in blue, donors faint, treatment from period ${SC_PRE}. The post-period gap is the effect estimate; hull failure shows as a pre-period fit that cannot close, contamination as the synthetic rising with the treated unit.`}>
          {panel.donors.map((donor, j) => (
            <path key={j} d={line(donor)} fill="none" stroke="#94a3b8" strokeWidth="0.7" opacity="0.35" />
          ))}
          <path d={line(sc.synthetic)} fill="none" stroke="#2563eb" strokeWidth="2.5" />
          <path d={line(panel.treated)} fill="none" stroke="#b45309" strokeWidth="2.5" />
          <line x1={sx(SC_PRE)} y1="32" x2={sx(SC_PRE)} y2="272" stroke="#334155" strokeWidth="1.5" strokeDasharray="4 3" />
          <line x1="60" y1="272" x2="660" y2="272" stroke="#94a3b8" strokeWidth="1" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            Synthetic control: treated (gold) vs donor blend (blue), donors faint
          </text>
          <text x={sx(SC_PRE) + 6} y="48" fontSize="11.5" fill="#334155">treatment</text>
          <text x="330" y="292" fontSize="11.5" fill="#64748b">period</text>
        </svg>

        <ControlBench label="Synthetic-control bench">
          <Slider label="Hull violation (extra factor loading)" value={hullLambda} min={0} max={0.9} step={0.05}
            onChange={setHullLambda} format={(v) => fmt(v)}
            help="Loading no convex donor blend can reach. Watch pre-RMSPE floor and weights collapse; this failure announces itself." />
          <Slider label="Donor contamination share" value={contamination} min={0} max={1} step={0.05}
            onChange={setContamination} format={(v) => fmt(v)}
            help="Share of the effect leaking into the heaviest fitted donor post-treatment. Pre-fit stays clean; the gap shrinks silently." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Synthetic-control gap vs planted effect',
            value: `Mean post gap ${fmt(sc.meanGap)} against planted ${fmt(lab.sc.meanEffect)} (error ${signed(sc.meanGap - lab.sc.meanEffect)}); pre-RMSPE ${fmt(sc.preRmspe, 3)}, post/pre ratio ${fmt(sc.ratio, 1)}`,
            detail: `Weights fitted on ${SC_PRE} pre-periods only, converged: ${sc.converged ? 'yes' : 'no'} (gradient mapping ${sc.gradientMapping.toExponential(1)}). Effective donors ${fmt(sc.effectiveDonors, 1)} of 19.`,
          },
          {
            label: 'Largest donor weights',
            value: sc.topWeights.map((w) => `donor ${w.donor}: ${fmt(w.weight, 3)}`).join(' · ') || 'none above 0.01',
            detail: 'Planted weights were donor 2: 0.5, donor 7: 0.3, donor 13: 0.2. Many blends fit the pre-period; judge the gap and the pre-fit, not weight recovery.',
          },
          {
            label: 'Placebo inference at clean settings',
            value: `Treated ratio ${fmt(lab.sc.placebo.treatedRatio, 1)}, largest placebo ${fmt(lab.sc.placebo.maxPlaceboRatio)}, rank ${lab.sc.placebo.rank} of 20, p=${fmt(lab.sc.placebo.pValue)}`,
            detail: 'p=0.05 is also the floor with 19 donors: 1/20. The donor pool caps the attainable evidence before any data arrive.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Manipulation and donut, replicated',
            value: `Clean bias ${signed(manip.clean.bias, 3)}; manipulated naive bias ${signed(manip.naive.bias)} (sd ${fmt(manip.naive.sd)}); donut bias ${signed(manip.donut.bias)} (sd ${fmt(manip.donut.sd)})`,
            detail: 'The donut removes most sorting bias and pays in variance plus extrapolation across the hole. It needs the sorting window width to be known or bounded.',
          },
          {
            label: 'Hull failure, priced',
            value: `Pre-RMSPE ${fmt(lab.sc.clean.preRmspe, 3)} clean to ${fmt(lab.sc.hull.preRmspe, 3)} outside the hull; gap ${fmt(lab.sc.clean.meanGap)} to ${fmt(lab.sc.hull.meanGap)} against truth ${fmt(lab.sc.meanEffect)}`,
            detail: 'No dial fixes a counterfactual that does not exist in the pool. Report the pre-fit floor and stop, or widen the pool.',
          },
          {
            label: 'Contamination, priced exactly',
            value: `Gap ${fmt(lab.sc.clean.meanGap)} clean to ${fmt(lab.sc.contaminated.meanGap)} with the heaviest donor fully contaminated: shrink ${fmt(lab.sc.clean.meanGap - lab.sc.contaminated.meanGap)} = weight ${fmt(lab.sc.clean.weights[2], 3)} x effect ${fmt(lab.sc.meanEffect)}`,
            detail: 'Pre-fit and weights are untouched, so no fit diagnostic fires. Donor screening is identification, not cleaning.',
          },
        ]}
        />
        <Formula lines={[
          `Sharp RD estimand: E[Y(1)-Y(0) | x=0] = lim from above E[Y|x] - lim from below E[Y|x]; planted jump ${RD_TAU} here`,
          'Local linear: separate triangular-kernel lines inside bandwidth h, intercept gap at the cutoff; bias grows with h^2 x curvature gap, sd falls with points in window',
          `Replication RMSE: h=0.05 ${fmt(at(0.05).rmse, 3)}, h=0.35 ${fmt(at(0.35).rmse, 3)}, h=0.5 ${fmt(at(0.5).rmse, 3)}, h=1.0 ${fmt(at(1).rmse, 3)}; global degree 6 ${fmt(degree(6).rmse, 3)}`,
          `Sorting: density ratio ${fmt(manip.densityRatioClean)} clean to ${fmt(manip.densityRatioManip)} manipulated; naive bias ${signed(manip.naive.bias)}, donut bias ${signed(manip.donut.bias)} at sd ${fmt(manip.donut.sd)} vs ${fmt(manip.naive.sd)}`,
          'Synthetic control: min over w>=0, sum w=1 of pre-period squared error; gap = treated - blend post-treatment',
          `Placebo p = rank/(donors+1); treated ratio ${fmt(lab.sc.placebo.treatedRatio, 1)} vs max placebo ${fmt(lab.sc.placebo.maxPlaceboRatio)}, p=${fmt(lab.sc.placebo.pValue)} = the 1/20 floor`,
          'Contamination bias = -(contaminated donor weight) x (leaked effect); hull failure = pre-RMSPE floor no simplex weight can close',
        ]}
        />
        <Note tone="accent" label="Check" title="An RD estimate jumps when you widen the bandwidth, the density bunches above the cutoff, and a synthetic-control study reports p = 0.001 from 12 donors. What do you conclude?">
          <p>{showAnswer
            ? `Three separate alarms. Bandwidth sensitivity with curvature differing by side is expected bias, not robustness theatre: here bias runs ${signed(at(0.2).bias, 3)} at h=0.2 to ${signed(at(1).bias)} at h=1.0, so report the local estimate with half/double-h sensitivity and a data-driven bandwidth, never the wide-window number because it is precise. Density bunching (ratio ${fmt(manip.densityRatioManip)} here against ${fmt(manip.densityRatioClean)} clean) says units sorted, smoothness is broken, and the naive estimate is biased ${signed(manip.naive.bias)}; a donut wider than the sorting window cuts bias to ${signed(manip.donut.bias)} at sd ${fmt(manip.donut.sd)} instead of ${fmt(manip.naive.sd)}, and that price belongs in the report. And p=0.001 from 12 donors is impossible under rank permutation: the floor is 1/13, about 0.077, however large the gap. Ask for the placebo ratios, the pre-RMSPE, and the donor screening instead of the p-value.`
            : 'Price each alarm separately: what does bandwidth do to bias here, what does bunching do to smoothness, and what is the smallest rank p-value 12 donors can produce?'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../difference-in-differences">difference-in-differences</a>{' '}
          (the counterfactual is a trend, and staggered adoption breaks the plain average),{' '}
          <a href="../treatment-effects">treatment effects</a>{' '}
          (ATE, ATT and LATE: which estimand each design actually delivers), and{' '}
          <a href="../propensity-scores">propensity scores</a>{' '}
          (overlap is the same locality requirement in covariate space, trimming included).
        </p>
      </Plate>
    </div>
  );
}
