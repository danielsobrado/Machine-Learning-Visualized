import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  SAMPLE_LOGITS, TOKENS, accounting, allToAllBytes, fineGrained, gateWeights, simulate,
} from './moeModel.js';

const pct = (v) => `${(v * 100).toFixed(1)}%`;
const B = (v) => `${(v / 1e9).toFixed(1)}B`;
const GB = (v) => `${(v / 1e9).toFixed(0)} GB`;

const DEFAULTS = { experts: 32, topK: 2, capacityFactor: 1, skew: 1, gamma: 0, shared: false };

function Choice({ label, options, value, onChange, format = (v) => v }) {
  return (
    <div>
      <span className="nb-label">{label}</span>
      <div className="mt-1 flex gap-1">
        {options.map((option) => (
          <button
            key={String(option)}
            type="button"
            onClick={() => onChange(option)}
            className={`rounded border px-2 py-1 text-sm font-bold ${value === option
              ? 'border-orange-600 bg-orange-600 text-white'
              : 'border-slate-300 bg-white text-slate-700'}`}
          >
            {format(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function StrategyRow({ label, r }) {
  return (
    <tr className="border-b border-slate-200">
      <td className="py-2 pr-3 font-semibold">{label}</td>
      <td className="py-2 pr-3 tabular-nums">{r.quality.toFixed(3)}</td>
      <td className="py-2 pr-3 tabular-nums">{pct(r.dropRate)}</td>
      <td className="py-2 pr-3 tabular-nums">{pct(r.fullyDroppedRate)}</td>
      <td className="py-2 pr-3 tabular-nums">{r.maxMean.toFixed(2)}×</td>
      <td className="py-2 pr-3 tabular-nums">{r.auxLoss.toFixed(3)}</td>
      <td className="py-2 tabular-nums">{r.dead}</td>
    </tr>
  );
}

export default function MoeAnimation() {
  const [params, setParams] = useState(DEFAULTS);
  const update = (key, value) => setParams((c) => ({ ...c, [key]: value }));
  const { experts, topK, capacityFactor, skew, gamma, shared } = params;

  const result = useMemo(() => simulate(params), [params]);
  const strategies = useMemo(() => [
    ['Top-1, drop overflow', simulate({ ...params, topK: 1, shared: false, gamma: 0, reroute: false })],
    ['Top-2, drop overflow', simulate({ ...params, topK: 2, shared: false, gamma: 0, reroute: false })],
    ['Top-2 + shared expert', simulate({ ...params, topK: 2, shared: true, gamma: 0, reroute: false })],
    ['Current top-k, reroute overflow', simulate({ ...params, shared: false, gamma: 0, reroute: true })],
    ['Current top-k, bias correction γ=3', simulate({ ...params, shared: false, gamma: 3, reroute: false })],
  ], [params]);
  const acct = useMemo(() => accounting({ experts, topK, shared }), [experts, topK, shared]);
  const frontier = useMemo(() => accounting({ experts: 256, topK: 8, shared: true }), []);
  const fg = useMemo(() => fineGrained({ experts, topK, split: 4 }), [experts, topK]);
  const gates = useMemo(() => gateWeights(SAMPLE_LOGITS, Math.min(topK, SAMPLE_LOGITS.length)), [topK]);
  const sortedLoads = useMemo(
    () => result.loads.map((load, e) => ({ load, kept: result.kept[e], e })).sort((a, b) => b.load - a.load),
    [result],
  );
  const shownLoads = sortedLoads.slice(0, 16);

  return (
    <div className="nb-lesson">
      <Plate
        label="Sparse routing lab"
        title="Mixture of Experts"
        note={`Seeded toy: ${TOKENS.toLocaleString()} tokens from 6 latent domains with skewed popularity, experts with known per-domain affinity. The router sees affinity plus a popularity bias plus noise, so load imbalance, dropping and quality are measured against ground truth. Quality proxy: 1 − Π(1 − affinity) over the experts a token actually reaches, as if each kept expert independently had that chance to handle it; gate weights are not fed into the proxy. Capacity caps each expert over the whole ${TOKENS.toLocaleString()}-token window, filled first-come — real systems cap per batch and device, which fluctuates more.`}
      >
        <NoteRow>
          <Note label="Sparsity" title="Sparse does not mean cheap memory">
            <p>Top-k routing cuts FLOPs per token to the active experts. Every expert's weights still sit in memory, ready for the token that routes there. Capacity is bought with RAM, compute is what is saved.</p>
          </Note>
          <Note label="Collapse" title="Routers concentrate">
            <p>Popular experts get more tokens, train more, and get picked more. Without a balancing force the load piles onto a few experts while others starve — and capacity limits then drop the overflow.</p>
          </Note>
          <Note label="Specialists?" title="Experts are not semantic departments">
            <p>Measured here: the dominant domain is only {pct(result.purity)} of a typical expert's kept tokens, against {pct(Math.max(...result.dprob))} for the largest domain overall. Routing partitions the input space; it does not assign clean topics like “the maths expert”.</p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="1 · Routing under load" title="Capacity, dropping and the balancing force">
        <ControlBench label="Router controls">
          <Choice label="Experts" options={[8, 16, 32, 64, 256]} value={experts} onChange={(v) => update('experts', v)} />
          <Choice label="Top-k" options={[1, 2, 4, 8]} value={topK} onChange={(v) => update('topK', v)} />
          <Choice label="Shared expert" options={[false, true]} value={shared} onChange={(v) => update('shared', v)} format={(v) => (v ? 'on' : 'off')} />
          <Slider label="Capacity factor" value={capacityFactor} min={0.5} max={2} step={0.05}
            onChange={(v) => update('capacityFactor', v)} format={(v) => v.toFixed(2)}
            help="Per-expert token cap = factor × mean load. Below 1, total capacity is under total demand, so drops are guaranteed however well balanced the routing is." />
          <Slider label="Domain / popularity skew" value={skew} min={0} max={2} step={0.1}
            onChange={(v) => update('skew', v)} format={(v) => v.toFixed(1)}
            help="How uneven token domains and expert popularity are." />
          <Slider label="Bias correction γ" value={gamma} min={0} max={3} step={0.1}
            onChange={(v) => update('gamma', v)} format={(v) => v.toFixed(1)}
            help="Aux-loss-free balancing: overloaded experts get a routing penalty each batch." />
        </ControlBench>
        <Readouts items={[
          { label: 'Quality proxy', value: result.quality.toFixed(3), detail: 'mean over tokens' },
          { label: 'Assignments dropped', value: pct(result.dropRate), detail: `${result.dropped.toLocaleString()} of ${result.assignments.toLocaleString()}` },
          { label: 'Tokens fully dropped', value: pct(result.fullyDroppedRate), detail: 'reached no routed expert' },
          { label: 'Max / mean load', value: `${result.maxMean.toFixed(2)}×`, detail: `cap ${result.capacity} vs mean ${result.mean.toFixed(0)}` },
          { label: 'Aux balance loss', value: result.auxLoss.toFixed(3), detail: 'Switch form, unweighted; α ≈ 0.01 scales it into the total loss' },
          { label: 'Dead experts', value: `${result.dead} / ${experts}`, detail: 'under 10% of mean load' },
        ]} />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Busiest experts (routed demand; kept in brackets, cap {result.capacity}):
        </p>
        <div className="mt-2 grid gap-x-8 gap-y-1 md:grid-cols-2">
          {shownLoads.map(({ load, kept, e }) => (
            <BarTrack key={e} label={`E${e}`} value={`${load} (${kept} kept)`}
              width={(load / result.maxLoad) * 100} tone={load > result.capacity ? 'accent' : 'muted'} />
          ))}
        </div>
        <Formula lines={[
          'capacity = ceil(capacityFactor · tokens · k / experts)',
          'L_aux = E · Σ_e f_e · P_e   (f: share of dispatched assignments, P: mean gate probability; minimum ≈ 1)',
          'bias_e ← bias_e − γ · (share_e − 1/E) · E/10   after each batch (proportional toy variant of aux-loss-free correction)',
          `L_z = mean over tokens of (logsumexp router logits)² = ${result.routerZLoss.toFixed(1)} here; a coefficient near 0.001 makes it ${(0.001 * result.routerZLoss).toFixed(3)} in the total loss`,
        ]} />
        <NoteRow>
          <Note label="Dropping" title="Overflow tokens skip the layer">
<p>A dropped assignment is not queued; the token passes through the residual stream unprocessed by that expert. At top-1 a drop means the whole MoE layer did nothing for that token. Below capacity factor 1 the caps sum to less than the demand, so at least that fraction of assignments must drop under any policy — rerouting included.</p>
          </Note>
          <Note label="Balancers" title="Aux loss vs bias correction vs z-loss">
            <p>The classic aux loss adds a gradient term that fights the language-modelling loss: the count fraction f is not differentiable, so gradient flows only through P, pushing down the gate probability of overloaded experts. Bias correction (DeepSeek) adjusts only the selection scores, leaving gate weights — and the main loss — untouched, which is why its aux loss above stays above 1 even when the counts balance: the probabilities never moved. Router z-loss is a third, smaller term that penalises large logits themselves, keeping the softmax denominator from drifting up; its raw value grows with expert count and logit scale, so compare it only at fixed settings.</p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="2 · Policy comparison" title="Same tokens, five overflow strategies">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left">
                <th className="py-2 pr-3">Strategy</th><th className="py-2 pr-3">Quality</th>
                <th className="py-2 pr-3">Dropped</th><th className="py-2 pr-3">Fully dropped</th>
                <th className="py-2 pr-3">Max/mean</th><th className="py-2 pr-3">Aux loss</th>
                <th className="py-2">Dead</th>
              </tr>
            </thead>
            <tbody>
              {strategies.map(([label, r]) => <StrategyRow key={label} label={label} r={r} />)}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Rerouting overflow to the next-best expert with space nearly eliminates drops at capacity factor 1
          and above (a token can still find fewer than k experts with a free slot near the end of the window),
          but those tokens land on experts the router ranked lower; below factor 1 total capacity is under
          total demand and the unplaced assignments count as dropped in the table. Bias correction instead
          moves the routing itself earlier, so tokens reach good experts that still have room — compare the
          quality column. A shared always-on expert does not fix imbalance at all; it insures every token,
          dropped or not, against getting nothing. Rows are not iso-compute: top-1, top-2 and top-2-plus-shared
          activate one, two and three experts per token, so part of their quality gap is simply more compute.
          All rows share the same seeded tokens and run with the shared expert off except its own row.
        </p>
      </Plate>

      <Plate label="3 · Accounting" title="Total parameters are memory, active parameters are FLOPs">
        <Readouts items={[
          { label: 'Total params', value: B(acct.total), detail: `4B non-expert + ${experts} × 0.5B experts${shared ? ' + shared' : ''}` },
          { label: 'Active / token', value: B(acct.active), detail: `${pct(acct.activeFraction)} of total` },
          { label: 'FLOPs / token', value: `${(acct.flopsPerToken / 1e9).toFixed(0)} GFLOP`, detail: `dense same-size: ${(acct.denseFlopsPerToken / 1e9).toFixed(0)} GFLOP; nominal, before dropping or padding` },
          { label: 'Weights bf16', value: GB(acct.weightBytesBf16), detail: `int4: ${GB(acct.weightBytesInt4)} (weights only, no scales, KV cache or activations)` },
          { label: 'Active weights bf16', value: GB(acct.activeWeightBytesBf16), detail: 'per token; a batch touches the union of its experts, up to all of them' },
        ]} />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Frontier shape, same conventions: 256 experts, top-8, one shared expert is {B(frontier.total)} total
          parameters but {B(frontier.active)} active — {pct(frontier.activeFraction)} of the model computes per
          token, while {GB(frontier.weightBytesBf16)} of bf16 weights must be resident (or sharded) somewhere.
          That is the MoE bargain in one line: dense-model compute, much larger memory footprint, and a routing
          problem to keep the compute useful.
        </p>
        <NoteRow>
          <Note label="Fine-grained" title="Split experts, raise k">
            <p>
              Splitting each expert into 4 quarter-size pieces and routing top-{fg.fineTopK} of {fg.fineExperts} keeps active
              parameters identical but grows expert combinations from {fg.coarseCombos.toLocaleString()} to{' '}
              {fg.fineCombos.toExponential(2)}. More combinations, same FLOPs — at the price of more routing
              and all-to-all traffic.
            </p>
          </Note>
          <Note label="Gate weights" title="Softmax vs sigmoid routing">
            <p>
              For one token with logits [{SAMPLE_LOGITS.join(', ')}], top-{gates.length} weights renormalize to{' '}
              {gates.map((g) => g.softmaxRenorm.toFixed(2)).join(' / ')} under softmax and{' '}
              {gates.map((g) => g.sigmoidRenorm.toFixed(2)).join(' / ')} under sigmoid. Renormalising is a
              convention, not a law: it rescales away the unchosen experts' share (raw softmax here:{' '}
              {gates.map((g) => g.softmaxRaw.toFixed(2)).join(' / ')}), so at top-1 a renormalised weight is 1
              by construction while Switch-style routing keeps the raw probability as the weight. Sigmoid scores
              experts independently, which pairs naturally with bias correction; softmax forces experts to
              compete for a fixed probability mass.
            </p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="4 · Systems" title="Expert parallelism: the straggler sets the step time">
        <Readouts items={[
          { label: 'Straggler ratio', value: `${result.straggler.toFixed(2)}×`, detail: 'busiest GPU vs mean kept tokens, 8-way expert parallel, unpadded' },
          { label: 'All-to-all / layer', value: `${(allToAllBytes({ topK }) / 1e6).toFixed(0)} MB`, detail: `${TOKENS.toLocaleString()} tokens, d=4096, dispatch + combine, attempted assignments` },
          { label: 'Expert purity', value: pct(result.purity), detail: `dominant-domain share of kept tokens; largest domain overall is ${pct(Math.max(...result.dprob))}` },
        ]} />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Experts are sharded across GPUs, so every MoE layer is an all-to-all: tokens travel to wherever their
          experts live and back. The traffic figure counts every attempted assignment crossing devices with
          probability 7/8 under uniform placement, dispatch and combine, before any dropping; a shared expert
          is usually replicated locally and adds no such traffic. The layer finishes when the GPU with the most
          kept tokens finishes, so a {result.straggler.toFixed(2)}× straggler ratio means the average GPU idles
          for {pct(1 - 1 / result.straggler)} of the step under unpadded execution — load imbalance is not just
          a quality problem, it is directly lost throughput. Padding every expert to capacity would equalise
          the step instead, at the price of computing on pad tokens. Raise γ above and watch the ratio fall
          toward 1.
        </p>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “MoE is sparse, so it is cheap to serve, and each expert specialises in a topic.” Both halves fail on
          this page's own numbers: sparsity cuts FLOPs to the active fraction ({pct(acct.activeFraction)} here)
          while weight memory stays at the total ({GB(acct.weightBytesBf16)} bf16), and measured expert purity
          is {pct(result.purity)} against a {pct(Math.max(...result.dprob))} largest-domain baseline — a soft
          partition of token space, not departments. The real costs are memory,
          all-to-all traffic, and keeping the router balanced enough that capacity limits do not drop tokens.
        </p>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Cluster: <a className="font-bold underline" href="../frontier-moe-systems/">Frontier MoE systems</a> ·{' '}
          <a className="font-bold underline" href="../efficient-llm-serving/">Efficient LLM serving</a> ·{' '}
          <a className="font-bold underline" href="../transformer-architecture-families/">Transformer architecture families</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="moe" title="Mixture of Experts check" />
    </div>
  );
}
