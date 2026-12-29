import React, { useMemo, useState } from 'react';
import {
  accuracyStandardError,
  effectiveRows,
  embargoRows,
  expectedSelectedScore,
  giantGroupDeviation,
  randomSplitClassCount,
  refitGain,
  requiredTestRows,
  shiftReweighting,
} from './splitAuditModel.js';

const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const pts = (v, d = 1) => `${(v * 100).toFixed(d)} points`;

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function SplitAuditLab() {
  const [testRows, setTestRows] = useState(100);
  const data = useMemo(() => ({
    se: accuracyStandardError({ testRows }),
    small: accuracyStandardError({ testRows: 100 }),
    big: accuracyStandardError({ testRows: 1000 }),
    required: requiredTestRows({ halfWidth: 0.01 }),
    rare: randomSplitClassCount({ population: 1000, positives: 50, testRows: 100 }),
    grouped: effectiveRows({ rows: 1000, rowsPerEntity: 10, correlation: 0.5 }),
    giant: giantGroupDeviation({ groupShare: 0.4, testShare: 0.2 }),
    embargo: embargoRows({ trainDays: 80, horizonDays: 7 }),
    refit: refitGain({ trainRows: 600, validationRows: 200 }),
    select4: expectedSelectedScore({ candidates: 4, testRows: 80, trueAccuracy: 0.75 }),
    select20: expectedSelectedScore({ candidates: 20, testRows: 80, trueAccuracy: 0.75 }),
    shift: shiftReweighting({
      testShareA: 0.9, deployShareA: 0.5, accuracyA: 0.9, accuracyB: 0.6, testRows: 100,
    }),
  }), [testRows]);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Proportions are not precision: split sizes, balance and reuse, priced</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The labs above choose the boundary. This plate prices what the boundary costs.
        Every number is a closed form or an exact discrete sum under its stated convention —
        worst-case accuracy 50% for standard errors, independent rows unless correlation is stated.
      </p>

      <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Test rows: {testRows} → standard error {pts(data.se, 2)}, 95% interval ±{pts(1.96 * data.se)}
        <input
          min="25" max="2000" step="25" type="range" value={testRows}
          onChange={(event) => setTestRows(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="80/10/10 is a proportion, not a precision">
          10% of 1,000 rows is a 100-row test: standard error {pts(data.small)}, interval
          ±{pts(1.96 * data.small)}. 1% of 100,000 is 1,000 rows: ±{pts(1.96 * data.big)}.
          A ±1-point interval needs {data.required.toLocaleString()} test rows whatever the
          percentage is called. Size the test from the decision it must support, then give
          training the rest.
        </Card>
        <Card title="Stratification fixes the label count, nothing else">
          50 positives in 1,000 rows, random 100-row test: expected {data.rare.mean} positives,
          sd {data.rare.sd.toFixed(2)}, and a {pct(data.rare.probabilityZero, 2)} chance of none at all —
          an undefined recall, not a zero one. Stratifying pins the count at exactly 5, but
          entities, time order and covariates still drift exactly as before.
        </Card>
        <Card title="Grouped rows are fewer rows than they look">
          1,000 rows from 100 patients, 10 each, within-patient correlation 0.5: effective
          sample {Math.round(data.grouped.effective)} rows, standard errors {data.grouped.seInflation.toFixed(2)}×
          the row-count formula. And a group holding 40% of rows cannot meet a 20% test
          target whole — the closest honest share deviates by {pts(data.giant, 0)}.
        </Card>
        <Card title="Time splits need an embargo, not just an order">
          Labels that look 7 days ahead: the last {data.embargo.leaking} of 80 training days read
          outcomes from the test period. Purging them leaves {data.embargo.usable} usable days.
          Chronological order alone does not stop a label window crossing the boundary.
        </Card>
        <Card title="Refit on train+validation: gain, with a caveat">
          On a learning curve of 0.08 + 12/n, refitting 600 → 800 rows cuts expected error
          {pct(data.refit.trainOnly)} → {pct(data.refit.refit)}. But the validation score estimated the
          600-row model, not the shipped one, and there is no held-out monitor left for early
          stopping. An untouched test still judges the refit honestly; deciding <em>whether</em> to
          refit from the test score contaminates it.
        </Card>
        <Card title="Test reuse, exact — no simulation needed">
          Candidates all truly 75%, selected on an 80-row test: best of 4 reads {pct(data.select4)},
          best of 20 reads {pct(data.select20)} in expectation. The contamination lab above simulates
          this; the binomial maximum gives it exactly. Bigger tests shrink the optimism,
          fresh data removes it.
        </Card>
        <Card title="Shift: the test mix is part of the estimate">
          Segment A scores 90%, B 60%. A 90/10 test mix reads {pct(data.shift.testAccuracy, 0)};
          deployment at 50/50 delivers {pct(data.shift.deployAccuracy, 0)}. Reweighting test rows to the
          deployment mix recovers the right mean, but 100 rows carry the precision of
          {' '}{Math.round(data.shift.effectiveRows)}. A segment absent from test cannot be reweighted
          into existence.
        </Card>
        <Card title="Check: is a bigger test share always safer?">
          No. Past the precision the decision needs, extra test rows are training rows lost —
          and on the learning curve above, moving 200 rows from training to test raises the
          shipped model&apos;s error while narrowing an interval nobody acts on. The failure is
          sizing by recipe instead of by the comparison the number must settle.
        </Card>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-700">
        Neighbours: <a className="font-bold text-emerald-800 underline" href="../cross-validation/">cross-validation</a> prices
        rotating the boundary, <a className="font-bold text-emerald-800 underline" href="../data-leakage-deep-dive/">data leakage</a> prices
        information crossing it, and <a className="font-bold text-emerald-800 underline" href="../overfitting/">overfitting</a> prices
        selection on any finite set.
      </p>
    </section>
  );
}
