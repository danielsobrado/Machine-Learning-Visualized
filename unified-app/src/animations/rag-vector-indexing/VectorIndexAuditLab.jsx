import React, { useMemo, useState } from 'react';
import {
  exactScanCost,
  filterStarvation,
  filteredGraphIsolation,
  freshnessCap,
  ivfImbalance,
  memoryFootprint,
  scalarQuantizationError,
  toyMeasured,
} from './vectorIndexAuditModel.js';

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-indigo-700">{title}</strong>
      {children}
    </div>
  );
}

export default function VectorIndexAuditLab() {
  const [selectivityPercent, setSelectivityPercent] = useState(1);
  const data = useMemo(() => {
    const selectivity = selectivityPercent / 100;
    return {
      selectivity,
      large: exactScanCost({ count: 1_000_000, dimension: 768 }),
      small: exactScanCost({ count: 20_000, dimension: 768 }),
      memory: memoryFootprint({ count: 1_000_000, dimension: 768 }),
      lowDim: memoryFootprint({ count: 1, dimension: 128 }),
      quant: scalarQuantizationError({ dimension: 768 }),
      imbalance: ivfImbalance([0.5, 0.1, 0.1, 0.1, 0.1, 0.1]),
      starvation: filterStarvation({ selectivity, fetched: 100, wanted: 10 }),
      isolation: filteredGraphIsolation({ degree: 32, selectivity }),
      freshness: freshnessCap({ unindexedRelevantFraction: 0.2, tombstoneFraction: 0.3, fetched: 100 }),
      toy: toyMeasured(),
    };
  }, [selectivityPercent]);

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-indigo-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Recall is bought with work, memory and freshness</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The workbench above measures recall against exact semantic neighbours, but three
        conventions were silent: search checks excluded index-build checks, the graph
        scored frontier neighbours it then refused to return, and the learning card
        priced cosine while the model computes Euclidean distance (equivalent only for
        normalised vectors). Those are fixed or disclosed; every number below is a
        closed form under its stated convention, or measured on the toy corpus.
      </p>

      <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Filter selectivity: {selectivityPercent}% of documents eligible → fetching 100
        post-filter candidates expects {data.starvation.expectedEligible.toFixed(1)} eligible,
        {(data.starvation.probabilityNoneEligible * 100).toFixed(1)}% chance of none
        <input
          min="0.5" max="50" step="0.5" type="range" value={selectivityPercent}
          onChange={(event) => setSelectivityPercent(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Exact scan is a bandwidth bill">
          1M × 768 fp32 vectors are {(data.large.bytes / 1e9).toFixed(2)} GB; reading them
          once at an assumed 20 GB/s takes at least {(data.large.readSeconds * 1000).toFixed(0)} ms
          per query before any compute. At 20,000 vectors the same bill is{' '}
          {(data.small.bytes / 1e6).toFixed(1)} MB and {(data.small.readSeconds * 1000).toFixed(1)} ms —
          exact search is the right index there, with recall 1 by construction. On the
          toy corpus above, graph search at defaults checks {data.toy.graphDefault.distanceChecks} of{' '}
          {data.toy.exact.distanceChecks} vectors: the shortcut saves almost nothing at
          this size, and its exact graph build cost {data.toy.graphDefault.buildDistanceChecks.toLocaleString()}{' '}
          checks, now disclosed separately.
        </Card>
        <Card title="Memory: links are cheap, codes are not free">
          Raw vectors for 1M × 768 are {(data.memory.rawBytes / 1e9).toFixed(2)} GB. HNSW
          base-layer links (degree 32, 4-byte ids) add{' '}
          {(data.memory.linkOverheadFraction * 100).toFixed(1)}% at d=768 but{' '}
          {(data.lowDim.linkOverheadFraction * 100).toFixed(0)}% at d=128 — graph overhead
          is a low-dimension problem. Product quantization with 64 subquantizers stores
          64 bytes per vector ({data.memory.pqCompressionRatio}× smaller, plus a{' '}
          {(data.memory.codebookBytes / 1e6).toFixed(2)} MB codebook), paid for in
          approximate distances that usually need exact reranking of the shortlist.
        </Card>
        <Card title="Quantization error grows with dimension">
          Int8 scalar quantization over range width 2 has step {data.quant.step.toFixed(4)};
          per-dimension MSE is step²/12, so at d=768 the RMS distance error is{' '}
          {data.quant.rmsDistanceError.toFixed(3)} — enough to reorder close neighbours.
          Reranking 100 shortlisted candidates against exact fp32 vectors reads only
          0.31 MB, which is why quantize-then-rerank beats trusting the codes. Error
          scales as √d: the same scheme at d=3072 doubles the RMS error.
        </Card>
        <Card title="IVF buckets are not equal">
          With cluster shares 50/10/10/10/10/10%, probing one bucket scans up to{' '}
          {(data.imbalance.largestShare * 100).toFixed(0)}% of the corpus, not the{' '}
          {(data.imbalance.equalShare * 100).toFixed(1)}% equal-share promise; expected
          scanned share is {(data.imbalance.expectedScannedFraction * 100).toFixed(0)}%.
          Probing every bucket is worse than exact: on the toy corpus it checks{' '}
          {data.toy.ivfFull.distanceChecks} distances (every vector plus every centroid)
          against exact&rsquo;s {data.toy.exact.distanceChecks}, for the same recall.
          Boundary neighbours in unprobed buckets cap recall no matter the reranker.
        </Card>
        <Card title="Filters starve post-filter search">
          At {(data.selectivity * 100).toFixed(1)}% selectivity, fetching 100 candidates
          expects {data.starvation.expectedEligible.toFixed(1)} eligible and returns none{' '}
          {(data.starvation.probabilityNoneEligible * 100).toFixed(1)}% of the time;
          expecting 10 eligible means fetching {Math.round(data.starvation.fetchForExpectedWanted).toLocaleString()},
          and even then the wanted count is missed about half the time. In a filtered
          graph the eligible subgraph has {(data.isolation.expectedEligibleNeighbours).toFixed(2)}{' '}
          expected eligible neighbours per node, with{' '}
          {(data.isolation.probabilityNoEligibleNeighbour * 100).toFixed(0)}% of nodes
          isolated. On the toy corpus, filtered exact checks {data.toy.filteredExact.distanceChecks}{' '}
          vectors at recall 1, while narrow graph search checks {data.toy.filteredGraph.distanceChecks}{' '}
          at recall {data.toy.filteredGraph.recall.toFixed(1)}.
        </Card>
        <Card title="Freshness caps recall before search starts">
          If 20% of relevant documents are not yet indexed, recall cannot exceed{' '}
          {(data.freshness.recallCeiling * 100).toFixed(0)}% for any index or breadth.
          With 30% tombstoned deletes, fetching 100 candidates expects{' '}
          {data.freshness.expectedLiveFetched.toFixed(0)} live ones. And exact search
          cannot rescue a stale embedding space: on the toy corpus the v2-query/v1-index
          mismatch scores recall {data.toy.mismatch.recall} under exact search — the
          distances are computed perfectly in the wrong space.
        </Card>
      </div>

      <p className="mt-4 max-w-4xl text-sm leading-6 text-slate-700">
        <strong>Check question:</strong> your ANN benchmark reports recall@10 of 100%
        unfiltered, but production queries with a tenant filter return 2 of 10 results.
        Is the index broken? No evidence of it: the benchmark never measured filtered
        recall, and post-filtering at low selectivity starves exactly like this. Measure
        recall per filter selectivity against filtered exact ground truth, then choose
        pre-filtering, filter-aware traversal or a larger fetch. Links:{' '}
        <a href="../rag/">RAG overview</a>,{' '}
        <a href="../rag-retrieval-evaluation/">retrieval evaluation</a> for recall
        measurement, <a href="../cosine-similarity/">cosine similarity</a> for when
        Euclidean and cosine rankings agree.
      </p>
    </section>
  );
}
