import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildGnnLab } from './gnnModel.js';

const W = 720;
const H = 380;
const px = (x) => W / 2 + x * 132;
const py = (y) => H / 2 - y * 128;

// Blend blue (class 0 evidence) to rose (class 1) by the embedding's own
// prototype coordinates, so colour convergence is oversmoothing made visible.
function blend(row) {
  const total = Math.max(row[0] + row[1], 1e-9);
  const t = Math.min(1, Math.max(0, row[1] / total));
  const from = [35, 75, 143];
  const to = [176, 48, 96];
  const rgb = from.map((v, i) => Math.round(v + (to[i] - v) * t));
  return `rgb(${rgb.join(',')})`;
}

export default function GraphNeuralNetworks() {
  const [dataset, setDataset] = useState('communities');
  const [method, setMethod] = useState('gcn');
  const [depth, setDepth] = useState(2);
  const [residual, setResidual] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildGnnLab({ dataset, method, depth, residual }),
    [dataset, method, depth, residual],
  );
  const shown = a.series[a.shownDepth];
  const ratio = a.squash.within / a.squash.acrossDeep;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="Graph neural networks" title="Message passing, until everyone agrees"
        note="Exact linear message passing (SGC-style, no learned weights) on seeded planted graphs with known labels. A learned matrix rotates features; it cannot un-mix neighbours, so the smoothing, squashing and expressivity limits measured here belong to aggregation itself. Node fill is embedding evidence, ring is the planted label. Neighbours: pagerank, self-attention, embeddings.">
        <Steps items={[
          { title: 'Aggregate', body: 'Each node averages its neighbours (GCN weights by degree, GAT by feature agreement, GraphSAGE by a sampled subset).', pass: true },
          { title: 'Repeat', body: 'Layer L sees L hops away. The receptive field grows; so does the mixing.', pass: true },
          { title: 'Oversmooth', body: `Dirichlet energy falls from ${a.series[0].energy.toFixed(2)} to ${a.series[16].energy.toFixed(4)} by layer 16 on this graph; embeddings converge toward one vector.`, pass: true },
          { title: 'Price the depth', body: 'Depth is a budget: reach against identity. Residual teleport buys identity back.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Planted graph with node colours showing embedding evidence at the chosen depth">
          {a.graph.edges.map(([u, v], i) => (
            <line key={i} x1={px(a.graph.positions[u][0])} y1={py(a.graph.positions[u][1])}
              x2={px(a.graph.positions[v][0])} y2={py(a.graph.positions[v][1])}
              stroke="#94a3b8" strokeWidth="1" opacity="0.35" />
          ))}
          {a.graph.positions.map((pos, i) => (
            <circle key={i} cx={px(pos[0])} cy={py(pos[1])} r="9"
              fill={blend(a.shown[i])}
              stroke={a.graph.labels[i] === 0 ? '#234b8f' : '#b03060'} strokeWidth="2.5" />
          ))}
          <text x={16} y={22} fontSize="12" fill="#334155">
            layer {a.shownDepth} · fill = embedding evidence · ring = planted label · homophily {(a.homophily * 100).toFixed(0)}%
          </text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Graph
            <select value={dataset} onChange={(e) => setDataset(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="communities">Communities (neighbours agree)</option>
              <option value="heterophily">Heterophilic (neighbours differ)</option>
              <option value="barbell">Barbell (bridge bottleneck)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Aggregation
            <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="gcn">GCN (degree-weighted mean)</option>
              <option value="mean">Mean (uniform)</option>
              <option value="gat">GAT (attention by agreement)</option>
              <option value="sage">GraphSAGE (sample 3 neighbours)</option>
            </select>
          </label>
          <Slider label="Depth (layers)" value={depth} min={0} max={16} step={1} format={(v) => v.toFixed(0)} help="Each layer mixes one more hop. Watch colours converge." onChange={setDepth} />
          <Slider label="Residual teleport α" value={residual} min={0} max={0.5} step={0.05} format={(v) => v.toFixed(2)} help="APPNP-style: every layer keeps α of the original features." onChange={setResidual} />
        </div>
        <Readouts columns={4} items={[
          { label: 'At this depth', value: `accuracy ${(shown.accuracy * 100).toFixed(0)}% · energy ${shown.energy.toFixed(4)} · rank ${shown.rank.toFixed(2)}`, detail: `Accuracy is nearest-prototype against planted labels. Best layer here is ${a.best.layer} at ${(a.best.accuracy * 100).toFixed(0)}%. On communities, layer 1–2 denoise; by layer 16 energy is under 1% of its start, effective rank is ${a.series[16].rank.toFixed(2)} (1 means one shared vector), and accuracy is near the majority class. That is oversmoothing, measured, not asserted.` },
          { label: 'Receptive field', value: a.receptive.map((v, i) => `${i}:${v.toFixed(0)}`).join('  '), detail: 'Average nodes within L hops. On communities two layers already reach half the graph and four reach nearly all of it — extra depth after saturation buys only mixing. Depth should match the distance the label information actually travels, which is usually 2–3 hops, not 16.' },
          { label: 'Heterophily inverts the sign', value: `GCN ${(a.hetero.accuracyByLayer[0] * 100).toFixed(0)}% → ${(a.hetero.accuracyByLayer[1] * 100).toFixed(0)}% → ${(a.hetero.accuracyByLayer[2] * 100).toFixed(0)}%`, detail: `When every neighbour has the opposite label, one averaging layer flips predictions below chance, and two hops recover because 2-hop neighbours agree again. GAT attention, which can price dissimilar neighbours down, holds ${(a.hetero.gatAccuracy1 * 100).toFixed(0)}% at layer 1. Aggregation assumes homophily unless the weights can refuse.` },
          { label: 'Oversquashing at the bridge', value: `sensitivity ratio ${ratio.toFixed(0)}×`, detail: `On the barbell, the exact Jacobian entry from a source node to a same-clique target after 8 layers is ${a.squash.within.toFixed(3)}; across the bridge it is ${a.squash.acrossDeep.toExponential(1)}. Before the receptive field reaches across (layer 6) it is exactly zero. Long-range information must squeeze through fixed-width bridge embeddings, so its gradient vanishes exponentially in distance — the dual failure to oversmoothing.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Residual teleport', value: residual > 0 ? `α=${residual.toFixed(2)} keeps identity` : 'α=0: pure mixing', detail: 'Mixing α of the original features back in every layer (APPNP / initial residual) bounds how far embeddings can drift: at α=0.2 on communities, layer 16 keeps full accuracy and rank near 1.9 instead of collapsing to 1.02. The price is reach — distant information is diluted by the same factor that protects identity.' },
          { label: 'Sampling is variance', value: `GraphSAGE seed sd ${a.sageSd.toFixed(3)}`, detail: 'GraphSAGE samples a fixed number of neighbours so cost stops scaling with degree. The same node, same features, different seed gives embeddings differing by this sd in one coordinate. Sampling buys scalability with estimator variance; fanout is a variance budget, not a free lunch.' },
          { label: 'WL expressivity ceiling', value: '6-cycle ≡ two triangles', detail: 'A 6-cycle and two disjoint triangles are both 2-regular on six nodes. Weisfeiler–Leman colour refinement gives identical histograms at every round, so any message-passing GNN with constant features assigns identical embeddings — yet one graph has 0 triangles and the other 2. Subgraph counts, higher-order or positional features exist to break this ceiling; more layers cannot.' },
        ]} />
        <Formula lines={[
          'GCN: H⁽ˡ⁺¹⁾ = σ( D̃^(−1/2) Ã D̃^(−1/2) H⁽ˡ⁾ W⁽ˡ⁾ ), Ã = A + I (here W = I, σ = identity, rows renormalised)',
          'GAT: α_ij = softmax_j( LeakyReLU( aᵀ[Wh_i ‖ Wh_j] ) ), h_i′ = σ( Σ_j α_ij Wh_j )',
          'Dirichlet energy: E(H) = (1/|E|) Σ_(i,j)∈E ‖h_i − h_j‖² → 0 under repeated averaging',
          'APPNP: H⁽ˡ⁺¹⁾ = (1−α) P H⁽ˡ⁾ + α H⁽⁰⁾, sensitivity ∂h_target/∂x_source = (P^L)_target,source',
        ]} />
        <Note tone="accent" label="Check" title="A 16-layer GNN underperforms a 2-layer one on communities. Is it underfitting?">
          <p>{showAnswer
            ? 'No — it is oversmoothing. Energy has collapsed to under 1% of its start and effective rank is near 1: every node holds almost the same vector, so no classifier on top can separate the classes. More capacity or training cannot un-mix neighbours. The fixes are fewer layers, residual teleport, or aggregation that can refuse dissimilar neighbours.'
            : 'Drag depth to 16 and read energy, rank and accuracy together.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../pagerank">PageRank</a>, <a href="../self-attention">self-attention</a> and{' '}
          <a href="../embeddings">embeddings</a>.
        </p>
      </Plate>
    </div>
  );
}
