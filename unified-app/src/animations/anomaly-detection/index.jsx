import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  ANOMALY_KINDS, SCORERS, alertBudgetOutcome, alertsPer10k,
  assumedRateThresholds, baseRateCurve, buildAnomalyLab,
  contaminationSweep, precisionAtPrevalence, typeBreakdown,
} from './anomalyModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v) => (v >= 0.01 ? `${(v * 100).toFixed(0)}%` : `${(v * 100).toFixed(2)}%`);

let sweepCache = null;
function sweeps() {
  if (!sweepCache) {
    sweepCache = {
      baseRate: baseRateCurve('mahalanobis', 'point'),
      types: typeBreakdown(),
      contamination: contaminationSweep(),
      assumed: assumedRateThresholds('mahalanobis', 0.001),
    };
  }
  return sweepCache;
}

export default function AnomalyDetection() {
  const [scorer, setScorer] = useState('mahalanobis');
  const [kind, setKind] = useState('point');
  const [prevalence, setPrevalence] = useState(0.001);
  const [contamination, setContamination] = useState(0);
  const [budget, setBudget] = useState(100);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(
    () => buildAnomalyLab({ scorer, kind, contamination }),
    [scorer, kind, contamination],
  );
  const sw = useMemo(sweeps, []);
  const r = lab.results[scorer];
  const precision = precisionAtPrevalence(r.tpr, r.fpr, prevalence);
  const alerts = alertsPer10k(r.tpr, r.fpr, prevalence);
  const budgetOutcome = useMemo(
    () => alertBudgetOutcome(r.normalScores, r.anomalyScores, prevalence, budget),
    [r, prevalence, budget],
  );

  const W = 720;
  const H = 380;
  const px = (x) => 40 + ((x + 5) / 10) * (W - 80);
  const py = (y) => 30 + (1 - (y + 5) / 10) * (H - 60);
  const baseRateText = sw.baseRate
    .map((row) => `prevalence ${pct(row.prevalence)}: precision ${fmt(row.precision)} (${fmt(row.tp, 1)} true vs ${fmt(row.fp, 0)} false per 10k)`)
    .join(' · ');
  const typeText = Object.entries(sw.types)
    .filter(([k]) => k !== 'collectiveCount')
    .map(([k, row]) => `${k}: ${Object.entries(row).map(([id, v]) => `${id} AUC ${fmt(v.auc, 2)}/catch ${fmt(v.tpr, 2)}`).join(', ')}`)
    .join(' · ');
  const contaminationText = sw.contamination
    .map((row) => `${pct(row.contamination)}: knn ${fmt(row.knn.tpr, 2)}, isolation ${fmt(row.isolation.tpr, 2)}, mahalanobis ${fmt(row.mahalanobis.tpr, 2)}, reconstruction ${fmt(row.reconstruction.tpr, 2)}`)
    .join(' · ');
  const assumedText = sw.assumed
    .map((row) => `assume ${pct(row.assumed)}: ${fmt(row.alerts, 0)} alerts/10k, recall ${fmt(row.tpr, 2)}, precision ${fmt(row.precision)}`)
    .join(' · ');
  const cc = sw.types.collectiveCount;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Anomaly detection"
        title="Rare is the hard part"
        note="Planted 2-D toy with known labels: normals are a correlated Gaussian (rho 0.7, 800 train, 4000 test, seed 7/101), anomalies are planted as point, contextual or collective (400 test). Four real scorers run on the same split: isolation forest (200 trees, subsample 256, average path length), kNN distance (k = 5), Mahalanobis from the sample covariance, and PCA-1 reconstruction error, which is exactly a linear autoencoder with a one-unit bottleneck and only a stand-in for a trained neural autoencoder. The scatter oversamples anomalies (120 of 620 points) so you can see them; every readout is prevalence-weighted from measured true/false-positive rates. This is a toy: real data adds drift, feedback loops where alerts change the labels you later train on, and anomalies nobody planted. Neighbours: classification-metrics, model-monitoring, dbscan."
      >
        <Steps items={[
          { title: 'A score is not a decision', body: 'Every method here ranks points by unusualness. The ranking can be near-perfect (AUC 0.997) while the alert stream it produces is mostly false, because precision depends on how rare anomalies are and AUC never asks.', pass: true },
          { title: 'Unusual compared to what?', body: 'Isolation forest asks how fast random cuts separate a point, kNN how far its neighbours are, Mahalanobis how far it is in covariance units, reconstruction how badly a one-axis summary rebuilds it. Each definition has an anomaly type it cannot see.', pass: true },
          { title: 'The threshold is an alert budget', body: 'Somebody reads the alerts. Choosing a threshold is choosing how many alerts per 10,000 events the team can work, and that budget caps recall and precision before any modelling starts.', pass: true },
          { title: 'Training data is not clean by default', body: 'Unlabelled training data contains the anomalies you are hunting. Repeated similar ones teach the scorer that place is normal, in an order that depends on the method.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Normal points and planted anomalies, ringed where the current scorer alerts at a 1 percent false-positive rate">
          <line x1={px(-5)} y1={py(0)} x2={px(5)} y2={py(0)} stroke="#cbd5e1" strokeWidth="1" />
          <line x1={px(0)} y1={py(-5)} x2={px(0)} y2={py(5)} stroke="#cbd5e1" strokeWidth="1" />
          {lab.scatter.map((d, i) => (
            <g key={i}>
              <circle cx={px(d.p[0])} cy={py(d.p[1])} r={d.label ? 3.6 : 2.6}
                fill={d.label ? '#e11d63' : '#0f766e'} opacity={d.label ? 0.9 : 0.55} />
              {d.score > lab.threshold && (
                <circle cx={px(d.p[0])} cy={py(d.p[1])} r="6.4" fill="none"
                  stroke="#b8860b" strokeWidth="1.4" opacity="0.85" />
              )}
            </g>
          ))}
          <text x="40" y="20" fontSize="13" fontWeight="600" fill="#1e3a5f">
            {`${SCORERS[scorer].label} on ${ANOMALY_KINDS[kind].label.toLowerCase()}: gold rings alert at 1% false-positive rate`}
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            Scorer
            <select value={scorer} onChange={(e) => setScorer(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2">
              {Object.entries(SCORERS).map(([id, s]) => (
                <option key={id} value={id}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Anomaly type (planted truth known)
            <select value={kind} onChange={(e) => setKind(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2">
              {Object.entries(ANOMALY_KINDS).map(([id, s]) => (
                <option key={id} value={id}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            True prevalence in the stream
            <select value={prevalence} onChange={(e) => setPrevalence(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value={0.05}>5% (one in twenty)</option>
              <option value={0.01}>1% (one in a hundred)</option>
              <option value={0.001}>0.1% (one in a thousand)</option>
              <option value={0.0001}>0.01% (one in ten thousand)</option>
            </select>
          </label>
          <Slider label="Alert budget (alerts per 10,000 events)" value={budget} min={10} max={500} step={10}
            format={(v) => v.toFixed(0)}
            help="The threshold moves to spend exactly this many alerts at the chosen prevalence."
            onChange={setBudget} />
          <Slider label="Training contamination (masking cluster share)" value={contamination} min={0} max={0.2} step={0.01}
            format={(v) => pct(v)}
            help="Replaces that share of the 800 training points with a tight cluster at (2.8, -1.96), then refits every scorer."
            onChange={setContamination} />
        </div>

        <Readouts columns={3} items={[
          {
            label: `${SCORERS[scorer].label}, ${kind} anomalies, at 1% false-positive rate`,
            value: `AUC ${fmt(r.auc)} · catches ${fmt(r.tpr)} of anomalies · precision at ${pct(prevalence)} prevalence ${fmt(precision)} (${fmt(alerts.tp, 1)} true vs ${fmt(alerts.fp, 0)} false alerts per 10k)`,
            detail: 'AUC is prevalence-blind: it only asks whether a random anomaly outranks a random normal. Precision is Bayes: true alerts scale with prevalence, false alerts barely move, so the same scorer goes from a clean alert stream to mostly noise as anomalies get rarer. Report precision at the prevalence you will actually run, or report the alert counts.',
          },
          {
            label: 'Base-rate collapse (Mahalanobis, point anomalies, fixed scorer)',
            value: baseRateText,
            detail: 'One scorer, AUC 0.997 and 90.5% catch rate at 1% false-positive rate throughout. At 5% prevalence precision is 0.830; at 0.1% it is 0.085, about nine true alerts against 97 false per 10,000 events; at 0.01% precision is 0.009. Nothing about the model changed. A vendor AUC or a balanced-test precision tells you almost nothing about the alert stream.',
          },
          {
            label: `Spending an alert budget of ${budget} per 10k at ${pct(prevalence)} prevalence`,
            value: `recall ${fmt(budgetOutcome.tpr)} · precision ${fmt(budgetOutcome.precision)} · ${fmt(budgetOutcome.tp, 1)} true vs ${fmt(budgetOutcome.fp, 0)} false · budget caps: recall at most ${fmt(budgetOutcome.maxRecall, 2)}, precision at most ${fmt(budgetOutcome.maxPrecision, 2)}`,
            detail: 'At 0.1% prevalence with Mahalanobis on point anomalies, 10 alerts per 10k buys recall 0.64 at precision 0.72 because the top scores are very pure; 100 alerts buys recall 0.90 at precision 0.09; 500 alerts catches everything at precision 0.02. The caps are arithmetic, not modelling: 500 alerts cannot beat precision 0.02 when only 10 anomalies exist per 10k, and 100 alerts cannot beat recall 0.20 when 500 anomalies exist per 10k at 5% prevalence. Pick the budget from staffing, then optimise ranking inside it.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Anomaly type versus scorer (AUC / catch rate at 1% FPR, clean training)',
            value: typeText,
            detail: 'Contextual anomalies keep plausible marginals and break the correlation: reconstruction catches 0.97 and Mahalanobis 0.81, while isolation forest ranks them at AUC 0.96 yet catches 0.003 at the operating point, because its axis-aligned cuts and compressed scores put the 1% false-positive threshold above almost every contextual point. AUC hides where you will actually run. Collective anomalies defeat every point-wise scorer at 1% FPR (catch 0.00 across the board) and reconstruction ranks them below normals, AUC 0.16, because the cluster sits on the principal axis and rebuilds perfectly.',
          },
          {
            label: 'Collective anomalies need a count, not a score',
            value: `ball of radius 0.15 at (1.8, 1.8): ${cc.withCluster.count} points vs ${fmt(cc.withCluster.expected, 1)} expected under the fitted Gaussian (z = ${fmt(cc.withCluster.z, 1)}); clean stream ${cc.clean.count} vs ${fmt(cc.clean.expected, 1)} (z = ${fmt(cc.clean.z, 1)})`,
            detail: 'Each collective point is plausible; the crowd is the anomaly. Counting points in a small ball against the fitted normal model gives z = 13.5 when the stream is 1% collective anomalies, where every point-wise catch rate is zero. Two honest caveats: the ball centre here is the planted one, and scanning many balls for the fullest one needs a multiple-testing correction before that z means anything; and expected counts use density at the centre times ball area, an approximation that only holds for small balls.',
          },
          {
            label: 'Contamination masking: catch rate for the planted cluster as training contamination grows',
            value: contaminationText,
            detail: 'The test anomalies are the same tight cluster planted in training. kNN dies first: 1% contamination is 8 points, already more than k = 5 neighbours, so catch rate falls from 1.00 to 0.00 and by 20% it ranks the cluster below normals (AUC 0.05), having learned it as the most normal place in the data. Isolation forest follows by 5%, Mahalanobis holds to 5% then collapses at 10% as the covariance inflates toward the cluster, and reconstruction holds to 10% before the principal axis itself rotates at 20%. Robust covariance, trimming, or holding out a verified-clean reference set are defences; assuming unlabelled means clean is not.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Threshold by assumed contamination rate (true prevalence 0.1%)',
            value: assumedText,
            detail: 'The common recipe, cut training scores at the assumed contamination quantile, spends alerts at the assumed rate whatever the truth is. Assume 5% when the truth is 0.1% and you emit 412 alerts per 10k at precision 0.024; assume the true 0.1% and 12 alerts per 10k reach precision 0.58 at recall 0.69. The assumed rate is a budget decision wearing a statistical costume: set it from how many alerts can be worked and what a miss costs, not from a default.',
          },
        ]}
        />
        <Formula lines={[
          'Isolation forest: s(x) = 2^(-E[h(x)] / c(psi)), h = path length in a random-split tree, c(psi) = 2H(psi-1) - 2(psi-1)/psi',
          'kNN score: distance to the k-th nearest training point (k = 5 here); Mahalanobis: d2 = (x-mu)^T Sigma^-1 (x-mu)',
          'Reconstruction: ||x - proj_PC1(x)||^2, exactly a linear autoencoder with a one-unit bottleneck',
          'Precision = p*TPR / (p*TPR + (1-p)*FPR) at prevalence p; AUC never sees p',
          'Alert budget B per 10k caps recall at B/(10000p) and precision at 10000p/B, before any modelling',
          'Collective count: z = (count in ball - expected under fitted normal) / sqrt(expected)',
        ]}
        />
        <Note tone="accent" label="Check" title="A vendor reports AUC 0.997 for fraud detection and your fraud rate is 0.1%. The team can work 100 alerts per 10,000 transactions. What do you ask before buying?">
          <p>{showAnswer
            ? 'Ask for precision and recall at your prevalence and your budget, not AUC. On this page a scorer with exactly that AUC catches 90.5% of point anomalies at a 1% false-positive rate, which at 0.1% prevalence is about 9 true alerts against 97 false per 10,000: precision 0.085. Spending the 100-alert budget on the top scores gives recall 0.90 at precision 0.09, so roughly nine in ten worked alerts are false even with a near-perfect ranking. Also ask what anomaly types were planted or labelled (point-wise scores catch none of the collective kind here), whether training data was verified clean (1% clustered contamination already blinds kNN), and how the threshold was set, since an assumed contamination rate is really an alert budget in disguise.'
            : 'Convert the ranking claim into alerts: how many true and false per 10,000 at your prevalence, and what does the budget cap?'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../classification-metrics">classification metrics</a>,{' '}
          <a href="../model-monitoring">model monitoring</a> and{' '}
          <a href="../dbscan">DBSCAN</a>.
        </p>
      </Plate>
    </div>
  );
}
