import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PATTERNS, SELECTORS, buildToy, denseRows, evaluateSelector,
  logitCollectionBytes, refreshReuse, strategies, verifySchedules,
} from './specSparseModel';

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const num = (x, d = 2) => x.toFixed(d);
const PATTERN_LABEL = {
  needle: 'Needle (one distant block)',
  clustered: 'Clustered (rows lean on different clusters)',
  local: 'Local (recent blocks)',
  diffuse: 'Diffuse (relevance everywhere)',
  shift: 'Shift (future needs a new cluster)',
};
const SELECTOR_LABEL = {
  collect2: 'Collect-2-Query (first + bonus rows)',
  lastRow: 'Last row only (bonus)',
  allRows: 'All verification rows',
  local: 'Local window only',
  random: 'Random blocks',
  oracle: 'Oracle (future dense mass)',
};
const STRATEGY_LABEL = {
  denseAr: 'Dense autoregressive',
  specDense: 'SpecAttn: sparse draft, dense verify',
  specSparseExact: 'SpecSA exact merged verify',
  specSparseShared: 'SpecSA shared-index verify',
};

export default function SpecSparseAttention() {
  const [pattern, setPattern] = useState('clustered');
  const [k, setK] = useState(4);
  const [gamma, setGamma] = useState(5);
  const [drift, setDrift] = useState(1);
  const [group, setGroup] = useState(6);
  const [refreshEvery, setRefreshEvery] = useState(4);
  const [memoryShare, setMemoryShare] = useState(0.8);

  const toy = useMemo(() => buildToy({ pattern, gamma, drift }), [pattern, gamma, drift]);
  const dense = useMemo(() => denseRows(toy), [toy]);
  const selectors = useMemo(
    () => SELECTORS.map((s) => evaluateSelector(toy, dense, s, k)), [toy, dense, k]);
  const guided = selectors[0];
  const sched = useMemo(
    () => verifySchedules(toy, dense, { k, group }), [toy, dense, k, group]);
  const refresh = useMemo(
    () => refreshReuse(toy, dense, { k, refreshEvery }), [toy, dense, k, refreshEvery]);
  const strats = useMemo(
    () => strategies(toy, dense, { k, group, memoryShare }),
    [toy, dense, k, group, memoryShare]);
  const byPattern = useMemo(() => PATTERNS.map((p) => {
    const t = buildToy({ pattern: p, gamma, drift });
    const d = denseRows(t);
    const g = evaluateSelector(t, d, 'collect2', k);
    const s = strategies(t, d, { k, group, memoryShare });
    return { pattern: p, guided: g, specDense: s[1], exact: s[2] };
  }), [gamma, drift, k, group, memoryShare]);

  const collect2Bytes = logitCollectionBytes({ rowsCollected: 2, n: toy.n });
  const allBytes = logitCollectionBytes({ rowsCollected: gamma + 1, n: toy.n });

  return (
    <div className="space-y-6">
      <Plate
        label="Speculative decoding meets sparse attention"
        title="Draft many tokens, read fewer KV blocks — but keep the reuse"
        note="Two papers, two different places to put the sparsity. SpecAttn (Yue et al., arXiv:2602.07223) drafts with sparse attention guided by logits collected during full-attention verification, so verification stays dense and the output distribution is the dense target's. SpecSA (Wang et al., arXiv:2605.19893) makes verification itself sparse over NSA-style per-query block layouts, which is only exact relative to that sparse model. The mismatch: speculation profits when verifier rows share work, dynamic sparsity gives every row its own layout. Below is an exact seeded toy — 2048 past tokens in 32 blocks, dense attention per row as ground truth, a fixed random next-token head so acceptance alpha = sum min(p, q) is computed. Block-level selection is a stand-in: SpecAttn selects individual KV entries, SpecSA selects blocks."
      >
        <Formula lines={[
          'SpecAttn: T = top-k entries by sum of attention logits over first draft row + bonus row (Collect-2-Query)',
          'SpecSA exact: load union of per-row block sets once, mask per row — same sparse outputs, fewer loads',
          'SpecSA shared: one representative set for the group — fewer loads still, different outputs',
          'expected tokens = 1 + alpha_1 + alpha_1 alpha_2 + ... (bonus token always arrives)',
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
          <Slider label="Selected blocks k" value={k} min={1} max={8} step={1} onChange={setK} help={`of 32 blocks (${pct(k / 32)} of the cache)`} />
          <Slider label="Draft length gamma" value={gamma} min={3} max={8} step={1} onChange={setGamma} />
          <Slider label="Row drift" value={drift} min={0} max={1.5} step={0.25} onChange={setDrift} format={(v) => num(v)} help="how strongly rows lean on different clusters" />
        </ControlBench>
      </Plate>

      <Plate
        label="SpecAttn"
        title="Verification already computed the map — draft from it"
        note="The previous verification pass ran full attention, so its logits rank every KV entry for free. Collect-2-Query keeps only the first draft row and the bonus row — the two rows farthest apart — and sums their logits. The table scores each selector on the next round's draft rows: dense mass recalled, sparse output error, acceptance against the dense target, expected tokens. Oracle peeks at future dense mass and is an upper bound, not a method."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Selector</th><th className="py-1 pr-4">Blocks</th>
                <th className="py-1 pr-4">Recall</th><th className="py-1 pr-4">Output error</th>
                <th className="py-1 pr-4">Alpha</th><th className="py-1">Tokens / round</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {selectors.map((r) => (
                <tr key={r.selector} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{SELECTOR_LABEL[r.selector]}</td>
                  <td className="py-1 pr-4">{r.selected.join(', ')}</td>
                  <td className="py-1 pr-4">{pct(r.recall)}</td>
                  <td className="py-1 pr-4">{pct(r.error)}</td>
                  <td className="py-1 pr-4">{num(r.alpha, 3)}</td>
                  <td className="py-1">{num(r.tokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'Guided recall', value: pct(guided.recall), detail: 'dense mass inside the Collect-2 set, future rows' },
            { label: 'Logit collection, Collect-2', value: `${(collect2Bytes / 1024).toFixed(0)} KiB`, detail: '2 rows x prefix x 32 heads, bf16 — constant in gamma' },
            { label: 'Logit collection, all rows', value: `${(allBytes / 1024).toFixed(0)} KiB`, detail: `${gamma + 1} rows — scales with gamma, buys little recall` },
            { label: 'Draft reads per step', value: `${k} of 32 blocks`, detail: 'verification still reads all 32, once, shared across rows' },
          ]}
        />
        <Note label="Check">
          Switch to the shift pattern. Guidance is one round stale: the
          future needs a cluster no verification row ever attended to, recall
          collapses, and expected tokens fall below the cost of the round.
          Dense verification keeps the output exact — it just rejects almost
          everything. SpecAttn reports 1.25-2.81x throughput over default
          vLLM in its Qwen3 / gpt-oss-20b H100 setups at about 7% sparse
          ratio; those are one setup's numbers, not constants.
        </Note>
      </Plate>

      <Plate
        label="SpecSA"
        title="Sparse verification: the union is the saving, sharing is the approximation"
        note="Now the verifier rows themselves read sparse layouts, routed per row by a block-summary router (the stand-in for NSA's compression-derived importance; it never sees dense weights). Naive execution reloads shared blocks per row. The exact merged schedule loads each group's union once and masks per row, so outputs are identical to naive sparse — exact relative to the sparse model, not to dense. Shared-index forces the representative row's set on the group: fewer loads, measurably different outputs."
      >
        <ControlBench label="Grouping">
          <Slider label="Group size C" value={group} min={1} max={9} step={1} onChange={setGroup} help="adjacent verifier rows per thread block" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Verifier row</th><th className="py-1 pr-4">Routed blocks</th>
                <th className="py-1">Shared-index blocks</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {sched.sets.map((set, i) => (
                <tr key={i} className="border-b border-slate-200">
                  <td className="py-1 pr-4">q{i}{i === gamma ? ' (bonus)' : ''}</td>
                  <td className="py-1 pr-4">{set.join(', ')}</td>
                  <td className="py-1">{sched.sharedSets[i].join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'Block loads: naive / exact / shared', value: `${sched.loads.naive} / ${sched.loads.exact} / ${sched.loads.shared}`, detail: `dense verification loads ${sched.loads.dense} once for all rows` },
            { label: 'Set overlap (mean Jaccard)', value: num(sched.overlap), detail: 'overlap is what the merged schedule harvests' },
            { label: 'Sparse error vs dense', value: pct(sched.errors.sparse), detail: 'exact merged keeps exactly this error — no more, no less' },
            { label: 'Extra error from sharing', value: pct(sched.errors.sharedExtra), detail: 'shared-index output vs per-row sparse output' },
          ]}
        />
        <Note label="Exactness ladder">
          Dense verify (SpecAttn) is exact against the dense model. Exact
          merged (SpecSA) is exact against the sparse model it schedules.
          Shared-index and refresh/reuse are approximations to that sparse
          model. Collapsing these three meanings of "exact" is how sparse
          speculation gets oversold. SpecSA reports up to 3.49x end-to-end
          over autoregressive NSA decoding and 6.86x kernel speedup on H100
          in its setups — again, setup numbers, not constants.
        </Note>
      </Plate>

      <Plate
        label="Refresh and reuse"
        title="Routing is also work — inherit it across layers, carefully"
        note="SpecSA refresh layers recompute selected indices; reuse layers inherit them and run one fused kernel. Here each layer's query rotates toward another cluster, so inherited sets go stale as the rotation accumulates. Recall is measured against each layer's own dense attention."
      >
        <ControlBench label="Layer schedule">
          <Slider label="Refresh every" value={refreshEvery} min={1} max={16} step={1} onChange={setRefreshEvery} help="layers between routing recomputations, of 16" />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Routings computed', value: `${refresh.routings} of 16 layers`, detail: 'the rest inherit indices and skip routing' },
            { label: 'Recall, inherited sets', value: pct(refresh.recallInherited), detail: 'mean over layers, vs each layer dense mass' },
            { label: 'Recall, fresh routing', value: pct(refresh.recallFresh), detail: 'what refreshing every layer would recall' },
          ]}
        />
        {[1, 2, 4, 8, 16].map((r) => {
          const x = refreshReuse(toy, dense, { k, refreshEvery: r });
          return (
            <BarTrack
              key={r}
              label={`Refresh every ${r}: ${x.routings} routings, recall ${pct(x.recallInherited)}`}
              value={pct(x.recallInherited)}
              width={x.recallInherited * 100}
              tone="accent"
            />
          );
        })}
      </Plate>

      <Plate
        label="End to end"
        title="Amdahl decides: sparsity only shrinks the memory share"
        note="Cost model in dense-decode-step units: loading the full cache once is the memory share of a step, everything else (weights, FFN, launches) is paid per model pass — and self-speculative drafting runs the same model gamma times, reading k of 32 blocks each. Selection overhead is charged per round. TV is the verifier distribution's distance from dense: zero for dense verification by construction, positive once the verifier itself is sparse. In this one-head toy the guided draft sometimes reads exactly the verifier's set, so sparse-verify acceptance saturates; a real model differs per layer."
      >
        <ControlBench label="Cost regime">
          <Slider label="Memory share of a decode step" value={memoryShare} min={0.1} max={0.95} step={0.05} onChange={setMemoryShare} format={(v) => pct(v)} help="long context pushes this toward 1" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Strategy</th><th className="py-1 pr-4">Tokens / round</th>
                <th className="py-1 pr-4">Round cost</th><th className="py-1 pr-4">Tokens / cost</th>
                <th className="py-1">TV from dense</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {strats.map((s) => (
                <tr key={s.id} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{STRATEGY_LABEL[s.id]}</td>
                  <td className="py-1 pr-4">{num(s.tokens)}</td>
                  <td className="py-1 pr-4">{num(s.cost)}</td>
                  <td className="py-1 pr-4">{num(s.rate)}</td>
                  <td className="py-1">{num(s.tv, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Pattern</th><th className="py-1 pr-4">Guided recall</th>
                <th className="py-1 pr-4">Alpha</th><th className="py-1 pr-4">SpecAttn rate</th>
                <th className="py-1">SpecSA exact rate</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {byPattern.map((r) => (
                <tr key={r.pattern} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{PATTERN_LABEL[r.pattern]}</td>
                  <td className="py-1 pr-4">{pct(r.guided.recall)}</td>
                  <td className="py-1 pr-4">{num(r.guided.alpha, 3)}</td>
                  <td className="py-1 pr-4">{num(r.specDense.rate)}</td>
                  <td className="py-1">{num(r.exact.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Check question">
          A colleague says combining speculation with sparsity must multiply
          the two speedups. Name two reasons it need not. First, Amdahl:
          drafting still pays the non-memory share of every pass, so at low
          memory share the round costs more than it returns. Second, reuse:
          per-row sparse layouts fragment the shared KV loads speculation
          relies on — naive sparse verification can load more blocks than
          one dense pass shared across rows. Siblings: native-sparse-attention
          for the sparse branches, eagle-3-1-speculative-decoding for
          acceptance, efficient-llm-serving for the roofline.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="spec-sparse-attention" title="SpecSA / SpecAttn check" />
    </div>
  );
}
