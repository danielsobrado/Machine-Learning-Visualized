import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { boundaryY, evaluate } from './activeLearningModel.js';

const pct = (v) => `${(v * 100).toFixed(1)}%`;

export default function ActiveLearning() {
  const [budget, setBudget] = useState(80);
  const [outlierPct, setOutlierPct] = useState(8);
  const [batch, setBatch] = useState(10);
  const [init, setInit] = useState(10);
  const [showAnswer, setShowAnswer] = useState(false);

  const e = useMemo(
    () => evaluate({ budget, outlierShare: outlierPct / 100, batch, init }),
    [budget, outlierPct, batch, init],
  );
  const { clean, noisy, batches, cold } = e;

  // Learning curves: test accuracy against labels spent.
  const W = 720; const H = 300; const padL = 56; const padR = 130; const padT = 30; const padB = 36;
  const xScale = (n) => padL + ((n - init) / Math.max(budget - init, 1)) * (W - padL - padR);
  const yScale = (acc) => padT + (1 - (acc - 0.6) / 0.4) * (H - padT - padB);
  const series = [
    { run: clean.margin, color: '#059669', label: 'margin / entropy' },
    { run: clean.bald, color: '#7c3aed', label: 'BALD (bootstrap)' },
    { run: clean.random, color: '#94a3b8', label: 'random' },
  ];

  // Pool scatter for the margin run: queried points sit on the boundary.
  const PW = 720; const PH = 320;
  const px = (x) => 60 + ((x + 2.3) / 4.6) * (PW - 120);
  const py = (y) => 20 + (1 - (y + 2.3) / 4.6) * (PH - 50);
  const queriedSet = new Set(clean.margin.queried);
  const boundaryPath = Array.from({ length: 41 }, (_, i) => {
    const x = -2.3 + (4.6 * i) / 40;
    return `${i === 0 ? 'M' : 'L'}${px(x).toFixed(1)},${py(boundaryY(x)).toFixed(1)}`;
  }).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Active learning"
        title="Uncertainty spends labels where the boundary is; the sample it buys is biased"
        note="Exact planted pool, known labels: 800 points uniform on a square, deterministic labels from a sine boundary, plus an optional share of far outliers with random labels. The learner is ridge logistic regression on bounded features; every strategy starts from the same initial labels, sees the same pool, and is scored on the same 4,000-point clean test set. Margin sampling picks the point whose predicted probability is closest to one half; in binary problems that ranks identically to predictive entropy, so the two are one strategy here and only separate with three or more classes. BALD is approximated by a 10-member bootstrap ensemble (mutual information between label and member), not a true posterior sample, and that approximation is part of the lesson: its epistemic score is largest far from labelled data. At the defaults margin reaches 95% test accuracy with about 16 labels against about 52 for random, but with 8% outliers BALD spends most of its queries on outliers and ends far behind margin. Neighbours: gaussian-processes, uncertainty-estimation, calibration."
      >
        <Steps items={[
          { title: 'Labels are the budget; the pool is free', body: 'Active learning assumes unlabelled points are cheap and labels are expensive, so the model chooses which points a human labels next. Random sampling spends labels in proportion to pool density, mostly far from the boundary where the label is already predictable. Uncertainty sampling spends them where the current model is least sure, which concentrates labels near the decision boundary and moves it fastest per label.', pass: true },
          { title: 'Margin, entropy and BALD ask different questions', body: 'Margin and predictive entropy measure total uncertainty: how unsure is the prediction? BALD measures epistemic uncertainty: how much would the label reduce disagreement between plausible models? Aleatoric noise (irreducible label randomness) inflates entropy but not BALD, which is BALD selling point. The catch is that epistemic uncertainty is also maximal where there is no data at all, including outliers and shifted regions nobody will be tested on.', pass: true },
          { title: 'Batch mode buys redundancy', body: 'Sequential querying retrains after every label, so each pick accounts for the last. Batch querying picks many points from one model state: the top-uncertain points cluster together on the same stretch of boundary and largely duplicate each other. Diversity penalties, clustering or core-set selection spread the batch, at the cost of picking some individually less uncertain points.', pass: true },
          { title: 'The labelled set is a biased sample', body: 'Points chosen for uncertainty are harder than the pool, so accuracy measured on the queried labels understates test accuracy and cannot be used for model selection or stopping. The same bias breaks naive validation, calibration checks and prevalence estimates on actively collected data. Keep a random labelled holdout, or weight by inverse query probability, if you need honest evaluation.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Learning curves: test accuracy against labels spent for margin, BALD and random querying">
          <text x={padL} y={18} fontSize="12" fill="#0f172a">test accuracy vs labels spent (same pool, same start)</text>
          {[0.6, 0.8, 0.95, 1.0].map((acc) => (
            <g key={acc}>
              <line x1={padL} x2={W - padR} y1={yScale(acc)} y2={yScale(acc)} stroke="#e2e8f0" />
              <text x={padL - 6} y={yScale(acc) + 4} textAnchor="end" fontSize="11" fill="#64748b">{pct(acc)}</text>
            </g>
          ))}
          {series.map(({ run, color, label }) => (
            <g key={label}>
              <polyline
                fill="none" stroke={color} strokeWidth="2"
                points={run.curve.map((c) => `${xScale(c.n).toFixed(1)},${yScale(Math.max(c.acc, 0.6)).toFixed(1)}`).join(' ')}
              />
              <text x={W - padR + 8} y={yScale(Math.max(run.final, 0.6)) + 4} fontSize="12" fill={color}>{label}</text>
            </g>
          ))}
          <text x={padL} y={H - 8} fontSize="11" fill="#475569">{`labels: ${init} initial to ${budget} total`}</text>
        </svg>
        <svg viewBox={`0 0 ${PW} ${PH}`} className="w-full" role="img" aria-label="Pool scatter: margin-queried points concentrated along the planted sine boundary">
          <text x={60} y={14} fontSize="12" fill="#0f172a">pool and the points margin sampling chose to label (gold)</text>
          <path d={boundaryPath} fill="none" stroke="#0f172a" strokeWidth="1.5" strokeDasharray="5 4" />
          {clean.margin.pool.map((p, i) => {
            const queried = queriedSet.has(p);
            return (
              <circle key={i} cx={px(p.x)} cy={py(p.y)} r={queried ? 4 : 2}
                fill={queried ? '#d97706' : (p.label ? '#2563eb' : '#db2777')}
                opacity={queried ? 0.95 : 0.35} />
            );
          })}
          <text x={60} y={PH - 6} fontSize="11" fill="#475569">dashed: planted boundary. Queried points hug it; the easy interior is never labelled.</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <Slider label="Label budget (total)" value={budget} min={30} max={120} step={10} format={(v) => v.toFixed(0)}
            help="Labels bought, including the initial seed. Watch the random curve catch up only late." onChange={setBudget} />
          <Slider label="Outliers in pool (%)" value={outlierPct} min={0} max={20} step={2} format={(v) => `${v.toFixed(0)}%`}
            help="Far points with random labels. Watch which strategy chases them." onChange={setOutlierPct} />
          <Slider label="Batch size" value={batch} min={2} max={20} step={2} format={(v) => v.toFixed(0)}
            help="Labels picked per retraining round in the batch comparison." onChange={setBatch} />
          <Slider label="Initial labelled seed" value={init} min={4} max={30} step={2} format={(v) => v.toFixed(0)}
            help="Random labels before active querying starts: the cold-start problem." onChange={setInit} />
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Label efficiency (clean pool)',
            value: `95% at margin ${clean.margin.labelsTo(0.95) ?? '>budget'} labels · BALD ${clean.bald.labelsTo(0.95) ?? '>budget'} · random ${clean.random.labelsTo(0.95) ?? '>budget'}`,
            detail: `Same pool, same ${init} initial labels, same test set: only the query rule differs. At ${budget} labels test accuracy is margin ${pct(clean.margin.final)}, BALD ${pct(clean.bald.final)}, random ${pct(clean.random.final)}. The saving is real but it is a saving on this boundary-shaped problem; when the model class is wrong or labels are noisy, uncertainty concentrates on the points the model can never fit.`,
          },
          {
            label: `Outlier trap (${outlierPct}% far outliers, random labels)`,
            value: `BALD queries ${pct(noisy.bald.outlierShareQueried)} outliers, ends ${pct(noisy.bald.final)} · margin ${pct(noisy.margin.outlierShareQueried)}, ends ${pct(noisy.margin.final)}`,
            detail: 'Epistemic uncertainty is maximal far from labelled data, so bootstrap-BALD spends most queries on outliers whose random labels teach nothing about the boundary, and each outlier label keeps ensemble disagreement high nearby. Margin sampling is comparatively robust here because the bounded-feature model extrapolates confidently far away, which is its own failure mode under genuine distribution shift: it never asks about regions it is wrong about. Density weighting, outlier filtering or a representative seed are the standard guards.',
          },
          {
            label: `Batch redundancy (batch ${batch})`,
            value: `top-uncertain spacing ${batches.top.meanBatchSpacing.toFixed(2)} · diverse spacing ${batches.diverse.meanBatchSpacing.toFixed(2)} · sequential margin at 40 labels ${pct(clean.margin.at(40))}`,
            detail: `Mean nearest-neighbour distance inside a batch: top-uncertain batches cluster on one boundary stretch (spacing ${batches.top.meanBatchSpacing.toFixed(2)}), the diversity bonus spreads them (${batches.diverse.meanBatchSpacing.toFixed(2)}). At 40 labels accuracy is top ${pct(batches.top.at(40))}, diverse ${pct(batches.diverse.at(40))}, sequential ${pct(clean.margin.at(40))}: diversity buys coverage, not a guaranteed accuracy gain on every pool, and no batch rule recovers the information sequential retraining uses.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Biased evaluation on queried labels',
            value: `margin queried-set accuracy ${pct(clean.margin.queriedAccuracy)} vs test ${pct(clean.margin.final)}`,
            detail: 'The final model is scored on the very points margin sampling chose: they hug the boundary, so accuracy there understates pool accuracy by a wide margin. Random querying shows almost no such gap. Stopping rules, model selection or calibration measured on actively labelled data inherit this bias; budget a small random holdout for honest numbers.',
          },
          {
            label: 'Cold start (40-label budget, six seeds)',
            value: `seed 4: margin ${pct(cold[4].margin.mean)} ± ${(cold[4].margin.sd * 100).toFixed(1)} · random ${pct(cold[4].random.mean)} ± ${(cold[4].random.sd * 100).toFixed(1)}`,
            detail: `With only 4 initial labels the first model is mostly prior, yet margin still ends ahead and tighter across seeds than random; a 30-label seed gives margin ${pct(cold[30].margin.mean)} and random ${pct(cold[30].random.mean)} at the same 40-label budget, because seed labels are spent at random prices. The real cold-start risk is an unrepresentative seed (one class, one region): uncertainty then measures distance from a skewed start, so stratified or clustered seeding matters more than seed size.`,
          },
          {
            label: 'Entropy versus margin',
            value: 'identical ranking in binary problems; different with 3+ classes',
            detail: 'For a binary probability, entropy is a monotone function of |p - 1/2|, so entropy and margin sampling query the same point every round. With three classes they separate: probabilities (0.5, 0.5, 0) and (0.5, 0.25, 0.25) have the same margin but different entropy, and entropy prefers the second. Least-confident sampling (1 - max p) is a third ranking again. Naming the acquisition function precisely matters when comparing papers.',
          },
        ]}
        />
        <Formula lines={[
          'Margin: query argmin |p(y=1|x) - 1/2|; binary entropy H(p) ranks identically',
          'Entropy (multiclass): H(p) = -sum_c p_c log p_c; margin: p(1) - p(2), top two classes',
          'BALD: I(y; theta | x) = H(E_theta[p]) - E_theta[H(p)] (bootstrap ensemble here, disclosed approximation)',
          'Batch diversity: score(x) + lambda * min distance to points already chosen in the batch',
          'Queried-set accuracy is biased: E[acc | queried] != E[acc | pool]',
        ]}
        />
        <Note tone="accent" label="Check" title="BALD is the principled epistemic acquisition, so it should beat margin sampling when the pool contains outliers. True?">
          <p>{showAnswer
            ? `False here, measurably: with ${outlierPct}% far outliers BALD spends ${pct(noisy.bald.outlierShareQueried)} of its queries on them and ends at ${pct(noisy.bald.final)} test accuracy, while margin ends at ${pct(noisy.margin.final)}. Epistemic uncertainty is largest where there is no data, and outliers are exactly that. BALD needs density weighting, outlier screening or a representative constraint before its principle helps.`
            : 'Use the outlier slider and the outlier-trap readout before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../gaussian-processes">Gaussian processes</a>,{' '}
          <a href="../uncertainty-estimation">uncertainty estimation</a> and{' '}
          <a href="../calibration">calibration</a>.
        </p>
      </Plate>
    </div>
  );
}
