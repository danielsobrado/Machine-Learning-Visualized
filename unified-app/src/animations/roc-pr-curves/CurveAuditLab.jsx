import React, { useMemo, useState } from 'react';
import {
  EARLY_RISER_BANDS,
  INTERPOLATION_BANDS,
  LATE_RISER_BANDS,
  REFERENCE_BANDS,
  TIE_BLOCK_BANDS,
} from './rocPrCurvesConstants.js';
import {
  averagePrecision,
  bestPointUnderFpr,
  costOptimalThreshold,
  curvePoints,
  linearInterpolatedPrecision,
  metricPercent,
  mixedThresholdPrecision,
  partialAuc,
  prAuc,
  rocAuc,
  tieBlockAudit,
} from './rocPrCurvesModel.js';

function Row({ label, children }) {
  return (
    <div className="grid gap-2 border-t border-slate-200 py-4 lg:grid-cols-[220px_1fr] lg:gap-6">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <div className="text-sm leading-6 text-slate-700">{children}</div>
    </div>
  );
}

export default function CurveAuditLab() {
  const [fprCap, setFprCap] = useState(0.1);
  const [tieShare, setTieShare] = useState(0.5);
  const [costExponent, setCostExponent] = useState(1);
  const [costPrevalence, setCostPrevalence] = useState(0.02);
  const costRatio = Math.round(10 ** costExponent);

  const crossing = useMemo(() => [EARLY_RISER_BANDS, LATE_RISER_BANDS].map((bands) => ({
    auc: rocAuc(bands),
    partial: partialAuc(bands, fprCap),
    atCap: bestPointUnderFpr(bands, fprCap),
  })), [fprCap]);

  const interpolation = useMemo(() => {
    const points = curvePoints(INTERPOLATION_BANDS);
    return {
      trapezoid: prAuc(INTERPOLATION_BANDS),
      ap: averagePrecision(INTERPOLATION_BANDS),
      chord: linearInterpolatedPrecision(points[1], points[2], 0.5),
      achievable: mixedThresholdPrecision(points[1], points[2], 0.5),
    };
  }, []);

  const tie = useMemo(() => tieBlockAudit(TIE_BLOCK_BANDS, 0.5), []);
  const tieRecall = tie.above.recall + tieShare * (tie.including.recall - tie.above.recall);
  const tieFpr = tie.above.fpr + tieShare * (tie.including.fpr - tie.above.fpr);

  const cost = useMemo(
    () => costOptimalThreshold(REFERENCE_BANDS, costPrevalence, costRatio),
    [costPrevalence, costRatio],
  );

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Curve audit</p>
      <h3 className="mt-1 text-xl font-black text-slate-950">The region is the ranking, and the chord is not achievable.</h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Four exact fixtures price what a single AUC hides: curves that cross, a PR chord no threshold can reach,
        a tie block no threshold can split, and a threshold chosen by costs instead of geometry.
      </p>

      <div className="mt-2">
        <Row label="Crossing curves, partial AUC">
          <label className="mb-2 grid max-w-md gap-1 font-bold text-slate-700">
            <span>FPR budget: {metricPercent(fprCap, 0)}</span>
            <input min="0.02" max="0.5" step="0.01" type="range" value={fprCap} onChange={(event) => setFprCap(Number(event.target.value))} />
          </label>
          <p>
            Early riser: AUC <strong>{crossing[0].auc.toFixed(3)}</strong>, partial AUC to this budget{' '}
            <strong>{crossing[0].partial.raw.toFixed(3)}</strong> (standardized {crossing[0].partial.standardized.toFixed(3)}),
            best recall inside the budget <strong>{metricPercent(crossing[0].atCap.recall, 0)}</strong>.
            Late riser: AUC <strong>{crossing[1].auc.toFixed(3)}</strong>, partial AUC{' '}
            <strong>{crossing[1].partial.raw.toFixed(3)}</strong> (standardized {crossing[1].partial.standardized.toFixed(3)}),
            best recall <strong>{metricPercent(crossing[1].atCap.recall, 0)}</strong>.
            The curves meet at 10% FPR: the late riser owns the full AUC, the early riser owns the low-FPR region,
            and its accumulated lead keeps partial AUC ahead until the budget nears 50%. Which model is better is a
            question about the operating region, not the headline number. Raw partial AUC also needs its scale:
            chance is {crossing[0].partial.chance.toFixed(3)} and perfection {crossing[0].partial.max.toFixed(2)} at this budget,
            which is what the standardized value corrects for.
          </p>
        </Row>

        <Row label="PR interpolation">
          <p>
            One clean band (10 positives, no negatives), then a band that is half positives. Trapezoidal PR area reads{' '}
            <strong>{interpolation.trapezoid.toFixed(3)}</strong>; average precision reads <strong>{interpolation.ap.toFixed(3)}</strong>.
            At 55% recall the straight chord between the observed points promises{' '}
            <strong>{metricPercent(interpolation.chord, 1)} precision</strong>, but no threshold sits there: the best
            achievable point, randomizing between the two thresholds, delivers{' '}
            <strong>{metricPercent(interpolation.achievable, 1)}</strong>. Linear interpolation in PR space invents
            precision, because expected true and false positives mix linearly while their ratio does not. Name the
            convention, and prefer the stepwise summary when the gap matters.
          </p>
        </Row>

        <Row label="Tie block">
          <label className="mb-2 grid max-w-md gap-1 font-bold text-slate-700">
            <span>Share of the tie block alerted at random: {metricPercent(tieShare, 0)}</span>
            <input min="0" max="1" step="0.05" type="range" value={tieShare} onChange={(event) => setTieShare(Number(event.target.value))} />
          </label>
          <p>
            A coarse score ties {metricPercent(tie.positiveShare, 0)} of positives and {metricPercent(tie.negativeShare, 0)} of
            negatives at one value. Above the block: {metricPercent(tie.above.recall, 0)} recall at {metricPercent(tie.above.fpr, 0)} FPR.
            Including it: {metricPercent(tie.including.recall, 0)} recall at {metricPercent(tie.including.fpr, 0)} FPR. No deterministic
            threshold lands between; randomizing inside the block reaches {metricPercent(tieRecall, 0)} recall at{' '}
            {metricPercent(tieFpr, 0)} FPR in expectation, on the diagonal segment. AUC gives the block half credit and
            reads <strong>{tie.auc.toFixed(2)}</strong>, but ordering the block by luck swings it from{' '}
            <strong>{tie.aucAdverse.toFixed(2)}</strong> to <strong>{tie.aucFavourable.toFixed(2)}</strong> — which is what a
            precision-at-k or a sort that breaks ties by row order silently reports.
          </p>
        </Row>

        <Row label="Cost threshold">
          <div className="mb-2 grid max-w-2xl gap-3 sm:grid-cols-2">
            <label className="grid gap-1 font-bold text-slate-700">
              <span>Prevalence: {metricPercent(costPrevalence, 1)}</span>
              <input min="0.002" max="0.5" step="0.002" type="range" value={costPrevalence} onChange={(event) => setCostPrevalence(Number(event.target.value))} />
            </label>
            <label className="grid gap-1 font-bold text-slate-700">
              <span>One missed positive costs: {costRatio.toLocaleString()} false alarms</span>
              <input min="0" max="3" step="0.1" type="range" value={costExponent} onChange={(event) => setCostExponent(Number(event.target.value))} />
            </label>
          </div>
          <p>
            On the reference ranking, expected cost per 10,000 decisions is minimized at threshold{' '}
            <strong>{cost.optimal.threshold.toFixed(2)}</strong> ({metricPercent(cost.optimal.recall, 0)} recall,{' '}
            {metricPercent(cost.optimal.precision, 1)} precision, cost {Math.round(cost.optimal.cost).toLocaleString()}).
            The Youden point, which maximizes recall minus FPR and ignores both prevalence and costs, sits at{' '}
            <strong>{cost.youden.threshold.toFixed(2)}</strong> and costs {Math.round(cost.youden.cost).toLocaleString()} under
            these terms. Move either slider: the curve does not change, the right threshold does.
          </p>
        </Row>
      </div>

      <p className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-4 text-sm leading-6 text-violet-950">
        <strong>Check:</strong> the late riser has the higher AUC. Your false-alarm budget is 2% FPR. Which model do
        you deploy? The early riser: at 2% FPR it already finds 50% of positives against the late riser&apos;s 25%.
        AUC averaged over regions you will never operate in.
      </p>
    </section>
  );
}
