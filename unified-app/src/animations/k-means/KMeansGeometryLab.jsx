import React, { useMemo, useState } from 'react';
import { Ruler, Shapes } from 'lucide-react';
import {
  evaluateFeatureScaling,
  evaluateNoStructureElbow,
  evaluateRestartSpread,
  evaluateSphericalAssumption,
} from './kMeansModel.js';

function Row({ label, detail, value, tone = 'text-slate-950' }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <span className="text-sm text-slate-700"><strong className="text-slate-950">{label}</strong> — {detail}</span>
      <span className={`font-mono text-sm font-black ${tone}`}>{value}</span>
    </div>
  );
}

export default function KMeansGeometryLab() {
  const [noiseScale, setNoiseScale] = useState(1);
  const geometry = useMemo(() => evaluateSphericalAssumption(), []);
  const scaling = useMemo(() => evaluateFeatureScaling(noiseScale), [noiseScale]);
  const elbow = useMemo(() => evaluateNoStructureElbow(), []);
  const restarts = useMemo(() => evaluateRestartSpread(), []);
  const [showAnswer, setShowAnswer] = useState(false);

  return (
    <section className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-violet-700">Geometry audit</p>
        <h3 className="mt-1 text-xl font-black text-slate-950">K-means assumes equal spheres; the truth often is not</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Seeded Gaussian mixtures with known labels, scored by adjusted Rand index (ARI: 1 = perfect recovery,
          0 = chance-level agreement). Every run below converged. Convergence only says the squared-distance
          objective stopped improving — the objective itself encodes round, similarly sized clusters.
        </p>
        <div className="mt-4 space-y-2">
          {geometry.map((entry) => (
            <Row
              key={entry.id}
              label={entry.label}
              detail={`${entry.detail}; found sizes ${entry.sizes.join(' / ')}`}
              value={`ARI ${entry.ari.toFixed(2)}`}
              tone={entry.ari > 0.9 ? 'text-emerald-700' : entry.ari > 0.3 ? 'text-amber-700' : 'text-rose-700'}
            />
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The unequal case steals diffuse-cluster points into the tight cluster's Voronoi cell, because the
          boundary sits halfway between centroids regardless of spread. The elongated strips are cut across
          their length: two balanced, converged clusters that agree with the truth at chance level.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Ruler size={16} /> Scaling is choosing the geometry
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Signal on x (centres at ±1), pure noise on y. The same 400 draws every time; only the unit of y changes.
            Multiplying a noise axis by {noiseScale.toFixed(1)} gives ARI {scaling.ari.toFixed(2)} with found
            sizes {scaling.sizes.join(' / ')}.
          </p>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">
            Noise-axis scale: {noiseScale.toFixed(1)}×
            <input
              min="0.2"
              max="4"
              step="0.1"
              type="range"
              value={noiseScale}
              aria-label={`Noise axis scale: ${noiseScale.toFixed(1)}`}
              onChange={(event) => setNoiseScale(Number(event.target.value))}
            />
          </label>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Past roughly 1.5× the split flips to cutting the noise axis and recovery collapses to chance.
            Standardising features is not neutral bookkeeping: it declares which directions may matter.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Shapes size={16} /> An elbow on pure noise
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            One spherical Gaussian, 400 points, no clusters at all. Inertia still falls at every k and
            silhouette still peaks somewhere — a bend in the curve is not evidence of structure.
          </p>
          <div className="mt-4 space-y-2">
            {elbow.map((entry) => (
              <Row
                key={entry.k}
                label={`k = ${entry.k}`}
                detail={`inertia ${entry.inertia.toFixed(0)}`}
                value={entry.silhouette === null ? '—' : `silhouette ${entry.silhouette.toFixed(2)}`}
              />
            ))}
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Restarts matter too: on four clean blobs, {restarts.withinOnePercent} of {restarts.restarts} random
            starts reach within 1% of the best inertia ({restarts.bestInertia.toFixed(0)}), but the worst stops
            at {restarts.worstInertia.toFixed(0)} with ARI {restarts.worstAri.toFixed(2)}. Keep the best of
            several runs — and still ask whether the geometry fits.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-5">
        <p className="text-sm font-black text-blue-950">Check: two long parallel strips, k = 2, converged, cluster sizes nearly equal. Did k-means recover the strips?</p>
        <button
          type="button"
          onClick={() => setShowAnswer((value) => !value)}
          className="mt-3 rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-bold text-blue-900"
        >
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
        {showAnswer && (
          <p className="mt-3 text-sm leading-6 text-blue-950">
            No. It cuts across both strips into left and right halves — balanced, converged, and at chance-level
            agreement with the truth (ARI ≈ 0 above). Equal sizes and convergence are properties of the objective,
            not evidence the clusters are real.
          </p>
        )}
      </div>
    </section>
  );
}
