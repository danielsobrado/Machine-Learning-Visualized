import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Steps } from '../_shared/notebook';
import {
  PLANTED, buildRecommenderLab, evaluateModel, generateWorld, trainLogisticMF,
} from './recommenderTrainingModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

const MODES = [
  { id: 'unobserved', label: 'unobserved = negative', color: '#be123c' },
  { id: 'popularity', label: 'popularity negatives', color: '#b45309' },
  { id: 'exposed', label: 'exposed non-clicks only', color: '#0f766e' },
];

export default function RecommenderTraining() {
  const [exposureAlpha, setExposureAlpha] = useState(PLANTED.exposureAlpha);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildRecommenderLab, []);

  const world = useMemo(
    () => generateWorld({ exposureAlpha }),
    [exposureAlpha],
  );
  const modes = MODES.map((mode) => ({
    ...mode,
    evaluation: evaluateModel(trainLogisticMF(world, { negatives: mode.id }), world),
  }));

  const W = 800; const H = 300; const L = 60; const R = 30; const T = 36; const B = 52;
  const y = (v) => T + (1 - v) * (H - T - B);
  const groupW = (W - L - R) / modes.length;
  const sweepText = lab.exposureSweep.map((row) => (
    `alpha ${row.exposureAlpha}: NDCG ${fmt(row.ndcg)}, popular share ${pct(row.popularShare)}`
  )).join(' · ');
  const coldText = lab.cold.map((row) => (
    `k=${row.k}: fold-in ${fmt(row.foldIn)}, mean-pool ${fmt(row.meanPool)}`
  )).join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Recommender training"
        title="A click is exposure times preference"
        note="Planted world with known ground truth: 120 users and 60 items with 3-dimensional latent factors, true preference their dot product, and an independent planted popularity trait that drives exposure only. An item is seen with probability growing in popularity and clicked, if seen, with probability sigmoid(true score). Trainers see only logged clicks and exposures; evaluation alone reads planted preference (NDCG@10 with true click probability as gain, clicked items excluded). Matrix factorization and the two-tower model both collapse to embedding dot products in this toy, because there are no user or item features for towers to encode: what differs in production, feature generalisation and cold-item handling, is exactly what a featureless toy cannot show. What does not collapse is the training signal, and that is the lesson: negative sampling, in-batch negatives with logQ correction, ALS versus SGD on one implicit objective, and cold start by fold-in versus history mean-pooling. Neighbours: embeddings (the lookup table being trained), recommender systems ranking track (retrieval ceilings and ranking metrics downstream of this training), contrastive learning (the same sampled-softmax machinery)."
      >
        <Steps items={[
          { title: 'Unobserved is not negative', body: 'A non-click mixes two events: seen and rejected, or never seen. Training on everything unclicked as a negative teaches the model that rarely-exposed items are disliked, so popularity leaks into the item bias and the ranking fills with already-popular items. The fix is in the label definition, not the architecture: negatives drawn from exposed non-clicks are real rejections, and the same model then ranks planted preference far better.', pass: true },
          { title: 'Negative sampling is a distribution choice', body: 'Which items get pushed down, and how often, shapes the embedding as much as the positives do. Uniform negatives rarely challenge popular items; popularity-sampled negatives (proportional to frequency^0.75, the word2vec choice) force the model to distinguish popular-and-liked from merely popular. In-batch negatives sample from the positive distribution itself, which is why their correction term exists.', pass: true },
          { title: 'logQ corrects sampling, not exposure', body: 'Sampled softmax with in-batch negatives has a known optimum: uncorrected scores estimate log preference minus log q, where q is the candidate sampling distribution. Subtracting log q from each logit recovers the logged positive distribution exactly. But if the logs are exposure-biased, that recovered distribution is the biased one: correction is faithful to the data you have, not to the preference you want.', pass: true },
          { title: 'Cold start is a representation question', body: 'A user with no history has no ID embedding to look up: the model can only rank by item bias, which is popularity in a trench coat. A history tower that mean-pools clicked item embeddings generalises to new users from their first clicks, and fold-in ridge regression solves for a factor against frozen item embeddings. Both beat the bias-only ranking within a few clicks; neither helps a cold item with no features and no interactions.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`NDCG and popular-item share by negative definition at exposure alpha ${exposureAlpha}: ${modes.map((m) => `${m.label} NDCG ${fmt(m.evaluation.ndcg)}, popular share ${pct(m.evaluation.popularShare)}`).join('; ')}`}>
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1={L} y1={y(v)} x2={W - R} y2={y(v)} stroke="#e2e8f0" />
              <text x={L - 8} y={y(v) + 4} fontSize="11" textAnchor="end" fill="#475569">{v.toFixed(2)}</text>
            </g>
          ))}
          {modes.map((mode, idx) => {
            const cx = L + groupW * idx + groupW / 2;
            const barW = 52;
            return (
              <g key={mode.id}>
                <rect x={cx - barW - 6} y={y(mode.evaluation.ndcg)} width={barW}
                  height={y(0) - y(mode.evaluation.ndcg)} fill={mode.color} />
                <rect x={cx + 6} y={y(mode.evaluation.popularShare)} width={barW}
                  height={y(0) - y(mode.evaluation.popularShare)} fill={mode.color} opacity="0.35" />
                <text x={cx - barW / 2 - 6} y={y(mode.evaluation.ndcg) - 6} fontSize="12"
                  textAnchor="middle" fill={mode.color}>{fmt(mode.evaluation.ndcg)}</text>
                <text x={cx + barW / 2 + 6} y={y(mode.evaluation.popularShare) - 6} fontSize="12"
                  textAnchor="middle" fill={mode.color}>{pct(mode.evaluation.popularShare)}</text>
                <text x={cx} y={H - 30} fontSize="12.5" textAnchor="middle" fill="#334155">{mode.label}</text>
              </g>
            );
          })}
          <text x={L + 4} y={T - 14} fontSize="12.5" fill="#334155">
            solid = NDCG@10 against planted preference · pale = share of top-10 slots held by the most popular quarter of items
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            {`Exposure bias alpha = ${exposureAlpha.toFixed(1)} (0 = uniform exposure, seed ${PLANTED.seed}, same latent world at every alpha)`}
            <input type="range" min="0" max="2.1" step="0.1" value={exposureAlpha}
              onChange={(e) => setExposureAlpha(Number(e.target.value))} />
          </label>
          <p className="text-sm">
            {`Logged data at this alpha: ${world.positives.length} clicks, ${world.exposedNonClicks.length} exposed non-clicks, ${world.users * world.items - world.positives.length - world.exposedNonClicks.length} pairs never exposed. The unobserved-as-negative trainer labels that last, largest group as dislike.`}
          </p>
        </div>

        <Readouts columns={3} items={[
          {
            label: `Negative definition decides what is learned (${lab.replicates} paired worlds)`,
            value: `unobserved-as-negative NDCG ${fmt(lab.unobserved.ndcg)}, popular share ${pct(lab.unobserved.popularShare)}, popularity slope ${fmt(lab.unobserved.popularitySlope, 2)} · popularity negatives NDCG ${fmt(lab.popularityNeg.ndcg)}, share ${pct(lab.popularityNeg.popularShare)}, slope ${fmt(lab.popularityNeg.popularitySlope, 2)} · exposed-only NDCG ${fmt(lab.exposed.ndcg)}, share ${pct(lab.exposed.popularShare)}, slope ${fmt(lab.exposed.popularitySlope, 2)}`,
            detail: `Same positives, same initialisation, same update count; only the negative distribution changes. Clicks are ${pct(lab.clickRate, 1)} of pairs and ${pct(lab.popularClickShare)} of clicks land on the most popular quarter of items, although popularity is planted independent of preference. Unobserved-as-negative converts that exposure skew into a score slope of ${fmt(lab.unobserved.popularitySlope, 2)} on popularity; exposed-only negatives, real rejections, leave the slope near zero and NDCG ${fmt(lab.exposed.ndcg - lab.unobserved.ndcg, 2)} higher. Popularity-sampled negatives recover much of the gap without exposure logs, by challenging popular items often enough that mere exposure stops being evidence of liking.`,
          },
          {
            label: 'Exposure sweep: bias is a dose, not a switch',
            value: sweepText,
            detail: 'Paired worlds: identical latent factors and popularity, only exposure skew changes. At alpha 0 the naive trainer is nearly honest; every step up in exposure bias costs NDCG and concentrates the top 10 on popular items, and no amount of extra data at the same alpha fixes it, because the labels themselves are wrong. This is the feedback loop in miniature: serve popular items, log more clicks on them, train, serve them more.',
          },
          {
            label: 'In-batch negatives and the logQ correction',
            value: `uncorrected NDCG ${fmt(lab.inBatchRaw.ndcg)}, popular share ${pct(lab.inBatchRaw.popularShare)}, item-bias slope on log q ${fmt(lab.inBatchRaw.biasLogQSlope, 2)} · logQ-corrected NDCG ${fmt(lab.inBatchLogQ.ndcg)}, share ${pct(lab.inBatchLogQ.popularShare)}, bias slope ${fmt(lab.inBatchLogQ.biasLogQSlope, 2)}`,
            detail: 'The corrected bias slope near 1 confirms the theory: subtracting log q recovers the logged positive distribution, item for item. Here that distribution is exposure-biased, so the corrected model ranks planted preference worse and fills top-10 slots with popular items, while the uncorrected loss accidentally debiases, because popular items are pushed down as in-batch negatives at the same rate exposure pulled them up. Do not generalise that accident: when positives are unbiased preference samples, or scores must be calibrated across items, logQ correction is the right term. It corrects the sampling distribution of negatives; it was never a cure for biased positives.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'ALS versus SGD on one implicit objective',
            value: `ALS (12 sweeps) objective ${fmt(lab.als.objective, 0)}, NDCG ${fmt(lab.als.ndcg)}, popular share ${pct(lab.als.popularShare)} · SGD (24 epochs, same passes over the matrix, same init) objective ${fmt(lab.sgd.objective, 0)}, NDCG ${fmt(lab.sgd.ndcg)}, share ${pct(lab.sgd.popularShare)}`,
            detail: 'Both optimise confidence-weighted squared error (preference 1 for a click, 0 otherwise, confidence 1 + 5 on clicks). ALS minimises exactly over each user and item factor in turn, so its objective falls every sweep and ends lower; SGD is cheaper per update and streams, but needs tuning and more passes. Note what neither fixes: the objective itself treats unobserved as preference 0, so both inherit exposure bias (popular share above 60%) however well they optimise. Optimiser choice is second-order; label definition is first-order.',
          },
          {
            label: 'Cold start: history length versus personalisation',
            value: coldText,
            detail: 'New users with planted taste and no logged history, ranked by the exposed-only model. At k=0 both methods are the item-bias ranking: NDCG 0.571 with zero personalisation, the popularity baseline every cold-start claim must beat. Mean-pooling clicked item embeddings (the history-tower stand-in) jumps ahead within one click and peaks around five; fold-in ridge helps less here because a handful of exposure-biased clicks, mostly popular items, pin down a 3-dimensional factor weakly. More history is not monotone either: later clicks are increasingly the popular items everyone clicks, which say less about taste.',
          },
          {
            label: 'Two towers, honestly',
            value: `within-user score correlation with planted preference: exposed-only MF ${fmt(lab.exposed.withinCorr, 2)}, popularity negatives ${fmt(lab.popularityNeg.withinCorr, 2)}, unobserved ${fmt(lab.unobserved.withinCorr, 2)}, in-batch raw ${fmt(lab.inBatchRaw.withinCorr, 2)}`,
            detail: 'In this featureless toy a two-tower model is matrix factorization with the user factor computed from history instead of looked up, so the page does not pretend to compare architectures. Production two-towers earn their keep where this toy is silent: item towers encode content features so a brand-new item gets an embedding before any interaction, user towers encode context, and the dot product is what makes billion-item retrieval by approximate nearest neighbours possible. The training-signal lessons transfer unchanged: towers trained on unobserved-as-negative learn exposure, whatever their depth.',
          },
        ]}
        />
        <Formula lines={[
          'Planted: preference(u,i) = p_u . q_i (dim 3); exposure(i) grows with independent popularity z_i; click | exposed ~ sigmoid(preference - 0.2)',
          'Logged positive rate: P(click) = P(exposed | z_i) * sigmoid(preference - 0.2) — popularity enters multiplicatively',
          'Logistic MF: score = p_u . q_i + b_i; the negative distribution decides what b_i and q_i absorb',
          'Popularity negatives: sample i with probability proportional to (clicks_i + 1)^0.75',
          'In-batch sampled softmax optimum: uncorrected score = log P_pos(i|u) - log q_i; logQ correction subtracts log q_i from logits to recover log P_pos',
          'Implicit ALS/SGD objective: sum c_ui (pref_ui - p_u . q_i)^2 + reg (||p||^2 + ||q||^2), c = 6 on clicks, 1 otherwise',
          'Cold fold-in: p_new = argmin sum over history (target - b_i - p . q_i)^2 + reg ||p||^2; mean-pool: p_new = average of clicked q_i',
        ]}
        />
        <Note tone="accent" label="Check" title="Your two-tower model uses in-batch negatives with logQ correction, and offline NDCG on logged clicks improves, yet the served top-10 grows more concentrated on already-popular items. Is the correction broken?">
          <p>{showAnswer
            ? 'No: it is working exactly as derived. LogQ correction recovers the logged positive distribution, and if exposure was popularity-biased, that distribution is popularity-biased: on this page the corrected item-bias slope on log q was 0.83, near the theoretical 1, while NDCG against planted preference fell from 0.611 to 0.580 and popular share rose from 33% to 63%. Offline NDCG on logged clicks rewards matching the biased logs, so it improves while true preference ranking worsens. The fixes live upstream of the correction: exposed-only or popularity-sampled negatives, exposure-aware losses or IPS weighting, exploration traffic that logs unbiased positives, and evaluation on randomised-exposure data. Removing logQ to chase the accidental debiasing trades a known correction for an uncontrolled one whose strength depends on batch composition.'
            : 'Ask what distribution the correction recovers, and what your offline metric is computed on.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../embeddings">embeddings</a>{' '}
          (the lookup table these trainers shape),{' '}
          <a href="../recommender-systems-ranking-track">recommenders: retrieval caps, clicks mislead</a>{' '}
          (what happens downstream: candidate ceilings, ranking metrics, position bias), and{' '}
          <a href="../contrastive-learning">contrastive learning</a>{' '}
          (sampled softmax and negative distributions in representation learning).
        </p>
      </Plate>
    </div>
  );
}
