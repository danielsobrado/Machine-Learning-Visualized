import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PATTERNS, arithmeticIntensity, buildToy, paperReads, runNsa, scatteredReads,
} from './nsaModel';

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const num = (x, d = 2) => x.toFixed(d);
const PATTERN_LABEL = {
  needle: 'Needle (one distant token)',
  local: 'Local (recent tokens)',
  clustered: 'Clustered (three distant groups)',
  diffuse: 'Diffuse (relevance everywhere)',
};

export default function NativeSparseAttention() {
  const [pattern, setPattern] = useState('needle');
  const [sharpness, setSharpness] = useState(16);
  const [topK, setTopK] = useState(4);
  const [window, setWindow] = useState(64);
  const [gateCmp, setGateCmp] = useState(0.2);
  const [gateSlc, setGateSlc] = useState(0.6);
  const [gateWin, setGateWin] = useState(0.2);
  const [logSeq, setLogSeq] = useState(16);
  const [heads, setHeads] = useState(8);

  const settings = {
    topK, window, gates: { cmp: gateCmp, slc: gateSlc, win: gateWin },
  };
  const toy = useMemo(() => buildToy({ pattern, sharpness }), [pattern, sharpness]);
  const run = useMemo(() => runNsa(toy, settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toy, topK, window, gateCmp, gateSlc, gateWin]);
  const byPattern = useMemo(() => PATTERNS.map((p) => ({
    pattern: p,
    run: runNsa(buildToy({ pattern: p, sharpness }), settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [sharpness, topK, window, gateCmp, gateSlc, gateWin]);
  const scattered = scatteredReads(run.dense.weights, run.reads.slc, 64);
  const seq = 2 ** logSeq;
  const paper = paperReads(seq);

  const blockRows = run.importance.map((importance, id) => {
    let denseMass = 0;
    for (let i = id * 64; i < Math.min(toy.n, (id + 1) * 64); i += 1) denseMass += run.dense.weights[i];
    return {
      id, importance, denseMass,
      selected: run.selected.includes(id),
      signal: toy.signal.some((i) => Math.floor(i / 64) === id),
    };
  });

  return (
    <div className="space-y-6">
      <Plate
        label="Native Sparse Attention"
        title="Read the map, then zoom into blocks"
        note="NSA (Yuan et al., arXiv:2502.11089) replaces one dense read of the whole prefix with three gated branches: compressed block summaries for global awareness, top-k selected blocks at full resolution, and a sliding window for local detail. Below is an exact seeded toy — one query, 512 past tokens, dense attention as ground truth — so recall and output error are measured on the same Q, K, V. Compression is variance-scaled mean-pooling, a stand-in for the paper's learned MLP; selection importance is derived from the compression branch's own attention scores, as in the paper. The showpiece plate above draws the same blocks."
      >
        <Formula lines={[
          'o = g_cmp·Attn(q, K̃_cmp, Ṽ_cmp) + g_slc·Attn(q, K_slc, V_slc) + g_win·Attn(q, K_win, V_win),   each g ∈ [0,1] (MLP + sigmoid, not renormalised)',
          'block importance = compression attention scores, shared over the selection blocks each summary overlaps; top-k blocks read in full',
          'paper settings: compression block l=32, stride d=16, selection block l′=64, top n=16 blocks, window w=512',
        ]} />
        <ControlBench label="Toy pattern">
          <div className="flex flex-wrap gap-2">
            {PATTERNS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={pattern === p}
                onClick={() => setPattern(p)}
                className={`rounded border px-3 py-1 text-sm ${pattern === p ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {PATTERN_LABEL[p]}
              </button>
            ))}
          </div>
          <Slider label="Query sharpness" value={sharpness} min={4} max={24} step={1} onChange={setSharpness} help="how concentrated dense attention is" />
          <Slider label="Selected blocks k" value={topK} min={1} max={8} step={1} onChange={setTopK} help="of 8 blocks; first and last always kept" />
          <Slider label="Sliding window" value={window} min={16} max={256} step={16} onChange={setWindow} />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Block</th><th className="py-1 pr-4">Importance (from compression)</th>
                <th className="py-1 pr-4">True dense mass</th><th className="py-1 pr-4">Signal?</th><th className="py-1">Read in full?</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {blockRows.map((b) => (
                <tr key={b.id} className="border-b border-slate-200">
                  <td className="py-1 pr-4">B{b.id} · tokens {b.id * 64}–{Math.min(toy.n, (b.id + 1) * 64) - 1}</td>
                  <td className="py-1 pr-4">{pct(b.importance)}</td>
                  <td className="py-1 pr-4">{pct(b.denseMass)}</td>
                  <td className="py-1 pr-4">{b.signal ? 'yes' : '—'}</td>
                  <td className="py-1">{b.selected ? 'selected' : 'summary only'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'Dense mass recalled', value: pct(run.recall.selectedMass), detail: 'share of dense attention inside selected blocks' },
            { label: 'Gated output error', value: pct(run.errors.gated), detail: 'relative to dense output' },
            { label: 'Tokens read', value: `${run.reads.total} of ${run.reads.dense}`, detail: `${run.reads.cmp} summaries + ${run.reads.slc} selected + ${run.reads.win} window (overlaps counted)` },
            { label: 'Signal tokens selected', value: `${run.recall.signalInSelected} of ${run.recall.signalTotal}`, detail: run.recall.needleSelected === null ? 'planted signal in selected blocks' : (run.recall.needleSelected ? 'needle block found' : 'needle block missed') },
          ]}
        />
        <Note label="Check">
          Selection never sees the true dense weights. It ranks blocks by the
          compression branch's scores, so a needle whose summary is diluted
          by its 31 neighbours can rank below noise — lower the sharpness or
          the budget and watch the needle block drop out. That ranking, not
          the branch attention, is where NSA can lose information.
        </Note>
      </Plate>

      <Plate
        label="Branches and gates"
        title="Each branch covers the others' blind spot"
        note="Same settings, all four patterns. Compression alone is a blurry map (mean-pooling dilutes a single needle's value 32-fold; the paper's learned compressor does better, which is why native training matters). The window alone is blind to anything distant. Selection alone misses whatever the ranking missed. Gates are independent sigmoids in the paper — they need not sum to 1, and the trained model co-adapts gate scale with branch output scale. Drag them and watch the error, not the sum."
      >
        <ControlBench label="Gates">
          <Slider label="g compression" value={gateCmp} min={0} max={1} step={0.05} onChange={setGateCmp} format={(v) => num(v)} />
          <Slider label="g selection" value={gateSlc} min={0} max={1} step={0.05} onChange={setGateSlc} format={(v) => num(v)} />
          <Slider label="g window" value={gateWin} min={0} max={1} step={0.05} onChange={setGateWin} format={(v) => num(v)} help={`sum = ${num(run.gateSum)} (need not be 1)`} />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Pattern</th><th className="py-1 pr-4">Recall</th>
                <th className="py-1 pr-4">Error: compression</th><th className="py-1 pr-4">Error: selection</th>
                <th className="py-1 pr-4">Error: window</th><th className="py-1">Error: gated</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {byPattern.map(({ pattern: p, run: r }) => (
                <tr key={p} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{PATTERN_LABEL[p]}</td>
                  <td className="py-1 pr-4">{pct(r.recall.selectedMass)}</td>
                  <td className="py-1 pr-4">{pct(r.errors.cmp)}</td>
                  <td className="py-1 pr-4">{pct(r.errors.slc)}</td>
                  <td className="py-1 pr-4">{pct(r.errors.win)}</td>
                  <td className="py-1">{pct(r.errors.gated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Why a separate window branch">
          Local patterns are learned fast and would otherwise dominate,
          starving compression and selection of gradient. Giving recent
          tokens their own branch (and their own K, V projections in the
          paper) keeps the long-range branches specialised. It is a training
          dynamics fix as much as an inference one.
        </Note>
      </Plate>

      <Plate
        label="Hardware accounting"
        title="Sparsity only pays when reads are blockwise and shared"
        note="At paper settings the selected and window reads are constant; only the compressed map grows, at 1/16 the sequence rate. That is why the advantage grows with context — and why NSA reads more than dense at short context. The paper reports 9.0× forward, 6.0× backward and 11.6× decoding at 64k on A100s with its Triton kernel, and a 27B model matching or beating full attention on its benchmarks; those are one setup's numbers, not constants of the method."
      >
        <ControlBench label="Scale">
          <Slider label="Sequence length" value={logSeq} min={10} max={16} step={1} onChange={setLogSeq} format={() => seq.toLocaleString()} />
          <Slider label="GQA group size" value={heads} min={1} max={16} step={1} onChange={setHeads} help="query heads sharing one KV head" />
        </ControlBench>
        <Readouts
          items={[
            { label: 'KV tokens loaded', value: paper.total.toLocaleString(), detail: `${paper.cmp.toLocaleString()} summaries + ${paper.slc.toLocaleString()} selected + ${paper.win} window` },
            { label: 'Vs dense', value: `${num(paper.ratio)}× fewer`, detail: paper.ratio < 1 ? 'NSA reads MORE than dense here — overhead wins at short context' : 'decode time tracks KV bytes loaded' },
            { label: 'Arithmetic intensity, shared', value: `${num(arithmeticIntensity({ reads: paper.total, heads }), 1)} FLOP/B`, detail: 'group shares selected blocks, KV loaded once' },
            { label: 'Arithmetic intensity, unshared', value: `${num(arithmeticIntensity({ reads: paper.total, heads, shared: false }), 1)} FLOP/B`, detail: 'each head loads its own blocks' },
          ]}
        />
        {[8192, 16384, 32768, 65536].map((s) => {
          const r = paperReads(s);
          return (
            <BarTrack
              key={s}
              label={`${s.toLocaleString()} context: ${r.total.toLocaleString()} loaded, ${num(r.ratio)}× fewer than dense`}
              value={`${num(r.ratio)}×`}
              width={r.ratio * 22}
              tone="accent"
            />
          );
        })}
        <Note label="Blocks, not tokens">
          Picking the {run.reads.slc} individually best tokens in the toy
          (an oracle NSA does not have) touches {scattered.blocksTouched} of
          8 blocks, so block-granular hardware loads {scattered.effectiveReads} token
          slots anyway. NSA's blockwise selection, with importance summed
          across the GQA group so every head in the group reads the same
          blocks, is what turns fewer scores into fewer bytes. The kernel
          loads all query heads of a group at one position and streams the
          shared KV blocks through SRAM once.
        </Note>
      </Plate>

      <Plate
        label="Failure modes"
        title="Diffuse attention is the honest enemy"
        note="When relevance is spread evenly, no ranking can recall more than roughly k of 8 blocks' worth of mass — selection degenerates to reading a fraction of the context and hoping the gates and compression cover the rest. Native training is the paper's answer: the model learns to concentrate information where sparse reads can find it, instead of having sparsity imposed on a dense model after the fact. Siblings: attention-masks for mask shapes, flash-attention for exact dense kernels, grouped-query-attention for KV sharing, multi-head-latent-attention for storing less per token."
      >
        <Readouts
          items={byPattern.map(({ pattern: p, run: r }) => ({
            label: PATTERN_LABEL[p],
            value: `${pct(r.recall.selectedMass)} recalled`,
            detail: `gated error ${pct(r.errors.gated)} at k=${topK}`,
          }))}
        />
        <Note label="Check question">
          A colleague says NSA must be exact because the compression branch
          sees the whole context. Why is that wrong? The summaries are lossy
          (one vector per 32 tokens) and selection is a hard top-k: tokens
          outside the selected blocks contribute only through their block
          summary. NSA is a trained approximation whose quality comes from
          the model adapting to it, not from exactness.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="native-sparse-attention" title="Native Sparse Attention check" />
    </div>
  );
}
