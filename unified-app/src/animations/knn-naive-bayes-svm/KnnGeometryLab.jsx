import React, { useMemo, useState } from 'react';
import { Expand } from 'lucide-react';
import {
  KNN_BAYES_ERROR,
  distanceContrast,
  hubness,
  kSweep,
  noiseDimensionSweep,
} from './knnNaiveBayesSvmModel.js';

const DIMENSIONS = [2, 8, 32, 128, 512];

export default function KnnGeometryLab() {
  const [dimIndex, setDimIndex] = useState(3);
  const dimension = DIMENSIONS[dimIndex];
  const contrast = useMemo(() => distanceContrast(dimension), [dimension]);
  const hubs = useMemo(() => hubness(Math.min(dimension, 200)), [dimension]);
  const noise = useMemo(() => noiseDimensionSweep(), []);
  const ks = useMemo(() => kSweep(), []);
  const bestK = ks.reduce((best, row) => (row.error < best.error ? row : best), ks[0]);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <Expand className="mt-1 text-cyan-700" size={20} />
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Where nearest stops meaning near</p>
          <h3 className="mt-1 text-xl font-black text-slate-950">In high dimensions every point is about equally far.</h3>
          <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
            Seeded standard-Gaussian points, known truth. Scaling cannot fix this plate: every dimension here already has unit variance. The problem is dimension itself — distances concentrate on a thin shell, irrelevant dimensions outvote signal, and a few hub points become everyone&apos;s neighbour.
          </p>
        </div>
      </div>

      <label className="mt-5 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Dimensions: {dimension}
        <input min="0" max={DIMENSIONS.length - 1} step="1" type="range" value={dimIndex} onChange={(event) => setDimIndex(Number(event.target.value))} />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Nearest / farthest of 200</p>
          <strong className="mt-1 block text-2xl text-slate-950">{contrast.nearest.toFixed(2)} / {contrast.farthest.toFixed(2)}</strong>
          <span className="text-sm text-slate-600">farthest is only {contrast.ratio.toFixed(2)}× the nearest</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Relative spread</p>
          <strong className="mt-1 block text-2xl text-slate-950">{contrast.relativeSpread.toFixed(2)}</strong>
          <span className="text-sm text-slate-600">(farthest − nearest) / nearest; at d=2 it is 33.8</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Biggest hub</p>
          <strong className="mt-1 block text-2xl text-slate-950">{hubs.maxOccurrences} of 249</strong>
          <span className="text-sm text-slate-600">times in someone&apos;s 10 nearest (mean is 10)</span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Never chosen</p>
          <strong className="mt-1 block text-2xl text-slate-950">{hubs.neverChosen} of 250</strong>
          <span className="text-sm text-slate-600">points in nobody&apos;s 10 nearest; skewness {hubs.skewness.toFixed(2)}</span>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <p className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black text-slate-700">5-NN error as pure-noise dimensions are added (2 signal dims, Bayes error {(KNN_BAYES_ERROR * 100).toFixed(1)}%)</p>
          {noise.map((row) => (
            <div key={row.noiseDims} className="flex items-center justify-between px-4 py-2 text-sm">
              <span className="font-bold text-slate-700">+{row.noiseDims} noise dims</span>
              <span className="font-mono text-slate-600">{(row.error * 100).toFixed(1)}% error</span>
            </div>
          ))}
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <p className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black text-slate-700">Error vs k on the same seeded data (300 train)</p>
          {ks.map((row) => (
            <div key={row.k} className={`flex items-center justify-between px-4 py-2 text-sm ${row.k === bestK.k ? 'bg-emerald-50' : ''}`}>
              <span className="font-bold text-slate-700">k = {row.k}</span>
              <span className="font-mono text-slate-600">{(row.error * 100).toFixed(1)}% error</span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
        <strong>Check:</strong> your features are perfectly standardised and 5-NN still degrades as you add features. Is scaling broken? No — the added dimensions carry no signal, so distance is mostly noise geometry. Feature selection or a learned metric, not more scaling, is the fix. And k is a bias–variance dial: k=1 here errs {(ks[0].error * 100).toFixed(1)}% against a {(KNN_BAYES_ERROR * 100).toFixed(1)}% floor, the best k={bestK.k} reaches {(bestK.error * 100).toFixed(1)}%, and very large k drifts back up as the vote stops being local.
      </p>
    </section>
  );
}
