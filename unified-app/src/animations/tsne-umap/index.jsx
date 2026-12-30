import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  buildTsneLab, continuity, labelPurity, silhouette, trustworthiness,
  tsneObjectiveGradient, umapObjectiveGradient,
} from './tsneModel.js';

const W = 720;
const H = 380;
const COLOURS = ['#234b8f', '#b03060', '#1a7f64', '#b7791f'];

export default function TsneUmap() {
  const [dataset, setDataset] = useState('clusters');
  const [method, setMethod] = useState('tsne');
  const [perplexity, setPerplexity] = useState(15);
  const [init, setInit] = useState('pca');
  const [seed, setSeed] = useState(7);
  const [iteration, setIteration] = useState(500);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildTsneLab({ dataset, method, perplexity, seed, init }),
    [dataset, method, perplexity, seed, init],
  );
  const snapshot = a.main.snapshots.reduce(
    (best, s) => (Math.abs(s.iteration - iteration) < Math.abs(best.iteration - iteration) ? s : best),
    a.main.snapshots[0],
  );
  const Y = snapshot.Y;
  const metrics = useMemo(() => ({
    trustworthiness: trustworthiness(a.data.points, Y, 5),
    continuity: continuity(a.data.points, Y, 5),
    purity: labelPurity(a.data.labels, Y, 5),
    silhouette: silhouette(a.data.labels, Y),
    loss: method === 'tsne'
      ? tsneObjectiveGradient(Y, a.main.P).loss
      : umapObjectiveGradient(Y, a.main.W).loss,
  }), [a, Y, method]);
  const xs = Y.map((p) => p[0]);
  const ys = Y.map((p) => p[1]);
  const spanX = Math.max(...xs) - Math.min(...xs) || 1;
  const spanY = Math.max(...ys) - Math.min(...ys) || 1;
  const scale = Math.min((W - 60) / spanX, (H - 60) / spanY);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const f = a.findings;
  const sweepText = f.sweep
    .map((s) => `perp ${s.perplexity}: silhouette ${s.silhouette.toFixed(2)}, trustworthiness ${s.trustworthiness.toFixed(3)}`)
    .join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="t-SNE / UMAP" title="Neighbours are preserved; distances are not"
        note="Exact seeded t-SNE (perplexity-calibrated affinities, Student-t Q, early exaggeration ×4 for 100 iterations, momentum) and a disclosed UMAP-style variant (real fuzzy kNN graph, but exact all-pairs cross-entropy gradient with Adam instead of SGD with negative sampling; the perplexity control reads as n_neighbors there). Data are planted in 10-D: four clusters of unequal size and density with unequal centroid gaps, two moons lifted into 10-D, or one pure Gaussian. Colour is the planted label, never given to either method. Neighbours: pca, k-means, em-gaussian-mixtures, embeddings.">
        <Steps items={[
          { title: 'Affinities, not distances', body: 'Each point gets a Gaussian over the others; its bandwidth is solved so the distribution entropy equals log perplexity. Perplexity is an effective neighbour count, set per point.', pass: true },
          { title: 'Match neighbour probabilities', body: 't-SNE minimises KL(P‖Q) where Q uses a heavy-tailed Student-t kernel; UMAP-style matches a fuzzy neighbour graph by cross-entropy. Both price local neighbours, not global geometry.', pass: true },
          { title: 'The heavy tail is load-bearing', body: 'A Gaussian Q crowds points in the centre (the crowding problem); the t tail lets moderately distant points sit far apart at little cost.', pass: true },
          { title: 'Read gaps and areas with suspicion', body: 'Inter-cluster gaps, cluster areas and densities in the picture are artefacts of the objective. Validate with trustworthiness, continuity and a second seed, not with your eyes.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Embedding points coloured by planted label at the selected iteration">
          {Y.map((p, i) => (
            <circle key={i} cx={W / 2 + (p[0] - cx) * scale} cy={H / 2 - (p[1] - cy) * scale}
              r="3.4" fill={COLOURS[a.data.labels[i] % COLOURS.length]} opacity="0.75" />
          ))}
          <text x={16} y={20} fontSize="12" fill="#334155">
            {`${method === 'tsne' ? 't-SNE' : 'UMAP-style'} · ${dataset} · perplexity ${perplexity} · ${init} init · iteration ${snapshot.iteration} of 500 · colour = planted label`}
          </text>
          <text x={16} y={H - 8} fontSize="12" fill="#334155">axes have no units; rotation, reflection and scale of the whole picture are meaningless</text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Dataset (planted, 10-D)
            <select value={dataset} onChange={(event) => setDataset(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="clusters">Four unequal clusters</option>
              <option value="moons">Two moons lifted to 10-D</option>
              <option value="noise">Pure noise (one Gaussian)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Method
            <select value={method} onChange={(event) => setMethod(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="tsne">t-SNE (exact)</option>
              <option value="umap">UMAP-style (exact repulsion)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Initialisation
            <select value={init} onChange={(event) => setInit(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="pca">PCA init</option>
              <option value="random">Random init (seed matters)</option>
            </select>
          </label>
          <Slider label={method === 'tsne' ? 'Perplexity' : 'Perplexity control = n_neighbors'} value={perplexity} min={2} max={60} step={1} format={(v) => v.toFixed(0)}
            help="Effective neighbour count. Too low fragments, too high merges and collapses scale." onChange={setPerplexity} />
          <Slider label="Seed (random init only)" value={seed} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="PCA init is deterministic; random inits land in different arrangements." onChange={setSeed} />
          <Slider label="Iteration snapshot" value={iteration} min={0} max={500} step={25} format={(v) => v.toFixed(0)}
            help="Scrub the optimisation: exaggeration shapes clusters early, then they settle." onChange={setIteration} />
        </div>
        <Readouts columns={4} items={[
          { label: 'This embedding vs planted truth', value: `trustworthiness ${metrics.trustworthiness.toFixed(3)} · continuity ${metrics.continuity.toFixed(3)}`, detail: `k = 5 both ways. Label purity of the 5 nearest embedding neighbours is ${metrics.purity.toFixed(3)} and planted-label silhouette ${metrics.silhouette.toFixed(2)} (noise has one label, so silhouette is 0 there by construction).` },
          { label: method === 'tsne' ? 'KL(P‖Q) at this snapshot' : 'Cross-entropy at this snapshot', value: metrics.loss.toFixed(3), detail: method === 'tsne' ? 'KL is only comparable at fixed perplexity: P itself changes with perplexity, so a lower KL at perplexity 60 is not a better picture.' : 'Exact all-pairs cross-entropy over the fuzzy graph; real UMAP estimates the repulsive part by negative sampling, so its loss values differ.' },
          { label: 'Perplexity sweep (clusters, t-SNE)', value: sweepText, detail: 'Perplexity 2 fragments each cluster into sub-clumps (silhouette collapses); perplexity 60 keeps well-separated clusters apart but trustworthiness falls and the moons silhouette drops from 0.68 to 0.44 as the two moons merge into blobs. The middle is a choice, not a default to trust.' },
          { label: 'UMAP-style at the same control', value: `trustworthiness ${f.umap.trustworthiness.toFixed(3)} · silhouette ${f.umap.silhouette.toFixed(2)}`, detail: `On the clusters at n_neighbors 15 it preserves neighbours about as well as t-SNE (${f.sweep[1].trustworthiness.toFixed(3)}) with looser, less separated blobs. Same warning applies: gaps and areas are not data.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Inter-cluster gaps are distorted', value: `gap correlation ${f.gaps.correlation.toFixed(2)} · compression ×${f.gapCompression.toFixed(1)}`, detail: `True centroid gaps run ${Math.min(...f.gaps.trueGaps).toFixed(0)} to ${Math.max(...f.gaps.trueGaps).toFixed(0)}; in the embedding the farthest pair sits only about ${(f.gaps.embGaps[4] / f.gaps.embGaps[0]).toFixed(1)}× the closest pair instead of ${(Math.max(...f.gaps.trueGaps) / Math.min(...f.gaps.trueGaps)).toFixed(1)}×. Never rank cluster distances from the picture.` },
          { label: 'Cluster area hides density', value: `true sd ratio ${f.trueSdRatio.toFixed(1)}× · embedding radius ratio ${f.embRadiusRatio.toFixed(2)}×`, detail: 'The diffuse cluster (sd 1.0, 40 points) and the dense one (sd 0.35, 50 points) occupy nearly the same area in the embedding. Per-point bandwidths adapt to density, so area and density in the plot say almost nothing about the data.' },
          { label: 'Pure noise still clumps', value: `noise trustworthiness ${f.noise.trustworthiness.toFixed(2)} · k-means silhouette ${f.noise.clumpSilhouette.toFixed(2)}`, detail: 'One Gaussian in 10-D embeds into apparent clumps with gaps, and a k-means run on the picture reports silhouette well above zero. Clumpiness in the plot is not evidence of clusters; compare against a noise embedding of the same size and settings.' },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Seed and init variance', value: `Procrustes displacement ${f.seedDisplacement.toFixed(2)}`, detail: 'Two random inits, aligned optimally (centre, scale, rotation, reflection), still disagree by about a full RMS radius: cluster arrangement is largely arbitrary. PCA init is deterministic and reproducible, which is why implementations default to it.' },
          { label: 'Crowding: why Student-t', value: `Gaussian Q trustworthiness ${f.crowding.gaussianTrustworthiness.toFixed(2)} vs t ${f.crowding.tTrustworthiness.toFixed(2)}`, detail: 'Swapping Q back to a Gaussian (original SNE) collapses neighbour preservation on the same data and P. The heavy tail is what lets the 2-D picture hold moderately distant neighbours apart.' },
          { label: 'Manifold check (moons)', value: `trustworthiness ${f.moons.trustworthiness.toFixed(3)} · purity ${f.moons.purity.toFixed(2)}`, detail: 'At perplexity 15 the lifted moons unroll cleanly; at perplexity 60 they merge toward blobs. Local methods follow the manifold only while the neighbour count stays local.' },
        ]} />
        <Formula lines={[
          'p(j|i) ∝ exp(−‖x_i − x_j‖² / 2σ_i²), with σ_i solved so H(p(·|i)) = log(perplexity)',
          'P = (P_cond + P_condᵀ) / 2n,  q_ij ∝ (1 + ‖y_i − y_j‖²)⁻¹,  minimise KL(P‖Q)',
          '∂KL/∂y_i = 4 Σ_j (p_ij − q_ij)(1 + ‖y_i − y_j‖²)⁻¹ (y_i − y_j)',
          'UMAP-style: fuzzy kNN graph w_ij, q_ij = 1/(1 + a‖y_i − y_j‖^{2b}), cross-entropy',
        ]} />
        <Note tone="accent" label="Check" title="Two clusters sit twice as far apart as another pair in your t-SNE plot, and one cluster covers twice the area. What can you conclude?">
          <p>{showAnswer
            ? 'Almost nothing about true distances or densities. Here the true gap ratio of 2.7× compressed to about 1.5× in the embedding (gap correlation 0.56), and a cluster with 2.9× the true sd occupied slightly less area than the dense one. Neighbourhoods are the product; gaps and areas are packaging. Check trustworthiness, rerun with another seed and perplexity, and measure distances in the original space.'
            : 'Compare the gap-correlation and area readouts above, and the noise embedding, before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../pca">PCA</a>, <a href="../k-means">k-means</a>,{' '}
          <a href="../em-gaussian-mixtures">EM + Gaussian mixtures</a> and{' '}
          <a href="../embeddings">embeddings</a>.
        </p>
      </Plate>
    </div>
  );
}
