import React, { useMemo, useState } from 'react';
import {
  coldStartShrinkage,
  feedbackConcentration,
  implicitNegativePosterior,
  ipsPricing,
  offlineSupport,
  rankingMetricDivergence,
  retrievalCeiling,
} from './recommenderAuditModel.js';

const pct = (v, d = 1) => (v === null ? 'undefined' : `${(v * 100).toFixed(d)}%`);
const num = (v, d = 3) => (v === null ? 'undefined' : v.toFixed(d));

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function RecommenderAuditLab() {
  const [retrieved, setRetrieved] = useState(12);
  const data = useMemo(() => ({
    ceiling: retrievalCeiling({ totalRelevant: 20, retrievedRelevant: retrieved, k: 10 }),
    excellent: rankingMetricDivergence({
      grades: [3, 0, 0, 0], idealGrades: [3, 1, 1, 1], totalRelevant: 4,
    }),
    broad: rankingMetricDivergence({
      grades: [1, 1, 1, 1], idealGrades: [3, 1, 1, 1], totalRelevant: 4,
    }),
    ipsTop: ipsPricing({ theta: 0.3, examination: 1 }),
    ipsLow: ipsPricing({ theta: 0.3, examination: 0.05, clip: 0.2 }),
    implicitShown: implicitNegativePosterior({
      priorRelevant: 0.2, examination: 0.5, clickGivenRelevant: 0.8,
    }),
    implicitBuried: implicitNegativePosterior({
      priorRelevant: 0.2, examination: 0.1, clickGivenRelevant: 0.8,
    }),
    newItem: coldStartShrinkage({ clicks: 1, impressions: 1, alpha: 2, beta: 8 }),
    unseenItem: coldStartShrinkage({ clicks: 0, impressions: 0, alpha: 2, beta: 8 }),
    established: coldStartShrinkage({ clicks: 80, impressions: 100, alpha: 2, beta: 8 }),
    feedback: feedbackConcentration({ initialShare: 0.5, advantagePerRound: 1.2, rounds: 10 }),
    support: offlineSupport({ loggingPropensity: 0 }),
  }), [retrieved]);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Retrieval caps the ranker, and clicks are not labels</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The labs above rank a 12-item catalog the ranker can see whole. Production systems
        cannot, and their labels come from exposure. Every number below is a closed form
        under its stated convention — exponential DCG gain (2<sup>grade</sup> − 1), binary
        relevance for average precision, irrelevant items never clicked unless stated.
      </p>

      <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Relevant items retrieval returns, of 20 that exist: {retrieved} → recall ceiling {pct(data.ceiling.recallCeiling, 0)}
        <input
          min="0" max="20" step="1" type="range" value={retrieved}
          onChange={(event) => setRetrieved(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Retrieval sets the ceiling before ranking starts">
          Retrieval returns 500 candidates holding {retrieved} of 20 relevant items. A perfect
          ranker still caps recall at {pct(data.ceiling.recallCeiling, 0)}, recall@10
          at {pct(data.ceiling.recallAtKCeiling, 0)} and precision@10
          at {pct(data.ceiling.precisionAtKCeiling, 0)} — {data.ceiling.unreachable} relevant
          items are unreachable however good the ordering is. Ranking metrics measured only
          inside the candidate set hide this loss entirely.
        </Card>
        <Card title="NDCG and MAP reward different rankings">
          One excellent item then nothing, grades [3,0,0,0]: NDCG@4 {num(data.excellent.ndcg)},
          average precision {num(data.excellent.averagePrecision)}, MRR {num(data.excellent.mrr, 2)}.
          Four merely relevant items, [1,1,1,1]: NDCG@4 {num(data.broad.ndcg)}, average
          precision {num(data.broad.averagePrecision)}, MRR {num(data.broad.mrr, 2)}. NDCG pays
          for the best item at the top; AP pays for finding all of them. And the gain convention
          is a choice: exponential gain prices grade 3 at 7× grade 1, linear gain at 3×.
        </Card>
        <Card title="Propensity correction: unbiased, and priced in variance">
          The lab above divides by examination probability and recovers preference exactly —
          in expectation. At examination 5% with true preference 30%, one corrected observation
          has sd {num(data.ipsLow.sd, 2)} against {num(data.ipsTop.sd, 2)} at the top slot.
          Clipping the propensity at 20% tames that variance by biasing the estimate
          to {pct(data.ipsLow.clippedExpectation)} instead of 30%. Correction is a
          bias–variance trade, not a free fix.
        </Card>
        <Card title="Unclicked is not irrelevant">
          20% of shown items are relevant, examined half the time, clicked 80% when examined
          and relevant. Among unclicked impressions, {pct(data.implicitShown)} are actually
          relevant — training them as negatives teaches against good items. Bury the item at
          10% examination and the unclicked pool is {pct(data.implicitBuried)} relevant,
          barely below the 20% prior: a non-click on an unseen item carries almost no signal.
        </Card>
        <Card title="Cold start is a prior, not a zero">
          A new item clicked once in one impression has raw rate {pct(data.newItem.rawRate, 0)};
          an established item sits at 80 of 100. Under a Beta(2, 8) prior the estimates
          are {pct(data.newItem.posteriorMean)} and {pct(data.established.posteriorMean)} —
          shrinkage, not the raw rate, is what should be ranked. An item with no impressions
          has no raw rate at all ({pct(data.unseenItem.rawRate)}), only the
          prior {pct(data.unseenItem.posteriorMean, 0)} plus whatever content features say.
        </Card>
        <Card title="Feedback multiplies odds, not share">
          Two equally appealing items, one holding a 20% per-round exposure advantage from
          position alone: from a 50% share it reaches {pct(data.feedback)} of traffic in
          10 rounds, because each round multiplies its odds by 1.2. Nothing about quality
          changed — the log now says the winner is more popular, and a popularity prior
          trained on that log believes it.
        </Card>
        <Card title="Offline logs cannot judge what they never showed">
          A new policy promoting an item the logging policy never displayed has propensity
          zero for that action: its IPS weight is {data.support.ipsWeight === null ? 'undefined' : data.support.ipsWeight},
          not large. Offline NDCG on logged clicks grades the old policy&apos;s choices, so the
          offline–online gap is structural. Randomized exploration traffic is what buys the
          support offline evaluation needs.
        </Card>
        <Card title="Check: NDCG@10 = 1, is the system perfect?">
          No. If retrieval returned only 12 of 20 relevant items and the ranker placed ten of
          them first, NDCG@10 can read 1.000 while recall is capped at 60% and eight relevant
          items were never candidates. A perfect score inside the candidate set says nothing
          about what retrieval dropped.
        </Card>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-700">
        Neighbours: <a className="font-bold text-emerald-800 underline" href="../rag-retrieval-evaluation/">retrieval evaluation</a> prices
        the candidate stage, <a className="font-bold text-emerald-800 underline" href="../classification-metrics/">classification metrics</a> price
        thresholded scores, and <a className="font-bold text-emerald-800 underline" href="../propensity-scores/">propensity scores</a> price
        inverse-weighting in general.
      </p>
    </section>
  );
}
