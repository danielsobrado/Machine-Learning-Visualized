import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildDbscanLab } from './dbscanModel.js';

const pct = (v) => `${(v * 100).toFixed(1)}%`;

export default function Dbscan() {
  const [dataset, setDataset] = useState('moons');
  const [eps, setEps] = useState(0.14);
  const [minPts, setMinPts] = useState(6);
  const [noise, setNoise] = useState(4);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildDbscanLab({ dataset, eps, minPts, noiseShare: noise / 100 }),
    [dataset, eps, minPts, noise],
  );

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="DBSCAN" title="Clusters are dense regions, not centres"
        note="Real DBSCAN on seeded synthetic data with known ground truth, scored by adjusted Rand index. minPts counts the point itself (the scikit-learn convention). Neighbours: k-means, feature-scaling-preprocessing, knn-naive-bayes-svm.">
        <Steps items={[
          { title: 'Core point', body: `At least minPts points (itself included) within eps. Currently ${a.counts.core} of ${a.points.length}.`, pass: true },
          { title: 'Border point', body: `Not core, but inside a core point's eps neighbourhood. Currently ${a.counts.border}.`, pass: true },
          { title: 'Density-reachable', body: 'A chain of core points, each within eps of the next, carries one cluster label along the whole chain.', pass: true },
          { title: 'Noise', body: `Reached by no core point: label −1, not forced into a cluster. Currently ${a.counts.noise}.`, pass: true },
        ]} />
        <div className="grid gap-4 md:grid-cols-4">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Dataset
            <select value={dataset} onChange={(event) => setDataset(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="moons">Moons (non-convex)</option>
              <option value="blobs">Blobs (round)</option>
              <option value="varying">Varying density</option>
            </select>
          </label>
          <Slider label="eps (neighbourhood radius)" value={eps} min={0.05} max={0.4} step={0.01} format={(v) => v.toFixed(2)} help="The density scale. Too small fragments, too large merges." onChange={setEps} />
          <Slider label="minPts (core threshold)" value={minPts} min={2} max={20} step={1} format={(v) => v.toFixed(0)} help="Points within eps, itself included, to count as core." onChange={setMinPts} />
          <Slider label="Uniform noise (%)" value={noise} min={0} max={30} step={1} format={(v) => `${v.toFixed(0)}%`} help="Background points with no true cluster." onChange={setNoise} />
        </div>
        <Readouts columns={4} items={[
          { label: 'Measured against ground truth', value: `${a.clusters} clusters · ARI ${a.ari.toFixed(3)} · noise ${pct(a.noiseFraction)}`, detail: 'ARI is 1 for a perfect match with the planted labels (noise counted as its own class) and about 0 for chance. On moons at the defaults DBSCAN recovers both crescents almost exactly — the shape k-means, with its equal-spheres assumption, cuts through. Shrink eps and the crescents fragment; grow it and a bridge of core points chains them into one.' },
          { label: 'Chaining is the mechanism and the failure', value: 'one bridge merges two clusters', detail: 'Density-reachability is transitive through core points, so a thin chain of sufficiently dense points — a bridge of noise, a filament between blobs — merges clusters that look separate. There is no centre pulling back. The same transitivity is what lets a cluster bend around a moon.' },
          { label: 'Varying density has no single eps', value: 'dense survives, sparse fragments or merges', detail: 'Switch to the varying-density dataset: the eps that keeps the sparse cluster whole is large enough to chain it into the dense one, and the eps that separates them leaves the sparse cluster mostly noise. One global density threshold is the assumption. HDBSCAN relaxes it by building a hierarchy over density levels instead of committing to one.' },
          { label: 'Choosing eps: k-distance', value: `median ${a.kDistanceMedian.toFixed(3)} · 90th pct ${a.kDistance90.toFixed(3)}`, detail: `Plot each point's distance to its (minPts−1)-th neighbour, sorted. Cluster interiors sit low and flat; noise climbs steeply. The knee between them is the usual eps suggestion. Here the median is ${a.kDistanceMedian.toFixed(3)} and the 90th percentile ${a.kDistance90.toFixed(3)} — an eps far above the knee mostly buys merges.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Border points are order-dependent', value: 'first cluster to reach them wins', detail: 'A border point within eps of core points from two clusters belongs to whichever expansion reaches it first — implementation order, not geometry. Core points and noise are stable; border assignment is the one non-deterministic-looking part, and honest reports say so.' },
          { label: 'Scaling is a prior, again', value: 'eps has units', detail: 'eps is a distance, so feature units decide what dense means. Rescale one axis by 10 and neighbourhoods become ellipses in the original units; clusters merge or split without any data changing. Standardise deliberately, or use a metric that matches the domain — DBSCAN will not notice the mistake.' },
          { label: 'Cost and indexing', value: 'O(n²) naive, near O(n log n) indexed', detail: 'All-pairs neighbourhoods are quadratic. Spatial indexes (kd-tree, ball tree, grid hashing) make eps queries fast in low dimensions, but the index degrades as dimension grows and distances concentrate — the same curse kNN meets. Memory is linear in points plus neighbourhood lists.' },
        ]} />
        <Formula lines={[
          'core(p) iff |{ q : dist(p,q) ≤ eps }| ≥ minPts, counting p itself',
          'cluster = maximal set connected by chains of core points within eps, plus their border points; the rest is noise (−1)',
          'density-reachable is not symmetric (border points reach nothing); density-connected is the symmetric closure through a shared core point',
        ]} />
        <Note tone="accent" label="Check" title="On the varying-density dataset you raise eps until the sparse cluster stops fragmenting. What else happens, and why is there no eps that fixes both?">
          <p>{showAnswer
            ? 'The sparse cluster chains into the dense one and ARI collapses: the eps that makes sparse regions core also makes the gap between clusters density-reachable. DBSCAN has one global density threshold, so clusters of genuinely different densities cannot both be right at any single eps. That is the gap HDBSCAN was built to close.'
            : 'Watch clusters, ARI and noise together as eps grows on that dataset.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../k-means">k-means</a>, <a href="../feature-scaling-preprocessing">feature scaling</a> and{' '}
          <a href="../knn-naive-bayes-svm">kNN, Naive Bayes, SVM</a>.
        </p>
      </Plate>
    </div>
  );
}
