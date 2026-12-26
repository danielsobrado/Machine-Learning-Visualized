import React, { useMemo, useState } from 'react';
import { Grid3X3 } from 'lucide-react';
import { headPruningExperiment, headSplitAccounting, multiHeadExperiment, multiRelationExperiment } from './attentionModel.js';

function HeadCard({ title, weights, output }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-black text-slate-950">{title}</h3>
      <div className="mt-3 space-y-2">
        {weights.map((weight, index) => (
          <div key={index} className="grid grid-cols-[70px_1fr_60px] items-center gap-2 text-xs">
            <span className="font-bold text-slate-600">Token {index + 1}</span>
            <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${weight * 100}%` }} /></div>
            <span className="text-right font-mono">{(weight * 100).toFixed(1)}%</span>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-lg bg-slate-950 p-3 text-white"><span className="text-xs uppercase tracking-wide text-slate-400">Head output</span><div className="mt-1 font-mono text-xl font-black">{output.toFixed(3)}</div></div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Fixed width: more heads, thinner heads</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">At model width d = 64, splitting into more heads keeps Q/K/V/output parameters at 4d² = 16,384 and attention MACs per query (sequence 128) at 2Nd = 16,384. What grows is the number of softmax rows. What shrinks is each head: its score matrix has rank at most d<sub>h</sub>, so at 8 heads (d<sub>h</sub> = 8) the best possible approximation to a 16×16 identity score pattern still has 71% relative error. Holding d<sub>h</sub> = 64 fixed instead is a different model: width grows with heads and parameters grow quadratically (1,048,576 at 8 heads).</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-slate-500"><th className="py-1 pr-4">Heads</th><th className="py-1 pr-4">Head dim</th><th className="py-1 pr-4">Projection params</th><th className="py-1 pr-4">Softmax elements/query</th><th className="py-1 pr-4">KV bytes/token/layer</th><th className="py-1">Identity-pattern rank error</th></tr></thead>
            <tbody>{accounting.map((row) => (
              <tr key={row.heads} className="border-t border-slate-100 font-mono">
                <td className="py-1 pr-4">{row.heads}</td><td className="py-1 pr-4">{row.headDim}</td>
                <td className="py-1 pr-4">{row.projectionParams.toLocaleString()}</td>
                <td className="py-1 pr-4">{row.softmaxElementsPerQuery.toLocaleString()}</td>
                <td className="py-1 pr-4">{row.kvBytesPerToken}</td>
                <td className="py-1">{(row.identityPatternRankError * 100).toFixed(0)}%</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Two relations at once: what a second head actually buys</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">Planted task: relation A matches token 1, relation B matches token 3, and the target output is [1, 1] — both contents at once. One head makes one convex mix, so its best possible output is [0.50, 0.50], error {relation.singleHeadBestError.toFixed(3)}, at any score gap. Two heads concatenate two mixes and the error falls with the gap. Specialization evidence is the measured alignment matrix — mass each head puts on each relation's token — not a label like “syntax head”. Permuting the heads together with their output-projection blocks changes the output by exactly {relation.permutationDiff.toFixed(0)}, so head order itself means nothing.</p>
        <label className="mt-4 block text-sm font-bold text-slate-700">Score gap: <span className="font-mono">{gap.toFixed(1)}</span>
          <input type="range" min="0" max="10" step="0.5" value={gap} onChange={(event) => setGap(Number(event.target.value))} className="mt-2 w-full" />
        </label>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-black uppercase text-slate-500">Two-head output</div><div className="mt-1 font-mono text-xl font-black">[{relation.concatenated.map((v) => v.toFixed(3)).join(', ')}]</div><div className="mt-1 text-sm text-slate-600">error {relation.twoHeadError.toFixed(3)}</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-black uppercase text-slate-500">Alignment: head A / head B</div><div className="mt-1 font-mono text-sm">{relation.alignment.map((row) => row.map((v) => `${(v * 100).toFixed(1)}%`).join(' · ')).join('  |  ')}</div><div className="mt-1 text-sm text-slate-600">mass on relation A token · relation B token</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-black uppercase text-slate-500">One head, best possible</div><div className="mt-1 font-mono text-xl font-black">[0.500, 0.500]</div><div className="mt-1 text-sm text-slate-600">error {relation.singleHeadBestError.toFixed(3)} — one mix cannot be two retrievals</div></div>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Redundancy is not importance: pruning needs ablation</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">Planted contributions W<sub>o</sub>·head to one output: heads 1 and 2 are exact duplicates (pattern cosine 1.00), head 3 is unique, head 4 is near-silent. Zeroing a head without retraining moves the output by its full contribution — 0.600 for each duplicate — so similar patterns do not mean a head is free to delete. Removing one duplicate and doubling the survivor restores the output exactly (error {pruning.duplicateCompensationError.toFixed(3)}); removing the unique head costs {pruning.uniqueRemovalError.toFixed(3)} with no such compensation. Pruning claims need ablation or retraining evidence, not pattern similarity alone.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {pruning.heads.map((head, index) => (
            <div key={index} className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-black uppercase text-slate-500">Head {index + 1}{index < 2 ? ' · duplicate' : index === 2 ? ' · unique' : ' · near-silent'}</div>
              <div className="mt-1 font-mono text-sm">contribution [{head.contribution.map((v) => v.toFixed(2)).join(', ')}]</div>
              <div className="mt-1 text-sm text-slate-600">ablation Δ {head.ablationDelta.toFixed(3)} · pattern cosine to head 1: {head.patternCosineToFirst.toFixed(2)}</div>
            </div>))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700"><strong>Check:</strong> at fixed width, doubling the heads doubles the parameters — true or false? False: parameters stay 4d²; each head gets half the dimension, and only the softmax row count doubles.</p>
      </section>
    </div>
  );
}

export default function MultiHeadPanel() {
  const result = useMemo(() => multiHeadExperiment(), []);
  const [gap, setGap] = useState(6);
  const relation = useMemo(() => multiRelationExperiment(gap), [gap]);
  const accounting = useMemo(() => headSplitAccounting(), []);
  const pruning = useMemo(() => headPruningExperiment(), []);
  return (
    <div className="space-y-6 p-6 md:p-8">
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
        <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-emerald-700"><Grid3X3 size={16} /> Multi-head attention</div>
        <h2 className="mt-2 text-2xl font-black text-slate-950">Multiple heads are separate routing subspaces, not repeated votes</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">Different learned Q/K projections can make heads attend to different positions. Their outputs are concatenated and mixed by an output projection, preserving head-specific features before recombination. Heads split the width; they do not multiply it. The scores below are hand-set to show the mechanism, not trained heads.</p>
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <HeadCard title="Head A · highest weight on Token 1" weights={result.headAWeights} output={result.headAOutput} />
        <HeadCard title="Head B · highest weight on Token 3" weights={result.headBWeights} output={result.headBOutput} />
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-4"><div className="text-xs font-black uppercase text-violet-700">Concatenate before output projection</div><div className="mt-2 font-mono text-2xl font-black text-slate-950">[{result.concatenated.map((value) => value.toFixed(2)).join(', ')}]</div><p className="mt-2 text-sm leading-6 text-slate-700">Both head features remain available to the learned output projection.</p></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="text-xs font-black uppercase text-amber-700">Naive averaging</div><div className="mt-2 font-mono text-2xl font-black text-slate-950">{result.averaged.toFixed(2)}</div><p className="mt-2 text-sm leading-6 text-slate-700">Averaging here is only a counterexample: it destroys which-head information before any learned recombination.</p></div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Fixed width: more heads, thinner heads</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">At model width d = 64, splitting into more heads keeps Q/K/V/output parameters at 4d² = 16,384 and attention MACs per query (sequence 128) at 2Nd = 16,384. What grows is the number of softmax rows. What shrinks is each head: its score matrix has rank at most d<sub>h</sub>, so at 8 heads (d<sub>h</sub> = 8) the best possible approximation to a 16×16 identity score pattern still has 71% relative error. Holding d<sub>h</sub> = 64 fixed instead is a different model: width grows with heads and parameters grow quadratically (1,048,576 at 8 heads).</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-slate-500"><th className="py-1 pr-4">Heads</th><th className="py-1 pr-4">Head dim</th><th className="py-1 pr-4">Projection params</th><th className="py-1 pr-4">Softmax elements/query</th><th className="py-1 pr-4">KV bytes/token/layer</th><th className="py-1">Identity-pattern rank error</th></tr></thead>
            <tbody>{accounting.map((row) => (
              <tr key={row.heads} className="border-t border-slate-100 font-mono">
                <td className="py-1 pr-4">{row.heads}</td><td className="py-1 pr-4">{row.headDim}</td>
                <td className="py-1 pr-4">{row.projectionParams.toLocaleString()}</td>
                <td className="py-1 pr-4">{row.softmaxElementsPerQuery.toLocaleString()}</td>
                <td className="py-1 pr-4">{row.kvBytesPerToken}</td>
                <td className="py-1">{(row.identityPatternRankError * 100).toFixed(0)}%</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Two relations at once: what a second head actually buys</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">Planted task: relation A matches token 1, relation B matches token 3, and the target output is [1, 1] — both contents at once. One head makes one convex mix, so its best possible output is [0.50, 0.50], error {relation.singleHeadBestError.toFixed(3)}, at any score gap. Two heads concatenate two mixes and the error falls with the gap. Specialization evidence is the measured alignment matrix — mass each head puts on each relation's token — not a label like “syntax head”. Permuting the heads together with their output-projection blocks changes the output by exactly {relation.permutationDiff.toFixed(0)}, so head order itself means nothing.</p>
        <label className="mt-4 block text-sm font-bold text-slate-700">Score gap: <span className="font-mono">{gap.toFixed(1)}</span>
          <input type="range" min="0" max="10" step="0.5" value={gap} onChange={(event) => setGap(Number(event.target.value))} className="mt-2 w-full" />
        </label>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-black uppercase text-slate-500">Two-head output</div><div className="mt-1 font-mono text-xl font-black">[{relation.concatenated.map((v) => v.toFixed(3)).join(', ')}]</div><div className="mt-1 text-sm text-slate-600">error {relation.twoHeadError.toFixed(3)}</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-black uppercase text-slate-500">Alignment: head A / head B</div><div className="mt-1 font-mono text-sm">{relation.alignment.map((row) => row.map((v) => `${(v * 100).toFixed(1)}%`).join(' · ')).join('  |  ')}</div><div className="mt-1 text-sm text-slate-600">mass on relation A token · relation B token</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-black uppercase text-slate-500">One head, best possible</div><div className="mt-1 font-mono text-xl font-black">[0.500, 0.500]</div><div className="mt-1 text-sm text-slate-600">error {relation.singleHeadBestError.toFixed(3)} — one mix cannot be two retrievals</div></div>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">Redundancy is not importance: pruning needs ablation</h3>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">Planted contributions W<sub>o</sub>·head to one output: heads 1 and 2 are exact duplicates (pattern cosine 1.00), head 3 is unique, head 4 is near-silent. Zeroing a head without retraining moves the output by its full contribution — 0.600 for each duplicate — so similar patterns do not mean a head is free to delete. Removing one duplicate and doubling the survivor restores the output exactly (error {pruning.duplicateCompensationError.toFixed(3)}); removing the unique head costs {pruning.uniqueRemovalError.toFixed(3)} with no such compensation. Pruning claims need ablation or retraining evidence, not pattern similarity alone.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {pruning.heads.map((head, index) => (
            <div key={index} className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-black uppercase text-slate-500">Head {index + 1}{index < 2 ? ' · duplicate' : index === 2 ? ' · unique' : ' · near-silent'}</div>
              <div className="mt-1 font-mono text-sm">contribution [{head.contribution.map((v) => v.toFixed(2)).join(', ')}]</div>
              <div className="mt-1 text-sm text-slate-600">ablation Δ {head.ablationDelta.toFixed(3)} · pattern cosine to head 1: {head.patternCosineToFirst.toFixed(2)}</div>
            </div>))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700"><strong>Check:</strong> at fixed width, doubling the heads doubles the parameters — true or false? False: parameters stay 4d²; each head gets half the dimension, and only the softmax row count doubles.</p>
      </section>
    </div>
  );
}