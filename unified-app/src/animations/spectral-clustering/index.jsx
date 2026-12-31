import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  DATASETS, buildSpectralLab, knnSweep, normalizedComparison, sigmaSweep,
} from './spectralModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const COLOURS = ['#0f766e', '#e11d63', '#b8860b', '#5b5bd6'];
const sweepCache = new Map();
function sweepsFor(dataset) {
  if (!sweepCache.has(dataset)) {
    sweepCache.set(dataset, {
      sigma: sigmaSweep(dataset),
      knn: knnSweep(dataset),
      normTiny: normalizedComparison(dataset, 0.03),
    });
  }
  return sweepCache.get(dataset);
}

export default function SpectralClustering() {
  const [dataset, setDataset] = useState('moons');
  const [sigma, setSigma] = useState(0.15);
  const [k, setK] = useState(2);
  const [knn, setKnn] = useState(0);
  const [normalized, setNormalized] = useState(true);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(
    () => buildSpectralLab({ dataset, sigma, k, knn, normalized }),
    [dataset, sigma, k, knn, normalized],
  );
  const sweeps = useMemo(() => sweepsFor(dataset), [dataset]);

  const W = 720;
  const H = 360;
  const panel = (pts, labels, x0, title) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
    const px = (x) => x0 + 20 + ((x - minX) / Math.max(1e-9, maxX - minX)) * (W / 2 - 40);
    const py = (y) => 40 + (1 - (y - minY) / Math.max(1e-9, maxY - minY)) * (H - 70);
    return (
      <g key={title}>
        <text x={x0 + 20} y={24} fontSize="13" fontWeight="600" fill="#1e3a5f">{title}</text>
        {pts.map((p, i) => (
          <circle
            key={i}
            cx={px(p[0])}
            cy={py(p[1])}
            r="3.4"
            fill={COLOURS[((labels[i] % 4) + 4) % 4]}
            opacity="0.85"
          />
        ))}
      </g>
    );
  };
  const embedding2d = lab.main.embedding.map((row) => [row[0], row[1] ?? 0]);
  const eigText = lab.main.values.slice(0, 7).map((v) => fmt(Math.max(0, v), 4)).join(', ');
  const sigmaText = sweeps.sigma
    .map((r) => `σ ${r.sigma}: ARI ${fmt(r.ari, 2)}, ${r.components} comp`)
    .join(' · ');
  const knnText = sweeps.knn
    .map((r) => `kNN ${r.knn}: ARI ${fmt(r.ari, 2)}, ${r.components} comp`)
    .join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Spectral clustering"
        title="Cut the graph, not the space"
        note="Planted 2-D toys with known labels (80 points per moon/ring, 55 per blob, seed 7), everything computed exactly: RBF or kNN affinity graph, graph Laplacian, smallest eigenvectors by a Jacobi eigensolver, k-means in the embedding. k-means and DBSCAN baselines run on the same points; all three are scored by adjusted Rand index against the planted truth (1 is perfect, 0 is chance; DBSCAN noise counts as one extra label). This is a toy: real data adds feature scaling, high dimensions where distances concentrate, and a k nobody planted. Neighbours: k-means, dbscan, tsne-umap."
      >
        <Steps items={[
          { title: 'Build a graph, not a centroid', body: 'Points that are close get a heavy edge, far points a light one. Clusters become communities in a graph, so shape stops mattering and connectivity starts.', pass: true },
          { title: 'The Laplacian eigen-decomposition is the embedding', body: 'The smallest eigenvectors of the graph Laplacian are the smoothest functions on the graph: near-constant inside a community, jumping across a weak cut. In that space, moons and rings become blobs.', pass: true },
          { title: 'Then k-means, where it works', body: 'Spectral clustering is not an alternative to k-means; it is a change of coordinates that makes k-means right. The last step is still Lloyd, with its restarts and its k.', pass: true },
          { title: 'Sigma and the graph are the real hyperparameters', body: 'Too small a bandwidth fragments the graph into components; too large merges everything into one community. The eigengap can suggest k, but only while the graph itself is sane.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Points coloured by spectral cluster label, beside their spectral embedding">
          {panel(lab.points, lab.main.labels, 0, `Data space, coloured by spectral label (ARI ${fmt(lab.main.ari, 2)})`)}
          {panel(embedding2d, lab.main.labels, W / 2, 'Spectral embedding (first two eigenvectors)')}
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            Dataset (planted truth known)
            <select
              value={dataset}
              onChange={(e) => { setDataset(e.target.value); setK(DATASETS[e.target.value].trueK); }}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              {Object.entries(DATASETS).map(([id, d]) => (
                <option key={id} value={id}>{`${d.label} (true k = ${d.trueK})`}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Laplacian
            <select
              value={normalized ? 'normalized' : 'unnormalized'}
              onChange={(e) => setNormalized(e.target.value === 'normalized')}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="normalized">Normalized (Ng–Jordan–Weiss, row-normalised)</option>
              <option value="unnormalized">Unnormalized (D − W)</option>
            </select>
          </label>
          <Slider label="RBF bandwidth sigma" value={sigma} min={0.03} max={2} step={0.01} format={(v) => v.toFixed(2)}
            help="Small fragments the graph, large merges it. Shipped 0.15 sits in the working band for all three toys." onChange={setSigma} />
          <Slider label="Clusters k (embedding dimension)" value={k} min={2} max={4} step={1} format={(v) => v.toFixed(0)}
            help="Compare with the eigengap suggestion in the readouts before trusting either." onChange={setK} />
          <Slider label="kNN graph (0 = full RBF graph)" value={knn} min={0} max={15} step={1} format={(v) => (v === 0 ? 'full' : v.toFixed(0))}
            help="Union-symmetrised nearest-neighbour edges, still RBF-weighted at sigma 0.35 in the sweep below." onChange={setKnn} />
        </div>

        <Readouts columns={3} items={[
          {
            label: `Head to head on ${DATASETS[dataset].label.toLowerCase()}, same points, ARI vs planted truth`,
            value: `spectral ${fmt(lab.main.ari)} · k-means ${fmt(lab.kmeans.ari)} · DBSCAN (eps ${lab.dbscan.eps}) ${fmt(lab.dbscan.ari)} (${lab.dbscan.clusters} clusters, ${lab.dbscan.noise} noise)`,
            detail: 'At shipped sigma 0.15 spectral scores ARI 1.00 on moons and rings where k-means gets 0.37 and 0.01: centroids cannot represent a crescent or a ring at any k. DBSCAN also solves the moons (1.00 at eps 0.3) but only reaches 0.72 on rings, fragmenting the sparse outer ring into extra clusters, while on plain blobs all three sit near 0.98 and spectral buys nothing. The embedding is the whole trick; the final k-means is ordinary.',
          },
          {
            label: 'Spectrum and the eigengap suggestion',
            value: `eigenvalues ${eigText} · relative eigengap suggests k = ${lab.main.eigengap.suggestedK} (ratio ${fmt(lab.main.eigengap.suggestedRatio, 1)}x) · components ${lab.main.components}`,
            detail: 'Absolute gaps grow along the spectrum here, so this page uses the relative eigengap, the ratio of successive eigenvalues from k = 2 up: 31x on moons, 3.4x on rings, about 620x on blobs, each picking the planted k at shipped settings. It is a heuristic, not a detector: fragment the rings at sigma 0.04 and it suggests k = 6, merge them at sigma 1 and it suggests 3, and on moons at sigma 2 it still says k = 2 while the clusters themselves have collapsed to k-means quality (ARI 0.37). Right k, wrong clusters is a real outcome.',
          },
          {
            label: 'Disconnected components are zero eigenvalues',
            value: `components at current settings: ${lab.main.components} · zero eigenvalues (within 1e-8): ${lab.main.zeroMultiplicity}`,
            detail: 'The multiplicity of eigenvalue 0 of a graph Laplacian equals the number of connected components, exactly. The test suite pins it on a hand-built two-component graph (normalized spectrum 0, 0, 2, 2) and a three-component one with isolated vertices. In the toys, tiny sigma makes near-zero eigenvalues pile up as the graph fragments: rings at sigma 0.04 split into 12 components at the 1e-6 edge threshold and ARI falls to 0.37. A pile of near-zero eigenvalues is the graph telling you it fell apart, not that it found many clusters.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Sigma sweep on ${DATASETS[dataset].label.toLowerCase()} (normalized, planted k)`,
            value: sigmaText,
            detail: 'The working band is narrow and dataset-dependent. Rings are perfect from sigma 0.08 to 0.2, then collapse to ARI 0.03 at 0.3 as cross-ring edges let angular modes beat the ring-separation mode, and near 0 from 0.5 up. Moons degrade gracefully: 1.00 to 0.2, 0.79 at 0.3, 0.37 at sigma 2, exactly k-means level, because a huge bandwidth makes the graph almost complete and the embedding almost the raw coordinates. Blobs barely care, 0.98 across the whole sweep. Sigma is a prior on what counts as connected; there is no default that survives a change of scale, which is why feature scaling comes first.',
          },
          {
            label: 'kNN graph instead of full RBF (sigma 0.35 weights)',
            value: knnText,
            detail: 'Sparsifying trades one sensitivity for another. kNN 2 shatters moons and rings into 17 components each (ARI near 0); kNN 5 to 8 recovers both (moons 0.97, rings 1.00); kNN 15 bridges the rings and ARI falls to 0.23, while moons stay at 0.97. The kNN graph adapts to varying density, which a single sigma cannot, but the neighbour count is now the bandwidth, with the same fragment-versus-merge failure at its extremes. It is also what makes spectral clustering feasible at scale: the full graph is n squared edges.',
          },
          {
            label: 'Normalized (NJW) vs unnormalized Laplacian',
            value: `at sigma 0.03 on ${DATASETS[dataset].label.toLowerCase()}: normalized ARI ${fmt(sweeps.normTiny.normalizedAri)} · unnormalized ${fmt(sweeps.normTiny.unnormalizedAri)}`,
            detail: 'At shipped sigma the two agree (both 1.00 on moons and rings). They part company when degrees vary wildly: at sigma 0.03 the normalized version with row-normalisation still scores 1.00 on moons and rings while the unnormalized embedding collapses to ARI 0.00 and 0.01, because high-degree points dominate the unnormalized eigenvectors and low-degree fragments get squeezed to the origin. Normalisation is a statement that relative connectivity matters, not raw edge mass; NJW row-normalisation then puts every point on the unit sphere so k-means compares direction, not magnitude.',
          },
        ]}
        />
        <Formula lines={[
          'Affinity: W_ij = exp(-||x_i - x_j||^2 / (2 sigma^2)), W_ii = 0; or keep only union kNN edges',
          'Unnormalized Laplacian: L = D - W, D_ii = sum_j W_ij; rows sum to zero, so L * 1 = 0',
          'Normalized Laplacian: L_sym = I - D^-1/2 W D^-1/2, spectrum in [0, 2]; NJW row-normalises the eigenvector matrix',
          'Embedding: rows of the k smallest eigenvectors; multiplicity of eigenvalue 0 = number of connected components',
          'Relative eigengap: suggested k maximises lambda_{k+1} / lambda_k over k >= 2 (absolute gaps grow along this spectrum)',
          'ARI: pair-counting agreement with planted labels, corrected for chance; 1 perfect, 0 chance, negative worse',
        ]}
        />
        <Note tone="accent" label="Check" title="Your spectral clustering returns ARI-perfect moons at sigma 0.15, but a colleague doubles every feature and keeps sigma. What breaks, and what does the spectrum say?">
          <p>{showAnswer
            ? 'Doubling every feature doubles every distance, which is the same as halving sigma relative to the data: the graph moves toward the fragmentation end. Halve it again in effect and you reach the sigma 0.04 regime here, where rings split into 12 components and ARI drops to 0.37, while the spectrum piles up near-zero eigenvalues, one per component in the limit. That pile-up is the diagnostic: many near-zero eigenvalues mean the graph fell apart, not that there are many clusters, and the relative eigengap suggestion becomes meaningless (k = 6 on fragmented rings). The fix is to rescale sigma with the data, or use a kNN graph whose neighbour count is scale-free, accepting its own fragment-versus-merge dial instead.'
            : 'Think about what doubling distances does to the RBF weights at fixed sigma, then check the sigma sweep and the component count at the small end.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../k-means">k-means</a>,{' '}
          <a href="../dbscan">DBSCAN</a> and{' '}
          <a href="../tsne-umap">t-SNE / UMAP</a>.
        </p>
      </Plate>
    </div>
  );
}
