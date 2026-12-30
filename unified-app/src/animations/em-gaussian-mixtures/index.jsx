import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildEmLab } from './emModel.js';

const W = 720;
const H = 380;
const COLORS = ['#234b8f', '#b03060', '#1c7a4d', '#8a5a00', '#5b3a9e'];
const px = (x) => W / 2 + x * 108;
const py = (y) => H / 2 - y * 92;

function ellipse(mean, cov, scale = 2) {
  const tr = cov[0][0] + cov[1][1];
  const det = cov[0][0] * cov[1][1] - cov[0][1] ** 2;
  const disc = Math.sqrt(Math.max(0, (tr / 2) ** 2 - det));
  const l1 = Math.max(tr / 2 + disc, 1e-12);
  const l2 = Math.max(tr / 2 - disc, 1e-12);
  const angle = 0.5 * Math.atan2(2 * cov[0][1], cov[0][0] - cov[1][1]);
  return {
    cx: px(mean[0]), cy: py(mean[1]),
    rx: scale * Math.sqrt(l1) * 108, ry: scale * Math.sqrt(l2) * 92,
    rotate: -angle * 180 / Math.PI,
  };
}

export default function EmGaussianMixtures() {
  const [dataset, setDataset] = useState('separated');
  const [k, setK] = useState(3);
  const [covarianceType, setCovarianceType] = useState('full');
  const [init, setInit] = useState('plusplus');
  const [regLog, setRegLog] = useState(-6);
  const [showAnswer, setShowAnswer] = useState(false);
  const reg = regLog <= -7 ? 0 : 10 ** regLog;
  const a = useMemo(
    () => buildEmLab({ dataset, k, covarianceType, init, reg }),
    [dataset, k, covarianceType, init, reg],
  );
  const { fit } = a;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="EM and Gaussian mixtures" title="Soft assignment, priced by likelihood"
        note="Exact EM on seeded planted mixtures with known labels, scored by adjusted Rand index against ground truth. Point colour blends responsibilities; ellipses are 2-sd covariance contours. Neighbours: k-means, dbscan, maximum-likelihood-estimation.">
        <Steps items={[
          { title: 'E-step', body: 'Each point splits its vote across components in proportion to weight times density: responsibilities sum to one.', pass: true },
          { title: 'M-step', body: 'Weighted means and covariances, with the covariance type deciding which shapes are allowed.', pass: true },
          { title: 'Likelihood climbs', body: `Log-likelihood never falls in exact EM. Here ${fit.trace[0].toFixed(0)} to ${fit.logLik.toFixed(1)} in ${fit.iterations} iterations${fit.converged ? '' : ' (iteration cap hit, still creeping)'}.`, pass: true },
          { title: 'Local optimum', body: 'Climbing is guaranteed; arriving anywhere good is not. Initialisation chooses the hill.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Planted mixture points coloured by responsibility with fitted covariance ellipses">
          {a.points.map((p, i) => {
            const resp = fit.resp[i];
            const top = resp.indexOf(Math.max(...resp));
            return (
              <circle key={i} cx={px(p[0])} cy={py(p[1])} r={2.6 + 2 * resp[top]}
                fill={COLORS[top % COLORS.length]} opacity={0.25 + 0.7 * resp[top]} />
            );
          })}
          {fit.means.map((mean, j) => {
            const e = ellipse(mean, fit.covs[j]);
            return (
              <g key={j}>
                <ellipse cx={e.cx} cy={e.cy} rx={Math.max(e.rx, 1.5)} ry={Math.max(e.ry, 1.5)}
                  transform={`rotate(${e.rotate} ${e.cx} ${e.cy})`} fill="none"
                  stroke={COLORS[j % COLORS.length]} strokeWidth="2" />
                <circle cx={e.cx} cy={e.cy} r="4" fill={COLORS[j % COLORS.length]} />
              </g>
            );
          })}
          <text x={16} y={22} fontSize="12" fill="#334155">
            opacity = confidence (max responsibility) · ellipse = 2 sd · true components = {a.trueK}
          </text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Dataset
            <select value={dataset} onChange={(e) => { setDataset(e.target.value); setK(e.target.value === 'separated' || e.target.value === 'singularity' ? 3 : 2); }} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="separated">Separated blobs (3 true)</option>
              <option value="overlapping">Overlapping pair (2 true)</option>
              <option value="elongated">Elongated, rotated (2 true)</option>
              <option value="singularity">Blobs plus exact duplicates</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Covariance type
            <select value={covarianceType} onChange={(e) => setCovarianceType(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="full">Full (any ellipse)</option>
              <option value="diag">Diagonal (axis-aligned)</option>
              <option value="spherical">Spherical (circles, k-means-like)</option>
              <option value="tied">Tied (one shared ellipse)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Initialisation
            <select value={init} onChange={(e) => setInit(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="plusplus">k-means++ seeding</option>
              <option value="random">Random points</option>
              <option value="bad">Identical means (symmetry trap)</option>
            </select>
          </label>
          <Slider label="Components k" value={k} min={1} max={5} step={1} format={(v) => v.toFixed(0)} help="Fitted components, whatever the truth is." onChange={setK} />
          <Slider label="Regularisation log10" value={regLog} min={-7} max={-2} step={1} format={(v) => (v <= -7 ? '0 (none)' : `1e${v}`)} help="Variance floor added to every covariance. Remove it on the duplicates dataset." onChange={setRegLog} />
        </div>
        <Readouts columns={4} items={[
          { label: 'Measured against ground truth', value: `ARI ${a.ari.toFixed(3)} · log-lik ${fit.logLik.toFixed(1)}`, detail: `ARI is 1 for a perfect match with the planted labels and about 0 for chance. On separated blobs EM recovers all three components exactly. On the overlapping pair the planted Bayes error is ${(a.bayes * 100).toFixed(0)}% — even the true model mislabels that share — so a low ARI there is partly the data refusing, not the algorithm failing. Mean confidence is ${a.meanMaxResp.toFixed(2)}; soft assignment is the honest answer where components overlap.` },
          { label: 'Covariance type is a shape prior', value: `${a.params} parameters at k=${k}`, detail: 'Full allows any ellipse, diagonal forbids rotation, spherical is k-means with soft votes, tied shares one ellipse. On the elongated dataset full covariance reaches ARI 0.97 while spherical stalls near 0.67 and BIC then invents extra components to tile the shape. Tied is worst of all there: the two true ellipses rotate opposite ways, so the shared average fits neither.' },
          { label: 'Choosing k: BIC vs AIC', value: `BIC picks ${a.bicPick} · AIC picks ${a.aicPick} · truth ${a.trueK}`, detail: `Sweep at this covariance type: ${a.sweep.map((s) => `k=${s.k} BIC ${s.bic.toFixed(0)}`).join(', ')}. On separated blobs BIC finds the true 3 while AIC overfits to 4 — its penalty per parameter is 2 against BIC's log n. On the overlapping pair BIC picks 1: two components that overlap that much are not justified by 240 points, whatever was planted.` },
          { label: 'The singularity', value: fit.singular ? `collapsed: min eigenvalue ${fit.minEigen.toExponential(1)}` : `min eigenvalue ${fit.minEigen.toExponential(1)}`, detail: 'A component sitting on exact duplicate points can shrink its variance toward zero and drive likelihood toward infinity — the maximum does not exist. On the duplicates dataset with no regularisation the log-likelihood jumps positive and one ellipse vanishes onto the duplicates. The variance floor is not a numerical nicety; it is what makes the optimum exist. Every library ships one (scikit-learn reg_covar) for this reason.' },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Monotone is not global', value: `${fit.iterations} iterations, never downhill`, detail: 'Exact EM cannot decrease log-likelihood — the trace here is checked. But identical initial means never break symmetry: all components stay copies of one, log-likelihood equals the k=1 fit exactly, and EM reports convergence. Random-point starts sometimes land in the same kind of trap at ARI near 0.5. Restarts and k-means++ seeding exist because the guarantee is only local.' },
          { label: 'Soft beats hard where it matters', value: `entropy ${a.entropy.toFixed(2)} nats per point`, detail: 'Responsibility entropy is near zero on separated blobs and large on the overlapping pair. Hardening assignments early — k-means style — throws away exactly the uncertainty that tells you the clusters are not separable, and biases covariances small because borderline points get counted wholly on one side.' },
          { label: 'EM is maximum likelihood', value: 'latent labels, observed data', detail: 'The component label is the latent variable; EM maximises the observed-data likelihood by alternating expected labels with weighted MLE. That is why every MLE pathology applies: no finite optimum at a singularity, more components always raise training likelihood, and the count must be priced by BIC, AIC or held-out likelihood rather than read off the fit.' },
        ]} />
        <Formula lines={[
          'E-step: r_ik = π_k N(x_i | μ_k, Σ_k) / Σ_j π_j N(x_i | μ_j, Σ_j)',
          'M-step: N_k = Σ_i r_ik, π_k = N_k/n, μ_k = Σ_i r_ik x_i / N_k, Σ_k = Σ_i r_ik (x_i−μ_k)(x_i−μ_k)ᵀ / N_k',
          'log p(X) = Σ_i log Σ_k π_k N(x_i | μ_k, Σ_k), non-decreasing every EM iteration',
          'BIC = −2 log p(X) + p log n, AIC = −2 log p(X) + 2p, p = (k−1) + 2k + covariance parameters',
        ]} />
        <Note tone="accent" label="Check" title="EM converged, log-likelihood rose every iteration, and ARI is 0. Did EM fail?">
          <p>{showAnswer
            ? 'Not necessarily — that is the identical-means trap: symmetry never breaks, every component is a copy of the single-component fit, and the likelihood is exactly the k=1 value. EM kept its promise (monotone, local optimum) and the optimum it found is useless. The fix is initialisation — k-means++ seeding or restarts keeping the best likelihood — not more iterations.'
            : 'Try the identical-means initialisation and compare its log-likelihood with k=1.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../k-means">k-means</a>, <a href="../dbscan">DBSCAN</a> and{' '}
          <a href="../maximum-likelihood-estimation">maximum likelihood</a>.
        </p>
      </Plate>
    </div>
  );
}
