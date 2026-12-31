import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import {
  FEATURES, TOY, buildLtrLab, estimatorMoments, rankedDocs,
} from './ltrModel.js';

const f3 = (v) => v.toFixed(3);
const GRADE_COLORS = ['#94a3b8', '#38bdf8', '#f59e0b', '#0f766e'];
const OBJECTIVE_LABELS = {
  pointwise: 'Pointwise (MSE to grade)',
  pairwise: 'Pairwise (RankNet)',
  lambdarank: 'Listwise (LambdaRank)',
};

export default function LearningToRank() {
  const [objective, setObjective] = useState('lambdarank');
  const [weighting, setWeighting] = useState('query');
  const [clickMode, setClickMode] = useState('ips');
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildLtrLab, []);
  const { objectives, weighting: weightings, clicks, hero, heroLists } = lab;
  const chosen = objectives[objective];
  const chosenWeighting = weightings[weighting];
  const chosenClick = clicks[clickMode];
  const deep = estimatorMoments(0.42, 10);
  const top = estimatorMoments(0.42, 1);

  const columns = [
    { title: 'Ideal', list: heroLists.ideal },
    { title: 'Pointwise', list: heroLists.pointwise },
    { title: 'Pairwise', list: heroLists.pairwise },
    { title: 'LambdaRank', list: heroLists.lambdarank },
    { title: 'Logging policy', list: heroLists.logging },
  ];
  const W = 860; const H = 430;
  const colX = (c) => 70 + c * 168;
  const rowY = (r) => 74 + r * 27;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Learning to rank"
        title="The objective decides which mistakes are expensive"
        note={`Exact seeded toy, disclosed: ${TOY.trainQueries} training and ${TOY.testQueries} held-out queries (seeds ${TOY.seed} and ${TOY.heldOutSeed}), ${TOY.docsPerQuery} documents each, graded relevance 0-3 thresholded from a planted utility (train grade counts ${lab.gradeCounts.join('/')}). Features are match, authority, freshness, popularity, clickbait. Freshness helps news queries and hurts evergreen ones, and the linear ranker gets no intent interaction, so it must choose a sign. Popularity has zero true weight but is planted correlated with grade 1 (+0.9) and anti-correlated with grade 3 (-0.3): mediocre documents are the popular ones. All three objectives train the same linear scorer from zero, same queries, ${TOY.epochs} full-batch epochs, same L2, each normalised per query in the headline comparison; LambdaRank pair weights carry a disclosed x${TOY.lambdaScale} scale a learning rate would absorb. Clicks come from a popularity-and-clickbait logging policy, examination propensity position^-0.8, ${TOY.clickSessions} sessions per training query. Conventions: gain 2^rel - 1, discount 1/log2(position + 1), NDCG@k normalised by the ideal list, macro-averaged over queries unless called traffic-weighted. Neighbours: recommender training (exposure bias in implicit feedback), RAG reranking (the same rerank step over retrieved chunks).`}
      >
        <Steps items={[
          { title: 'Ranking is graded, per query, and top-heavy', body: 'A document is not relevant or not: grades 0-3, and swapping a grade-3 with a grade-0 at positions 1-2 costs far more NDCG than swapping grade-1 with grade-0 at positions 9-10, because gain is exponential in grade and discount decays with position. Any training objective is implicitly a claim about which of those swaps matter. Pointwise, pairwise and listwise objectives make three different claims.', pass: true },
          { title: 'Pointwise fits grades, pairwise fits order, LambdaRank fits the metric', body: 'Pointwise MSE regresses the grade itself, spending capacity on grade magnitudes and on queries whose grades run high. RankNet logistic loss over grade-ordered pairs only cares about order, but treats a tail pair and a top pair as equals. LambdaRank keeps the RankNet gradient and reweights each pair by |delta NDCG| of swapping it at its current positions, so gradient flows where the metric would actually move.', pass: true },
          { title: 'Query weighting is a product decision wearing a loss costume', body: 'Normalising per query says every query counts once. Raw pair counts let pair-rich queries dominate without anyone choosing that. Traffic weighting says a news query with five times the traffic is worth five evergreen queries, and the model will flip a feature sign to serve it. None is correct in the abstract: the weighting must match how success is reported.', pass: true },
          { title: 'Clicks are relevance filtered through position', body: 'A click needs examination and attractiveness. The logging policy put popular documents on top, so naive click training learns popularity. Inverse propensity scoring divides each click by its examination probability, which is unbiased for attractiveness and pays for it in variance deep in the list; clipping the weights buys variance back with bias.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Ranked lists for one held-out news query: ideal grades ${heroLists.ideal.ranked.map((d) => d.rel).join(' ')}, pointwise ${heroLists.pointwise.ranked.map((d) => d.rel).join(' ')}, pairwise ${heroLists.pairwise.ranked.map((d) => d.rel).join(' ')}, LambdaRank ${heroLists.lambdarank.ranked.map((d) => d.rel).join(' ')}, logging policy ${heroLists.logging.ranked.map((d) => d.rel).join(' ')}. Tile colour is graded relevance 0 to 3.`}>
          {columns.map((column, c) => (
            <g key={column.title}>
              <text x={colX(c)} y={34} fontSize="14" fontWeight="600" fill="#1e293b" textAnchor="middle">{column.title}</text>
              <text x={colX(c)} y={54} fontSize="11.5" fill="#64748b" textAnchor="middle">
                {`NDCG@5 ${column.list.ndcg5.toFixed(3)}`}
              </text>
              {column.list.ranked.map((doc, r) => (
                <g key={doc.id}>
                  <rect x={colX(c) - 62} y={rowY(r) - 11} width="124" height="22" rx="3"
                    fill={GRADE_COLORS[doc.rel]} opacity={r < 5 ? 0.92 : 0.45} />
                  <text x={colX(c)} y={rowY(r) + 4} fontSize="11.5" fill="#ffffff" textAnchor="middle">
                    {`${r + 1}. doc ${String.fromCharCode(65 + doc.id)} · grade ${doc.rel}`}
                  </text>
                </g>
              ))}
            </g>
          ))}
          <text x={70} y={H - 14} fontSize="12" fill="#334155">
            Hero held-out news query (first with at least two grade-3 and two grade-0 docs). Faded rows are below position 5.
          </text>
        </svg>

        <ControlBench label="Objective bench">
          <label className="flex flex-col gap-1 text-sm">
            Training objective (graded labels, per-query normalised)
            <select value={objective} onChange={(e) => setObjective(e.target.value)}>
              {Object.entries(OBJECTIVE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            LambdaRank query weighting
            <select value={weighting} onChange={(e) => setWeighting(e.target.value)}>
              <option value="query">Per query (each query counts once)</option>
              <option value="raw">Raw pair counts (pair-rich queries dominate)</option>
              <option value="traffic">Traffic-weighted (news x5)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Click training target
            <select value={clickMode} onChange={(e) => setClickMode(e.target.value)}>
              <option value="naive">Naive click rate</option>
              <option value="ips">IPS (click / propensity)</option>
              <option value="clipped">Clipped IPS (weights capped at 4)</option>
              <option value="oracle">Oracle attractiveness (unreachable ceiling)</option>
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Held-out NDCG@5 by objective (${TOY.testQueries} queries)`,
            value: `pointwise ${f3(objectives.pointwise.test.ndcg5)} · pairwise ${f3(objectives.pairwise.test.ndcg5)} · LambdaRank ${f3(objectives.lambdarank.test.ndcg5)} (NDCG@10 ${f3(objectives.pointwise.test.ndcg10)} / ${f3(objectives.pairwise.test.ndcg10)} / ${f3(objectives.lambdarank.test.ndcg10)})`,
            detail: `Same scorer, data, init and budget; only the loss differs. LambdaRank wins the top of the list because its pair weights price swaps by delta NDCG. Pointwise wins grade MSE (${objectives.pointwise.test.gradeMse.toFixed(2)} vs ${objectives.lambdarank.test.gradeMse.toFixed(2)} for LambdaRank) and still ranks worst: fitting grade magnitudes, including the news-query grade shift a ranking cannot use, is not the serving metric. Pair accuracy barely separates them (${f3(objectives.pointwise.test.pairAccuracy)} / ${f3(objectives.pairwise.test.pairAccuracy)} / ${f3(objectives.lambdarank.test.pairAccuracy)}), because most pairs live in the tail where NDCG@5 is blind. Selected: ${OBJECTIVE_LABELS[objective]}, weights ${FEATURES.map((name, j) => `${name} ${chosen.w[j].toFixed(2)}`).join(', ')}.`,
          },
          {
            label: 'The popularity tell',
            value: `popularity weight: pointwise ${objectives.pointwise.w[3].toFixed(3)} · pairwise ${objectives.pairwise.w[3].toFixed(3)} · LambdaRank ${objectives.lambdarank.w[3].toFixed(3)} (true weight 0)`,
            detail: 'Popularity is planted correlated with grade 1 and anti-correlated with grade 3. Pointwise buys it (+0.046) because it helps predict mediocre grades everywhere. RankNet roughly ignores it. LambdaRank actively sells it (-0.113): at the top of the list, popular means probably grade 1 rather than grade 3, and delta-NDCG weighting is exactly the mechanism that notices. A feature audit that only asks "does it help the loss" misses which part of the list it helps.',
          },
          {
            label: `Query weighting (${weighting})`,
            value: `macro NDCG@5 ${f3(chosenWeighting.test.ndcg5)} · traffic NDCG@5 ${f3(chosenWeighting.test.trafficNdcg5)} · freshness weight ${chosenWeighting.w[2].toFixed(3)} · news ${f3(chosenWeighting.test.newsNdcg5)} / evergreen ${f3(chosenWeighting.test.evergreenNdcg5)}`,
            detail: `Per-query LambdaRank: macro ${f3(weightings.query.test.ndcg5)}, traffic ${f3(weightings.query.test.trafficNdcg5)}, freshness ${weightings.query.w[2].toFixed(3)} (evergreen queries are the majority). Raw pair counts quietly shift weight to pair-rich news queries: traffic NDCG rises to ${f3(weightings.raw.test.trafficNdcg5)} with no explicit decision. Traffic weighting flips freshness to ${weightings.traffic.w[2].toFixed(3)}, lifts news NDCG@5 to ${f3(weightings.traffic.test.newsNdcg5)} and traffic NDCG to ${f3(weightings.traffic.test.trafficNdcg5)}, and pays with evergreen ${f3(weightings.traffic.test.evergreenNdcg5)} and macro ${f3(weightings.traffic.test.ndcg5)}. Report the weighting next to the metric, or the comparison is rigged.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Click training (${clickMode}) vs graded labels`,
            value: `naive ${f3(clicks.naive.test.ndcg5)} · clipped IPS ${f3(clicks.clipped.test.ndcg5)} · IPS ${f3(clicks.ips.test.ndcg5)} · oracle ${f3(clicks.oracle.test.ndcg5)} · graded LambdaRank ${f3(objectives.lambdarank.test.ndcg5)}`,
            detail: `The logging policy ranks by popularity and clickbait (hero list NDCG@5 ${f3(heroLists.logging.ndcg5)}), so naive click training pays for popularity (weight ${clicks.naive.w[3].toFixed(3)}, comparable to match at ${clicks.naive.w[0].toFixed(3)}) and collapses to NDCG@5 ${f3(clicks.naive.test.ndcg5)}. IPS divides that bias out (popularity weight ${clicks.ips.w[3].toFixed(3)}) and recovers to ${f3(clicks.ips.test.ndcg5)}, near the oracle-attractiveness ceiling ${f3(clicks.oracle.test.ndcg5)}. Selected target: ${clickMode}, held-out NDCG@5 ${f3(chosenClick.test.ndcg5)}, popularity weight ${chosenClick.w[3].toFixed(3)}.`,
          },
          {
            label: 'IPS bias-variance, exact moments (grade-2 doc, attractiveness 0.42)',
            value: `position 1: naive mean ${top.naiveMean.toFixed(3)}, IPS sd ${top.ipsSd.toFixed(2)} · position 10: naive mean ${deep.naiveMean.toFixed(3)}, IPS mean ${deep.ipsMean.toFixed(3)}, IPS sd ${deep.ipsSd.toFixed(2)}, clipped mean ${deep.clippedMean.toFixed(3)}, clipped sd ${deep.clippedSd.toFixed(2)}`,
            detail: `Examination at position 10 is theta = ${deep.theta.toFixed(3)}, so a grade-2 document clicks at ${deep.naiveMean.toFixed(3)} per session there against ${top.naiveMean.toFixed(3)} at position 1: naive rates mostly measure the logging policy. IPS restores the mean exactly and multiplies the per-session standard deviation to ${deep.ipsSd.toFixed(2)}. Clipping weights at ${TOY.ipsClip} cuts that sd to ${deep.clippedSd.toFixed(2)} but biases the mean down to ${deep.clippedMean.toFixed(3)}, and at ${TOY.clickSessions} sessions per query the bias costs more than the variance saves: clipped IPS ranks at ${f3(clicks.clipped.test.ndcg5)} against IPS ${f3(clicks.ips.test.ndcg5)}. With far fewer sessions the trade can flip; the clip level is a sample-size decision, not a constant of nature. Propensities here are known exactly; estimating them from randomised swaps or a click model adds its own error.`,
          },
          {
            label: 'What this toy cannot show',
            value: 'linear scorer · no intent interaction · known propensities · no retrieval ceiling',
            detail: 'Real rankers are gradient-boosted trees or cross-encoders over hundreds of features, trained with LambdaMART or listwise softmax losses, and the candidate set is capped by retrieval recall before ranking starts. The mechanisms transfer: objective choice prices swaps, query weighting chooses whose queries count, and click labels inherit the logging policy until propensity correction. Giving this ranker a freshness-by-intent interaction would dissolve the weighting trade-off, which is itself the lesson: some objective fights are really missing-feature fights.',
          },
        ]}
        />
        <Formula lines={[
          'Gain and discount: gain(rel) = 2^rel - 1, discount(p) = 1 / log2(p + 1), DCG@k = sum over positions p<=k of gain(rel_p) * discount(p)',
          'NDCG@k = DCG@k / ideal DCG@k, macro-averaged over queries unless traffic-weighted',
          'Pointwise: minimise mean over docs of (score - grade)^2, normalised per query',
          'Pairwise RankNet: for rel_i > rel_j, loss = log(1 + exp(-(s_i - s_j))), gradient weight sigmoid(-(s_i - s_j))',
          'LambdaRank: same pair gradient, reweighted by |delta NDCG@10| of swapping i and j at their current positions',
          'Clicks: P(click) = theta(position) * attractiveness(grade); IPS target = click / theta, E[IPS] = attractiveness, Var grows as 1/theta',
        ]}
        />
        <Note tone="accent" label="Check" title="Offline NDCG@5 improves after switching to traffic-weighted LambdaRank, but evergreen-query complaints rise. A colleague proposes clipping IPS weights harder to fix the click model too. What do you check first in each case?">
          <p>{showAnswer
            ? `Whether the reported metric matches the weighting: traffic weighting here lifts traffic NDCG@5 from ${f3(weightings.query.test.trafficNdcg5)} to ${f3(weightings.traffic.test.trafficNdcg5)} while macro NDCG falls ${f3(weightings.query.test.ndcg5)} to ${f3(weightings.traffic.test.ndcg5)} and evergreen NDCG falls to ${f3(weightings.traffic.test.evergreenNdcg5)}, because freshness flips sign to serve news queries. That is a product choice to make explicitly, not a free improvement. For clicks, check sessions per query before clipping harder: clipping at ${TOY.ipsClip} already biases a deep grade-2 document from 0.420 to ${deep.clippedMean.toFixed(3)} and ranks worse than plain IPS at ${TOY.clickSessions} sessions (${f3(clicks.clipped.test.ndcg5)} vs ${f3(clicks.ips.test.ndcg5)}); harder clipping trades more bias for variance you may not need to buy.`
            : 'Ask whose queries the metric counts, and how many sessions stand behind each deep-position click.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../recommender-training">Recommender training</a>{' '}
          (exposure bias and logQ in implicit feedback, the same logging-policy trap in recommender dress),{' '}
          <a href="../rag-reranking-grounding">RAG reranking and grounding</a>{' '}
          (this rerank step over retrieved chunks, where recall caps what ranking can win), and{' '}
          <a href="../recommender-systems-ranking-track">Recommenders: retrieval caps, clicks mislead</a>{' '}
          (NDCG conventions and position bias at system level). Hero query id {hero.id}, news intent, traffic weight {hero.traffic}; its LambdaRank list is {rankedDocs(objectives.lambdarank.w, hero).map((d) => d.rel).join(' ')} by grade.
        </p>
      </Plate>
    </div>
  );
}
